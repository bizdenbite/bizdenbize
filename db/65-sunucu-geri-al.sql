-- BizdenBize 65: geri alma
--
-- NE YAPAR   65-sunucu.sql ile gelen her şeyi kaldırır.
-- NE YAPMAZ  Hiçbir üye verisini silmez (sınır tablosunda yalnız geçici özetler durur). AbiBOT'un günlük sayacı sunucuda kalır.
-- SIRA       Dosyalar ters sırayla geri alınır: 90, 88, 87, 85, 80, 65, 60, 55, 50, 40, 30, 25, 20, 10. Yeni sayfalar yayındayken geri alma: önce sayfaları geri al.

begin;

drop trigger if exists bb_check on public.contact_messages;
drop function if exists public.bb_check_contact();
drop function if exists public.bb_abibot_refund(uuid);
drop function if exists public.bb_rate_limit(text, integer, integer);
drop table if exists public.rate_limits;

commit;
