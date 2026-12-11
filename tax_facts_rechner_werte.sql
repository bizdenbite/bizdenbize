-- ═════════════════════════════════════════════════════════════
-- TaxAbiBot — Werte für den Steuerrechner (tax_facts), Steuerjahre 2025 und 2026
--
-- VORAUSSETZUNG: tax_facts_migration.sql und tax_facts_value_num.sql sind gelaufen.
--
-- Die Werte stammen aus den Gesetzestexten (Links in source_url). Gegengelesen
-- am 11.12.2026: Tarif 2026 und Pendlerpauschale 2026 (gesetze-im-internet.de,
-- Steueränderungsgesetz 2025), Tarif 2025 und Soli-Freigrenzen 2025/2026
-- (Steuerfortentwicklungsgesetz, BR-Drs. 637/24).
-- Die sv_satz_*- und bbg_*-Werte (Sozialversicherung) braucht der Rechner nur
-- für eine grobe Schätzung, wenn der Nutzer seine Lohnsteuerbescheinigung nicht hat.
--
-- SCHRITT 1: diese Datei ausführen. Die Werte landen UNGEPRÜFT (verified_at NULL)
--            in der Tabelle; Bot und Rechner benutzen sie noch nicht.
-- SCHRITT 2: Werte mit den Links vergleichen, dann den Block "NACH PRÜFUNG" unten
--            mit Ihrem Namen ausführen. Erst dann rechnet der Rechner.
-- Mehrfach ausführbar: vorhandene Zeilen bekommen die Zahl (value_num) ergänzt.
-- ═════════════════════════════════════════════════════════════

INSERT INTO public.tax_facts
  (fact_key, tax_year, label_de, label_tr, value_text, value_num, note, source_name, source_url)
