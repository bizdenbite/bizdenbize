-- BizdenBize 90: eski geniş izinleri kapat
--
-- NE YAPAR   Aşağıdaki tablolarda bütün eski kuralları kaldırır ve her tablo için tek, kısa bir kural yazar. Ziyaretçi (girişsiz) yalnız
--            yayınlanmış yazıları ve kaynakları okur, iletişim formunu gönderir. Dosyalar yalnız kendi klasörüne yüklenir.
--            Üye listesindeki e-posta adresleri, giriş yapılan adresle eşitlenir.
-- NE YAPMAZ  Hiçbir satırı silmez, e-posta kopyasından başka hiçbir alanı değiştirmez.
-- SIRA       EN SON: 10-88 çalıştıktan VE yeni sayfalar yayına girdikten sonra. Önce sandbox, sonra canlı. Eski sayfalar bundan sonra çalışmaz.
-- GERİ ALMA  db/90-kapat-geri-al.sql eski kuralları aynen geri yükler (ilk çalıştırmada bb_yedek içinde saklanır).

begin;

-- Eski kuralları ve izinleri sakla (yalnız ilk çalıştırmada)
create schema if not exists bb_yedek;
revoke all on schema bb_yedek from public, anon, authenticated;
create table if not exists bb_yedek.kurallar (schemaname text, tablename text, policyname text, permissive text, roles text[], cmd text, qual text, with_check text);
create table if not exists bb_yedek.izinler (table_name text, grantee text, privilege_type text);
insert into bb_yedek.kurallar select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check from pg_policies
  where schemaname in ('public', 'storage') and not exists (select 1 from bb_yedek.kurallar);
create table if not exists bb_yedek.sutun_izinleri (table_name text, column_name text, grantee text, privilege_type text); -- tablonun tamamına değil, tek tek sütunlara verilmiş izinler
insert into bb_yedek.sutun_izinleri select c.relname, a.attname, x.grantee::regrole::text, x.privilege_type
  from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attacl is not null and not a.attisdropped cross join lateral aclexplode(a.attacl) x
  where c.relnamespace = 'public'::regnamespace and x.grantee in ('anon'::regrole, 'authenticated'::regrole) and not exists (select 1 from bb_yedek.izinler);
insert into bb_yedek.kuralsiz select c.relname, '90' from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and not c.relrowsecurity and not exists (select 1 from bb_yedek.izinler) on conflict do nothing;
insert into bb_yedek.izinler select table_name, grantee, privilege_type from information_schema.role_table_grants
  where table_schema = 'public' and grantee in ('anon', 'authenticated') and not exists (select 1 from bb_yedek.izinler);

create table if not exists bb_yedek.kovalar (id text primary key, file_size_limit bigint, allowed_mime_types text[]);
insert into bb_yedek.kovalar select id, file_size_limit, allowed_mime_types from storage.buckets where not exists (select 1 from bb_yedek.kovalar);

