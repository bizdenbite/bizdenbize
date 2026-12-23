-- BizdenBize 50: yönetici paneli
--
-- NE YAPAR   Panelin sayıları, bildirimler, belgeler, sahiplik talepleri, içerik kaldırma, duyuru ve hata listesi.
--            Her fonksiyon önce yönetici olup olmadığına bakar. Kaldırılan içerik sebebiyle kayda geçer, yazana haber gider.
-- NE YAPMAZ  Çalışınca hiçbir satırı silmez, hiçbir izni kapatmaz.
-- SIRA       10-temel.sql'den sonra. Önce sandbox, sonra canlı. Birden çok kez çalıştırılabilir.
-- DİKKAT     claim_business canlıda var: eski hali bb_yedek içinde saklanır.
-- GERİ ALMA  db/50-yonetim-geri-al.sql

begin;

select bb_yedek.sakla('claim_business');

alter table public.moderation_actions
  add column if not exists target_type text,
  add column if not exists target_id text,
  add column if not exists target_text text;
alter table public.contact_messages
  add column if not exists status text not null default 'new'; -- 'new' veya 'answered'
alter table public.businesses
  add column if not exists claim_status text,
  add column if not exists claim_user uuid references public.profiles (id) on delete set null,
  add column if not exists claimed_at timestamptz;

-- Bir tablo yoksa 0 sayılır
create or replace function public.bb_count(p_table text, p_where text) returns integer
language plpgsql stable security definer set search_path = '' as $$
declare n int;
begin
  if to_regclass('public.' || p_table) is null then return 0; end if;
  execute format('select count(*) from public.%I where %s', p_table, p_where) into n;
  return n;
end $$;

create or replace function public.bb_admin_counts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.bb_admin();
  return (select jsonb_object_agg(x.name, public.bb_count(x.t, x.w)) from (values
    ('members', 'profiles', 'status = ''approved'''), ('new_members_7d', 'profiles', 'created_at > now() - interval ''7 days'''),
    ('posts', 'posts', 'true'), ('messages_7d', 'messages', 'created_at > now() - interval ''7 days'''),
    ('open_reports', 'reports', 'coalesce(status, ''pending'') in (''pending'', ''open'')'), ('open_contact', 'contact_messages', 'coalesce(status, ''new'') = ''new'''),
    ('open_deletions', 'deletion_requests', 'coalesce(status, ''pending'') = ''pending'''), ('open_documents', 'verification_documents', 'status = ''submitted'''),
    ('open_suggestions', 'suggestions', 'coalesce(status, ''new'') in (''new'', ''pending'')'), ('open_submissions', 'blog_submissions', 'status = ''new'''),
    ('pending_experts', 'experts', 'status = ''pending'''), ('pending_businesses', 'businesses', 'status = ''pending'''), ('pending_claims', 'businesses', 'claim_status = ''pending'''),
    ('pending_events', 'events', 'status = ''pending'''), ('pending_webinars', 'webinars', 'status = ''pending'''), ('pending_jobs', 'jobs', 'status = ''pending'''),
    ('pending_tutors', 'tutors', 'status = ''pending'''), ('pending_doctors', 'doctors', 'not coalesce(active, false)'), ('pending_swaps', 'swap_offers', 'status = ''pending'''),
    ('pending_listings', 'classified_listings', 'status = ''pending'''), ('open_questions', 'expert_reviews', 'status in (''pending'', ''assigned'', ''in_review'')'),
    ('errors_7d', 'client_errors', 'day > current_date - 7')) as x(name, t, w));
end $$;

