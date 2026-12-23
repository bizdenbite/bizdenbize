-- BizdenBize 70: eski kayıtlarda iki düzeltme
--
-- NE YAPAR   1) Boş kullanıcı adını "yok" yapar: boş metin yüzünden ikinci üye profilini kaydedemiyordu.
--            2) Takas ilanlarına üyenin haberi olmadan yazılmış giriş e-postasını siler. Site bu alanı göstermiyor ve artık yazmıyor.
-- NE YAPMAZ  Başka hiçbir alana dokunmaz.
-- SIRA       10-temel.sql'den sonra. Önce sandbox, sonra canlı. Birden çok kez çalıştırılabilir.
-- GERİ ALMA  1) gerekmez. 2) bilerek yok: silinen e-posta üyenin hesabında zaten duruyor.

begin;

update public.profiles set username = null where trim(username) = '';
update public.swap_offers set contact = null where contact is not null and contact ~ '@';

commit;

-- KONTROL (yalnız okur): iki sayı da 0 olmalı
select (select count(*) from public.profiles where trim(username) = '') as bos_ad, (select count(*) from public.swap_offers where contact ~ '@') as eposta;
