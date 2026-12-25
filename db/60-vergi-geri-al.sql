-- BizdenBize 60: geri alma
--
-- NE YAPAR   60-vergi.sql ile gelen her şeyi kaldırır, eski hali geri getirir.
-- NE YAPMAZ  Hiçbir satırı silmez.
-- SIRA       Dosyalar ters sırayla geri alınır: 90, 88, 87, 85, 80, 65, 60, 55, 50, 40, 30, 25, 20, 10. Yeni sayfalar yayındayken geri alma: önce sayfaları geri al.

begin;

drop function if exists public.bb_tax_save(integer, jsonb, text[]);
drop function if exists public.bb_tax_merge(uuid, integer, jsonb, text[]);

commit;