create or replace function public.bb_admin_reports(p_status text default 'open')
returns table (id uuid, created_at timestamptz, status text, reason text, details text, target_type text, target_id text, target_user uuid, target_name text, target_text text, reporter_id uuid, reporter_name text, target_post text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.bb_admin();
  return query select r.id, r.created_at, coalesce(r.status, 'pending'), r.reason, r.details, coalesce(r.target_type, r.type),
      coalesce(r.target_id, r.reported_comment_id::text, r.reported_post_id::text, r.reported_listing_id::text, r.reported_conversation_id::text, r.reported_user_id::text),
      r.reported_user_id, trim(concat_ws(' ', t.first_name, t.last_name)), r.target_text, r.reporter_id, trim(concat_ws(' ', p.first_name, p.last_name)),
      (select c.post_id::text from public.comments c where c.id::text = coalesce(r.target_id, r.reported_comment_id::text) and coalesce(r.target_type, r.type) = 'comment') -- yorumun durduğu paylaşım
    from public.reports r left join public.profiles t on t.id = r.reported_user_id left join public.profiles p on p.id = r.reporter_id
    where p_status = 'all' or (coalesce(r.status, 'pending') in ('pending', 'open')) = (p_status = 'open') order by r.created_at desc limit 300;
end $$;

-- Siler, sebebi kaydeder, yazana haber verir. Cevap: silinen içeriğin resimleri (sayfa onları dosya deposundan siler)
create or replace function public.bb_admin_remove_content(p_type text, p_id text, p_reason text) returns text[]
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.bb_admin(); x record; v record; pics text[];
begin
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Lütfen kaldırma sebebini yaz. Yazan üye bu sebebi görür.'; end if;
  select * into x from public.bb_types() y where y.k = p_type and y.k not in ('user', 'expert');
  if x.t is null then raise exception 'Bu tür buradan kaldırılamaz: %', p_type using errcode = '22023'; end if;
  select * into v from public.bb_target(p_type, p_id);
  if not v.present then raise exception 'Bu içerik zaten yok.'; end if;
  if x.img is not null then execute format('select array_remove(%s, null) from public.%I where id::text = $1', x.img, x.t) into pics using p_id; end if;
  execute format('delete from public.%I where id::text = $1', x.t) using p_id;
  insert into public.moderation_actions (user_id, action, reason_code, reason_text, legal_basis, created_by, target_type, target_id, target_text)
    values (v.owner, 'remove_content', 'rules_violation', left(trim(p_reason), 500), 'terms', me, p_type, p_id, left(v.body, 2000));
  update public.reports r set status = 'resolved', reviewed_at = now() where r.target_type = p_type and r.target_id = p_id and coalesce(r.status, 'pending') in ('pending', 'open');
  perform public.bb_notify(v.owner, 'moderation', 'Bir içeriğin kaldırıldı', 'Sebep: ' || left(trim(p_reason), 500) || E'\nKatılmıyorsan iletişim sayfasından bize yazabilirsin.', 'iletisim.html');
  return coalesce(pics, '{}');
end $$;

create or replace function public.bb_admin_documents(p_status text default 'submitted')
returns table (id uuid, user_id uuid, first_name text, last_name text, email text, account_role text, doc_type text, original_name text, storage_path text, status text, created_at timestamptz, verification_deadline timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.bb_admin();
  return query select d.id, d.profile_id, p.first_name, p.last_name, u.email::text, p.account_role, d.doc_type, d.original_name, d.storage_path, d.status, d.submitted_at, p.verification_deadline
    from public.verification_documents d join public.profiles p on p.id = d.profile_id left join auth.users u on u.id = d.profile_id
    where p_status = 'all' or d.status = p_status order by d.submitted_at limit 300;
end $$;

create or replace function public.bb_admin_decide_document(p_id uuid, p_accept boolean, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.bb_admin(); d public.verification_documents;
begin
  if not p_accept and length(trim(coalesce(p_note, ''))) < 3 then raise exception 'Lütfen neden kabul edilmediğini yaz. Üye bu notu görür.'; end if;
  update public.verification_documents set status = case when p_accept then 'accepted' else 'rejected' end, reviewed_at = now(), reviewed_by = me, review_note = nullif(trim(p_note), '')
    where id = p_id and status = 'submitted' returning * into d;
  if not found then raise exception 'Bu belge zaten incelendi. Sayfayı yenile.'; end if;
  if p_accept then
    update public.profiles set verification_status = 'verified', is_verified = true where id = d.profile_id;
    update public.experts set is_verified = true where profile_id = d.profile_id;
    update public.businesses set is_verified = true where owner_id = d.profile_id;
    perform public.bb_notify(d.profile_id, 'verification', 'Belgen onaylandı', 'Artık "Doğrulandı" rozetin var.', 'profile.html');
  else -- yeni belge için yedi gün daha
    update public.profiles set verification_deadline = greatest(verification_deadline, now() + interval '7 days') where id = d.profile_id and verification_status = 'pending_verification';
    perform public.bb_notify(d.profile_id, 'verification', 'Belgen kabul edilmedi', 'Sebep: ' || trim(p_note) || E'\nYeni bir belge yükleyebilirsin.', 'nachweis.html');
  end if;
end $$;

create or replace function public.claim_business(p_business_id uuid) returns text -- 'ok' veya 'already_claimed'
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.bb_member(); b public.businesses;
begin
  select x.* into b from public.businesses x where x.id = p_business_id and coalesce(x.status, 'approved') = 'approved' for update;
  if not found then raise exception 'Bu işletme bulunamadı.'; end if;
  if b.owner_id is not null or b.claim_status = 'pending' then return 'already_claimed'; end if;
  if (select count(*) from public.businesses x where x.claim_user = me and x.claim_status = 'pending') >= 3 then raise exception 'İncelenmeyi bekleyen üç talebin var. Önce onların sonucunu bekle.'; end if;
  update public.businesses set claim_status = 'pending', claim_user = me, claimed_at = now() where id = p_business_id;
  perform public.bb_notify_admins('business_claim', 'Yeni sahiplik talebi', b.name, 'admin.html');
  return 'ok';
end $$;

create or replace function public.bb_admin_decide_claim(p_business uuid, p_accept boolean, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.businesses;
begin
  perform public.bb_admin();
  select x.* into b from public.businesses x where x.id = p_business and x.claim_status = 'pending' for update;
  if not found then raise exception 'Bu işletme için bekleyen bir talep yok. Sayfayı yenile.'; end if;
  if p_accept then
    if b.claim_user is null then raise exception 'Talep eden üye bulunamadı. Hesabını silmiş olabilir; talebi reddet.'; end if;
    update public.businesses set owner_id = b.claim_user, claim_status = 'verified', is_verified = true, claim_user = null where id = p_business;
    perform public.bb_notify(b.claim_user, 'business_claim', 'Sahiplik talebin onaylandı', b.name || ' artık senin. Bilgilerini düzenleyebilirsin.', 'business-detail.html?id=' || p_business);
  else
    update public.businesses set claim_status = null, claim_user = null, claimed_at = null where id = p_business;
    perform public.bb_notify(b.claim_user, 'business_claim', 'Sahiplik talebin onaylanmadı', b.name || coalesce(': ' || nullif(trim(p_note), ''), ''), 'business-detail.html?id=' || p_business);
  end if;
end $$;

create or replace function public.bb_admin_notify(p_title text, p_body text, p_link text default null, p_user uuid default null, p_city text default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  perform public.bb_admin();
  if length(trim(coalesce(p_title, ''))) < 3 then raise exception 'Lütfen bir başlık yaz.'; end if;
  if p_link is not null and p_link !~ '^/?(gorus/)?[A-Za-z0-9_-]+(\.html)?([?#][^\s"''<>]*)?$' and p_link !~ '^https://(www\.)?bizdenbize\.com(/[^\s"''<>]*)?$' then raise exception 'Bağlantı bu siteden bir sayfa olmalı, örneğin blog.html.'; end if;
  insert into public.notifications (user_id, type, title, body, link)
    select p.id, 'announcement', left(trim(p_title), 200), left(p_body, 1000), p_link from public.profiles p
    where p.status = 'approved' and (p_user is null or p.id = p_user) and (p_city is null or public.bb_fold(p.city) = public.bb_fold(p_city));
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Bu seçime uyan üye yok. Bildirim gönderilmedi.'; end if;
  return n;
end $$;

-- Hesap silme: admin_delete_user'dan ÖNCE çağrılır. Dosyaları sayfa siler (veritabanı dosyanın kendisini silemez).
create or replace function public.bb_admin_user_files(p_user uuid) returns table (bucket text, path text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.bb_admin();
  return query select o.bucket_id::text, o.name::text from storage.objects o
    where p_user is not null and (o.name like '%' || p_user || '%' or to_jsonb(o) ->> 'owner_id' = p_user::text or to_jsonb(o) ->> 'owner' = p_user::text) and o.bucket_id not in ('podcasts', 'blog-images', 'group-images');
end $$;

-- Hesaba bağlı olmayan kayıtları siler: gönderilen okur yazıları ve iletişim mesajları (yayınlanmış yazı kalır)
create or replace function public.bb_admin_forget_user(p_user uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare mail text; n int; m int;
begin
  perform public.bb_admin();
  select lower(u.email) into mail from auth.users u where u.id = p_user;
  delete from public.blog_submissions b where b.user_id = p_user or lower(b.author_email) = mail; get diagnostics n = row_count;
  delete from public.contact_messages c where lower(c.email) = mail; get diagnostics m = row_count;
  update public.suggestions s set submitted_by = null where s.submitted_by::text = p_user::text; -- öneri kalır, kimden geldiği kalmaz
  return n + m;
end $$;

create or replace function public.bb_admin_errors(p_days integer default 7) returns table (page text, message text, place text, browser text, count bigint, last_seen timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.bb_admin();
  return query select e.page, e.message, e.place, max(e.browser), sum(e.count), max(e.last_seen) from public.client_errors e
    where e.day > current_date - p_days group by e.page, e.message, e.place order by sum(e.count) desc limit 200;
end $$;

-- Hesap silinince üye hakkındaki kararlar, şikayetler ve silme talebi de gider (legal.html böyle söylüyor). Başkası hakkında yazdığı şikayet kalır, kimden geldiği kalmaz.
alter table public.reports alter column reporter_id drop not null;
create or replace function public.bb_account_gone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.moderation_actions m where m.user_id = old.id;
  delete from public.deletion_requests d where d.user_id = old.id;
  delete from public.reports r where r.reported_user_id = old.id;
  update public.reports r set reporter_id = null where r.reporter_id = old.id;
  return null;
end $$;
drop trigger if exists bb_account_gone on public.profiles;
create trigger bb_account_gone after delete on public.profiles for each row execute function public.bb_account_gone();

do $$ declare f text; begin
  revoke all on function public.bb_count(text, text), public.bb_account_gone() from public, anon, authenticated;
  foreach f in array array['bb_admin_counts()', 'bb_admin_reports(text)', 'bb_admin_remove_content(text, text, text)', 'bb_admin_documents(text)', 'bb_admin_decide_document(uuid, boolean, text)',
    'claim_business(uuid)', 'bb_admin_decide_claim(uuid, boolean, text)', 'bb_admin_notify(text, text, text, uuid, text)', 'bb_admin_errors(integer)', 'bb_admin_user_files(uuid)', 'bb_admin_forget_user(uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated, service_role';
  end loop;
end $$;

commit;

-- KONTROL (yalnız okur): 12 satır gelmeli
select proname from pg_proc where pronamespace = 'public'::regnamespace and (proname like 'bb\_admin\_%' or proname in ('bb_count', 'claim_business'));
