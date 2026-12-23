-- BizdenBize 88: geri alma
--
-- NE YAPAR   db/88-panel.sql dosyasının eklediği kuralı ve adres kontrolünü kaldırır.
-- NE YAPMAZ  Eşitlenen e-posta adreslerini geri çevirmez: giriş yapılan adres zaten odur.
-- SIRA       Dosyalar ters sırayla geri alınır: 90, 88, 87, 85, 80, 65, 60, 55, 50, 40, 30, 25, 20, 10. Yeni sayfalar yayındayken geri alma: önce sayfaları geri al.

begin;

drop policy if exists bb_resources_admin on public.resources;
alter table public.resources drop constraint if exists bb_resources_url;

commit;