-- {me} üyenin kendisi · {ok} onaylı üye · {adm} yönetici · null kimse (yalnız sunucu ve fonksiyonlar)
do $$
declare r record; p record; i int; e text; cmds text[] := array['select', 'insert', 'update', 'delete']; rules text[];
begin
  for r in select * from (values
    -- tablo                    okuma                                                          yazma                                             değiştirme                            silme
    ('profiles',               'id = {me} or {adm}',                                          null,                                             'id = {me} or {adm}',                 null),
    ('experts',                'profile_id = {me} or {adm}',                                  'profile_id = {me} and {ok}',                     'profile_id = {me} or {adm}',         '{adm}'),
    ('expert_reviews',         'user_id = {me} or {adm} or (coalesce(claim_status, ''approved'') = ''approved'' and expert_id in (select e.id from public.experts e where e.profile_id = {me}))',
                                                                                              null,                                             '{adm}',                              '{adm}'),
    ('notifications',          'user_id = {me}',                                              null,                                             'user_id = {me}',                     'user_id = {me}'),
    ('conversations',          '{me} in (participant_1, participant_2)',                      '{me} in (participant_1, participant_2) and {ok}', null,                                null),
    ('messages',               'conversation_id in (select c.id from public.conversations c where {me} in (c.participant_1, c.participant_2))',
                               'sender_id = {me} and {ok} and conversation_id in (select c.id from public.conversations c where {me} in (c.participant_1, c.participant_2))',
                               'sender_id <> {me} and conversation_id in (select c.id from public.conversations c where {me} in (c.participant_1, c.participant_2))',                    null),
    ('blocked_users',          'blocker_id = {me}',                                           'blocker_id = {me}',                              null,                                 'blocker_id = {me}'),
    ('follows',                '{me} in (follower_id, following_id)',                         'follower_id = {me} and following_id <> {me} and {ok}', null,                           'follower_id = {me}'),
    ('posts',                  '{ok} or {adm}',                                               'author_id = {me} and {ok}',                      '(author_id = {me} and {ok}) or {adm}', 'author_id = {me} or {adm}'),
    ('comments',               '{ok} or {adm}',                                               'author_id = {me} and {ok}',                      'author_id = {me} and {ok}',          'author_id = {me} or {adm}'),
    ('post_likes',             'user_id = {me}',                                              'user_id = {me} and {ok}',                        null,                                 'user_id = {me}'),
    ('post_bookmarks',         'user_id = {me}',                                              'user_id = {me} and {ok}',                        null,                                 'user_id = {me}'),
    ('reports',                '{adm}',                                                       null,                                             '{adm}',                              '{adm}'),
    ('moderation_actions',     '{adm}',                                                       '{adm}',                                          null,                                 null),
    ('businesses',             'owner_id = {me} or created_by = {me} or {adm} or ({ok} and coalesce(status, ''approved'') = ''approved'')', 'created_by = {me} and (owner_id is null or owner_id = {me}) and {ok}', '(owner_id = {me} and {ok}) or {adm}', '{adm}'),
    ('business_reviews',       '{ok} or {adm}',                                               'author_id = {me} and {ok} and not exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = {me})',
                                                                                                                                                'author_id = {me} and {ok}',          'author_id = {me} or {adm}'),
    ('classified_listings',    'created_by = {me} or {adm} or ({ok} and active and coalesce(expires_at, ''infinity'') > now())', 'created_by = {me} and {ok}', '(created_by = {me} and {ok}) or {adm}', 'created_by = {me} or {adm}'),
    ('emlak_listings',         'created_by = {me} or {adm} or ({ok} and active and coalesce(expires_at, ''infinity'') > now())', 'created_by = {me} and {ok}', '(created_by = {me} and {ok}) or {adm}', 'created_by = {me} or {adm}'),
    ('jobs',                   'author_id = {me} or {adm} or ({ok} and status = ''approved'' and coalesce(expires_at, ''infinity'') > now())', 'author_id = {me} and {ok}', '(author_id = {me} and {ok}) or {adm}', 'author_id = {me} or {adm}'),
    ('job_seekers',            'user_id = {me} or {adm}',                                     null,                                             '{adm}',                              'user_id = {me} or {adm}'),
    ('tutors',                 'user_id = {me} or {adm} or ({ok} and active and status = ''approved'' and coalesce(expires_at, ''infinity'') > now())', 'user_id = {me} and {ok}', '(user_id = {me} and {ok}) or {adm}', 'user_id = {me} or {adm}'),
    -- seeker_requests: öteki üyeler yalnız bb_seeker_requests görünümünü okur
    ('seeker_requests',        'user_id = {me} or {adm}',                                     'user_id = {me} and {ok}', '(user_id = {me} and {ok}) or {adm}', 'user_id = {me} or {adm}'),
    ('swap_offers',            'user_id = {me} or {adm} or ({ok} and active and status = ''approved'' and coalesce(expires_at, ''infinity'') > now())', 'user_id = {me} and {ok}', '(user_id = {me} and {ok}) or {adm}', 'user_id = {me} or {adm}'),
    ('swap_bookings',          '{me} in (host_user_id, guest_user_id) or {adm}',              null,                                             null,                                 null),
    ('swap_points_ledger',     'user_id = {me} or {adm}',                                     null,                                             null,                                 null),
    ('swap_reviews',           '{ok} or {adm}',                                               'reviewer_id = {me} and {ok} and exists (select 1 from public.swap_bookings b where b.id = booking_id and b.status = ''completed'' and ((b.host_user_id = {me} and b.guest_user_id = reviewee_id) or (b.guest_user_id = {me} and b.host_user_id = reviewee_id)))',
                                                                                                                                                null,                                 '{adm}'),
    -- doctors: öteki üyeler yalnız doctors_public görünümünü okur (öneren ve adres orada yok)
    ('doctors',                'created_by = {me} or {adm}',                                  'created_by = {me} and {ok}',                     '{adm}',                              '{adm}'),
    ('events',                 'created_by = {me} or {adm} or ({ok} and (status = ''approved'' or (status = ''pending'' and id in (select g.event_id from public.event_registrations g where g.user_id = {me}))))', 'created_by = {me} and {ok}',                  '(created_by = {me} and {ok}) or {adm}', 'created_by = {me} or {adm}'),
    ('event_registrations',    'user_id = {me} or {adm}',                                     null,                                             null,                                 'user_id = {me} or {adm}'),
    ('event_meeting_links',    '{adm} or ({ok} and (event_id in (select v.id from public.events v where v.created_by = {me}) or event_id in (select g.event_id from public.event_registrations g where g.user_id = {me} and coalesce(g.status, ''registered'') = ''registered'')))',
                               '{adm} or ({ok} and event_id in (select v.id from public.events v where v.created_by = {me}))', '{adm} or ({ok} and event_id in (select v.id from public.events v where v.created_by = {me}))', '{adm} or ({ok} and event_id in (select v.id from public.events v where v.created_by = {me}))'),
    ('webinars',               'created_by = {me} or {adm} or ({ok} and (status = ''approved'' or (status = ''pending'' and id in (select g.webinar_id from public.webinar_registrations g where g.user_id = {me}))))', 'created_by = {me} and {ok}',                  '(created_by = {me} and {ok}) or {adm}', 'created_by = {me} or {adm}'),
    ('webinar_registrations',  'user_id = {me} or {adm}',                                     null,                                             null,                                 'user_id = {me} or {adm}'),
    ('webinar_links',          '{adm} or ({ok} and (webinar_id in (select v.id from public.webinars v where v.created_by = {me}) or webinar_id in (select g.webinar_id from public.webinar_registrations g where g.user_id = {me})))',
                               '{adm} or ({ok} and webinar_id in (select v.id from public.webinars v where v.created_by = {me}))', '{adm} or ({ok} and webinar_id in (select v.id from public.webinars v where v.created_by = {me}))', '{adm} or ({ok} and webinar_id in (select v.id from public.webinars v where v.created_by = {me}))'),
    ('contact_messages',       '{adm}',                                                       'length(message) between 1 and 5000 and length(coalesce(name, '''')) <= 200 and length(coalesce(email, '''')) <= 200 and length(coalesce(subject, '''')) <= 300', '{adm}', '{adm}'),
    ('suggestions',            'submitted_by::text = {me}::text or {adm}',                    'submitted_by::text = {me}::text and {ok} and (url is null or url ~* ''^https://'')', '{adm}',                              '{adm}'),
    ('deletion_requests',      'user_id = {me} or {adm}',                                     'user_id = {me}',                                 '{adm}',                              '{adm} or (user_id = {me} and coalesce(status, ''pending'') = ''pending'')'),
    ('abibot_sessions',        'user_id = {me}',                                              null,                                             null,                                 'user_id = {me}'),
    ('credit_transactions',    'user_id = {me} or {adm}',                                     null,                                             null,                                 null),
    ('subscriptions',          'user_id = {me} or {adm}',                                     null,                                             null,                                 null),
    ('invite_codes',           'owner_id = {me} or {adm}',                                    null,                                             null,                                 null),
    ('waitlist',               '{adm}',                                                       null,                                             null,                                 '{adm}'),
    ('event_rsvps',            'user_id = {me}',                                              null,                                             null,                                 'user_id = {me}'),
    ('listings',               '{adm}',                                                       null,                                             null,                                 '{adm}'),
    ('listing_saves',          'user_id = {me}',                                              null,                                             null,                                 'user_id = {me}')
  ) as x(t, s, i, u, d) loop
    if to_regclass('public.' || r.t) is null then raise notice 'tablo yok: %', r.t; continue; end if;
    execute format('alter table public.%I enable row level security', r.t);
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = r.t loop execute format('drop policy %I on public.%I', p.policyname, r.t); end loop;
    execute format('revoke all on public.%I from anon, authenticated', r.t);
    rules := array[r.s, r.i, r.u, r.d];
    for i in 1..4 loop
      if rules[i] is null then continue; end if;
      e := replace(replace(replace(rules[i], '{me}', '(select auth.uid())'), '{ok}', '(select public.bb_is_approved())'), '{adm}', '(select public.bb_is_admin())');
      execute format('grant %s on public.%I to authenticated', cmds[i], r.t);
      execute format('create policy %I on public.%I for %s to authenticated %s', 'bb_' || cmds[i], r.t, cmds[i],
        case cmds[i] when 'insert' then format('with check (%s)', e) when 'update' then format('using (%s) with check (%s)', e, e) else format('using (%s)', e) end);
    end loop;
  end loop;
end $$;

-- Ziyaretçi: yalnız yayınlanmış yazılar ve kaynaklar, bir de iletişim formu
do $$ declare t text; begin
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p', 'f') and c.relname not in ('blog_posts', 'resources') loop
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;
revoke insert, update, delete, truncate, references, trigger on public.blog_posts, public.resources from anon;
grant insert on public.contact_messages to anon;
create policy bb_insert_visitor on public.contact_messages for insert to anon
  with check (length(message) between 1 and 5000 and length(coalesce(name, '')) <= 200 and length(coalesce(email, '')) <= 200 and length(coalesce(subject, '')) <= 300);
revoke truncate, references, trigger on all tables in schema public from authenticated;
-- Görünümler yalnız okunur
do $$ declare v text; begin
  for v in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm') loop
    execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from public, anon, authenticated', v);
  end loop;
  -- Yalnız eski sayfaların okuduğu görünümler; yenileri profiles_public, experts_public ve events tablosunu kullanıyor
  foreach v in array array['events_public', 'expert_cards_public', 'expert_rating_summary'] loop
    if to_regclass('public.' || v) is not null then execute format('revoke all on public.%I from public, anon, authenticated', v); end if;
  end loop;
end $$;

-- Dosyalar: herkes yalnız <kendi kimliği>/… içine yazar. Yazı görselleri, podcast ve grup resimleri yalnız yönetici.
do $$ declare p record; begin
  for p in select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' loop execute format('drop policy %I on storage.objects', p.policyname); end loop;
end $$;
update storage.buckets set file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif'] where id in ('avatars', 'listing-photos', 'post-images', 'business-photos', 'group-images', 'blog-images');
update storage.buckets set public = false, file_size_limit = 10485760, allowed_mime_types = array['image/jpeg', 'image/png', 'application/pdf'] where id = 'verification-docs';
create policy bb_files_own_read on storage.objects for select to authenticated using ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.bb_is_admin()));
create policy bb_files_own_insert on storage.objects for insert to authenticated with check ((select public.bb_is_admin()) or ((storage.foldername(name))[1] = (select auth.uid())::text
  and (bucket_id = 'verification-docs' or (bucket_id in ('avatars', 'listing-photos', 'post-images', 'business-photos') and (select public.bb_is_approved())))));
create policy bb_files_own_update on storage.objects for update to authenticated using ((select public.bb_is_admin())) with check ((select public.bb_is_admin()));
create policy bb_files_own_delete on storage.objects for delete to authenticated using ((select public.bb_is_admin()) or ((storage.foldername(name))[1] = (select auth.uid())::text and bucket_id <> 'verification-docs'));

-- Canlı güncelleme: yeni mesaj ve bildirim, sayfa yenilenmeden görünsün. Realtime de yukarıdaki okuma kurallarına uyar: herkese yalnız kendi satırları gider.
create table if not exists bb_yedek.canli (tablo text primary key); -- yalnız bizim eklediklerimiz, geri alma için
do $$ declare t text; begin
  if not exists (select 1 from pg_publication p where p.pubname = 'supabase_realtime' and not p.puballtables) then return; end if;
  foreach t in array array['messages', 'notifications'] loop
    if not exists (select 1 from pg_publication_tables p where p.pubname = 'supabase_realtime' and p.schemaname = 'public' and p.tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
      insert into bb_yedek.canli values (t) on conflict do nothing;
    end if;
  end loop;
end $$;

-- Üye listesindeki e-posta adresi, giriş yapılan adresin kopyasıdır: yönetici üyeyi adresiyle bulur. Yukarıdaki kuraldan sonra doldurulur, böylece yalnız üyenin kendisi ve yönetici okur.
-- Kopyada bir sorun olursa kayıt ve adres değişikliği yine çalışır.
select bb_yedek.sakla('sync_user_email', false);
create or replace function public.sync_user_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    update public.profiles set email = new.email where id = new.id;
  exception when others then raise warning 'sync_user_email: %', sqlerrm;
  end;
  return null;
end $$;
revoke all on function public.sync_user_email() from public, anon, authenticated;
select bb_yedek.tetik_sakla('auth.users', 'on_auth_user_email_updated');
create trigger on_auth_user_email_updated after insert or update of email on auth.users for each row execute function public.sync_user_email();
do $$ declare r record; begin
  for r in select p.id, u.email from public.profiles p join auth.users u on u.id = p.id where u.email is not null and p.email is distinct from u.email loop
    begin update public.profiles set email = r.email where id = r.id;
    exception when unique_violation then raise notice 'Atlandı, bu adres başka bir üyenin profilinde yazıyor: %', r.id; end;
  end loop;
end $$;

commit;

-- KONTROL (yalnız okur): ilk sütun boş kalmalı (kuralı kapalı tablo yok), ikincisi yalnız blog_posts, contact_messages ve resources olmalı, üçüncüsü 0
select (select string_agg(c.relname, ', ') from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and not c.relrowsecurity) as korumasiz_tablolar,
  (select string_agg(distinct g.table_name, ', ' order by g.table_name) from information_schema.role_table_grants g where g.table_schema = 'public' and g.grantee = 'anon') as ziyaretciye_acik,
  (select count(*) from public.profiles p join auth.users u on u.id = p.id where u.email is not null and p.email is distinct from u.email) as farkli_adres;
