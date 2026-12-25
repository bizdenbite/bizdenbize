-- BizdenBize 50: geri alma
--
-- NE YAPAR   50-yonetim.sql ile gelen her şeyi kaldırır, eski hali geri getirir.
-- NE YAPMAZ  Hiçbir satırı silmez. Yeni sütunlar kalır.
-- SIRA       Dosyalar ters sırayla geri alınır: 90, 88, 87, 85, 80, 65, 60, 55, 50, 40, 30, 25, 20, 10. Yeni sayfalar yayındayken geri alma: önce sayfaları geri al.

begin;

select bb_yedek.geri('claim_business');
drop trigger if exists bb_account_gone on public.profiles;
drop function if exists public.bb_account_gone();
drop function if exists public.bb_admin_try_delete(uuid);
drop function if exists public.bb_admin_errors(integer);
drop function if exists public.bb_admin_forget_user(uuid);
drop function if exists public.bb_admin_user_files(uuid);
drop function if exists public.bb_admin_notify(text, text, text, uuid, text);
drop function if exists public.bb_admin_decide_claim(uuid, boolean, text);
drop function if exists public.bb_admin_decide_document(uuid, boolean, text);
drop function if exists public.bb_admin_documents(text);
drop function if exists public.bb_admin_remove_content(text, text, text);
drop function if exists public.bb_admin_reports(text);
drop function if exists public.bb_admin_counts();
drop function if exists public.bb_count(text, text);
drop view if exists public.my_moderation_actions;
do $$ declare m text := (select y.metin from bb_yedek.gorunumler y where y.ad = 'my_moderation_actions'); begin
  delete from bb_yedek.gorunumler y where y.ad = 'my_moderation_actions';
  if coalesce(m, '') = '' then return; end if; -- önceden böyle bir görünüm yoktu
  execute m;
end $$;
select bb_yedek.daralt('jobs', 'jobs_status_check'), bb_yedek.daralt('businesses', 'businesses_status_check'), bb_yedek.daralt('webinars', 'webinars_status_check');

commit;
