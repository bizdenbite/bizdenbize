-- BizdenBize 87: geri alma. "status" için varsayılan değer 'pending' olarak kalır: eski sayfalar durumu kendileri gönderir.
begin;
drop trigger if exists bb_deleted on public.events;
drop trigger if exists bb_deleted on public.webinars;
drop trigger if exists bb_cancelled on public.events;
drop trigger if exists bb_cancelled on public.webinars;
drop trigger if exists bb_changed on public.webinars;
drop trigger if exists bb_check_webinar on public.webinar_registrations;
drop function if exists public.bb_tell_joined();
drop function if exists public.bb_check_webinar();
drop policy if exists bb_webinars_own on public.webinars;
drop policy if exists bb_read_open on public.events;
drop policy if exists bb_read_open on public.webinars;
drop policy if exists bb_links_read on public.event_meeting_links;
drop policy if exists bb_links_read on public.webinar_links;
drop policy if exists bb_links_own on public.event_meeting_links;
drop policy if exists bb_links_own on public.webinar_links;
drop function if exists public.bb_my_ids(text);
do $$ declare r record; begin
  for r in delete from bb_yedek.yeni_izinler y where y.tablo in ('event_meeting_links', 'webinar_links') returning y.tablo, y.izin loop execute format('revoke %s on public.%I from authenticated', r.izin, r.tablo); end loop;
end $$;
commit;
