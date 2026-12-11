-- Kütüphane: Türkçe Form-Rehber (Steuerjahr 2025) als Ressourcen eintragen.
-- Im Supabase SQL Editor komplett ausführen. Kann gefahrlos mehrfach laufen.
-- Hinweis: resources_migration.sql leert die Tabelle (TRUNCATE). Wird sie neu
-- ausgeführt, danach diese Datei ebenfalls erneut ausführen.
BEGIN;
DELETE FROM public.resources WHERE url LIKE '/form-rehberi%';
INSERT INTO public.resources
  (title, source, description, url, type, category, lang, last_verified, caution, is_official, sort_order)
VALUES
('Vergi formları Türkçe rehber 2025 — genel bakış','BizdenBize · TaxAbiBot',
 'Alman gelir vergisi beyannamesindeki tüm formların Türkçe rehberleri tek sayfada: hangi form kime lazım, her alan ne demek.',
 '/form-rehberi.html','guide','tax',ARRAY['TR','DE'],'2026-12-11',
 'Örnek ve çeviri yardımıdır; resmi form değildir, Finanzamt''a verilmez. Beyanname Almanca olarak ELSTER''de verilir.',false,1),
('ESt 1 A 2025 — Türkçe form rehberi (Ana form)','BizdenBize · TaxAbiBot',
 'Kişisel bilgiler, medeni durum, banka hesabı, işsizlik/hastalık parası. Almanca alan adı, Türkçe karşılığı, ne yazılır ve bilgi nereden alınır.',
 '/form-rehberi-est-1-a.html','guide','tax',ARRAY['TR','DE'],'2026-12-11',
 'Örnek ve çeviri yardımıdır; resmi form değildir, Finanzamt''a verilmez. Beyanname Almanca olarak ELSTER''de verilir.',false,2),
('Anlage N 2025 — Türkçe form rehberi (Maaş geliri)','BizdenBize · TaxAbiBot',
 'Brüt maaş, kesilen vergi, işe gidiş geliş, iş giderleri, evden çalışma. Almanca alan adı, Türkçe karşılığı, ne yazılır ve bilgi nereden alınır.',
 '/form-rehberi-anlage-n.html','guide','tax',ARRAY['TR','DE'],'2026-12-11',
 'Örnek ve çeviri yardımıdır; resmi form değildir, Finanzamt''a verilmez. Beyanname Almanca olarak ELSTER''de verilir.',false,3),
('Anlage Vorsorgeaufwand 2025 — Türkçe form rehberi (Sigorta primleri)','BizdenBize · TaxAbiBot',
 'Emeklilik, sağlık, bakım ve işsizlik sigortası primleri. Almanca alan adı, Türkçe karşılığı, ne yazılır ve bilgi nereden alınır.',
 '/form-rehberi-vorsorgeaufwand.html','guide','tax',ARRAY['TR','DE'],'2026-12-11',
 'Örnek ve çeviri yardımıdır; resmi form değildir, Finanzamt''a verilmez. Beyanname Almanca olarak ELSTER''de verilir.',false,4),
('Anlage Sonderausgaben 2025 — Türkçe form rehberi (Özel giderler)','BizdenBize · TaxAbiBot',
 'Bağışlar, kilise vergisi, ilk meslek eğitimi, eski eşe nafaka. Almanca alan adı, Türkçe karşılığı, ne yazılır ve bilgi nereden alınır.',
 '/form-rehberi-sonderausgaben.html','guide','tax',ARRAY['TR','DE'],'2026-12-11',
 'Örnek ve çeviri yardımıdır; resmi form değildir, Finanzamt''a verilmez. Beyanname Almanca olarak ELSTER''de verilir.',false,5),
('Anlage Haushaltsnahe Aufwendungen 2025 — Türkçe form rehberi (Ev hizmetleri ve usta işleri)','BizdenBize · TaxAbiBot',
 'Temizlik, bahçe, usta faturaları, yan gider hesabı. Vergiden doğrudan %20 indirim. Almanca alan adı, Türkçe karşılığı, ne yazılır ve bilgi nereden alınır.',
 '/form-rehberi-haushaltsnahe-aufwendungen.html','guide','tax',ARRAY['TR','DE'],'2026-12-11',
 'Örnek ve çeviri yardımıdır; resmi form değildir, Finanzamt''a verilmez. Beyanname Almanca olarak ELSTER''de verilir.',false,6),
('Anlage Außergewöhnliche Belastungen 2025 — Türkçe form rehberi (Olağanüstü yükler)','BizdenBize · TaxAbiBot',
 'Engellilik ve bakım götürüsü, hastalık ve cenaze masrafları. Almanca alan adı, Türkçe karşılığı, ne yazılır ve bilgi nereden alınır.',
 '/form-rehberi-aussergewoehnliche-belastungen.html','guide','tax',ARRAY['TR','DE'],'2026-12-11',
 'Örnek ve çeviri yardımıdır; resmi form değildir, Finanzamt''a verilmez. Beyanname Almanca olarak ELSTER''de verilir.',false,7),
('Anlage Unterhalt 2025 — Türkçe form rehberi (Yakınlara destek)','BizdenBize · TaxAbiBot',
 'Türkiye''deki anne-baba veya eşe gönderilen para ve gereken belgeler. Almanca alan adı, Türkçe karşılığı, ne yazılır ve bilgi nereden alınır.',
 '/form-rehberi-unterhalt.html','guide','tax',ARRAY['TR','DE'],'2026-12-11',
 'Örnek ve çeviri yardımıdır; resmi form değildir, Finanzamt''a verilmez. Beyanname Almanca olarak ELSTER''de verilir.',false,8),
('Anlage Kind 2025 — Türkçe form rehberi (Çocuklar)','BizdenBize · TaxAbiBot',
 'Çocuk bilgileri, kreş masrafları, tek ebeveyn indirimi, okul ücreti. Almanca alan adı, Türkçe karşılığı, ne yazılır ve bilgi nereden alınır.',
 '/form-rehberi-kind.html','guide','tax',ARRAY['TR','DE'],'2026-12-11',
 'Örnek ve çeviri yardımıdır; resmi form değildir, Finanzamt''a verilmez. Beyanname Almanca olarak ELSTER''de verilir.',false,9);
COMMIT;
