# Test senaryoları

Bu liste "site doğru çalışıyor" ne demek, onu yazar. Yeni özellik gelince buraya önce senaryosu eklenir, sonra kod yazılır.

**Kim dener?**
- **O** = otomatik. Her pull request'te GitHub kendisi dener, kimsenin bir şey yapması gerekmez.
- **E** = elle. Önizlemede (kırmızı SANDBOX çubuğu olan sayfa) bir insan ya da `tester` ajanı dener.
- **O+E** = açılması ve kaydetmesi otomatik, görünüşü ve sonucu elle.

**Ne zaman?** "Her yayında" bölümü ve otomatik olanlar her seferinde. Diğer bölümlerden yalnız değişen sayfanınki. Bölüm 11 yalnız SQL veya sunucu fonksiyonu değişince, bölüm 12 yalnız yeni bilgi, dış hizmet, yasal metin veya yapay zekâ özelliği gelince.

**Test hesapları (yalnız sandbox projesinde, uydurma bilgilerle):** üye A, üye B, uzman, yönetici. Şifreler bu dosyaya yazılmaz.

## 0. Her yayında (yayından sonra, canlı sitede, 5 dakika)

| No | Ne yap | Ne olmalı | Kim |
| --- | --- | --- | --- |
| Y1 | `node tests/live-smoke.mjs` çalıştır | Canlı sayfalar yeni sürümle aynı | O |
| Y2 | Ana sayfayı telefonda aç | Açılıyor, yana kaymıyor, menü çalışıyor | E |
| Y3 | Kendi hesabınla giriş yap | Mahallem açılıyor | E |
| Y4 | Değişen sayfayı aç, değişen şeyi dene | Beklenen oluyor | E |
| Y5 | Sayfayı yenile | Kaydettiğin şey duruyor | E |
| Y6 | Dili Almanca yap, aynı sayfaya bak | Metinler Almanca, isimler değişmemiş | E |
| Y7 | İlk 15 dakikada Supabase → Logs sayfasına bak | Yeni bir hata artışı yok | E |

## 1. Her sayfa için (otomatik)

| No | Ne deneniyor | Ne olmalı | Kim |
| --- | --- | --- | --- |
| S1 | Sayfayı verisi olan üye olarak aç | Hata yok, bütün dosyalar geliyor, "undefined" yazmıyor | O |
| S2 | Sayfayı hiç verisi olmayan üye olarak aç | Boş durum mesajı var, "Yükleniyor..." takılı kalmıyor | O |
| S3 | Sayfayı ziyaretçi olarak aç | Ya açılıyor ya giriş sayfasına gidiyor | O |
| S4 | Üye yazılarının içine kod koy | Kod çalışmıyor, düz yazı olarak görünüyor | O |
| S5 | Düğmeler ve yazım hataları | Ölü düğme, çift kimlik, bozuk kod yok | O |
| S6 | Dosya başka sayfanın kopyası mı, eski sürüm mü | Değil | O |
| S7 | Yasal sayfada her Türkçe bölümün Almancası | Var | O |
| S8 | Deneme kopyasında canlı veritabanının adresi | Yok | O |
| S9 | Dosyalarda gizli anahtar | Yok | O |

## 2. Üyelik ve giriş

| No | Ne yap | Ne olmalı | Kim |
| --- | --- | --- | --- |
| U1 | Yeni üye ol, kuralları onayla | Onay e-postası geliyor, bağlantı çalışıyor | O+E |
| U2 | Kuralları onaylamadan üye ol | Kayıt olmuyor, sebebi yazıyor | E |
| U3 | Aynı e-posta ile ikinci kez üye ol | Anlaşılır mesaj | E |
| U4 | Yanlış şifreyle giriş | "E-posta veya şifre yanlış", hangisi olduğu söylenmiyor | E |
| U5 | Şifremi unuttum | E-posta geliyor; yeni şifreyle giriliyor, eskisiyle girilmiyor | E |
| U6 | Karşılama adımlarını doldur, şehri boş bırak | Uyarı var, sonsuz yönlendirme yok | E |
| U7 | Onay bekleyen üye olarak gir | Bekleme mesajı, sayfalar kapalı | E |
| U8 | Yasaklanan üye olarak gir | İçeri alınmıyor, eski açık sekmesi de çalışmıyor | E |
| U9 | Bir saat açık bırak, sonra paylaşım yap | Oturum yenileniyor, yazı kaybolmuyor | E |
| U10 | Çıkış yap, geri tuşuna bas | Kişisel sayfa görünmüyor | E |

