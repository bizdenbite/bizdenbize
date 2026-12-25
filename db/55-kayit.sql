-- BizdenBize 55: kayıt cevapları ve belgeler
--
-- NE YAPAR   Yeni üyenin adı ve soyadı formda yazdığı gibi ayrı kaydedilir, ilk kullanıcı adı adından üretilir. Kayıttaki üç isteğe bağlı cevap ayrı bir tabloya gider,
--            yalnız üyenin kendisi ve yönetici okur. Belge yüklenince ekibe haber gider; en fazla 10 belge inceleme bekleyebilir.
-- NE YAPMAZ  Var olan hiçbir üyeyi, cevabı veya belgeyi değiştirmez (eski cevapları 70-veri.sql taşır). Eski sayfalar çalışmaya devam eder.
-- SIRA       10-temel.sql'den sonra. Önce sandbox, sonra canlı. Birden çok kez çalıştırılabilir.
-- GERİ ALMA  db/55-kayit-geri-al.sql

begin;

create table if not exists public.signup_answers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  challenges text, reason text, source text,
  created_at timestamptz not null default now()
);
alter table public.signup_answers enable row level security;
revoke all on public.signup_answers from public, anon, authenticated;
grant select on public.signup_answers to authenticated;
grant all on public.signup_answers to service_role;
drop policy if exists bb_select on public.signup_answers;
create policy bb_select on public.signup_answers for select to authenticated using (user_id = (select auth.uid()) or (select public.bb_is_admin()));

-- Üye seçene kadarki kullanıcı adı: "ayse_1a2b3c". Herkese görünür, bu yüzden giriş bilgilerinden hiçbir parça taşımaz
create or replace function public.bb_username(p_name text, p_id uuid) returns text
language sql immutable set search_path = '' as $$
  select coalesce(nullif(left(regexp_replace(public.bb_fold(p_name), '[^a-z0-9]', '', 'g'), 20), ''), 'uye') || '_' || left(replace(p_id::text, '-', ''), 6)
$$;
revoke all on function public.bb_username(text, uuid) from public, anon, authenticated;

-- Adı "zz" ile başlar: profil satırını açan eski tetikleyiciden sonra çalışır
create or replace function public.bb_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}');
  v_first text := left(trim(regexp_replace(coalesce(m ->> 'first_name', ''), '[<>"]', '', 'g')), 60);
  v_last text := left(trim(regexp_replace(coalesce(m ->> 'last_name', ''), '[<>"]', '', 'g')), 60);
begin
  if v_first <> '' then update public.profiles p set first_name = v_first, last_name = v_last where p.id = new.id; end if;
  update public.profiles p set username = public.bb_username(p.first_name, p.id) where p.id = new.id and p.username like '%\_' || left(p.id::text, 4); -- eski tetikleyicinin ürettiği ad
  if m ?| array['join_challenges', 'join_reason', 'join_source'] then
    insert into public.signup_answers (user_id, challenges, reason, source)
      values (new.id, nullif(left(trim(m ->> 'join_challenges'), 500), ''), nullif(left(trim(m ->> 'join_reason'), 500), ''), nullif(left(trim(m ->> 'join_source'), 200), ''))
      on conflict (user_id) do nothing;
    update auth.users u set raw_user_meta_data = u.raw_user_meta_data - array['join_challenges', 'join_reason', 'join_source'] where u.id = new.id;
  end if;
  return null;
exception when others then
  raise warning 'bb_signup: %', sqlerrm; -- kayıt bu yüzden durmasın
  return null;
end $$;
revoke all on function public.bb_signup() from public, anon, authenticated;
drop trigger if exists zz_bb_signup on auth.users;
create trigger zz_bb_signup after insert on auth.users for each row execute function public.bb_signup();

create or replace function public.bb_document_added() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_when = 'AFTER' then
    perform public.bb_notify_admins('verification', 'Yeni belge', 'Bir üye belge yükledi. Lütfen incele.', 'admin.html');
    return null;
  end if;
  if auth.uid() is null or coalesce(public.bb_is_admin(), false) then return new; end if; -- sunucu, yönetici
  if (select count(*) from public.verification_documents d where d.profile_id = new.profile_id and d.status = 'submitted') >= 10 then
    raise exception 'Önce yüklediğin belgelerin incelenmesini bekle.';
  end if;
  new.submitted_at := now(); new.reviewed_at := null; new.reviewed_by := null; new.review_note := null;
  return new;
end $$;
revoke all on function public.bb_document_added() from public, anon, authenticated;
drop trigger if exists bb_check on public.verification_documents;
create trigger bb_check before insert on public.verification_documents for each row execute function public.bb_document_added();
drop trigger if exists bb_document_added on public.verification_documents;
create trigger bb_document_added after insert on public.verification_documents for each row execute function public.bb_document_added();

-- Belge kararı tek yoldan verilir: bb_admin_decide_document. Eski fonksiyonu hiçbir sayfa çağırmıyor.
select bb_yedek.sakla('admin_set_verification');

commit;

-- KONTROL (yalnız okur): üç satır gelmeli
select tgrelid::regclass::text as tablo, tgname as koruma from pg_trigger where tgfoid in ('public.bb_signup()'::regprocedure, 'public.bb_document_added()'::regprocedure) order by 2;
