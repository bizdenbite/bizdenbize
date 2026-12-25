-- BizdenBize 87: etkinlik ve webinar, kayıtlı üyeler
--
-- NE YAPAR   Kayıtlı üye, değiştiği için yeniden onay bekleyen etkinliği ve webinarı görmeye devam eder. Organizatör webinarını ve online bağlantısını kendisi değiştirebilir.
--            Webinar kaydında onay, tarih, ücret ve kontenjan burada da kontrol edilir. Etkinlik silinince, webinar değişince ya da iptal edilince kayıtlı üyelere haber gider.
-- NE YAPMAZ  Var olan hiçbir etkinliği, webinarı veya kaydı değiştirmez, hiçbir izni kapatmaz. Eski sayfalar çalışmaya devam eder.
-- SIRA       80-koruma.sql'den sonra; yeni sayfalardan ve 90-kapat.sql'den önce. Önce sandbox, sonra canlı. Birden çok kez çalıştırılabilir.
-- GERİ ALMA  db/87-etkinlik-kayit-geri-al.sql

begin;

-- Sayfa durum göndermez: üyenin kaydında koruma (80), yöneticinin kaydında bu değer geçerli
alter table public.events alter column status set default 'pending';
alter table public.webinars alter column status set default 'pending';

-- Giriş yapanın kendi açtıklarının ve kayıtlı olduklarının numaraları; yalnız aşağıdaki kurallar kullanır (kurallar birbirini çağırıp döngüye girmesin)
create or replace function public.bb_my_ids(p_table text) returns setof text
language sql stable security definer set search_path = '' as $$
  select e.id::text from public.events e where p_table = 'events' and e.created_by = (select auth.uid())
  union all select w.id::text from public.webinars w where p_table = 'webinars' and w.created_by = (select auth.uid())
  union all select r.event_id::text from public.event_registrations r where p_table = 'event_registrations' and r.user_id = (select auth.uid())
  union all select r.webinar_id::text from public.webinar_registrations r where p_table = 'webinar_registrations' and r.user_id = (select auth.uid())
$$;
revoke all on function public.bb_my_ids(text) from public, anon;
grant execute on function public.bb_my_ids(text) to authenticated, service_role;

do $$
declare r record; p text;
begin
  for r in select * from (values ('events', 'event_registrations', 'event_meeting_links', 'event_id'), ('webinars', 'webinar_registrations', 'webinar_links', 'webinar_id')) as x(t, joined, links, id) loop
    -- Onaylı üye: yayındakiler, bir de kayıtlı olduğu ve yeniden onay bekleyen
    execute format('drop policy if exists bb_read_open on public.%I', r.t);
    execute format('create policy bb_read_open on public.%I for select to authenticated using ((select public.bb_is_approved()) and (status = ''approved'' or (status = ''pending'' and id::text in (select public.bb_my_ids(%L)))))', r.t, r.joined);
    -- Online bağlantı: kayıtlı üye okur; organizatör ve yönetici yazar, değiştirir, siler
    execute format('drop policy if exists bb_links_read on public.%I', r.links);
    execute format('create policy bb_links_read on public.%I for select to authenticated using (%I::text in (select public.bb_my_ids(%L)))', r.links, r.id, r.joined);
    execute format('drop policy if exists bb_links_own on public.%I', r.links);
    execute format('create policy bb_links_own on public.%I for all to authenticated using ((select public.bb_is_admin()) or %2$I::text in (select public.bb_my_ids(%3$L))) with check ((select public.bb_is_admin()) or %2$I::text in (select public.bb_my_ids(%3$L)))', r.links, r.id, r.t);
    foreach p in array array['select', 'insert', 'update', 'delete'] loop
      if not has_table_privilege('authenticated', 'public.' || r.links, p) then
        execute format('grant %s on public.%I to authenticated', p, r.links); insert into bb_yedek.yeni_izinler values (r.links, p) on conflict do nothing;
      end if;
    end loop;
  end loop;
end $$;

-- Üye kendi webinarını her zaman kaydedebilir: durumunu koruma belirler (etkinlikler için aynısı 80'de)
drop policy if exists bb_webinars_own on public.webinars;
create policy bb_webinars_own on public.webinars for update to authenticated using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));