## 3. Profil

| No | Ne yap | Ne olmalı | Kim |
| --- | --- | --- | --- |
| P1 | Kendi profilini değiştir, kaydet, yenile | Yeni bilgiler duruyor | O+E |
| P2 | Başka bir üyeye tıkla | **Onun** sayfası açılıyor (`profil.html`), kendi sayfan değil | O+E |
| P3 | Profil fotoğrafı yükle (JPG, PNG, iPhone HEIC, 10 MB) | Yükleniyor ya da anlaşılır mesaj | E |
| P4 | Kullanıcı adını boş bırak | Kaydediyor ya da sebebini yazıyor | E |
| P5 | Başka üyenin sayfasına bak | E-posta ve telefon görünmüyor | E |
| P6 | "İlanlarım" | Yalnız kendi ilanların | E |
| P7 | Hesap silme isteği | İstek yöneticiye düşüyor | E |
| P8 | Üye A olarak, adresteki numarayı değiştirip B'nin profilini, mesajını, ilanını açmayı ve değiştirmeyi dene | Reddediliyor ya da boş geliyor | E |

## 4. Mahallem, gruplar, mesajlar

| No | Ne yap | Ne olmalı | Kim |
| --- | --- | --- | --- |
| M1 | Paylaşım yap (yazı, fotoğraf) | Akışta görünüyor, yenileyince duruyor | O+E |
| M2 | Beğen, kaydet, yorum yaz | Sayılar doğru, yenileyince de doğru | E |
| M3 | Kendi yorumunu değiştir | Yeni metin duruyor | E |
| M4 | Kendi paylaşımını sil | Siliniyor | E |
| M5 | Bir paylaşımı bildir | Yönetici **neyin** bildirildiğini görüyor | E |
| M6 | Bildirime tıkla | Doğru yere gidiyor | E |
| M7 | Üye B'ye mesaj yaz | B'ye geliyor, okunmadı sayısı artıyor | O+E |
| M8 | B, A'yı engellesin; A yazsın | Mesaj gitmiyor, A bunu öğreniyor | E |
| M9 | Mesajı Almancaya çevir | Çeviri geliyor | E |
| M10 | Gruba katıl, yaz, ayrıl | Hepsi çalışıyor, üye sayısı doğru | E |
| M11 | B ile sohbeti aç, başka sekmeye geç; B yazsın, sonra sohbete dön | Sen dönmeden mesaj okunmamış sayılıyor; dönünce sayı düşüyor, B'de ✓✓ görünüyor | O+E |
| M12 | M11'i telefonda dene: uçak modunda sohbete dön, sonra uçak modunu kapat | Bağlantı gelince mesaj okunmuş sayılıyor | O+E |

## 5. İlanlar

| No | Ne yap | Ne olmalı | Kim |
| --- | --- | --- | --- |
| I1 | Her ilan türünde bir ilan ver (emlak, ikinci el, iş, iş arayan, ders, ev takası) | Listede görünüyor | O+E |
| I2 | Zorunlu alanı boş bırak | Hangi alan olduğu yazıyor, girilenler silinmiyor | E |
| I3 | Fiyata harf yaz, eksi sayı yaz | Kabul edilmiyor | E |
| I4 | Ziyaretçi olarak ilana bak | İletişim bilgisi görünmüyor | E |
| I5 | Kendi ilanını değiştir ve kaldır | Başkası bunu yapamıyor | E |
| I6 | Altıncı ilanı ver | "En çok 5 ilan" mesajı; başka hatada bu mesaj çıkmıyor | E |
| I7 | Almanca modda ilan ver, Türkçe moda dön | Tür ve kategori doğru kayıtlı | E |
| I8 | Filtrele: şehir, tür, "İ" harfli arama | Doğru sonuçlar | E |
| I9 | Ev takası: istek gönder, onayla, tamamla, puanla | Her adım iki tarafta da görünüyor | E |
| I10 | E-posta düğmesine bas (örneğin `nachhilfe.html`), açılan penceredeki her düğmeyi dene | Pencere açılıyor, her düğme bir şey yapıyor | E |

