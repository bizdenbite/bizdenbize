-- BizdenBize 10: geri alma
--
-- NE YAPAR   10-temel.sql ile gelen her şeyi kaldırır, eski hali geri getirir.
-- NE YAPMAZ  Hiçbir satırı silmez. Görünümlerin yalnız okunması ve uzun davet kodu bilerek kalır. Yeni sütunlar, client_errors tablosu ve bb_yedek kalır: veri taşırlar, eski sayfaları bozmazlar.
-- SIRA       Dosyalar ters sırayla geri alınır: 90, 88, 87, 85, 80, 65, 60, 55, 50, 40, 30, 25, 20, 10. Yeni sayfalar yayındayken geri alma: önce sayfaları geri al.

begin;

do $$ declare p record; begin
  for p in select tablename, policyname from pg_policies where schemaname = 'public' and policyname in ('bb_read_own', 'bb_delete_own') loop execute format('drop policy %I on public.%I', p.policyname, p.tablename); end loop;
end $$;
drop policy if exists bb_files_own_read on storage.objects;
drop policy if exists bb_files_own_insert on storage.objects;
drop policy if exists bb_files_own_delete on storage.objects;
drop view if exists public.bb_seeker_requests, public.doctors_public, public.expert_ratings_public, public.experts_public, public.profiles_public;
drop function if exists public.bb_own_file(text, text, text);
drop function if exists public.bb_log_error(text, text, text, text);
drop function if exists public.bb_renew_listing(text, text);
alter table public.doctors alter column created_by drop default;
alter table public.businesses alter column created_by drop default;
drop function if exists public.bb_report(text, text, text, text);
select bb_yedek.daralt('reports', 'reports_reason_check');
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
do $$ declare f text; begin
  for f in select y.imza from bb_yedek.yollar y where to_regprocedure(y.imza) is not null loop execute format('alter function %s reset search_path', f); end loop;
  delete from bb_yedek.yollar;
end $$;

do $$ declare r record; begin -- eskiden kapalı olan satır kuralı ve eskiden olmayan izinler
  for r in select k.tablo from bb_yedek.kuralsiz k where k.dosya = '10' and to_regclass('public.' || quote_ident(k.tablo)) is not null loop execute format('alter table public.%I disable row level security', r.tablo); end loop;
  for r in select y.tablo, y.izin from bb_yedek.yeni_izinler y where to_regclass('public.' || quote_ident(y.tablo)) is not null loop execute format('revoke %s on public.%I from authenticated', r.izin, r.tablo); end loop;
  delete from bb_yedek.kuralsiz k where k.dosya = '10'; delete from bb_yedek.yeni_izinler;
end $$;

commit;
