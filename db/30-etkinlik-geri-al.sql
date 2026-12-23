-- BizdenBize 30: geri alma
--
-- NE YAPAR   30-etkinlik.sql ile gelen her şeyi kaldırır, eski hali geri getirir.
-- NE YAPMAZ  Hiçbir satırı silmez.
-- SIRA       Dosyalar ters sırayla geri alınır: 90, 88, 87, 85, 80, 65, 60, 55, 50, 40, 30, 25, 20, 10. Yeni sayfalar yayındayken geri alma: önce sayfaları geri al.

begin;

drop view if exists public.event_reg_counts;
drop function if exists public.bb_event_participants(text);
drop function if exists public.bb_cancel_event(text);
drop function if exists public.bb_register_event(text);

commit;