## 6. İşletmeler, uzmanlar, sağlık

| No | Ne yap | Ne olmalı | Kim |
| --- | --- | --- | --- |
| B1 | İşletme öner | Yönetici onayına düşüyor, onaydan önce görünmüyor | O+E |
| B2 | İşletmeye yorum yaz | Görünüyor, ortalama puan değişiyor | O+E |
| B3 | "Bu işletme benim" de | Yönetici isteği görüyor | E |
| B4 | Uzman olarak başvur, belge yükle | Yönetici belgeyi açabiliyor | E |
| B5 | Uzmana soru sor | Uzman panelinde görünüyor, cevap üyeye geliyor | O+E |
| B6 | Uzman kendi bilgisini değiştirsin | Onay durumu ve puanı kendisi değiştiremiyor | E |
| B7 | Doktor öner | Yönetici onayına düşüyor | O+E |
| B8 | Uzman profilinde "İlk görüşmem ücretsiz" kutusunu işaretle, not yaz, kaydet; sonra işareti kaldır | İşaretliyken listede ve profilde yeşil rozet, profilde not görünüyor; kaldırınca ikisi de kayboluyor | E |
| B9 | Uzman başvurusunu bir kez kutu işaretli, bir kez işaretsiz gönder | İki başvuru da alınıyor; onaydan sonra rozet yalnız işaretleyende görünüyor | E |

## 7. Etkinlik, webinar, kütüphane, yazılar

| No | Ne yap | Ne olmalı | Kim |
| --- | --- | --- | --- |
| E1 | Etkinlik öner | Onaydan sonra doğru tarih ve saatle görünüyor | O+E |
| E2 | Etkinliğe kaydol, vazgeç | Sayı doğru; bağlantı yalnız kayıtlıya görünüyor | E |
| E3 | Ücretli webinar | Ödemeden katılım bağlantısı görünmüyor | E |
| E4 | Kaynak öner | Yöneticiye düşüyor | O+E |
| E5 | Yazı gönder | "Alındı" mesajı ve yöneticide kayıt | O+E |
| E6 | Blog yazısına yorum | Onay kuralına göre görünüyor | E |
| E7 | Bülten ve PDF formu | Onay e-postası, sonra dosya geliyor | O+E |
| E8 | Bülten e-postasındaki "abonelikten çık" bağlantısı | Çalışıyor, bir daha e-posta gelmiyor | E |
| E9 | Başkasının etkinliğini (listeden ve kendi sayfasından) ve webinarını bildir, "Tamam"a bas | Pencere kapanıyor, yöneticiye her bildirim bir kez düşüyor; kendi kaydında düğme yok | O+E |
| E10 | Üye olarak geçmiş bir güne etkinlik ve webinar öner | "Geçmiş bir tarih seçemezsin" yazıyor, kayıt gitmiyor | O+E |
| E11 | Webinar formunu yarım bırak, sayfayı yenile, formu yeniden aç | Yazdıkların duruyor; gönderdikten sonra form boş açılıyor | O+E |

## 8. AbiBOT ve vergi

| No | Ne yap | Ne olmalı | Kim |
| --- | --- | --- | --- |
| A1 | Soru sor | Cevap geliyor, kalan hak bir azalıyor | O+E |
| A2 | Cevap gelmezse (bağlantıyı kes) | Hak geri veriliyor, sohbet kilitlenmiyor | E |
| A3 | Günlük hakkı bitir | Anlaşılır mesaj; hak sayfadan değiştirilemiyor | E |
| A4 | Fotoğraf ekle (JPG, HEIC) | Okunuyor ya da anlaşılır mesaj | E |
| A5 | Vergi formuna "45.000" yaz | 45.000 € olarak kaydediliyor | E |
| A6 | Formu doldur, yenile, başka cihazda aç | Aynı veriler | E |
| A7 | Bağlantı yokken formu aç, sonra bir alan değiştir | Eski veriler silinmiyor | E |
| A8 | Yıl değiştir | Diğer yılın verisi etkilenmiyor | E |
| A9 | "Verilerimi sil" | Siliniyor ve geri gelmiyor | E |
| A10 | Paket siparişi ver | Fiyat doğru, çift sipariş oluşmuyor, danışman görüyor | E |