VALUES
  ('grundfreibetrag', 2025, 'Grundfreibetrag', 'Vergiden muaf temel tutar', '12.096 €', 12096, 'pro Person; bei Zusammenveranlagung doppelt', '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone2_ende', 2025, 'Tarif: Ende Zone 2', 'Tarife: 2. dilim sonu', '17.443 €', 17443, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone2_faktor', 2025, 'Tarif: Faktor Zone 2 (y)', 'Tarife: 2. dilim katsayısı', '932,30', 932.3, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone2_basis', 2025, 'Tarif: Basis Zone 2', 'Tarife: 2. dilim taban', '1.400', 1400, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone3_ende', 2025, 'Tarif: Ende Zone 3', 'Tarife: 3. dilim sonu', '68.480 €', 68480, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone3_faktor', 2025, 'Tarif: Faktor Zone 3 (z)', 'Tarife: 3. dilim katsayısı', '176,64', 176.64, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone3_basis', 2025, 'Tarif: Basis Zone 3', 'Tarife: 3. dilim taban', '2.397', 2397, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone3_konstante', 2025, 'Tarif: Konstante Zone 3', 'Tarife: 3. dilim sabit', '1.015,13', 1015.13, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone4_ende', 2025, 'Tarif: Ende Zone 4', 'Tarife: 4. dilim sonu', '277.825 €', 277825, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone4_satz', 2025, 'Tarif: Satz Zone 4', 'Tarife: 4. dilim oranı', '0,42', 0.42, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone4_abzug', 2025, 'Tarif: Abzug Zone 4', 'Tarife: 4. dilim indirimi', '10.911,92', 10911.92, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone5_satz', 2025, 'Tarif: Satz Zone 5', 'Tarife: 5. dilim oranı', '0,45', 0.45, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone5_abzug', 2025, 'Tarif: Abzug Zone 5', 'Tarife: 5. dilim indirimi', '19.246,67', 19246.67, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('soli_freigrenze', 2025, 'Freigrenze Solidaritätszuschlag', 'Dayanışma vergisi muafiyet sınırı', '19.950 € Einkommensteuer', 19950, 'Einzelveranlagung; bei Zusammenveranlagung doppelt', '§ 3 Abs. 3, § 4 SolZG 1995', 'https://www.gesetze-im-internet.de/solzg_1995/__3.html'),
  ('soli_satz', 2025, 'Solidaritätszuschlag Satz', 'Dayanışma vergisi oranı', '5,5 %', 5.5, NULL, '§ 4 SolZG 1995', 'https://www.gesetze-im-internet.de/solzg_1995/__4.html'),
  ('soli_milderung', 2025, 'Solidaritätszuschlag Milderungszone', 'Dayanışma vergisi geçiş oranı', '11,9 % des Unterschiedsbetrags', 11.9, NULL, '§ 4 SolZG 1995', 'https://www.gesetze-im-internet.de/solzg_1995/__4.html'),
  ('arbeitnehmer_pauschbetrag', 2025, 'Arbeitnehmer-Pauschbetrag', 'Çalışan götürü gider indirimi', '1.230 €', 1230, 'gilt automatisch, wenn Werbungskosten niedriger sind', '§ 9a EStG', 'https://www.gesetze-im-internet.de/estg/__9a.html'),
  ('entfernungspauschale_km1_20', 2025, 'Entfernungspauschale km 1–20', 'Yol götürü indirimi 1–20 km', '0,30 € je km', 0.3, 'einfache Strecke, je Arbeitstag', '§ 9 Abs. 1 Satz 3 Nr. 4 EStG', 'https://www.gesetze-im-internet.de/estg/__9.html'),
  ('entfernungspauschale_ab_km21', 2025, 'Entfernungspauschale ab km 21', 'Yol götürü indirimi 21. km’den itibaren', '0,38 € je km', 0.38, 'einfache Strecke, je Arbeitstag', '§ 9 Abs. 1 Satz 3 Nr. 4 EStG', 'https://www.gesetze-im-internet.de/estg/__9.html'),
  ('homeoffice_tag', 2025, 'Homeoffice-Pauschale pro Tag', 'Evden çalışma günlük götürü', '6 € pro Tag', 6, NULL, '§ 4 Abs. 5 Satz 1 Nr. 6c EStG', 'https://www.gesetze-im-internet.de/estg/__4.html'),
  ('homeoffice_hoechstbetrag', 2025, 'Homeoffice-Pauschale Höchstbetrag', 'Evden çalışma yıllık üst sınır', '1.260 € im Jahr', 1260, NULL, '§ 4 Abs. 5 Satz 1 Nr. 6c EStG', 'https://www.gesetze-im-internet.de/estg/__4.html'),
  ('sonderausgaben_pauschbetrag', 2025, 'Sonderausgaben-Pauschbetrag', 'Özel giderler götürü indirimi', '36 €', 36, 'bei Zusammenveranlagung 72 €', '§ 10c EStG', 'https://www.gesetze-im-internet.de/estg/__10c.html'),
  ('vorsorge_hoechstbetrag_sonstige', 2025, 'Höchstbetrag sonstige Vorsorgeaufwendungen (Arbeitnehmer)', 'Diğer sigorta primleri üst sınırı (çalışan)', '1.900 €', 1900, 'Basis-Kranken- und Pflegeversicherung immer voll', '§ 10 Abs. 4 EStG', 'https://www.gesetze-im-internet.de/estg/__10.html'),
  ('kirchensteuer_satz', 2025, 'Kirchensteuer-Satz (außer BY, BW)', 'Kilise vergisi oranı (BY, BW hariç)', '9 % der Einkommensteuer', 9, 'Landesrecht', 'Kirchensteuergesetze der Länder', 'https://www.bundesfinanzministerium.de/'),
  ('kirchensteuer_satz_by_bw', 2025, 'Kirchensteuer-Satz Bayern, Baden-Württemberg', 'Kilise vergisi oranı (Bavyera, Baden-Württemberg)', '8 % der Einkommensteuer', 8, 'Landesrecht', 'Kirchensteuergesetze BY, BW', 'https://www.bundesfinanzministerium.de/'),
  ('sv_satz_rv_an', 2025, 'Rentenversicherung Arbeitnehmeranteil (Schätzung)', 'Emeklilik sigortası çalışan payı (tahmin)', '9,3 %', 9.3, 'nur Schätzung, wenn Lohnsteuerbescheinigung fehlt', '§ 158 SGB VI', 'https://www.gesetze-im-internet.de/sgb_6/__158.html'),
  ('sv_satz_kv_an', 2025, 'Krankenversicherung Arbeitnehmeranteil inkl. ½ durchschn. Zusatzbeitrag (Schätzung)', 'Sağlık sigortası çalışan payı (tahmin)', '8,55 %', 8.55, 'nur Schätzung; tatsächlicher Zusatzbeitrag je Krankenkasse', '§§ 241, 242a SGB V', 'https://www.gesetze-im-internet.de/sgb_5/__241.html'),
  ('sv_satz_pv_an', 2025, 'Pflegeversicherung Arbeitnehmeranteil kinderlos (Schätzung)', 'Bakım sigortası çalışan payı (tahmin)', '2,40 %', 2.4, 'nur Schätzung; mit Kindern niedriger, in Sachsen höher', '§ 55 SGB XI', 'https://www.gesetze-im-internet.de/sgb_11/__55.html'),
  ('sv_satz_av_an', 2025, 'Arbeitslosenversicherung Arbeitnehmeranteil (Schätzung)', 'İşsizlik sigortası çalışan payı (tahmin)', '1,3 %', 1.3, 'nur Schätzung', '§ 341 SGB III', 'https://www.gesetze-im-internet.de/sgb_3/__341.html'),
  ('bbg_rv', 2025, 'Beitragsbemessungsgrenze Rentenversicherung (West/bundeseinheitlich)', 'Emeklilik sigortası prim tavanı', '96.600 € im Jahr', 96600, 'nur für die Schätzung', 'Sozialversicherungsrechengrößen-Verordnung', 'https://www.bundesregierung.de/'),
  ('bbg_kv', 2025, 'Beitragsbemessungsgrenze Kranken-/Pflegeversicherung', 'Sağlık/bakım sigortası prim tavanı', '66.150 € im Jahr', 66150, 'nur für die Schätzung', 'Sozialversicherungsrechengrößen-Verordnung', 'https://www.bundesregierung.de/'),
  ('grundfreibetrag', 2026, 'Grundfreibetrag', 'Vergiden muaf temel tutar', '12.348 €', 12348, 'pro Person; bei Zusammenveranlagung doppelt', '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone2_ende', 2026, 'Tarif: Ende Zone 2', 'Tarife: 2. dilim sonu', '17.799 €', 17799, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone2_faktor', 2026, 'Tarif: Faktor Zone 2 (y)', 'Tarife: 2. dilim katsayısı', '914,51', 914.51, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone2_basis', 2026, 'Tarif: Basis Zone 2', 'Tarife: 2. dilim taban', '1.400', 1400, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone3_ende', 2026, 'Tarif: Ende Zone 3', 'Tarife: 3. dilim sonu', '69.878 €', 69878, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone3_faktor', 2026, 'Tarif: Faktor Zone 3 (z)', 'Tarife: 3. dilim katsayısı', '173,10', 173.1, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone3_basis', 2026, 'Tarif: Basis Zone 3', 'Tarife: 3. dilim taban', '2.397', 2397, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone3_konstante', 2026, 'Tarif: Konstante Zone 3', 'Tarife: 3. dilim sabit', '1.034,87', 1034.87, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone4_ende', 2026, 'Tarif: Ende Zone 4', 'Tarife: 4. dilim sonu', '277.825 €', 277825, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone4_satz', 2026, 'Tarif: Satz Zone 4', 'Tarife: 4. dilim oranı', '0,42', 0.42, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone4_abzug', 2026, 'Tarif: Abzug Zone 4', 'Tarife: 4. dilim indirimi', '11.135,63', 11135.63, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone5_satz', 2026, 'Tarif: Satz Zone 5', 'Tarife: 5. dilim oranı', '0,45', 0.45, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('tarif_zone5_abzug', 2026, 'Tarif: Abzug Zone 5', 'Tarife: 5. dilim indirimi', '19.470,38', 19470.38, NULL, '§ 32a Abs. 1 EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html'),
  ('soli_freigrenze', 2026, 'Freigrenze Solidaritätszuschlag', 'Dayanışma vergisi muafiyet sınırı', '20.350 € Einkommensteuer', 20350, 'Einzelveranlagung; bei Zusammenveranlagung doppelt', '§ 3 Abs. 3, § 4 SolZG 1995', 'https://www.gesetze-im-internet.de/solzg_1995/__3.html'),
  ('soli_satz', 2026, 'Solidaritätszuschlag Satz', 'Dayanışma vergisi oranı', '5,5 %', 5.5, NULL, '§ 4 SolZG 1995', 'https://www.gesetze-im-internet.de/solzg_1995/__4.html'),
  ('soli_milderung', 2026, 'Solidaritätszuschlag Milderungszone', 'Dayanışma vergisi geçiş oranı', '11,9 % des Unterschiedsbetrags', 11.9, NULL, '§ 4 SolZG 1995', 'https://www.gesetze-im-internet.de/solzg_1995/__4.html'),
  ('arbeitnehmer_pauschbetrag', 2026, 'Arbeitnehmer-Pauschbetrag', 'Çalışan götürü gider indirimi', '1.230 €', 1230, 'gilt automatisch, wenn Werbungskosten niedriger sind', '§ 9a EStG', 'https://www.gesetze-im-internet.de/estg/__9a.html'),
  ('entfernungspauschale_km1_20', 2026, 'Entfernungspauschale km 1–20', 'Yol götürü indirimi 1–20 km', '0,38 € je km', 0.38, 'einfache Strecke, je Arbeitstag', '§ 9 Abs. 1 Satz 3 Nr. 4 EStG', 'https://www.gesetze-im-internet.de/estg/__9.html'),
  ('entfernungspauschale_ab_km21', 2026, 'Entfernungspauschale ab km 21', 'Yol götürü indirimi 21. km’den itibaren', '0,38 € je km', 0.38, 'einfache Strecke, je Arbeitstag', '§ 9 Abs. 1 Satz 3 Nr. 4 EStG', 'https://www.gesetze-im-internet.de/estg/__9.html'),
  ('homeoffice_tag', 2026, 'Homeoffice-Pauschale pro Tag', 'Evden çalışma günlük götürü', '6 € pro Tag', 6, NULL, '§ 4 Abs. 5 Satz 1 Nr. 6c EStG', 'https://www.gesetze-im-internet.de/estg/__4.html'),
  ('homeoffice_hoechstbetrag', 2026, 'Homeoffice-Pauschale Höchstbetrag', 'Evden çalışma yıllık üst sınır', '1.260 € im Jahr', 1260, NULL, '§ 4 Abs. 5 Satz 1 Nr. 6c EStG', 'https://www.gesetze-im-internet.de/estg/__4.html'),
  ('sonderausgaben_pauschbetrag', 2026, 'Sonderausgaben-Pauschbetrag', 'Özel giderler götürü indirimi', '36 €', 36, 'bei Zusammenveranlagung 72 €', '§ 10c EStG', 'https://www.gesetze-im-internet.de/estg/__10c.html'),
  ('vorsorge_hoechstbetrag_sonstige', 2026, 'Höchstbetrag sonstige Vorsorgeaufwendungen (Arbeitnehmer)', 'Diğer sigorta primleri üst sınırı (çalışan)', '1.900 €', 1900, 'Basis-Kranken- und Pflegeversicherung immer voll', '§ 10 Abs. 4 EStG', 'https://www.gesetze-im-internet.de/estg/__10.html'),
  ('kirchensteuer_satz', 2026, 'Kirchensteuer-Satz (außer BY, BW)', 'Kilise vergisi oranı (BY, BW hariç)', '9 % der Einkommensteuer', 9, 'Landesrecht', 'Kirchensteuergesetze der Länder', 'https://www.bundesfinanzministerium.de/'),
  ('kirchensteuer_satz_by_bw', 2026, 'Kirchensteuer-Satz Bayern, Baden-Württemberg', 'Kilise vergisi oranı (Bavyera, Baden-Württemberg)', '8 % der Einkommensteuer', 8, 'Landesrecht', 'Kirchensteuergesetze BY, BW', 'https://www.bundesfinanzministerium.de/'),
  ('sv_satz_rv_an', 2026, 'Rentenversicherung Arbeitnehmeranteil (Schätzung)', 'Emeklilik sigortası çalışan payı (tahmin)', '9,3 %', 9.3, 'nur Schätzung, wenn Lohnsteuerbescheinigung fehlt', '§ 158 SGB VI', 'https://www.gesetze-im-internet.de/sgb_6/__158.html'),
  ('sv_satz_kv_an', 2026, 'Krankenversicherung Arbeitnehmeranteil inkl. ½ durchschn. Zusatzbeitrag (Schätzung)', 'Sağlık sigortası çalışan payı (tahmin)', '8,75 %', 8.75, 'nur Schätzung; tatsächlicher Zusatzbeitrag je Krankenkasse', '§§ 241, 242a SGB V', 'https://www.gesetze-im-internet.de/sgb_5/__241.html'),
  ('sv_satz_pv_an', 2026, 'Pflegeversicherung Arbeitnehmeranteil kinderlos (Schätzung)', 'Bakım sigortası çalışan payı (tahmin)', '2,40 %', 2.4, 'nur Schätzung; mit Kindern niedriger, in Sachsen höher', '§ 55 SGB XI', 'https://www.gesetze-im-internet.de/sgb_11/__55.html'),
  ('sv_satz_av_an', 2026, 'Arbeitslosenversicherung Arbeitnehmeranteil (Schätzung)', 'İşsizlik sigortası çalışan payı (tahmin)', '1,3 %', 1.3, 'nur Schätzung', '§ 341 SGB III', 'https://www.gesetze-im-internet.de/sgb_3/__341.html'),
  ('bbg_rv', 2026, 'Beitragsbemessungsgrenze Rentenversicherung (West/bundeseinheitlich)', 'Emeklilik sigortası prim tavanı', '101.400 € im Jahr', 101400, 'nur für die Schätzung', 'Sozialversicherungsrechengrößen-Verordnung', 'https://www.bundesregierung.de/'),
  ('bbg_kv', 2026, 'Beitragsbemessungsgrenze Kranken-/Pflegeversicherung', 'Sağlık/bakım sigortası prim tavanı', '69.750 € im Jahr', 69750, 'nur für die Schätzung', 'Sozialversicherungsrechengrößen-Verordnung', 'https://www.bundesregierung.de/')
ON CONFLICT (fact_key, tax_year) DO UPDATE
  SET value_num = EXCLUDED.value_num
  WHERE public.tax_facts.value_num IS NULL;

-- Unterhalt in die Türkei (§ 33a Abs. 1 Satz 6 EStG): Der Höchstbetrag wird nach der
-- Ländergruppe des Wohnsitzstaats gekürzt (1, 3/4, 1/2 oder 1/4). Die Einteilung ändert
-- das BMF regelmäßig. Erst wenn Sie den aktuellen Faktor für die Türkei geprüft haben,
-- diese Zeile ausfüllen und ausführen; ohne sie rechnet der Rechner Unterhalt nicht ein:
--
-- INSERT INTO public.tax_facts (fact_key, tax_year, label_de, label_tr, value_text, value_num, note, source_name, source_url, verified_by, verified_at)
-- VALUES ('unterhalt_faktor_tuerkei', 2026, 'Ländergruppen-Faktor Türkei (Unterhalt)', 'Türkiye ülke grubu katsayısı (nafaka/destek)',
--         '<z. B. 1/2>', <z. B. 0.5>, 'kürzt Höchstbetrag und anrechnungsfreien Betrag', 'BMF-Schreiben Ländergruppeneinteilung', 'https://www.bundesfinanzministerium.de/', '<Ihr Name>', now());

-- ─────────────────────────────────────────────────────────────
-- NACH PRÜFUNG ausführen ('<Ihr Name>' ersetzen):
--
-- UPDATE public.tax_facts
--    SET verified_by = '<Ihr Name>', verified_at = now()
--  WHERE verified_at IS NULL
--    AND tax_year IN (2025, 2026)
--    AND fact_key IN ('arbeitnehmer_pauschbetrag', 'bbg_kv', 'bbg_rv', 'entfernungspauschale_ab_km21', 'entfernungspauschale_km1_20', 'grundfreibetrag', 'homeoffice_hoechstbetrag', 'homeoffice_tag', 'kirchensteuer_satz', 'kirchensteuer_satz_by_bw', 'soli_freigrenze', 'soli_milderung', 'soli_satz', 'sonderausgaben_pauschbetrag', 'sv_satz_av_an', 'sv_satz_kv_an', 'sv_satz_pv_an', 'sv_satz_rv_an', 'tarif_zone2_basis', 'tarif_zone2_ende', 'tarif_zone2_faktor', 'tarif_zone3_basis', 'tarif_zone3_ende', 'tarif_zone3_faktor', 'tarif_zone3_konstante', 'tarif_zone4_abzug', 'tarif_zone4_ende', 'tarif_zone4_satz', 'tarif_zone5_abzug', 'tarif_zone5_satz', 'vorsorge_hoechstbetrag_sonstige');
-- ─────────────────────────────────────────────────────────────
