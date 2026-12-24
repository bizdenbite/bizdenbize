-- BizdenBize 10: ortak fonksiyonlar ve görünümler
--
-- NE YAPAR   Yeni sayfaların kullandığı görünümleri ve fonksiyonları ekler.
-- NE YAPMAZ  Hiçbir satırı silmez, hiçbir izni kapatmaz. Eski sayfalar aynen çalışır.
-- SIRA       Önce sandbox projesinde, sonra canlıda. Birden çok kez çalıştırılabilir.
-- GERİ ALMA  db/10-temel-geri-al.sql

begin;

-- Üzerine yazılacak eski fonksiyonlar burada saklanır; geri alma dosyaları onları buradan geri yükler
create schema if not exists bb_yedek;
revoke all on schema bb_yedek from public, anon, authenticated;
create table if not exists bb_yedek.fonksiyonlar (ad text primary key, metin text not null);
create or replace function bb_yedek.sakla(p_ad text, p_sil boolean default true) returns void language plpgsql set search_path = '' as $$
declare f text;
begin
  if exists (select 1 from bb_yedek.fonksiyonlar y where y.ad = p_ad) then return; end if;
  insert into bb_yedek.fonksiyonlar select p_ad, coalesce(string_agg(pg_catalog.pg_get_functiondef(p.oid), E';\n'), '') from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = p_ad;
  if not p_sil then return; end if; -- kurallar buna bağlı: yerinde değiştirilir
  for f in select p.oid::regprocedure::text from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = p_ad loop execute 'drop function ' || f; end loop;
end $$;
create or replace function bb_yedek.geri(p_ad text, p_sil boolean default true) returns void language plpgsql set search_path = '' as $$
declare f text; m text := (select y.metin from bb_yedek.fonksiyonlar y where y.ad = p_ad);
begin
  if m is null then raise exception 'Saklanmış eski hali yok: %', p_ad; end if;
  if not p_sil and m <> '' then execute m; delete from bb_yedek.fonksiyonlar y where y.ad = p_ad; return; end if;
  for f in select p.oid::regprocedure::text from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = p_ad loop execute 'drop function ' || f; end loop;
  if m <> '' then
    execute m;
    for f in select p.oid::regprocedure::text from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = p_ad loop
      execute 'revoke all on function ' || f || ' from public, anon'; execute 'grant execute on function ' || f || ' to authenticated, service_role';
    end loop;
  end if;
  delete from bb_yedek.fonksiyonlar y where y.ad = p_ad;
end $$;
-- Bir sütunun "yalnız şu değerler" listesine değer ekler. Eski liste saklanır, geri alma onu geri koyar
create table if not exists bb_yedek.listeler (tablo text, kural text, metin text not null, primary key (tablo, kural));
create or replace function bb_yedek.genislet(p_tablo text, p_kural text, p_deger text) returns void language plpgsql set search_path = '' as $$
declare d text := (select pg_catalog.pg_get_constraintdef(c.oid) from pg_catalog.pg_constraint c where c.conrelid = pg_catalog.to_regclass('public.' || p_tablo) and c.conname = p_kural and c.contype = 'c');
begin
  if d is null or position('ARRAY[' in d) = 0 or position(quote_literal(p_deger) in d) > 0 then return; end if; -- böyle bir liste yok ya da değer zaten içinde
  insert into bb_yedek.listeler values (p_tablo, p_kural, d) on conflict do nothing;
  execute format('alter table public.%I drop constraint %I, add constraint %I %s', p_tablo, p_kural, p_kural, regexp_replace(d, 'ARRAY\[', 'ARRAY[' || quote_literal(p_deger) || '::text, '));
end $$;
create or replace function bb_yedek.daralt(p_tablo text, p_kural text) returns void language plpgsql set search_path = '' as $$
declare d text := (select l.metin from bb_yedek.listeler l where l.tablo = p_tablo and l.kural = p_kural);
begin
  if d is null then return; end if;
  execute format('alter table public.%I drop constraint if exists %I, add constraint %I %s', p_tablo, p_kural, p_kural, d);
  delete from bb_yedek.listeler l where l.tablo = p_tablo and l.kural = p_kural;