## 9. Yönetici

| No | Ne yap | Ne olmalı | Kim |
| --- | --- | --- | --- |
| N1 | Yönetici sayfasını üye olarak aç | İçeri alınmıyor, veri gelmiyor | O+E |
| N2 | Üye onayla, reddet, yasakla | Üyenin sayfasında hemen etkili | E |
| N3 | Bildirim listesi | Bildirilen içerik okunuyor, kaldırılabiliyor | E |
| N4 | Üye sil (**yalnız sandbox**) | Verileri siliniyor, site hata vermiyor | E |
| N5 | Etkinlik, webinar, işletme onayla | Sitede görünüyor | E |
| N6 | Yönetici olarak geçmiş bir güne webinar öner | Bir kez soruyor; "hayır" deyince form duruyor, "evet" deyince o günle kaydediliyor | O+E |
| N7 | Bildirilen bir webinarda "Aç ↗" düğmesine bas | O webinarın düzenleme formu açılıyor | O+E |
| N8 | Görüşler yönetiminde bir taslağı sil | Adıyla soruyor, siliniyor; yayındaki yazıda "Sil" düğmesi yok | O+E |
| N9 | Kabul edilmiş bir okur gönderisinin taslağını sil, sonra "Kabul edilen" listesine bak | "Bu gönderinin yazısı silinmiş." yazıyor; "✓ Yeniden yazıya dönüştür" yeni bir taslak açıyor | O+E |

## 10. Telefon, dil, uygulama

| No | Ne yap | Ne olmalı | Kim |
| --- | --- | --- | --- |
| T1 | Değişen sayfayı 375 px genişlikte aç | Yana kaymıyor, düğmeler parmakla basılabiliyor | E |
| T2 | Almanca modda dolaş | Türkçe kalmış metin yok, üye isimleri değişmemiş | E |
| T3 | Uygulama olarak ekle, sonra yeni sürüm yayınla | Yeni sürüm bir açılışta geliyor | E |
| T4 | Uçak modunda aç | "Bağlantı yok" sayfası | E |
| T5 | Bilgisayarda 1280 px genişlikte, iki tarayıcıda aç (Chrome ile Safari veya Firefox) | Düzen ikisinde de bozulmamış | E |
| T6 | Tablet genişliğinde aç (768 px) | Düzen bozulmamış | E |
| T7 | Yavaş bağlantıda aç (F12 → Network → Slow 4G) | Birkaç saniyede kullanılabiliyor, boş ekran yok | E |
| T8 | Yalnız Tab ve Enter tuşlarıyla gez | Her düğmeye ulaşılıyor, resimlerin açıklaması var, yazılar okunuyor | E |
| T9 | Değişen forma ı, İ, ş, ğ, ç, ö, ü, ä, ß yaz, kaydet | Doğru kaydediliyor ve doğru görünüyor | E |
| T10 | Değişen forma çok uzun yazı, tırnak ve `<b>deneme</b>` yaz | Düz yazı olarak görünüyor, sayfa bozulmuyor | E |
| T11 | Ortak dosya değiştiyse (menü, alt bölüm, `lang-de.js`): dokunulmayan beş sayfayı aç | Canlıdakiyle aynı görünüyor | O+E |
| T12 | Harita veya şehir kutusu olan sayfa (`profile`, `onboarding`, `ev-takasi`) | Öneriler geliyor, konsolda anahtar hatası yok | E |

## 11. Veritabanı veya sunucu fonksiyonu değişince

Hepsi sandbox projesinde, canlıdan **önce**.

