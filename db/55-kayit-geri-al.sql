-- BizdenBize 55: geri alma
--
-- NE YAPAR   55-kayit.sql ile gelen her şeyi kaldırır, eski hali geri getirir.
-- NE YAPMAZ  Hiçbir satırı silmez. signup_answers tablosu kalır: üyelerin cevaplarını taşır.
-- SIRA       Dosyalar ters sırayla geri alınır: 90, 88, 87, 85, 80, 65, 60, 55, 50, 40, 30, 25, 20, 10. Yeni sayfalar yayındayken geri alma: önce sayfaları geri al.

begin;

drop trigger if exists zz_bb_signup on auth.users;
drop trigger if exists bb_check on public.verification_documents;
drop trigger if exists bb_document_added on public.verification_documents;
drop function if exists public.bb_signup();
drop function if exists public.bb_username(text, uuid);
drop function if exists public.bb_document_added();
select bb_yedek.geri('admin_set_verification');

commit;