exception when check_violation then raise notice '% geniş kalıyor: yeni değeri kullanan kayıt var, bu zararsız.', p_kural;
end $$;
-- Yerine yenisi gelen eski tetikleyici: tanımı saklanır, geri alma onu aynen geri koyar
create table if not exists bb_yedek.tetikler (tablo text, ad text, metin text not null, primary key (tablo, ad));
create or replace function bb_yedek.tetik_sakla(p_tablo text, p_ad text) returns void language plpgsql set search_path = '' as $$
declare d text := (select pg_catalog.pg_get_triggerdef(t.oid) from pg_catalog.pg_trigger t where t.tgrelid = pg_catalog.to_regclass(p_tablo) and t.tgname = p_ad and not t.tgisinternal);
begin
  if d is null then return; end if;
  insert into bb_yedek.tetikler values (p_tablo, p_ad, d) on conflict do nothing;
  execute format('drop trigger %I on %s', p_ad, p_tablo);
end $$;
create or replace function bb_yedek.tetik_geri(p_tablo text, p_ad text) returns void language plpgsql set search_path = '' as $$
declare d text := (select y.metin from bb_yedek.tetikler y where y.tablo = p_tablo and y.ad = p_ad);
begin
  if d is null then return; end if;
  execute format('drop trigger if exists %I on %s', p_ad, p_tablo);
  execute d;
  delete from bb_yedek.tetikler y where y.tablo = p_tablo and y.ad = p_ad;
end $$;
revoke all on function bb_yedek.sakla(text, boolean), bb_yedek.geri(text, boolean), bb_yedek.genislet(text, text, text), bb_yedek.daralt(text, text), bb_yedek.tetik_sakla(text, text), bb_yedek.tetik_geri(text, text) from public, anon, authenticated;
select bb_yedek.sakla('bb_is_approved', false);

-- Eski fonksiyonlar tabloları kısa adıyla yazıyor ("profiles"). Yeni fonksiyonların içinden çağrılınca da bulsunlar diye nereye bakacakları yazılır.
-- sync_user_email: 90-kapat.sql içinde
create table if not exists bb_yedek.yollar (imza text primary key);
do $$ declare f text; begin
  for f in select format('public.%I(%s)', p.proname, oidvectortypes(p.proargtypes)) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname !~ '^bb_' and p.proname <> 'sync_user_email'
      and not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%') and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e') loop
    execute format('alter function %s set search_path = public, pg_temp', f);
    insert into bb_yedek.yollar values (f) on conflict do nothing;
  end loop;
end $$;


-- 1. Kim soruyor? ------------------------------------------------------------------
create or replace function public.bb_is_approved() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'approved')
$$;

-- Onaylı üyenin kimliği; yoksa üyenin okuyabileceği bir cümleyle durur
create or replace function public.bb_member() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Bunun için giriş yapmalısın.'; end if;
  if not public.bb_is_approved() then raise exception 'Hesabın şu an aktif değil. Bir yanlışlık varsa iletişim sayfasından bize yaz.'; end if;
  return auth.uid();
end $$;

create or replace function public.bb_admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(public.bb_is_admin(), false) then raise exception 'Bunu yalnız yönetici yapabilir.'; end if;
  return auth.uid();
end $$;

-- Arama için: İ/I/ı/i, ş/s, ü/u … aynı harf sayılır (bb-ortak.js içindeki bbFold ile aynı)
create or replace function public.bb_fold(t text) returns text
language sql immutable set search_path = '' as $$
  select replace(translate(lower(translate(coalesce(t, ''), 'İIÇĞÖŞÜÂÎÛÄÉ', 'iicgosuaiuae')),
    'ıçğöşüâîûäàáéèêëóòôúùñ', 'icgosuaiuaaaeeeeooouun'), 'ß', 'ss')
$$;

-- 2. Bildirimler: yalnız fonksiyonlar yazar ------------------------------------------
create or replace function public.bb_notify(p_user uuid, p_type text, p_title text, p_body text default null, p_link text default null) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, type, title, body, link)
  select p_user, p_type, left(p_title, 200), left(p_body, 1000), p_link where exists (select 1 from public.profiles p where p.id = p_user) -- silinmiş hesap kimseyi durdurmasın
$$;

