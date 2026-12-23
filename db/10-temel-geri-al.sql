-- BizdenBize 10: geri alma
--
-- NE YAPAR   10-temel.sql ile gelen her şeyi kaldırır, eski hali geri getirir.
-- NE YAPMAZ  Hiçbir satırı silmez. Yeni sütunlar, client_errors tablosu ve bb_yedek kalır: veri taşırlar, eski sayfaları bozmazlar.
-- SIRA       Dosyalar ters sırayla geri alınır: 90, 80, 65, 60, 50, 40, 30, 25, 20, 10. Yeni sayfalar yayındayken geri alma: önce sayfaları geri al.

begin;

do $$ declare p record; begin
  for p in select tablename, policyname from pg_policies where schemaname = 'public' and policyname in ('bb_read_own', 'bb_delete_own') loop execute format('drop policy %I on public.%I', p.policyname, p.tablename); end loop;
end $$;
drop policy if exists bb_files_own_read on storage.objects;
drop policy if exists bb_files_own_insert on storage.objects;
drop policy if exists bb_files_own_delete on storage.objects;
drop view if exists public.bb_seeker_requests, public.expert_ratings_public, public.experts_public, public.profiles_public;
drop function if exists public.bb_log_error(text, text, text, text);
drop function if exists public.bb_renew_listing(text, uuid);
drop function if exists public.bb_report(text, text, text, text);
drop function if exists public.bb_target(text, text);
drop function if exists public.bb_types();
drop function if exists public.bb_member_stats(text);
drop function if exists public.bb_search_members(text);
drop function if exists public.bb_notify_admins(text, text, text, text);
drop function if exists public.bb_notify(uuid, text, text, text, text);
drop function if exists public.bb_fold(text);
drop function if exists public.bb_admin();
drop function if exists public.bb_member();
select bb_yedek.geri('bb_is_approved', false);

commit;
