-- BizdenBize 75: Türkiye'ye nafaka için ülke grubu oranı
--
-- NE YAPAR   Vergi hesabına bir değer ekler: Türkiye'deki yakına destekte üst sınırın yarısı düşülebilir (3. ülke grubu).
--            Kaynak: BMF yazısı, 2 Aralık 2025, "Ländergruppeneinteilung ab 1. Januar 2025"; 23 Kasım 2026 tarihli yeni yazıda Türkiye değişmedi.
-- NE YAPMAZ  Değeri kullanıma açmaz: hesap yalnız bir insanın onayladığı değeri kullanır. Onay için en alttaki satır.
-- SIRA       10-temel.sql'den sonra, istenen zamanda. Önce sandbox, sonra canlı. Birden çok kez çalıştırılabilir.
-- GERİ ALMA  75-vergi-degerleri-geri-al.sql

begin;

insert into public.tax_facts (fact_key, tax_year, label_de, label_tr, value_text, value_num, note, source_name, source_url)
values
  ('unterhalt_faktor_tuerkei', 2025, 'Ländergruppen-Faktor Türkei (Unterhalt)', 'Türkiye ülke grubu katsayısı (nafaka/destek)', '1/2', 0.5,
   'kürzt Höchstbetrag und anrechnungsfreien Betrag', 'BMF-Schreiben vom 02.12.2025, Ländergruppeneinteilung', 'https://www.bundesfinanzministerium.de/'),
  ('unterhalt_faktor_tuerkei', 2026, 'Ländergruppen-Faktor Türkei (Unterhalt)', 'Türkiye ülke grubu katsayısı (nafaka/destek)', '1/2', 0.5,
   'kürzt Höchstbetrag und anrechnungsfreien Betrag', 'BMF-Schreiben vom 23.11.2026, Ländergruppeneinteilung', 'https://www.bundesfinanzministerium.de/')
on conflict (fact_key, tax_year) do nothing;

commit;

-- KONTROL (yalnız okur)
select tax_year, value_text, value_num, verified_by, verified_at from public.tax_facts where fact_key = 'unterhalt_faktor_tuerkei' order by tax_year;

-- ONAY: kaynağa bakan kişi kendi adını yazıp çalıştırır, hesap ancak ondan sonra bu değeri kullanır.
-- update public.tax_facts set verified_by = '<adınız>', verified_at = now() where fact_key = 'unterhalt_faktor_tuerkei' and verified_at is null;