create or replace function public.bb_notify_admins(p_type text, p_title text, p_body text default null, p_link text default 'admin.html') returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, type, title, body, link)
  select p.id, p_type, left(p_title, 200), left(p_body, 1000), p_link from public.profiles p where p.is_admin
$$;

-- 3. Başka üyelerin görülebilen bilgileri (e-posta, durum, kredi yok) ----------------
create or replace view public.profiles_public with (security_barrier = true) as
  select p.id, p.first_name, p.last_name, p.username, p.avatar_url, p.city, p.country, p.bio, p.languages, p.interests,
         p.is_verified, p.is_premium, p.created_at
  from public.profiles p
  where p.status = 'approved' and (select public.bb_is_approved());

alter table public.experts
  add column if not exists status text,
  add column if not exists offers_probono boolean default false,
  add column if not exists probono_slots_total integer default 5,
  add column if not exists whatsapp_enabled boolean default false,
  add column if not exists whatsapp_number text,
  add column if not exists website text,
  add column if not exists free_consult boolean default false,
  add column if not exists free_consult_note text;

alter table public.expert_reviews add column if not exists is_probono boolean not null default false;
-- Öğretmen arayanlar: ilanın sahibi (eski ilanlarda boş kalır), hesapla birlikte silinir
alter table public.seeker_requests add column if not exists user_id uuid default auth.uid() references public.profiles (id) on delete cascade;
-- Önerilen doktor: öneren üyeyi veritabanı yazar, sayfalar göndermez
alter table public.doctors add column if not exists created_by uuid references public.profiles (id) on delete set null;
alter table public.doctors alter column created_by set default auth.uid();
alter table public.doctors add column if not exists languages text[];
alter table public.doctors add column if not exists lang text;
-- Önerilen işletme: sahibi değil, öneren. Kaynak: ekibin dışarıdan eklediği kayıtlarda dolu
alter table public.businesses
  add column if not exists created_by uuid references public.profiles (id) on delete set null,
  add column if not exists source text,
  add column if not exists source_name text,
  add column if not exists source_url text;
alter table public.businesses alter column created_by set default auth.uid();
-- Davet kodu: dört harf yetmiyordu, iki üyeye aynı kod düşünce kayıt yarım kalıyordu. Var olan kodlar değişmez.
do $$ begin
  if exists (select 1 from pg_attribute where attrelid = 'public.profiles'::regclass and attname = 'invite_code' and not attisdropped) then
    alter table public.profiles alter column invite_code set default 'BZB' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  end if;
end $$;

-- Onaylanmış ve açık uzmanlar. is_verified yalnız "Doğrulandı" rozeti. offers_probono: bu ay gönüllü yeri kaldıysa.
create or replace view public.experts_public with (security_barrier = true) as
  select e.id, e.profile_id, p.first_name, p.last_name, p.avatar_url, p.city, p.country, e.title, e.bio, e.categories, e.languages,
         e.is_verified, e.website, e.free_consult, e.free_consult_note,
         case when e.whatsapp_enabled then e.whatsapp_number end as whatsapp_number,
         coalesce(e.offers_probono, false) and coalesce(r.probono_this_month, 0) < coalesce(e.probono_slots_total, 5) as offers_probono, r.rating, coalesce(r.review_count, 0) as review_count, coalesce(r.response_count, 0) as response_count,
         r.avg_response_hours, e.created_at
  from public.experts e
  join public.profiles p on p.id = e.profile_id and p.status = 'approved'
  left join lateral (
    select round(avg(x.rating), 1) as rating, count(x.rating)::int as review_count, count(x.answered_at)::int as response_count,
           round(avg(extract(epoch from x.answered_at - coalesce(x.assigned_at, x.created_at)) / 3600)::numeric, 1) as avg_response_hours,
           count(*) filter (where x.is_probono and x.created_at >= date_trunc('month', now()))::int as probono_this_month
    from public.expert_reviews x where x.expert_id = e.id
  ) r on true
  where e.is_active and coalesce(e.status, 'approved') = 'approved' and (select public.bb_is_approved());

create or replace view public.expert_ratings_public with (security_barrier = true) as
  select x.expert_id, x.category, x.rating, x.rating_comment, x.rated_at
  from public.expert_reviews x
  where x.rating is not null and x.expert_id is not null and (select public.bb_is_approved());