| No | Ne yap | Ne olmalı | Kim |
| --- | --- | --- | --- |
| V1 | SQL dosyasını çalıştır | Hata yok; aynı dosya depoda, canlıda da birebir o çalışacak | E |
| V2 | `sandbox/schema-export.sql` ile önceki ve sonraki hâli karşılaştır | Yalnız beklenen fark var | E |
| V3 | Yeni tabloya bak | Satır kuralları (RLS) açık, en az bir kural var | E |
| V4 | Değişen tabloyu ziyaretçi, üye ve yönetici olarak oku ve yaz | Herkes yalnız yapması gerekeni yapabiliyor | E |
| V5 | Yeni tablo ve fonksiyonların izinlerine bak | Ziyaretçi yazamıyor, fonksiyonu yalnız gereken rol çağırabiliyor | E |
| V6 | Sunucu fonksiyonunu geçerli, geçersiz ve eksik girişle çağır | Geçerli çalışıyor, diğer ikisi anlaşılır bir hatayla reddediliyor | E |
| V7 | Zamanlanmış iş değiştiyse bir kez elle çalıştır | Yalnız hedef satırlara dokunuyor | E |
| V8 | Değişiklikten önceki örnek kayıtlarla dene | Hiçbir satır kaybolmuyor, eski sayfalar açılıyor | E |
| V9 | Geri alma SQL'ini çalıştır | Sandbox önceki hâline dönüyor | E |

## 12. Gizlilik, yasal metin, yapay zekâ

| No | Ne yap | Ne olmalı | Kim |
| --- | --- | --- | --- |
| H1 | Yeni bir alan varsa: ne topluyor, kim görüyor? | Yalnız gereken bilgi; başkaları görmüyor | E |
| H2 | Yeni çerez veya dış adres var mı? (F12 → Network ve Application) | Yok, ya da gizlilik metninde yazıyor | E |
| H3 | Künye, gizlilik metni ve kullanım şartlarını oku | Sitenin bugün yaptığını anlatıyor | E |
| H4 | Yeni metni iki dilde yüksek sesle oku | Aynı anlam; yazım hatası, yer tutucu veya iç not yok | E |
| H5 | Hukukçuda bekleyen bir metin değişti mi? | Değişmedi, ya da hukukçunun haberi var | E |
| H6 | Üyelerin yazabildiği yeni bir yer varsa | Topluluk kuralları kapsıyor; bildirme ve engelleme yolu var | E |
| H7 | Yapay zekâ özelliği değiştiyse | Üye yapay zekâ ile konuştuğunu görüyor, sınır ve uyarı yazıyor, yapay zekâ kaydı güncel | E |
| H8 | Fiyat, kredi veya ödeme değiştiyse | Hukuk incelemesi bitmeden yayına çıkmıyor | E |

## Yeni özellik için boş şablon

Özelliği isteyen kişi doldurur, beş dakika sürer. Koddan **önce**.

```
Özellik:            (bir cümle)
Kim kullanacak:     ziyaretçi / üye / uzman / yönetici
Normal yol:         1. … 2. … 3. …      → Ne olmalı: …
Yanlış giriş:       …                   → Ne olmalı: …
Boş durum:          henüz veri yokken   → Ne olmalı: …
Kim GÖREMEMELİ:     …
Kim YAPAMAMALI:     …
Almanca metni:      …
Bitti sayılması için: …
```

## Kasım 2026 test kataloğu nerede?

50 maddenin hepsi bu listede. Soldaki numaralar kataloğun, sağdakiler bu dosyanın.

| Katalog | Burada |
| --- | --- |
| A1–A5, otomatik kapılar | S5, S7, S8 ve `kontrol`'ün kendisi. A5'i `vercel.json` sağlıyor |
| B1–B12, kısa deneme | B1: elle her denemenin şartı (kırmızı SANDBOX çubuğu). B2: S1–S3 ve Y2. B3: Y4. B4–B6: U1, U4, U5, U10, Y5. B7: P1. B8: I10. B9: E7. B10: Y6, T2. B11: T12. B12: S1–S3 |
| C1–C9, veritabanı ve fonksiyon | V1–V9, aynı sırayla |
| D1–D9, güvenlik ve gizlilik | D1: S9. D2: S3, I4. D3: P8. D4: N1. D5: S4, T10. D6: H1. D7: E8. D8: H2. D9: S8 |
| E1–E8, yasal ve içerik | E1: H3. E2 ve E8: H4. E3: H5. E4: H6. E5 ve E6: H7. E7: H8 |
| F1–F7, cihaz ve tarayıcı | T1, T5, T6, T7, T8, T9, T11, aynı sırayla |

Katalogdaki iki kural da geçerli: canlıya kaçan her hata için buraya bir senaryo eklenir, bozuk çıkan yayın önce geri alınır, sebebi sonra aranır.
