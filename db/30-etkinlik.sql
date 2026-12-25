-- BizdenBize 30: etkinlik kaydı
--
-- NE YAPAR   Kontenjan sunucuda sayılır, üye kaydını iptal edebilir, organizatör katılımcıları görür.
-- NE YAPMAZ  Hiçbir satırı silmez, hiçbir izni kapatmaz.
-- SIRA       10-temel.sql'den sonra. Önce sandbox, sonra canlı. Birden çok kez çalıştırılabilir.
-- GERİ ALMA  db/30-etkinlik-geri-al.sql

begin;

create or replace view public.event_reg_counts with (security_barrier = true) as
  select r.event_id, count(*)::int as registered from public.event_registrations r
  where coalesce(r.status, 'registered') = 'registered' and (select public.bb_is_approved()) group by r.event_id;

-- 'registered' (kayıt tamam ya da zaten vardı) veya 'full' (yer kalmadı)
create or replace function public.bb_register_event(p_event text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.bb_member(); e public.events; n int;
begin
  select x.* into e from public.events x where x.id::text = p_event and x.status = 'approved' for update; -- son yere aynı anda iki kişi kaydolamaz
  if not found then raise exception 'Bu etkinlik artık yayında değil.'; end if;
  if e.event_date < current_date then raise exception 'Bu etkinlik geçti.'; end if;
  if coalesce(e.event_type, 'external') <> 'hosted_free' then raise exception 'Bu etkinliğin kaydı organizatörün kendi sayfasında.'; end if;
  if exists (select 1 from public.event_registrations r where r.event_id = e.id and r.user_id = me) then return 'registered'; end if;
  select count(*) into n from public.event_registrations r where r.event_id = e.id;
  if e.capacity is not null and n >= e.capacity then return 'full'; end if;
  insert into public.event_registrations (event_id, user_id, status, payment_status) values (e.id, me, 'registered', 'none');
  if e.created_by is distinct from me then perform public.bb_notify(e.created_by, 'event_registration', 'Etkinliğine yeni kayıt var', left(e.title, 140), 'event-detail.html?id=' || p_event); end if;
  return 'registered';
end $$;

create or replace function public.bb_cancel_event(p_event text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.event_registrations r where r.event_id::text = p_event and r.user_id = public.bb_member();
  if not found then raise exception 'Bu etkinlikte kaydın yok.'; end if;
end $$;

create or replace function public.bb_event_participants(p_event text) returns table (first_name text, last_name text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.bb_member();
begin
  if not (public.bb_is_admin() or exists (select 1 from public.events e where e.id::text = p_event and e.created_by = me)) then
    raise exception 'Katılımcıları yalnız organizatör görebilir.';
  end if;
  return query select p.first_name, p.last_name, r.created_at from public.event_registrations r join public.profiles p on p.id = r.user_id
    where r.event_id::text = p_event order by r.created_at;
end $$;

do $$ declare f text; begin
  foreach f in array array['bb_register_event(text)', 'bb_cancel_event(text)', 'bb_event_participants(text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated, service_role';
  end loop;
  revoke all on public.event_reg_counts from public, anon, authenticated;
  grant select on public.event_reg_counts to authenticated, service_role;
end $$;

commit;

-- KONTROL (yalnız okur): 3 satır gelmeli
select proname from pg_proc where pronamespace = 'public'::regnamespace and proname in ('bb_register_event', 'bb_cancel_event', 'bb_event_participants');