-- Doktor listesi: kimin önerdiğini ve adresi üyeler görmez, onları yalnız ekip okur
create or replace view public.doctors_public with (security_barrier = true) as
  select d.id, d.name, d.city, d.specialty, d.phone, d.insurance, d.description,
    coalesce(nullif(d.languages, '{}'), regexp_split_to_array(nullif(trim(d.lang), ''), '\s*,\s*')) as languages, d.verified -- ekibin eklediği kayıtlarda diller tek metin olarak "lang" sütununda
  from public.doctors d where d.active and (select public.bb_is_approved());

-- Üyenin kendi yüklediği dosya mı? Kayda yazılan bir resim adresi başka bir üyenin dosyasını, başka bir siteyi ya da "../" ile başka bir yeri gösteremez.
-- p_who: üyenin (eski sayfalarda işletmenin) kimliği. Kabul edilen yerler: <kimlik>/<ad>, eski sayfalardan <kimlik>.jpg ve avatars/<kimlik>.jpg
create or replace function public.bb_own_file(p_url text, p_bucket text, p_who text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_url ~ ('^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/' || p_bucket || '/(avatars/)?' || p_who
    || '(/[A-Za-z0-9_-][A-Za-z0-9_.-]*|\.[A-Za-z0-9]+)(\?[A-Za-z0-9_=&.-]*)?$'), false)
$$;

create or replace function public.bb_search_members(p_text text)
returns table (id uuid, first_name text, last_name text, username text, avatar_url text, city text, country text)
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := public.bb_member();
  words text[] := (string_to_array(trim(regexp_replace(public.bb_fold(p_text), '\s+', ' ', 'g')), ' '))[1:5];
begin
  if length(array_to_string(words, '')) < 2 then return; end if;
  return query
    select p.id, p.first_name, p.last_name, p.username, p.avatar_url, p.city, p.country
    from public.profiles p
    where p.status = 'approved' and p.id <> me
      and not exists (select 1 from unnest(words) w
        where strpos(public.bb_fold(concat_ws(' ', p.first_name, p.last_name, p.username, p.city)), w) = 0)
      and not exists (select 1 from public.blocked_users b where b.blocker_id = p.id and b.blocked_id = me)
    order by p.first_name, p.last_name limit 20;
end $$;

