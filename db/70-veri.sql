-- BizdenBize 70: eski kayıtlarda üç düzeltme
--
-- NE YAPAR   1) Boş kullanıcı adını "yok" yapar: boş metin yüzünden ikinci üye profilini kaydedemiyordu.
--            2) Takas ilanlarına üyenin haberi olmadan yazılmış giriş e-postasını siler. Site bu alanı göstermiyor ve artık yazmıyor.
--            3) Yayında olan ama durumu boş kalmış ders ilanlarına "onaylı" yazar: 90-kapat.sql'den sonra da görünsünler.
-- NE YAPMAZ  Başka hiçbir alana dokunmaz.
-- SIRA       10-temel.sql'den sonra. Önce sandbox, sonra canlı. Birden çok kez çalıştırılabilir.
-- GERİ ALMA  1) ve 3) gerekmez. 2) bilerek yok: silinen e-posta üyenin hesabında zaten duruyor.

begin;

update public.profiles set username = null where trim(username) = '';
update public.swap_offers set contact = null where contact is not null and contact ~ '@';
update public.tutors set status = 'approved' where active and status is null;

commit;

-- KONTROL (yalnız okur): üç sayı da 0 olmalı
select (select count(*) from public.profiles where trim(username) = '') as bos_ad, (select count(*) from public.swap_offers where contact ~ '@') as eposta,
  (select count(*) from public.tutors where active and status is null) as durumsuz_ders;
