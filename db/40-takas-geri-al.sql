-- BizdenBize 40: geri alma
--
-- NE YAPAR   40-takas.sql ile gelen her şeyi kaldırır, eski hali geri getirir.
-- NE YAPMAZ  Hiçbir satırı silmez. Hesap silinince konaklama kayıtlarının da silinmesi (on delete cascade) kalır: hesap silme buna muhtaç.
-- SIRA       Dosyalar ters sırayla geri alınır: 90, 88, 87, 85, 80, 65, 60, 55, 50, 40, 30, 25, 20, 10. Yeni sayfalar yayındayken geri alma: önce sayfaları geri al.

begin;

drop index if exists public.bb_one_review;
alter table public.swap_reviews drop constraint if exists bb_review_limits;
drop view if exists public.swap_review_status;
select bb_yedek.geri('confirm_swap_completion'), bb_yedek.geri('finalize_due_swap_bookings');
drop function if exists public.bb_swap_settle(uuid);
drop function if exists public.bb_swap_cancel(uuid);
drop function if exists public.bb_swap_decide(uuid, boolean);
drop function if exists public.bb_swap_request(text, date, date, text, text, text);
drop function if exists public.bb_swap_balance();
drop function if exists public.bb_swap_points(uuid);

commit;
