-- BizdenBize 70: eski kayıtlarda beş düzeltme
--
-- NE YAPAR   1) Boş kullanıcı adını "yok" yapar: boş metin yüzünden ikinci üye profilini kaydedemiyordu.
--            2) Takas ilanlarına üyenin haberi olmadan yazılmış giriş e-postasını siler. Site bu alanı göstermiyor ve artık yazmıyor.
--            3) Yayında olan ama durumu boş kalmış ders ilanlarına "onaylı" yazar: 90-kapat.sql'den sonra da görünsünler.
--            4) Kayıtta yazılmış üç cevabı üyenin giriş anahtarından çıkarıp signup_answers tablosuna taşır.
--            5) Kayıtta kendiliğinden üretilmiş kullanıcı adlarını üyenin adından yeniden üretir. Üyenin kendi seçtiği ad kalır.
-- NE YAPMAZ  Başka hiçbir alana dokunmaz.
-- SIRA       55-kayit.sql'den sonra. Önce sandbox, sonra canlı. Birden çok kez çalıştırılabilir.
-- GERİ ALMA  1), 3), 4) ve 5) gerekmez: hiçbir şey kaybolmaz. 2) bilerek yok: silinen e-posta üyenin hesabında zaten duruyor.

begin;

update public.profiles set username = null where trim(username) = '';
update public.profiles p set username = public.bb_username(p.first_name, p.id) where p.username like '%\_' || left(p.id::text, 4);
update public.swap_offers set contact = null where contact is not null and contact ~ '@';
update public.tutors set status = 'approved' where active and status is null;

insert into public.signup_answers (user_id, challenges, reason, source, created_at)
  select u.id, nullif(left(trim(u.raw_user_meta_data ->> 'join_challenges'), 500), ''), nullif(left(trim(u.raw_user_meta_data ->> 'join_reason'), 500), ''),
    nullif(left(trim(u.raw_user_meta_data ->> 'join_source'), 200), ''), u.created_at
  from auth.users u where u.raw_user_meta_data ?| array['join_challenges', 'join_reason', 'join_source'] on conflict (user_id) do nothing;
update auth.users u set raw_user_meta_data = u.raw_user_meta_data - array['join_challenges', 'join_reason', 'join_source'] where u.raw_user_meta_data ?| array['join_challenges', 'join_reason', 'join_source'];

commit;

-- KONTROL (yalnız okur): beş sayı da 0 olmalı
select (select count(*) from public.profiles where trim(username) = '') as bos_ad, (select count(*) from public.swap_offers where contact ~ '@') as eposta,
  (select count(*) from public.tutors where active and status is null) as durumsuz_ders,
  (select count(*) from public.profiles p where p.username like '%\_' || left(p.id::text, 4)) as eski_uretilmis_ad,
  (select count(*) from auth.users where raw_user_meta_data ?| array['join_challenges', 'join_reason', 'join_source']) as tasinmamis_cevap;
