-- BizdenBize 40: ev takası puanları
--
-- NE YAPAR   Puanı, gece sayısını ve durumu sunucu hesaplar: 1 gece = 1 puan, hoş geldin bonusu = 5 puan (kişi başı bir kez).
--            Talep, karar, iptal ve tamamlama tek tek fonksiyonla yapılır. Puanı yetmeyen talep gönderemez.
-- NE YAPMAZ  Hiçbir satırı silmez, hiçbir izni kapatmaz.
-- SIRA       10-temel.sql'den sonra. Önce sandbox, sonra canlı. Birden çok kez çalıştırılabilir.
-- DİKKAT     confirm_swap_completion ve finalize_due_swap_bookings canlıda var: eski halleri bb_yedek içinde saklanır.
-- GERİ ALMA  db/40-takas-geri-al.sql

begin;

select bb_yedek.sakla('confirm_swap_completion'), bb_yedek.sakla('finalize_due_swap_bookings');

-- Kullanılabilir puan: hesap hareketleri + henüz yazılmamış bonus − kabul edilmiş ama bitmemiş konaklamalar
create or replace function public.bb_swap_points(p_user uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select (select coalesce(sum(l.amount), 0) from public.swap_points_ledger l where l.user_id = p_user)::int
       + case when exists (select 1 from public.swap_points_ledger l where l.user_id = p_user and l.type = 'welcome_bonus') then 0 else 5 end
       - (select coalesce(sum(b.points_needed), 0) from public.swap_bookings b where b.guest_user_id = p_user and b.status = 'accepted')::int
$$;

create or replace function public.bb_swap_balance() returns integer
language sql stable security definer set search_path = '' as $$ select public.bb_swap_points(public.bb_member()) $$;

drop function if exists public.bb_swap_request(uuid, date, date, text, text, text);
create or replace function public.bb_swap_request(p_offer text, p_check_in date, p_check_out date, p_message text,
  p_offer_city text default null, p_offer_destination text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.bb_member(); o public.swap_offers; nights int := p_check_out - p_check_in; v_id uuid;
begin
  perform 1 from public.profiles p where p.id = me for no key update; -- iki pencereden aynı anda istenirse puan iki kez harcanmaz
  select x.* into o from public.swap_offers x where x.id::text = p_offer and coalesce(x.active, true) and coalesce(x.status, 'approved') = 'approved'
    and coalesce(x.expires_at, 'infinity') > now() and exists (select 1 from public.profiles p where p.id = x.user_id and p.status = 'approved'); -- kapatılan üyenin evine gidilmez
  if not found or o.user_id is null then raise exception 'Bu ilan artık yayında değil.'; end if;
  if o.user_id = me then raise exception 'Kendi ilanın için talep gönderemezsin.'; end if;
  if o.listing_kind = 'seeking' then raise exception 'Bu ilan konaklama arıyor, ev sunmuyor.'; end if;
  if o.availability_type = 'window' and (p_check_in < o.available_from or p_check_out > o.available_to) then raise exception 'Seçtiğin tarihler ev sahibinin müsait olduğu tarihlerin dışında.'; end if;
  if nights is null or nights < 1 then raise exception 'Çıkış tarihi giriş tarihinden sonra olmalı.'; end if;
  if p_check_in < current_date then raise exception 'Giriş tarihi geçmişte olamaz.'; end if;
  if nights > 60 then raise exception 'Bir talep en fazla 60 gece olabilir.'; end if;
  if length(coalesce(p_message, '')) > 1000 then raise exception 'Mesaj çok uzun. En fazla 1000 harf olabilir.'; end if;
  if exists (select 1 from public.blocked_users b where (b.blocker_id = o.user_id and b.blocked_id = me) or (b.blocker_id = me and b.blocked_id = o.user_id)) then
    raise exception 'Bu üyeye talep gönderemezsin.';
  end if;
  if exists (select 1 from public.swap_bookings b where b.offer_id = p_offer and b.guest_user_id = me and b.status in ('requested', 'accepted') and b.check_out > current_date) then
    raise exception 'Bu ilan için açık bir talebin var.';
  end if;
  if public.bb_swap_points(me) < nights then raise exception 'Puanın yetmiyor: % gece için % puan gerekli, sende % puan var.', nights, nights, public.bb_swap_points(me); end if;
  insert into public.swap_points_ledger (user_id, amount, type, note) select me, 5, 'welcome_bonus', 'Hoş geldin bonusu'
    where not exists (select 1 from public.swap_points_ledger l where l.user_id = me and l.type = 'welcome_bonus');
  insert into public.swap_bookings (offer_id, host_user_id, guest_user_id, offer_city, offer_destination, check_in, check_out, points_needed, guest_message, status)
    values (p_offer, o.user_id, me, left(coalesce(p_offer_city, o.city), 120), left(coalesce(p_offer_destination, o.destination), 120), p_check_in, p_check_out, nights, nullif(trim(p_message), ''), 'requested')
    returning id into v_id;
  perform public.bb_notify(o.user_id, 'swap_request', 'Evin için bir konaklama talebi var', nights || ' gece, ' || to_char(p_check_in, 'DD.MM.YYYY') || ' – ' || to_char(p_check_out, 'DD.MM.YYYY'), 'ev-takasi.html?talepler=gelen');
  return v_id;
end $$;

create or replace function public.bb_swap_decide(p_booking uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.bb_member(); b public.swap_bookings;
begin
  select x.* into b from public.swap_bookings x where x.id = p_booking and x.host_user_id = me for update;
  if not found then raise exception 'Bu talep bulunamadı.'; end if;
  if b.status <> 'requested' then raise exception 'Bu talep zaten cevaplandı ya da iptal edildi.'; end if;
  if p_accept then
    if b.check_out <= current_date then raise exception 'Bu tarihler geçti. Talebi reddedebilirsin.'; end if;
    perform 1 from public.profiles p where p.id = b.guest_user_id for no key update;
    if public.bb_swap_points(b.guest_user_id) < b.points_needed then raise exception 'Misafirin puanı artık yetmiyor.'; end if;
    if exists (select 1 from public.swap_bookings x where x.offer_id = b.offer_id and x.host_user_id = me and x.status = 'accepted' and x.check_in < b.check_out and x.check_out > b.check_in) then
      raise exception 'Bu tarihlerde başka bir misafiri kabul ettin.';
    end if;
  end if;
  update public.swap_bookings set status = case when p_accept then 'accepted' else 'declined' end where id = p_booking;
  perform public.bb_notify(b.guest_user_id, 'swap_answer', case when p_accept then 'Konaklama talebin kabul edildi' else 'Konaklama talebin kabul edilmedi' end, b.offer_city, 'ev-takasi.html?talepler=giden');
end $$;

create or replace function public.bb_swap_cancel(p_booking uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.bb_member(); b public.swap_bookings;
begin
  select x.* into b from public.swap_bookings x where x.id = p_booking and me in (x.host_user_id, x.guest_user_id) for update;
  if not found then raise exception 'Bu talep bulunamadı.'; end if;
  if b.status not in ('requested', 'accepted') then raise exception 'Bu talep artık iptal edilemez.'; end if;
  if b.status = 'accepted' and b.check_in <= current_date then raise exception 'Konaklama başladı, artık iptal edilemez. Bir sorun varsa bize yaz.'; end if;
  update public.swap_bookings set status = 'cancelled' where id = p_booking;
  perform public.bb_notify(case when me = b.host_user_id then b.guest_user_id else b.host_user_id end, 'swap_answer', 'Bir konaklama iptal edildi', b.offer_city,
    'ev-takasi.html?talepler=' || case when me = b.host_user_id then 'giden' else 'gelen' end);
end $$;

-- İki taraf onayladıysa ve çıkış günü geçtiyse puanlar bir kez aktarılır
create or replace function public.bb_swap_settle(p_booking uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.swap_bookings;
begin
  update public.swap_bookings set status = 'completed'
    where id = p_booking and status = 'accepted' and host_confirmed_at is not null and guest_confirmed_at is not null and check_out <= current_date returning * into b;
  if not found then return; end if;
  insert into public.swap_points_ledger (user_id, amount, type, booking_id, note) values
    (b.host_user_id, b.points_needed, 'earned_hosting', b.id, 'Konaklama tamamlandı'), (b.guest_user_id, -b.points_needed, 'spent_staying', b.id, 'Konaklama tamamlandı');
end $$;

create or replace function public.confirm_swap_completion(p_booking_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.bb_member(); b public.swap_bookings;
begin
  select x.* into b from public.swap_bookings x where x.id = p_booking_id and me in (x.host_user_id, x.guest_user_id) for update;
  if not found then raise exception 'Bu konaklama bulunamadı.'; end if;
  if b.status <> 'accepted' then raise exception 'Yalnız kabul edilmiş bir konaklama onaylanabilir.'; end if;
  if b.check_in > current_date then raise exception 'Konaklama başlamadan onaylayamazsın.'; end if;
  update public.swap_bookings set host_confirmed_at = case when me = host_user_id then coalesce(host_confirmed_at, now()) else host_confirmed_at end,
    guest_confirmed_at = case when me = guest_user_id then coalesce(guest_confirmed_at, now()) else guest_confirmed_at end where id = p_booking_id;
  perform public.bb_swap_settle(p_booking_id);
end $$;

create or replace function public.finalize_due_swap_bookings() returns void -- sayfa açılınca: süresi gelen kendi konaklamalarım
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select b.id from public.swap_bookings b where auth.uid() in (b.host_user_id, b.guest_user_id) and b.status = 'accepted'
    and b.host_confirmed_at is not null and b.guest_confirmed_at is not null and b.check_out <= current_date order by b.id for update loop
    perform public.bb_swap_settle(r.id);
  end loop;
end $$;

-- Bir konaklama bir kez değerlendirilir
do $$ begin
  if exists (select 1 from public.swap_reviews r group by r.booking_id, r.reviewer_id having count(*) > 1) then raise notice 'Bazı konaklamalar iki kez değerlendirilmiş: önce elle temizle, sonra bu dosyayı yeniden çalıştır.';
  else create unique index if not exists bb_one_review on public.swap_reviews (booking_id, reviewer_id); end if;
end $$;

-- Yıldız 1 ile 5 arasında, yorum en çok 1000 harf. "not valid": eski satırlara bakılmaz
alter table public.swap_reviews drop constraint if exists bb_review_limits;
alter table public.swap_reviews add constraint bb_review_limits check (coalesce(rating, 0) between 1 and 5 and length(coalesce(comment, '')) <= 1000) not valid;

-- Biten konaklamayı kim henüz değerlendirmedi? Sayfa bunu soruyor, ama bu görünüm canlıda hiç yoktu. Herkes yalnız kendi konaklamalarını görür.
drop view if exists public.swap_review_status;
create view public.swap_review_status with (security_barrier = true) as
  select b.id as booking_id, b.host_user_id, b.guest_user_id, b.check_out,
    exists (select 1 from public.swap_reviews r where r.booking_id = b.id and r.reviewer_id = b.host_user_id) as host_reviewed,
    exists (select 1 from public.swap_reviews r where r.booking_id = b.id and r.reviewer_id = b.guest_user_id) as guest_reviewed
  from public.swap_bookings b where b.status = 'completed' and (select auth.uid()) in (b.host_user_id, b.guest_user_id);
revoke all on public.swap_review_status from public, anon, authenticated;
grant select on public.swap_review_status to authenticated, service_role;

-- Hesap silinince puan ve talepler de silinir (bugün silmeyi engelleyebiliyor)
do $$ declare c record; begin
  for c in select conrelid::regclass as t, conname, pg_get_constraintdef(oid) as d from pg_constraint
    where contype = 'f' and confdeltype = 'a' and conrelid in ('public.swap_points_ledger'::regclass, 'public.swap_bookings'::regclass) and confrelid in ('auth.users'::regclass, 'public.profiles'::regclass) loop
    execute format('alter table %s drop constraint %I, add constraint %I %s on delete cascade', c.t, c.conname, c.conname, c.d);
  end loop;
end $$;

do $$ declare f text; begin
  foreach f in array array['bb_swap_points(uuid)', 'bb_swap_settle(uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
  end loop;
  foreach f in array array['bb_swap_balance()', 'bb_swap_request(text, date, date, text, text, text)', 'bb_swap_decide(uuid, boolean)', 'bb_swap_cancel(uuid)', 'confirm_swap_completion(uuid)', 'finalize_due_swap_bookings()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated, service_role';
  end loop;
end $$;

commit;

-- KONTROL (yalnız okur): 8 satır gelmeli
select proname from pg_proc where pronamespace = 'public'::regnamespace and proname in ('bb_swap_points', 'bb_swap_balance', 'bb_swap_request', 'bb_swap_decide', 'bb_swap_cancel', 'bb_swap_settle', 'confirm_swap_completion', 'finalize_due_swap_bookings');