-- Webinar kaydı: kayıt nereden gelirse gelsin aynı kurallar
create or replace function public.bb_check_webinar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare w public.webinars;
begin
  if auth.uid() is null or coalesce(public.bb_is_admin(), false) then return new; end if; -- sunucu, yönetici
  select x.* into w from public.webinars x where x.id = new.webinar_id for update; -- son yere aynı anda iki kişi kaydolamaz
  if exists (select 1 from public.webinar_registrations r where r.webinar_id = new.webinar_id and r.user_id = new.user_id) then return new; end if; -- zaten kayıtlı
  if w.status is distinct from 'approved' then raise exception 'Bu webinar artık yayında değil.'; end if;
  if w.event_date::date < current_date then raise exception 'Bu webinar geçti.'; end if;
  if w.price::text = 'paid' then raise exception 'Bu webinara buradan kayıt olunmuyor.'; end if;
  if (select count(*) from public.webinar_registrations r where r.webinar_id = w.id) >= w.capacity then
    raise exception 'Kontenjan doldu. Biri kaydını iptal ederse yeniden yer açılır.';
  end if;
  return new;
end $$;
drop trigger if exists bb_check_webinar on public.webinar_registrations;
create trigger bb_check_webinar before insert on public.webinar_registrations for each row execute function public.bb_check_webinar();

-- Kayıtlı üyelere haber, değişikliği yapana değil. Silinenin kayıtları ve online bağlantısı da silinir.
create or replace function public.bb_tell_joined() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record; what text := left(old.title, 120); tell boolean := old.status in ('approved', 'pending') and coalesce(old.event_date::date, current_date) >= current_date;
begin
  if tg_table_name = 'events' then
    for r in select x.user_id from public.event_registrations x where tell and x.event_id = old.id and x.user_id is distinct from auth.uid() loop
      perform public.bb_notify(r.user_id, 'event_cancelled', 'Kayıtlı olduğun etkinlik iptal edildi', what, 'events.html');
    end loop;
    if tg_op = 'DELETE' then
      delete from public.event_registrations x where x.event_id = old.id;
      delete from public.event_meeting_links x where x.event_id = old.id;
    end if;
  else
    for r in select x.user_id from public.webinar_registrations x where tell and x.webinar_id = old.id and x.user_id is distinct from auth.uid() loop
      if tg_op = 'UPDATE' and new.status in ('approved', 'pending') then
        perform public.bb_notify(r.user_id, 'webinar_changed', 'Kayıtlı olduğun webinar değişti', what || ': yeni gün veya saat için Webinarlar sayfasına bak.', 'webinar.html');
      else
        perform public.bb_notify(r.user_id, 'webinar_cancelled', 'Kayıtlı olduğun webinar iptal edildi', what, 'webinar.html');
      end if;
    end loop;
    if tg_op = 'DELETE' then
      delete from public.webinar_registrations x where x.webinar_id = old.id;
      delete from public.webinar_links x where x.webinar_id = old.id;
    end if;
  end if;
  return old;
end $$;
revoke all on function public.bb_check_webinar(), public.bb_tell_joined() from public, anon, authenticated;

drop trigger if exists bb_deleted on public.events;
create trigger bb_deleted before delete on public.events for each row execute function public.bb_tell_joined();
drop trigger if exists bb_deleted on public.webinars;
create trigger bb_deleted before delete on public.webinars for each row execute function public.bb_tell_joined();
drop trigger if exists bb_cancelled on public.events; -- gün, saat ve yer değişikliğinin haberi 80'de
create trigger bb_cancelled after update on public.events for each row when (old.status is distinct from new.status and new.status in ('removed', 'rejected')) execute function public.bb_tell_joined();
drop trigger if exists bb_cancelled on public.webinars;
create trigger bb_cancelled after update on public.webinars for each row when (old.status is distinct from new.status and new.status in ('removed', 'rejected')) execute function public.bb_tell_joined();
drop trigger if exists bb_changed on public.webinars;
create trigger bb_changed after update on public.webinars for each row
  when (new.status in ('approved', 'pending') and (old.event_date is distinct from new.event_date or old.event_time is distinct from new.event_time)) execute function public.bb_tell_joined();

commit;

-- KONTROL (yalnız okur): iki sütun da "true" olmalı. Değilse webinar kaydı veya yer sayısı 90-kapat.sql'den sonra çalışmaz: önce bize yaz.
select (select bool_and(p.prosecdef) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'register_webinar') as kayit_calisir,
  (select not coalesce(array_to_string(c.reloptions, ',') ~ 'security_invoker=(true|on|1)', false) from pg_class c where c.oid = to_regclass('public.webinar_reg_counts')) as yer_sayisi_dogru;