create or replace function public.bb_member_stats(p_city text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.bb_member();
  return (select jsonb_build_object('total', count(*), 'city', count(*) filter (where p_city is not null and public.bb_fold(trim(p.city)) = public.bb_fold(trim(p_city))),
                 'germany', count(*) filter (where p.country ~* '^\s*(almanya|germany|deutschland|de)\s*$'))
          from public.profiles p where p.status = 'approved');
end $$;

-- 4. İçerik bildirme -----------------------------------------------------------------
alter table public.reports
  add column if not exists target_type text,
  add column if not exists target_id text,
  add column if not exists target_text text;

-- Tür → tablo, yazan sütunu, metin, resimler
create or replace function public.bb_types() returns table (k text, t text, o text, b text, img text)
language sql immutable set search_path = '' as $$ values
  ('post', 'posts', 'author_id', 'content', 'image_urls'), ('comment', 'comments', 'author_id', 'content', null),
  ('group_post', 'group_posts', 'author_id', 'body', null), ('blog_comment', 'blog_comments', 'user_id', 'body', null),
  ('user', 'profiles', 'id', 'concat_ws('' '', first_name, last_name)', null), ('expert', 'experts', 'profile_id', 'concat_ws('' · '', title, bio)', null),
  ('listing', 'classified_listings', 'created_by', 'concat_ws('' · '', title, description)', 'photos'), ('emlak', 'emlak_listings', 'created_by', 'concat_ws('' · '', title, description)', 'photos'),
  ('job', 'jobs', 'author_id', 'concat_ws('' · '', title, description)', null), ('tutor', 'tutors', 'user_id', 'concat_ws('' · '', subject, description)', null),
  ('seeker', 'seeker_requests', 'user_id', 'concat_ws('' · '', subject, description)', null), ('swap', 'swap_offers', 'user_id', 'concat_ws('' · '', city, description)', null),
  ('event', 'events', 'created_by', 'concat_ws('' · '', title, description)', null), ('webinar', 'webinars', 'created_by', 'concat_ws('' · '', title, description)', null),
  ('business', 'businesses', 'owner_id', 'concat_ws('' · '', name, description)', 'array[image_url, logo_url]'), ('doctor', 'doctors', 'created_by', 'concat_ws('' · '', name, description)', null)
$$;

-- Yazanı ve metni bulur
create or replace function public.bb_target(p_type text, p_id text, out owner uuid, out body text, out present boolean)
language plpgsql stable security definer set search_path = '' as $$
declare x record;
begin
  select * into x from public.bb_types() y where y.k = p_type;
  if x.t is null then raise exception 'Bu tür bilinmiyor: %', p_type using errcode = '22023'; end if;
  execute format('select %s, left(%s, 2000), true from public.%I where id::text = $1', x.o, x.b, x.t) into owner, body, present using p_id;
  present := coalesce(present, false);
end $$;

select bb_yedek.genislet('reports', 'reports_reason_check', 'wrong'); -- "Yanlış bilgi"
create or replace function public.bb_report(p_type text, p_id text, p_reason text, p_details text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.bb_member(); v_owner uuid; v_body text; v_id uuid;
begin
  if coalesce(p_reason, '') not in ('fake', 'scam', 'harassment', 'inappropriate', 'spam', 'wrong', 'other') then raise exception 'Lütfen bir sebep seç.'; end if;
  if (select count(*) from public.reports r where r.reporter_id = me and r.created_at > now() - interval '1 day') >= 20 then
    raise exception 'Bugün çok fazla bildirim gönderdin. Yarın tekrar dene.';
  end if;
  if p_type = 'message' then -- bir sohbet: karşı taraf ve onun son mesajları
    select case when c.participant_1 = me then c.participant_2 else c.participant_1 end into v_owner
      from public.conversations c where c.id::text = p_id and me in (c.participant_1, c.participant_2);
    select string_agg(m.content, E'\n' order by m.created_at) into v_body
      from (select x.content, x.created_at from public.messages x where x.conversation_id::text = p_id and x.sender_id = v_owner order by x.created_at desc limit 10) m;
  else
    select t.owner, t.body into v_owner, v_body from public.bb_target(p_type, p_id) t where t.present;
  end if;
  if not found or (v_owner is null and v_body is null) then raise exception 'Bu içerik artık yok.'; end if;
  if v_owner = me then raise exception 'Kendi içeriğini bildiremezsin. İstersen silebilirsin.'; end if;
  -- "type" eski listedeki altı türden biridir (eski panel onu okur), asıl tür "target_type" içinde durur
  insert into public.reports (reporter_id, type, reason, details, status, reported_user_id, target_type, target_id, target_text)
    values (me, case when p_type in ('user', 'expert', 'post', 'comment', 'message') then p_type when p_type = 'group_post' then 'post' when p_type = 'blog_comment' then 'comment' else 'listing' end, p_reason, nullif(left(trim(p_details), 1000), ''), 'pending', v_owner, p_type, p_id, left(v_body, 2000))
    returning id into v_id;
  perform public.bb_notify_admins('report', 'Yeni bildirim', 'Bir üye bir içeriği bildirdi. Lütfen incele.', 'admin.html');
  return v_id;
end $$;

-- 5. İlan süresi: 60 gün, sahibi uzatabilir --------------------------------------------
do $$ declare t text; begin
  foreach t in array array['emlak_listings', 'classified_listings', 'jobs', 'tutors', 'seeker_requests', 'swap_offers'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    if not exists (select 1 from pg_attribute where attrelid = ('public.' || t)::regclass and attname = 'expires_at' and not attisdropped) then
      execute format('alter table public.%I add column expires_at timestamptz', t);
      execute format('update public.%I set expires_at = greatest(created_at + interval ''60 days'', now() + interval ''30 days'')', t); -- eski ilanlara 30 gün
      execute format('alter table public.%I alter column expires_at set default now() + interval ''60 days''', t);
    end if;
  end loop;
end $$;

drop function if exists public.bb_renew_listing(text, uuid);
create or replace function public.bb_renew_listing(p_table text, p_id text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.bb_member(); o text; until timestamptz := now() + interval '60 days'; n int;
begin
  o := case p_table when 'emlak_listings' then 'created_by' when 'classified_listings' then 'created_by' when 'jobs' then 'author_id'
    when 'tutors' then 'user_id' when 'seeker_requests' then 'user_id' when 'swap_offers' then 'user_id' end;
  if o is null then raise exception 'Bu tür bilinmiyor: %', p_table using errcode = '22023'; end if;
  execute format('update public.%I set expires_at = $1 where id::text = $2 and %I = $3', p_table, o) using until, p_id, me;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Bu ilan bulunamadı ya da sana ait değil.'; end if;
  return until;
end $$;

-- Öğretmen arayanlar, öteki üyelerin gördüğü kadarı: ad, bütçe ve açıklama yok, cevap site içi mesajla
create or replace view public.bb_seeker_requests with (security_barrier = true) as
  select s.id, s.user_id, s.subject, s.level, s.city, s.created_at
  from public.seeker_requests s join public.profiles p on p.id = s.user_id and p.status = 'approved'
  where coalesce(s.active, true) and coalesce(s.expires_at, 'infinity') > now() and (select public.bb_is_approved());

-- Formların artık sormadığı alanlar boş kalabilir; ders listesinin gösterdiği iki alan her yerde olsun
do $$ declare r record; begin
  for r in select c.table_name as t, c.column_name as c from information_schema.columns c where c.table_schema = 'public' and c.is_nullable = 'NO'
    and (c.table_name, c.column_name) in (('seeker_requests', 'contact'), ('seeker_requests', 'parent_name'), ('swap_offers', 'contact')) loop
    execute format('alter table public.%I alter column %I drop not null', r.t, r.c);
  end loop;
end $$;
alter table public.tutors add column if not exists turkish boolean default true, add column if not exists review_count integer default 0;

-- 6. Sayfalardaki JavaScript hataları (kişisel bilgi yok, 30 gün saklanır) ----------------
create table if not exists public.client_errors (
  day date not null default current_date, page text not null, message text not null, place text not null default '', browser text not null default '',
  count integer not null default 1, last_seen timestamptz not null default now(), primary key (day, page, message, place));
alter table public.client_errors enable row level security;
revoke all on public.client_errors from public, anon, authenticated;

create or replace function public.bb_log_error(p_page text, p_message text, p_place text default '', p_browser text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(p_message, '') = '' or (select count(*) from public.client_errors e where e.day = current_date) >= 300 then return; end if;
  delete from public.client_errors e where e.day < current_date - 30;
  insert into public.client_errors as e (page, message, place, browser)
    values (left(coalesce(p_page, ''), 80), left(p_message, 300), left(coalesce(p_place, ''), 120), left(coalesce(p_browser, ''), 40))
    on conflict (day, page, message, place) do update set count = e.count + 1, last_seen = now(), browser = excluded.browser;
end $$;

-- 7. Kim neyi çağırabilir? ---------------------------------------------------------------
do $$ declare f text; begin
  foreach f in array array['bb_notify(uuid, text, text, text, text)', 'bb_notify_admins(text, text, text, text)', 'bb_types()', 'bb_target(text, text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated'; -- yalnız diğer fonksiyonlar
  end loop;
  foreach f in array array['bb_is_approved()', 'bb_member()', 'bb_admin()', 'bb_search_members(text)', 'bb_member_stats(text)', 'bb_report(text, text, text, text)', 'bb_renew_listing(text, text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated, service_role';
  end loop;
  foreach f in array array['bb_fold(text)', 'bb_own_file(text, text, text)', 'bb_log_error(text, text, text, text)'] loop
    execute 'grant execute on function public.' || f || ' to anon, authenticated, service_role';
  end loop;
  foreach f in array array['profiles_public', 'experts_public', 'expert_ratings_public', 'doctors_public', 'bb_seeker_requests'] loop
    execute 'revoke all on public.' || f || ' from public, anon, authenticated';
    execute 'grant select on public.' || f || ' to authenticated, service_role';
  end loop;
end $$;

-- Üye kendi kayıtlarını her zaman görür ve silebilir; dosyaları kendi klasörüne (<kimliği>/…) yükler ve siler
create table if not exists bb_yedek.kuralsiz (tablo text, dosya text, primary key (tablo, dosya)); -- geri alma için: satır kuralı bugün kapalı olan tablolar
create table if not exists bb_yedek.yeni_izinler (tablo text, izin text, primary key (tablo, izin)); -- ve bu dosyanın verdiği, eskiden olmayan izinler
insert into bb_yedek.kuralsiz select c.relname, '10' from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and not c.relrowsecurity
  and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.policyname = 'bb_read_own') on conflict do nothing;
do $$
declare r record; me text;
begin
  for r in select * from (values ('posts', 'author_id'), ('comments', 'author_id'), ('group_posts', 'author_id'), ('blog_comments', 'user_id'), ('classified_listings', 'created_by'), ('emlak_listings', 'created_by'),
      ('jobs', 'author_id'), ('job_seekers', 'user_id'), ('tutors', 'user_id'), ('seeker_requests', 'user_id'), ('swap_offers', 'user_id'), ('event_registrations', 'user_id'), ('webinar_registrations', 'user_id'),
      ('events', 'created_by'), ('webinars', 'created_by'), ('businesses', 'owner_id'), ('experts', 'profile_id'), ('doctors', 'created_by'), ('blog_submissions', 'user_id')) as x(t, o) loop
    if to_regclass('public.' || r.t) is null then raise notice 'tablo yok: %', r.t; continue; end if;
    execute format('alter table public.%I enable row level security', r.t);
    execute format('drop policy if exists bb_read_own on public.%I', r.t);
    -- group_posts: oradaki eski yazma kuralı aynı tabloyu okuyor; bizimkinde de alt sorgu olursa Postgres "sonsuz döngü" der
    me := case when r.t = 'group_posts' then 'auth.uid()' else '(select auth.uid())' end;
    execute format('create policy bb_read_own on public.%I for select to authenticated using (%I = %s)', r.t, r.o, me);
    if not has_any_column_privilege('authenticated', 'public.' || r.t, 'select') then -- yalnız bazı sütunlar açıksa öyle kalır
      execute format('grant select on public.%I to authenticated', r.t); insert into bb_yedek.yeni_izinler values (r.t, 'select') on conflict do nothing;
    end if;
    if r.t in ('businesses', 'experts', 'doctors', 'webinars', 'blog_submissions') then continue; end if; -- bunları yönetici kaldırır
    execute format('drop policy if exists bb_delete_own on public.%I', r.t);
    execute format('create policy bb_delete_own on public.%I for delete to authenticated using (%I = %s)', r.t, r.o, me);
    if not has_table_privilege('authenticated', 'public.' || r.t, 'delete') then
      execute format('grant delete on public.%I to authenticated', r.t); insert into bb_yedek.yeni_izinler values (r.t, 'delete') on conflict do nothing;
    end if;
  end loop;
end $$;
drop policy if exists bb_files_own_read on storage.objects;
create policy bb_files_own_read on storage.objects for select to authenticated using ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.bb_is_admin()));
drop policy if exists bb_files_own_insert on storage.objects;
create policy bb_files_own_insert on storage.objects for insert to authenticated with check ((select public.bb_is_admin()) or ((storage.foldername(name))[1] = (select auth.uid())::text
  and (bucket_id = 'verification-docs' or (bucket_id in ('avatars', 'listing-photos', 'post-images', 'business-photos') and (select public.bb_is_approved())))));
drop policy if exists bb_files_own_delete on storage.objects;
create policy bb_files_own_delete on storage.objects for delete to authenticated using ((select public.bb_is_admin()) or ((storage.foldername(name))[1] = (select auth.uid())::text and bucket_id <> 'verification-docs'));

-- Görünümler yalnız okunur
do $$ declare v text; begin
  for v in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm') loop
    execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from public, anon, authenticated', v);
  end loop;
end $$;

commit;

-- KONTROL (yalnız okur): 16 satır gelmeli
select proname as ad from pg_proc where pronamespace = 'public'::regnamespace and proname in ('bb_is_approved', 'bb_member', 'bb_admin', 'bb_fold', 'bb_notify',
  'bb_notify_admins', 'bb_search_members', 'bb_member_stats', 'bb_types', 'bb_target', 'bb_report', 'bb_renew_listing', 'bb_log_error')
union all select relname from pg_class where relnamespace = 'public'::regnamespace and relname in ('profiles_public', 'experts_public', 'bb_seeker_requests');
