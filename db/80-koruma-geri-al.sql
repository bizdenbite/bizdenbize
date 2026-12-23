-- BizdenBize 80: geri alma
--
-- NE YAPAR   80-koruma.sql ile gelen her şeyi kaldırır, eski hali geri getirir.
-- NE YAPMAZ  Hiçbir satırı silmez.
-- SIRA       Dosyalar ters sırayla geri alınır: 90, 88, 87, 85, 80, 65, 60, 55, 50, 40, 30, 25, 20, 10. Yeni sayfalar yayındayken geri alma: önce sayfaları geri al.

begin;

do $$ declare t record; begin
  for t in select tgname, tgrelid::regclass::text as tablo from pg_trigger where not tgisinternal and not (tgname = 'bb_check' and tgrelid = 'public.contact_messages'::regclass) and tgname in ('bb_guard', 'bb_guard_profile', 'bb_check_profile', 'bb_guard_expert', 'bb_event_changed', 'bb_check', 'bb_last_message', 'bb_link_added', 'bb_link_changed', 'bb_photo_changed', 'bb_check_business', 'bb_member_banned', 'bb_sync_email', 'bb_suggestion', 'bb_suggestion_online') loop
    execute format('drop trigger %I on %s', t.tgname, t.tablo);
  end loop;
end $$;
drop policy if exists bb_events_own on public.events;
drop policy if exists bb_withdraw on public.deletion_requests;
drop policy if exists bb_new_business on public.businesses;
drop function if exists public.bb_last_message();
drop function if exists public.bb_guard();
drop function if exists public.bb_guard_profile();
drop function if exists public.bb_check_profile();
drop function if exists public.bb_guard_expert();
drop function if exists public.bb_phone_confirmed(text);
drop function if exists public.bb_event_changed();
drop function if exists public.bb_link_changed();
drop function if exists public.bb_photo_changed();
drop function if exists public.bb_check_business();
drop function if exists public.bb_suggestion();
drop function if exists public.bb_member_banned();
drop function if exists public.bb_check_conversation();
drop function if exists public.bb_check_message();
drop function if exists public.bb_check_pair(uuid);
drop function if exists public.bb_check_follow();
select bb_yedek.tetik_geri('public.experts', 'experts_guard_trg'), bb_yedek.tetik_geri('public.swap_offers', 'swap_offers_guard_trg'), bb_yedek.tetik_geri('public.messages', 'trg_touch_conversation_on_message');
select bb_yedek.geri('guard_profile_privileged_columns', false), bb_yedek.geri('bb_is_admin', false);

commit;
