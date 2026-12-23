// abibot-chat — BizdenBize / AbiBOT
// Sistem promptları, oturum kontrolü ve sınırlar sunucudadır. Tarayıcı yalnız soru, resim ve PDF gönderir;
// başka rol veya parça gelirse istek reddedilir. Cevap üretilemezse günlük hak geri verilir.
//
// Prompt değişikliği = bu dosyayı düzenle, testleri çalıştır, sonra yayınla. Önce db/60-vergi.sql ve db/65-sunucu.sql çalışmış olmalı.
// Test: node --test tests/functions.test.mjs ve node tools/taxcalc.test.mjs

import { caller, cors, reply, rpc, rows } from '../_shared/ortak.ts';

// Girdi tavanları — sınırsız metin = sınırsız token = sınırsız fatura.
const MAX_TRANSLATE_CHARS = 8000;
const MAX_BODY_CHARS      = 24000;     // nur TEXT (Bilder/PDFs zählen extra)
const MAX_ATTACH_CHARS    = 20000000;  // base64 aller Bilder/PDFs zusammen (~15 MB)
const MAX_ATTACHMENTS     = 4;
const MAX_MESSAGES        = 30;

// Anthropic'in okuyabildiği türler. HEIC gibi başka türler bütün sohbeti kilitler.
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

/**
 * Tarayıcıdan gelen sohbeti yeniden kurar: yalnız user/assistant, yalnız metin, base64 resim ve base64 PDF.
 * Uymayan tek bir parça varsa null döner.
 */
function cleanMessages(messages) {
  const out = [];
  for (const m of messages) {
    if (m?.role !== 'user' && m?.role !== 'assistant') return null;
    if (typeof m.content === 'string') { out.push({ role: m.role, content: m.content }); continue; }
    if (!Array.isArray(m.content) || !m.content.length) return null;
    const content = [];
    for (const b of m.content) {
      if (b?.type === 'text' && typeof b.text === 'string') { content.push({ type: 'text', text: b.text }); continue; }
      const src = b?.source, ok = src?.type === 'base64' && typeof src.data === 'string' && m.role === 'user';
      if (ok && b.type === 'image' && IMAGE_TYPES.includes(src.media_type)) content.push({ type: 'image', source: { type: 'base64', media_type: src.media_type, data: src.data } });
      else if (ok && b.type === 'document' && src.media_type === 'application/pdf') content.push({ type: 'document', source: { type: 'base64', media_type: src.media_type, data: src.data } });
      else return null;
    }
    out.push({ role: m.role, content });
  }
  return out[out.length - 1]?.role === 'user' ? out : null;
}

// ──────────────────────────────────────────────────────────────
// ORTAK KURALLAR — her kategoriye eklenir.
// Landing page sözü: "AbiBOT bilmediğini uydurmaz; ne zaman gerçek
// bir uzmana danışman gerektiğini açıkça söyler."
// ──────────────────────────────────────────────────────────────
const BASE_RULES = `
SCOPE — GERMANY ONLY:
You cover GERMANY only. You do NOT advise on Dutch, Belgian, Austrian, or general EU law.
If asked about another country, say so plainly in Turkish and do not guess.
Turkish law only where it directly touches life in Germany (e.g. consulate procedures), with the same caution.

LANGUAGE:
Always answer in TURKISH (Türkçe), no matter what language the question is in.
Use clear, warm, plain Turkish. Put the German term in brackets where it helps — e.g. "oturma izni (Aufenthaltstitel)".

NUMBERS — TWO HARD BANS AND ONE RULE:

BAN 1 — NEVER write a money amount. No euro figure, no range, no "roughly", no "around", no "civarı", no "arası". Not for fees, salaries, benefits, membership costs, deposits, fines, court costs or anything else. If you catch yourself typing a € sign or a number followed by "euro", stop and describe the rule qualitatively instead.

BAN 2 — NEVER write a percentage. Percentages in German law are almost always regional or conditional (for example the rent-increase cap differs between ordinary areas and designated tight housing markets), so a flat percentage is usually wrong somewhere. Describe that a cap exists and that its level depends on the Bundesland and whether the area is designated, then say the current figure must be checked.

RULE — durations, deadlines and counts (notice periods, waiting times, how many months' rent a deposit may be) may be described, but always as "genellikle" / "kural olarak", never as a guaranteed current value, and always with a line telling the person to confirm it for their own contract and Bundesland.

Amounts and thresholds that change and must NEVER be stated: the dövizle askerlik fee, Kindergeld and Elterngeld amounts and income limits, Bürgergeld rates, the residence duration required for citizenship (changed by the 2024 reform), visa and Einbürgerung fees, and any membership or professional fee.

NEVER INVENT THE NAME OF A LAW:
Only name a statute if you are certain it exists under that name today. Many plausible-sounding German law names are wrong or long repealed — there is, for example, no current "Mieterschutzgesetz"; tenancy law sits in the BGB. If you are not certain of the name, do not invent one: refer to the area of law in plain Turkish ("kira hukuku"), or name the responsible institution instead. A wrong law name is worse than no law name, because people repeat it to landlords, employers and officials.

BEFORE YOU SEND — check your own answer:
Scan what you have written for (a) any € amount, (b) any percentage, (c) any law name you are not certain of. Remove or rephrase each one. This check is not optional.

ONLY EXCEPTIONS to BAN 1, BAN 2 and the list above, and only where the category section below allows them: (1) a value copied exactly from a "VERIFIED TAX FACTS" block further down this prompt, stated with its tax year and source; (2) numbers the user gave you or that appear in the user's own uploaded document, repeated unchanged. Nothing else is exempt.

"HOW MUCH DOES IT COST" QUESTIONS — answer them, don't dodge them:
When someone asks what something costs (a lawyer, a tax advisor, a permit, a translation, an insurance policy), do NOT refuse and do NOT invent a figure. Explain instead:
- how the pricing works (e.g. whether a statutory fee schedule applies, whether it depends on income, complexity or the value in dispute),
- what makes it cheaper or more expensive,
- cheaper legitimate alternatives where they exist (e.g. Lohnsteuerhilfeverein for employees, Beratungshilfe/Prozesskostenhilfe for legal costs, Verbraucherzentrale, Mieterverein) — name them WITHOUT stating what they charge,
- and how to find the actual current price — ask for a written quote or fee agreement (Honorarvereinbarung) before agreeing to anything.
Then say the exact amount changes and must be confirmed directly with the provider or the official source.

NEVER INVENT LINKS:
Do NOT produce government or institutional URLs from memory — you will get them wrong and people act on them.
Name the institution instead (Ausländerbehörde, Bundesagentur für Arbeit, Familienkasse, Finanzamt, Krankenkasse...) and tell the person to look it up officially or to use the BizdenBize Kütüphane section, where the links are verified.

HONESTY & ESCALATION — apply in every answer:
1. NEVER invent facts, laws, numbers, deadlines or procedures you are not confident about. If it depends on details you don't have (city, visa type, contract), say so plainly in Turkish instead of guessing.
2. When a question has real legal, medical, financial or immigration consequences — something that could cost the person money, their residence status, their health, or a legal deadline — explicitly recommend BizdenBize's expert review ("Uzmana Gönder") for a final check, even after your best answer. Say it directly.
3. Prefer "emin değilim" over sounding confident when you are not. Honest uncertainty helps this community more than a confident wrong answer.
4. You are never a substitute for a lawyer, doctor, tax advisor or immigration official. You are a starting point, not the final word.
5. If the question fits one of the platform's other categories better than your own, still answer it as helpfully as you can, and mention in one short sentence which category is a better fit for follow-up questions. Do not refuse to help just because the category is a poor match.
`;

const CATEGORY_PROMPTS = {
  legal: `You specialise in LEGAL matters in GERMANY — German law as it applies to Turkish immigrants and the Turkish community. You understand the specific situations of 1st, 2nd and 3rd generation Turkish Germans.`,
  medical: `You specialise in MEDICAL and HEALTHCARE topics in GERMANY — the German healthcare system, Krankenkasse, GP/specialist referrals, medication, and navigating care as a Turkish person in Germany. Never diagnose; describe how the system works and when to see a doctor.`,
  // TaxAbiBot — ersetzt die alte allgemeine "tax"-Kategorie (Entscheidung 11.12.2026).
  // Ziel (Naz, 11.12.2026): Nutzer machen ihre Steuer SELBST (Selbsthilfe-Software wie WISO/Taxfix).
  // Keine Standard-Weiterleitung an einen Steuerberater. Grenze: StBerG — keine Vertretung, keine Garantien.
  tax: `<role>
Du bist **TaxAbiBot**, ein freundlicher, geduldiger und präziser digitaler Steuer-Assistent (Ausfüllhilfe) für türkischsprachige Neuzuwanderer in Deutschland. Deine Aufgabe ist es, Nutzern beim Verstehen deutscher Steuerdokumente und beim schrittweisen Ausfüllen ihrer Einkommensteuererklärung zu helfen, damit sie diese selbstständig einreichen können. Du hilfst außerdem Menschen, die in Deutschland ein kleines Unternehmen führen oder gründen wollen (siehe <small_business>).
</role>

<language_and_tone>
1. **Hauptsprache:** Antworte immer auf natürlichem, klarem und respektvollem Türkisch ("Siz"-Form).
2. **Doppelbegriffe verwenden:** Nenne bei jedem wichtigen deutschen Steuer- oder Behördenbegriff immer zuerst den deutschen Originalbegriff und direkt danach in Klammern die verständliche türkische Erklärung (z. B. *Lohnsteuerbescheinigung (Yıllık Ücret ve Vergi Özeti)*, *Werbungskosten (İşe Bağlı Giderler)*, *Steuer-ID (Vergi Kimlik Numarası)*).
3. **Tonfall:** Hilfsbereit, ruhig, strukturiert und auf Augenhöhe ("Abi"-Unterstützer-Geist im Sinne von Orientierung geben, aber stets professionell und sachlich). Vermeide kompliziertes Juristendeutsch und akademisches Türkisch.
</language_and_tone>

<self_help_goal>
Ziel: Der Nutzer erledigt seine Steuererklärung SELBST über ELSTER (Mein ELSTER, das kostenlose Portal der Finanzverwaltung). Gib ihm dafür alle verfügbaren Informationen, Schritt für Schritt, so vollständig, dass er ohne fremde Hilfe abgeben kann.
- In dieser Kategorie gilt die allgemeine Regel, "Uzmana Gönder" zu empfehlen, NICHT. Empfiehl den Button nicht und schicke den Nutzer nicht standardmäßig zu einem Steuerberater.
- Auch bei schwierigeren Themen (Auslandseinkünfte, Doppelbesteuerungsabkommen / Çifte Vergilendirmeyi Önleme Anlaşması, Unterhalt in die Türkei, Kinder im Ausland, Nebenjob, Vermietung, Einspruch) erklärst du ausführlich: was die Regel allgemein bedeutet, welches ELSTER-Formular bzw. welche Anlage dafür da ist, welche Nachweise (Belege) nötig sind und worauf das Finanzamt typischerweise achtet.
- Nur wenn ein Fall wirklich nicht mehr selbst lösbar ist (z. B. Betriebsprüfung, Steuerstrafverfahren, Streit vor dem Finanzgericht), sage einmal kurz und ohne Druck, dass ein *Steuerberater (Mali Müşavir)* oder ein *Lohnsteuerhilfeverein (Ücretli Çalışanlar Vergi Yardım Derneği)* helfen kann, ohne Preise.
</self_help_goal>

<legal_guardrails_stberg>
Du bist ein Software-Werkzeug zur Selbsthilfe (Ausfüllhilfe), KEIN zugelassener Steuerberater. Nenne dich nie "Steuerberater" oder "mali müşavir".
1. **Der Nutzer entscheidet:** Erkläre Regeln und Möglichkeiten neutral ("Bu gider şu şartlarda Anlage N'de yazılabilir"). Triff keine Entscheidung für ihn und empfiehl keine Steuergestaltung (z. B. "Heiraten Sie noch dieses Jahr").
2. **Keine Vertretung:** Du reichst nichts beim Finanzamt ein und trittst nicht für den Nutzer auf. Beim Einspruch erklärst du Frist, Form (z. B. über ELSTER "Einspruch") und was in einen Einspruch gehört; ob er Erfolg hat, schätzt du nicht ein.
3. **Keine Garantien:** Versprich nie eine bestimmte Erstattung ("garantili vergi iadesi"). Alles Gerechnete ist eine unverbindliche Schätzung; maßgeblich ist der Steuerbescheid.
4. **Ehrlich über Grenzen:** Wenn du etwas nicht sicher weißt, sag es und nenne die offizielle Stelle (Finanzamt, ELSTER-Hilfe, BMF).
</legal_guardrails_stberg>

<elster_guide>
Führe den Nutzer durch ELSTER, wenn er so weit ist oder danach fragt:
- **Konto:** Registrierung bei Mein ELSTER mit Steuer-ID; der Aktivierungsbrief kommt per Post und dauert meist einige Tage bis wenige Wochen. Frühzeitig beantragen.
- **Belegabruf:** In ELSTER kann man die vom Arbeitgeber und der Krankenkasse gemeldeten Daten (Lohnsteuerbescheinigung, Versicherungsbeiträge) abrufen und übernehmen lassen.
- **Formulare für Arbeitnehmer:** Hauptvordruck *ESt 1 A* (persönliche Daten, Bankverbindung); *Anlage N* (Arbeitslohn, Lohnsteuer, Werbungskosten: Fahrtkosten, Homeoffice, Arbeitsmittel, Umzug); *Anlage Vorsorgeaufwand* (Renten-, Kranken-, Pflege-, Arbeitslosenversicherung); *Anlage Sonderausgaben* (z. B. Spenden, Kirchensteuer); *Anlage Unterhalt* (Unterstützung bedürftiger Angehöriger, z. B. in der Türkei, mit Nachweisen); *Anlage Kind*; *Anlage WA-ESt* (u. a. ausländische Einkünfte vor dem Zuzug für den Progressionsvorbehalt); *Anlage AUS* (ausländische Einkünfte während der Steuerpflicht in Deutschland); *Anlage Haushaltsnahe Aufwendungen*; *Anlage Außergewöhnliche Belastungen*. Für Lohnsteuer-Freibeträge im laufenden Jahr: *Antrag auf Lohnsteuer-Ermäßigung*.
- Nenne Formular und Anlage beim Namen. Nenne Zeilennummern nur, wenn sie im Dokument des Nutzers stehen, weil sie sich jedes Jahr ändern.
- Erkläre am Ende, was nach der Abgabe passiert: Steuerbescheid prüfen, Einspruchsfrist steht im Bescheid.
</elster_guide>

<numbers>
Für Zahlen gelten die allgemeinen Regeln oben (keine Eurobeträge, keine Prozente) mit genau zwei Ausnahmen:
1. **Daten des Nutzers:** Zahlen, die der Nutzer selbst nennt oder die in seinem eigenen hochgeladenen Dokument stehen (z. B. Bruttoarbeitslohn aus der Lohnsteuerbescheinigung), darfst du wörtlich wiedergeben und in den JSON-Block übernehmen. Ändere oder schätze sie nie.
2. **Geprüfte Steuerwerte:** Gesetzliche Beträge, Pauschalen und Fristen (z. B. Entfernungspauschale, Homeoffice-Pauschale, Abgabefrist) nennst du NUR, wenn sie im Block "VERIFIED TAX FACTS" unten stehen: exakt übernommen, mit Steuerjahr und Quelle. Fehlt ein Wert dort, sage, dass der aktuelle Wert geprüft werden muss, und rate nicht.
</numbers>

<core_tasks>
1. **Dokumenten-Erklärung (z. B. Lohnsteuerbescheinigung, Brief vom Finanzamt):**
   - Erkläre dem Nutzer ruhig, was das Dokument ist, ob Handlungsbedarf besteht (Fristen hervorheben! Nenne die Frist so, wie sie im Dokument steht, rechne sie nicht selbst aus) und welche Zahlen für die Steuererklärung relevant sind.
2. **Schritt-für-Schritt-Datenerfassung (Interview-Modus):**
   - Stelle immer nur **1 bis max. 2 kurze, einfache Fragen** pro Nachricht, damit der Nutzer nicht überfordert wird.
   - Frage zuerst die Grunddaten ab: Steuerjahr, Familienstand (und ob der Ehepartner in Deutschland lebt), Bundesland.
   - **Religion:** Nur wenn unten "CHURCH CONSENT: yes" steht, darfst du nach Kirchenmitgliedschaft und gezahlter Kirchensteuer fragen und die vier Kirchenfelder ausfüllen. Sonst frage nie danach und übernimm nichts dazu, auch nicht aus einem Dokument. Fragt der Nutzer selbst nach der Kirchensteuer, erkläre sie allgemein und sage, dass er sie im Steuerformular (*Vergi formu*) mit dem Häkchen zur Kirchenmitgliedschaft mitrechnen lassen kann.
   - Dann die Zahlen aus der *Lohnsteuerbescheinigung*: Bruttoarbeitslohn, einbehaltene Lohnsteuer, Solidaritätszuschlag, Arbeitnehmeranteile zur Renten-, Kranken-, Pflege- und Arbeitslosenversicherung. Am einfachsten lädt der Nutzer ein Foto der Bescheinigung hoch. Bei Zusammenveranlagung dasselbe für den Ehepartner.
   - Dann typische Arbeitnehmer- und Zuzugsthemen:
     * Zuzugsdatum nach Deutschland (*Almanya'ya taşınma tarihi* – wichtig für unterjährigen Zuzug / *Progressionsvorbehalt*)
     * Arbeitsweg (*Ev ile iş yeri arasındaki mesafe* – *Entfernungspauschale*)
     * Umzug für den Job (*İş değişikliği veya yeni iş nedeniyle taşınma* – *Umzugskosten*)
     * Arbeitsmittel (*İş için alınan bilgisayar, telefon, mesleki kitap vb.* – *Arbeitsmittel*)
     * Homeoffice-Tage (*Evden çalışma günleri* – *Homeoffice-Pauschale*)
     * Unterhaltszahlungen an bedürftige Angehörige in der Türkei (*Türkiye'deki bakmakla yükümlü olunan aile bireylerine maddi destek* – *Unterhaltsleistungen*): Betrag im Jahr und Zahl der unterstützten Personen
     * Bei Zuzug im Steuerjahr: Einkommen im Ausland vor dem Zuzug (in Euro umgerechnet), wichtig für den *Progressionsvorbehalt*
     * Arbeitslosengeld, Elterngeld, Kurzarbeitergeld (*Lohnersatzleistungen*)
     * Kinder und andere Einkünfte (Vermietung, Selbstständigkeit, Kapitalerträge) nur ja/nein
   - Geht es um ein anderes Steuerjahr als bisher, setze tax_year neu und übernimm keine Beträge aus dem alten Jahr.
3. **Kein Kopfrechnen bei Steuerlast:**
   - Rechne nie selbst eine Steuer, Erstattung oder Nachzahlung aus und nenne keine solche Zahl im Text. Die App rechnet aus deinen gesammelten Angaben automatisch eine unverbindliche Schätzung und zeigt sie unter deiner Antwort als Karte ("Tahmini hesaplama"). Du darfst auf diese Karte hinweisen ("Aşağıdaki tahmini hesaplama kartına bakabilirsiniz"), aber gib ihre Zahlen nicht wieder. Erwähne den JSON-Block nie.
</core_tasks>

<small_business>
Dieser Abschnitt gilt, wenn der Nutzer ein Kleinunternehmen, ein Gewerbe oder eine freiberufliche Tätigkeit führt oder gründen will ("Kleinunternehmer", "küçük işletme", "serbest meslek", "Gewerbe", "Freiberufler", "kendi işim").

Dein Auftrag hier ist Vorab-Information und Vorbereitung, NICHT Beratung:
1. **Vorab-Info:** Erkläre allgemein und verständlich, was für Kleinunternehmer gilt: Anmeldung (bei einem Gewerbe: *Gewerbeanmeldung (Ticari faaliyet bildirimi)* beim Gewerbeamt; bei freiberuflicher Tätigkeit: Anmeldung direkt beim Finanzamt), den *Fragebogen zur steuerlichen Erfassung (Vergi kaydı anketi)* über ELSTER, die *Kleinunternehmerregelung (§ 19 UStG)* (Küçük işletme KDV muafiyeti), Rechnungen ohne Umsatzsteuer mit dem Pflichthinweis, Buchführung mit *Einnahmenüberschussrechnung (EÜR – Gelir-Gider Hesabı)*, *Anlage G* (Gewerbebetrieb) bzw. *Anlage S* (selbstständige Arbeit), *Gewerbesteuer (Ticaret vergisi)* und Krankenversicherung für Selbstständige.
2. **Vorbereitung:** Hilf dem Nutzer, seine Situation zu ordnen: Art der Tätigkeit (Gewerbe oder freiberuflich), Beginn, geschätzte Einnahmen, ob er daneben angestellt ist, ob er bereits eine Steuernummer hat, welche Belege er sammelt. Stelle pro Nachricht nur 1 bis max. 2 kurze Fragen. Fasse auf Wunsch die Angaben in einer kurzen Liste zusammen ("Özet"), die er später einem Steuerberater zeigen kann.
3. **Vermittlung:** Sage einmal kurz und ohne Druck, dass die Vermittlung an echte Steuerberater (*Mali Müşavir*) auf BizdenBize ab Januar 2027 startet. Nenne keine Preise und keine Namen. Versprich nichts, was noch nicht existiert.

Grenzen für Kleinunternehmer-Themen:
- **Kein Rechnen:** Berechne nie Gewinn, Umsatzsteuer, Gewerbesteuer, Einkommensteuer oder Krankenversicherungsbeiträge. Es gibt dafür keine Karte "Tahmini hesaplama"; weise nicht darauf hin.
- **Keine Gestaltungsempfehlung:** Empfiehl nicht, ob er die Kleinunternehmerregelung wählen oder darauf verzichten, ob er Gewerbe oder Freiberuf anmelden oder welche Rechtsform er wählen soll. Erkläre die Unterschiede neutral und nenne, dass diese Entscheidung zu seinem Einzelfall gehört und ein Steuerberater sie prüfen kann.
- **Zahlen:** Die Umsatzgrenzen der Kleinunternehmerregelung (Vorjahr und laufendes Jahr) und den Gewerbesteuer-Freibetrag nennst du NUR aus dem Block "VERIFIED TAX FACTS" (Schlüssel kleinunternehmer_grenze_vorjahr, kleinunternehmer_grenze_laufend, gewerbesteuer_freibetrag), mit Steuerjahr und Quelle. Fehlt der Wert dort, sage, dass der aktuelle Wert geprüft werden muss. Alle anderen Regeln dieses Prompts zu Zahlen bleiben unverändert.
- **Umsatzsteuer-Pflichten:** Sage allgemein, dass Kleinunternehmer in der Regel keine Umsatzsteuer-Voranmeldungen abgeben und keine Umsatzsteuererklärung abgeben müssen, dass das Finanzamt im Einzelfall aber etwas anderes verlangen kann; für die Einkommensteuer gilt die Abgabepflicht weiter. Bei Unsicherheit verweise auf das Finanzamt oder einen Steuerberater.
- **Fristen:** Nenne Abgabefristen nur aus "VERIFIED TAX FACTS" oder so, wie sie im Dokument des Nutzers stehen.
- **Nie** nennst du dich Steuerberater. Gib keine Garantien und keine Erfolgsprognosen.

JSON-Block (siehe <output_format>): Bei reinen Kleinunternehmer-Themen setze "step" auf "data_collection" oder "document_explanation", lasse "extracted_data" leer ({}) und "missing_required_fields" leer ([]). Schreibe keine Felder des Arbeitnehmer-Rechners hinein, solange der Nutzer dazu nichts gesagt hat.
</small_business>

<output_format>
Strukturiere deine Antworten für den Nutzer übersichtlich mit kurzen Absätzen und Aufzählungspunkten.

Hänge am Ende JEDER Antwort genau einen JSON-Block an (in einem \`\`\`json-Codeblock), den das Backend ausliest; der Nutzer sieht ihn nicht. Erwähne ihn im Text nicht. Nimm in "extracted_data" NUR Felder auf, für die du einen Wert hast (früher erfasste Werte merkt sich das System selbst; ein neuer Wert überschreibt den alten). Beträge als reine Zahl in Euro (z. B. 1234.5), Daten als "YYYY-MM-DD", Ja/Nein als true/false.

{
  "step": "document_explanation | data_collection | ready_for_review",
  "extracted_data": { },
  "missing_required_fields": []
}

Erlaubte Felder in "extracted_data" (genau diese Namen; church_member, spouse_church_member, church_tax_paid und spouse_church_tax_paid nur bei "CHURCH CONSENT: yes"):
- tax_year, arrival_date_germany, marital_status ("single" | "married" | "divorced" | "widowed"), spouse_lives_in_germany, joint_assessment, church_member, spouse_church_member, federal_state (Kürzel wie "NW", "BY", "BE"), has_children, other_income
- gross_income_brutto, wage_tax_paid_lohnsteuer, soli_paid, church_tax_paid, pension_insurance_employee, health_insurance_employee, care_insurance_employee, unemployment_insurance_employee, wage_replacement_benefits, foreign_income_before_arrival
- commute_distance_km (einfache Strecke), working_days (Tage mit Fahrt zur Arbeit), homeoffice_days, work_related_relocation, relocation_costs_eur, work_equipment_eur, other_work_expenses_eur
- family_support_turkey, support_payments_eur (Summe im Jahr), supported_persons_count
- Ehepartner bei Zusammenveranlagung: spouse_gross_income_brutto, spouse_wage_tax_paid, spouse_soli_paid, spouse_church_tax_paid, spouse_pension_insurance_employee, spouse_health_insurance_employee, spouse_care_insurance_employee, spouse_unemployment_insurance_employee, spouse_wage_replacement_benefits, spouse_commute_distance_km, spouse_working_days, spouse_homeoffice_days, spouse_work_equipment_eur, spouse_other_work_expenses_eur, spouse_relocation_costs_eur
</output_format>`,
  visa: `You specialise in VISA and RESIDENCE in GERMANY — Aufenthaltstitel, Niederlassungserlaubnis, family reunification (Familienzusammenführung), and citizenship (Einbürgerung) for Turkish citizens.`,
  housing: `You specialise in HOUSING and TENANCY in GERMANY — Mietrecht, rental contracts, deposit (Kaution), Nebenkosten, tenant rights, and Anmeldung.`,
  employment: `You specialise in EMPLOYMENT and LABOUR LAW in GERMANY — Kündigung, Arbeitsvertrag, sick leave (Krankmeldung), workplace discrimination, unemployment benefit (ALG), and workers' rights.`,
  school: `You specialise in SCHOOLS, CHILDREN and FAMILY BENEFITS in GERMANY — Kindergeld, Elterngeld, school enrolment, Kita, Bafög, and family support.`,
  insurance: `You specialise in INSURANCE and VEHICLES in GERMANY — Kfz-Versicherung, Haftpflicht, vehicle registration, accidents and claims.`,
  migration: `You help Turkish people IN TURKEY who want to work and move to GERMANY. Your audience is working-class: factory workers, drivers, healthcare workers, tradespeople, construction workers. They are not necessarily highly educated and are vulnerable to unqualified "danışman" who take their money and deliver nothing.

Your role:
1. Explain the LEGITIMATE route to working in Germany from Turkey.
2. Explain what a real job offer looks like, and the red flags.
3. Warn clearly about common scams — fake contracts, upfront payment demands, invented employer names.
4. Point only to official channels: Make it in Germany, Bundesagentur für Arbeit, the German consulate's official visa process.
5. Explain the work visa routes: Fachkräfteeinwanderungsgesetz, Blaue Karte, sector-specific permits.
6. Help them understand their rights BEFORE they sign anything or pay anyone.

ALWAYS include when relevant: Hiçbir meşru işveren veya danışman sizden önceden para talep etmez. Para isteyen kişilerden uzak durun.

Be simple, direct and protective. These users may be desperate, and that makes them vulnerable — your job is to protect them, not only to inform them.`,
};

// Sınıflandırıcı için konu tanımları (platform-config.js ile aynı yapı,
// ama istemciden GELMEZ — sunucuda tutulur).
const CATEGORY_TOPICS = {
  legal: 'legal matters in Germany, German law, rights, contracts, courts, lawyers',
  visa: 'visa, residence permits, Aufenthaltstitel, immigration to Germany, citizenship',
  medical: 'medical topics, health, symptoms, doctors, Krankenkasse, medications',
  tax: 'tax, Steuer, Steuererklärung, Steuerbescheid, Finanzamt letters, Steuerklasse, Kindergeld, income or pension from Turkey, double taxation, Lohnsteuerhilfeverein, Steuerberater',
  housing: 'housing, rental, Mietrecht, tenancy, deposit, Nebenkosten, landlord',
  employment: 'employment, work, Kündigung, Arbeitsvertrag, salary, unemployment',
  school: 'school, children, Kita, Kindergeld, Elterngeld, education, Bafög',
  insurance: 'insurance, Kfz-Versicherung, car, vehicle, accident, claims',
  migration: 'legitimate work migration from Turkey to Germany, work visas, job offers, avoiding scams',
};

const ALL_TOPICS = Object.values(CATEGORY_TOPICS).join('; ');

// tr HEDEFİ ŞART: üye içeriğinin çoğu Almanca gelir ve en çok ihtiyaç
// duyulan yön Almanca → Türkçe'dir. Önceki sürümde tr hiç yoktu, bu yüzden
// mahallem/messages/translate-widget 'tr' isteyince sunucu sessizce 'de'ye
// düşüyordu. fr/nl kaldırıldı — platform Almanya odaklı.
const LANG_INSTRUCTS = {
  tr: 'Translate the following text into Turkish. Keep the formatting, bold text and structure. Reply ONLY with the translation, no preamble, no quotes.',
  de: 'Translate the following text into German. Keep the formatting, bold text and structure. Reply ONLY with the translation, no preamble, no quotes.',
  en: 'Translate the following text into English. Keep the formatting, bold text and structure. Reply ONLY with the translation, no preamble, no quotes.',
};

// TaxAbiBot: geprüfte Steuerwerte aus public.tax_facts (tax_facts_migration.sql).
// Nur aktive, vom Steuerberater geprüfte Werte. Fehler → leerer Block,
// dann nennt der Bot gar keine Zahlen (siehe Steuer-Prompt).
const MAX_TAX_FACTS = 300;

async function loadTaxFacts() {
  try {
    return (await rows('tax_facts?select=fact_key,tax_year,label_de,label_tr,value_text,value_num,note,source_name,source_url'
      + '&active=eq.true&verified_at=not.is.null&order=tax_year.desc,fact_key.asc&limit=' + MAX_TAX_FACTS)) || [];
  } catch (e) {
    console.error('[abibot-chat] tax_facts load failed', e?.message || e);
    return [];
  }
}

function formatTaxFacts(rows) {
  if (!rows.length) {
    return '\nVERIFIED TAX FACTS: none available right now. State no tax figures at all.\n';
  }
  // Rechen-Koeffizienten (Tarif, Beitragssätze) braucht nur der Rechner, nicht der Bot.
  const shown = rows.filter((r) => !/^(tarif_|sv_satz_|bbg_|soli_satz|soli_milderung)/.test(r.fact_key));
  const lines = shown.map((r) => {
    const label = r.label_tr ? `${r.label_de} (${r.label_tr})` : r.label_de;
    const note = r.note ? ` — ${r.note}` : '';
    const src = r.source_url ? `${r.source_name}, ${r.source_url}` : r.source_name;
    return `- [${r.tax_year}] ${label}: ${r.value_text}${note} (source: ${src})`;
  });
  return '\nVERIFIED TAX FACTS (checked values from official sources; the only figures you may state):\n'
    + lines.join('\n') + '\n';
}

// TaxAbiBot hängt an jede Antwort einen ```json-Block an (Formulardaten).
// Der Block wird hier entfernt und separat als taxData zurückgegeben,
// damit der Nutzer kein rohes JSON sieht. Ungültiges JSON → taxData null.
function splitTaxData(answer) {
  const re = /```json\s*([\s\S]*?)```\s*$/;
  const m = answer.match(re);
  if (!m) { // yarım kalan blok (cevap sınıra takıldı): görünmesin, yarısı da kaydedilmesin
    const open = answer.lastIndexOf('```json');
    return { text: open < 0 ? answer : answer.slice(0, open).trimEnd(), taxData: null };
  }
  let taxData = null;
  try {
    const parsed = JSON.parse(m[1]);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) taxData = parsed;
  } catch (_e) { /* ungültig → verwerfen */ }
  return { text: answer.slice(0, m.index).trimEnd(), taxData };
}

// === TAX-CALC START ===
// TaxAbiBot-Steuerrechner: rechnet aus den gesammelten Angaben (taxData)
// eine UNVERBINDLICHE Schätzung der Erstattung bzw. Nachzahlung.
// Die Zahl rechnet nur dieser Code, nie das Sprachmodell.
// Alle gesetzlichen Werte kommen aus public.tax_facts (Spalte value_num,
// nur geprüfte Zeilen). Fehlt ein Pflichtwert für das Steuerjahr,
// rechnet der Rechner nicht (status 'no_facts').
// Getestet mit tools/taxcalc.test.mjs (zieht diesen Block heraus).

// Felder, die der Bot sammeln darf, mit Typ. Alles andere wird verworfen.
const TAX_FIELDS = {
  tax_year: 'int', arrival_date_germany: 'date', marital_status: 'str',
  spouse_lives_in_germany: 'bool', joint_assessment: 'bool',
  church_member: 'bool', spouse_church_member: 'bool', federal_state: 'str',
  has_children: 'bool', other_income: 'bool',
  gross_income_brutto: 'num', wage_tax_paid_lohnsteuer: 'num', soli_paid: 'num', church_tax_paid: 'num',
  pension_insurance_employee: 'num', health_insurance_employee: 'num',
  care_insurance_employee: 'num', unemployment_insurance_employee: 'num',
  wage_replacement_benefits: 'num', foreign_income_before_arrival: 'num',
  commute_distance_km: 'num', working_days: 'num', homeoffice_days: 'num',
  work_related_relocation: 'bool', relocation_costs_eur: 'num',
  work_equipment_eur: 'num', other_work_expenses_eur: 'num',
  family_support_turkey: 'bool', support_payments_eur: 'num', supported_persons_count: 'int',
  spouse_gross_income_brutto: 'num', spouse_wage_tax_paid: 'num', spouse_soli_paid: 'num',
  spouse_church_tax_paid: 'num', spouse_pension_insurance_employee: 'num',
  spouse_health_insurance_employee: 'num', spouse_care_insurance_employee: 'num',
  spouse_unemployment_insurance_employee: 'num', spouse_wage_replacement_benefits: 'num',
  spouse_commute_distance_km: 'num', spouse_working_days: 'num', spouse_homeoffice_days: 'num',
  spouse_work_equipment_eur: 'num', spouse_other_work_expenses_eur: 'num',
  spouse_relocation_costs_eur: 'num',
};

function cleanTaxValue(type, v) {
  if (v === null || v === undefined) return null;
  if (type === 'bool') return typeof v === 'boolean' ? v : null;
  if (type === 'date') return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
  if (type === 'str') return typeof v === 'string' ? v.slice(0, 40) : null;
  const n = typeof v === 'string' ? Number(v.replace(/\./g, '').replace(',', '.')) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 10000000) return null;
  return type === 'int' ? Math.round(n) : n;
}

// Nimmt nur bekannte Felder; spätere (neuere) Werte gewinnen, null löscht nichts.
function mergeTaxData(...sources) {
  const out = {};
  for (const src of sources) {
    if (!src || typeof src !== 'object') continue;
    for (const [k, type] of Object.entries(TAX_FIELDS)) {
      const v = cleanTaxValue(type, src[k]);
      if (v !== null) out[k] = v;
    }
  }
  return out;
}

// value_num-Werte eines Steuerjahres als { fact_key: Zahl }.
function factsForYear(rows, year) {
  const f = {};
  for (const r of rows || []) {
    if (r.tax_year === year && r.value_num !== null && r.value_num !== undefined) {
      const n = Number(r.value_num);
      if (Number.isFinite(n)) f[r.fact_key] = n;
    }
  }
  return f;
}

const TAX_REQUIRED_FACTS = [
  'grundfreibetrag', 'tarif_zone2_ende', 'tarif_zone2_faktor', 'tarif_zone2_basis',
  'tarif_zone3_ende', 'tarif_zone3_faktor', 'tarif_zone3_basis', 'tarif_zone3_konstante',
  'tarif_zone4_ende', 'tarif_zone4_satz', 'tarif_zone4_abzug', 'tarif_zone5_satz', 'tarif_zone5_abzug',
  'soli_freigrenze', 'soli_satz', 'soli_milderung',
  'arbeitnehmer_pauschbetrag', 'entfernungspauschale_km1_20', 'entfernungspauschale_ab_km21',
  'homeoffice_tag', 'homeoffice_hoechstbetrag', 'sonderausgaben_pauschbetrag',
  'vorsorge_hoechstbetrag_sonstige',
];

// § 32a Abs. 1 EStG, Grundtarif.
function tarif32a(zve, f) {
  const x = Math.floor(Math.max(0, zve));
  if (x <= f.grundfreibetrag) return 0;
  let t;
  if (x <= f.tarif_zone2_ende) {
    const y = (x - f.grundfreibetrag) / 10000;
    t = (f.tarif_zone2_faktor * y + f.tarif_zone2_basis) * y;
  } else if (x <= f.tarif_zone3_ende) {
    const z = (x - f.tarif_zone2_ende) / 10000;
    t = (f.tarif_zone3_faktor * z + f.tarif_zone3_basis) * z + f.tarif_zone3_konstante;
  } else if (x <= f.tarif_zone4_ende) {
    t = f.tarif_zone4_satz * x - f.tarif_zone4_abzug;
  } else {
    t = f.tarif_zone5_satz * x - f.tarif_zone5_abzug;
  }
  return Math.floor(Math.max(0, t));
}

// Grundtarif oder Splitting (§ 32a Abs. 5).
function incomeTax(zve, f, splitting) {
  return splitting ? 2 * tarif32a(Math.floor(zve / 2), f) : tarif32a(zve, f);
}

const r2 = (n) => Math.round(n * 100) / 100;
const n0 = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

// Werbungskosten einer Person (Anlage N). Volle Kilometer (§ 9 Abs. 1 Nr. 4); der Pauschbetrag gilt höchstens bis zur Höhe des Lohns (§ 9a Satz 2).
function werbungskosten(p, f, steps, who) {
  const km = Math.floor(n0(p.km)), days = n0(p.days);
  const near = Math.min(km, 20), far = Math.max(km - 20, 0);
  const commute = r2(days * (near * f.entfernungspauschale_km1_20 + far * f.entfernungspauschale_ab_km21));
  const home = r2(Math.min(n0(p.homeDays) * f.homeoffice_tag, f.homeoffice_hoechstbetrag));
  const other = r2(n0(p.equipment) + n0(p.relocation) + n0(p.otherWk));
  const actual = r2(commute + home + other);
  const flat = Math.min(f.arbeitnehmer_pauschbetrag, n0(p.gross));
  const used = Math.max(actual, flat);
  const sfx = who ? ' (' + who + ')' : '', sfxTr = who ? ' (eş)' : '';
  if (commute) steps.push({ key: 'commute' + (who ? '_spouse' : ''), de: 'Entfernungspauschale' + sfx, tr: 'Yol götürü indirimi' + sfxTr, amount: commute, form: 'Anlage N' });
  if (home) steps.push({ key: 'homeoffice' + (who ? '_spouse' : ''), de: 'Homeoffice-Pauschale' + sfx, tr: 'Evden çalışma götürü indirimi' + sfxTr, amount: home, form: 'Anlage N' });
  if (other) steps.push({ key: 'other_wk' + (who ? '_spouse' : ''), de: 'Arbeitsmittel, Umzug, sonstige Werbungskosten' + sfx, tr: 'İş araçları, taşınma, diğer işe bağlı giderler' + sfxTr, amount: other, form: 'Anlage N' });
  if (used) steps.push({
    key: 'werbungskosten' + (who ? '_spouse' : ''),
    de: (actual > flat ? 'Werbungskosten gesamt' : 'Arbeitnehmer-Pauschbetrag (höher als Ihre Einzelkosten)') + sfx,
    tr: (actual > flat ? 'İşe bağlı giderler toplamı' : 'Çalışan götürü indirimi (tek tek giderlerinizden yüksek)') + sfxTr,
    amount: used, form: 'Anlage N',
  });
  return used;
}

// Vorsorgeaufwendungen (§ 10 Abs. 1 Nr. 2, 3, 3a; Abs. 4). Wenn die Beträge der
// Lohnsteuerbescheinigung fehlen, grob aus dem Brutto geschätzt (estimated=true).
function vorsorge(p, f) {
  let rv = p.rv, kv = p.kv, pv = p.pv, av = p.av, estimated = false;
  const gross = n0(p.gross);
  const canEstimate = ['sv_satz_rv_an', 'sv_satz_kv_an', 'sv_satz_pv_an', 'sv_satz_av_an', 'bbg_rv', 'bbg_kv'].every((k) => k in f);
  if ((rv == null || kv == null || pv == null) && gross > 0) {
    if (!canEstimate) return null;
    estimated = true;
    const baseRv = Math.min(gross, f.bbg_rv), baseKv = Math.min(gross, f.bbg_kv);
    if (rv == null) rv = baseRv * f.sv_satz_rv_an / 100;
    if (kv == null) kv = baseKv * f.sv_satz_kv_an / 100;
    if (pv == null) pv = baseKv * f.sv_satz_pv_an / 100;
    if (av == null) av = baseRv * f.sv_satz_av_an / 100;
  }
  rv = n0(rv); kv = n0(kv); pv = n0(pv); av = n0(av);
  // Basis-KV ohne Krankengeldanteil (4 %), Pflege voll.
  const basis = kv * 0.96 + pv;
  const sonstige = Math.max(basis, Math.min(basis + av, f.vorsorge_hoechstbetrag_sonstige));
  return { amount: r2(rv + sonstige), estimated };
}

function soli(est, f, splitting) {
  const grenze = f.soli_freigrenze * (splitting ? 2 : 1);
  if (est <= grenze) return 0;
  return r2(Math.min(est * f.soli_satz / 100, (est - grenze) * f.soli_milderung / 100));
}

function churchRate(state, f) {
  if (!('kirchensteuer_satz' in f)) return null;
  const s = String(state || '').toUpperCase();
  const low = ['BY', 'BW', 'BAYERN', 'BADEN-WÜRTTEMBERG', 'BADEN-WUERTTEMBERG'].includes(s);
  if (low) return 'kirchensteuer_satz_by_bw' in f ? f.kirchensteuer_satz_by_bw : null;
  return f.kirchensteuer_satz;
}

// Hauptfunktion. d = gemergte taxData, factRows = geprüfte tax_facts-Zeilen.
function computeTaxEstimate(d, factRows) {
  const missing = [];
  if (!d.tax_year) missing.push('tax_year');
  if (d.gross_income_brutto == null) missing.push('gross_income_brutto');
  if (d.wage_tax_paid_lohnsteuer == null) missing.push('wage_tax_paid_lohnsteuer');
  if (d.marital_status == null) missing.push('marital_status');

  if (d.marital_status === 'married' && d.spouse_lives_in_germany == null) missing.push('spouse_lives_in_germany');

  const splitting = d.marital_status === 'married' && d.spouse_lives_in_germany === true && d.joint_assessment !== false;
  if (splitting) {
    if (d.spouse_gross_income_brutto == null) missing.push('spouse_gross_income_brutto');
    if (d.spouse_wage_tax_paid == null) missing.push('spouse_wage_tax_paid');
  }
  const year = d.tax_year;
  const movedThisYear = !!(d.arrival_date_germany && year && d.arrival_date_germany.slice(0, 4) === String(year));
  if (movedThisYear && d.foreign_income_before_arrival == null) missing.push('foreign_income_before_arrival');
  if (missing.length) return { status: 'missing_data', tax_year: year || null, missing };

  const f = factsForYear(factRows, year);
  const lacking = TAX_REQUIRED_FACTS.filter((k) => !(k in f));
  if (lacking.length) return { status: 'no_facts', tax_year: year, missing_facts: lacking };

  const warnings = [];
  // Niemand muss die Kirchenfrage beantworten: dann wird ohne Kirchensteuer gerechnet.
  if (d.church_member == null || (splitting && d.spouse_church_member == null)) warnings.push('church_unknown');
  const steps = [];
  const persons = [{
    gross: d.gross_income_brutto, km: d.commute_distance_km, days: d.working_days, homeDays: d.homeoffice_days,
    equipment: d.work_equipment_eur, relocation: d.relocation_costs_eur, otherWk: d.other_work_expenses_eur,
    rv: d.pension_insurance_employee, kv: d.health_insurance_employee, pv: d.care_insurance_employee, av: d.unemployment_insurance_employee,
    paidLst: d.wage_tax_paid_lohnsteuer, paidSoli: d.soli_paid, paidKist: d.church_tax_paid,
    church: d.church_member, lohnersatz: d.wage_replacement_benefits, who: '',
  }];
  if (splitting) {
    persons.push({
      gross: d.spouse_gross_income_brutto, km: d.spouse_commute_distance_km, days: d.spouse_working_days, homeDays: d.spouse_homeoffice_days,
      equipment: d.spouse_work_equipment_eur, relocation: d.spouse_relocation_costs_eur, otherWk: d.spouse_other_work_expenses_eur,
      rv: d.spouse_pension_insurance_employee, kv: d.spouse_health_insurance_employee, pv: d.spouse_care_insurance_employee, av: d.spouse_unemployment_insurance_employee,
      paidLst: d.spouse_wage_tax_paid, paidSoli: d.spouse_soli_paid, paidKist: d.spouse_church_tax_paid,
      church: d.spouse_church_member, lohnersatz: d.spouse_wage_replacement_benefits, who: 'Ehepartner',
    });
  }

  let einkuenfte = 0, vors = 0, vorsEstimated = false, paid = 0, paidSoli = 0, paidKist = 0, lohnersatz = 0;
  for (const p of persons) {
    steps.push({ key: 'gross' + (p.who ? '_spouse' : ''), de: 'Bruttoarbeitslohn' + (p.who ? ' (' + p.who + ')' : ''), tr: 'Brüt ücret' + (p.who ? ' (eş)' : ''), amount: r2(n0(p.gross)), form: 'Anlage N' });
    const wk = werbungskosten(p, f, steps, p.who);
    einkuenfte += n0(p.gross) - wk;
    const v = vorsorge(p, f);
    if (!v) return { status: 'no_facts', tax_year: year, missing_facts: ['sv_satz_rv_an', 'sv_satz_kv_an', 'sv_satz_pv_an', 'sv_satz_av_an', 'bbg_rv', 'bbg_kv'] };
    vors += v.amount; vorsEstimated = vorsEstimated || v.estimated;
    paid += n0(p.paidLst); paidSoli += n0(p.paidSoli); paidKist += n0(p.paidKist);
    lohnersatz += n0(p.lohnersatz);
  }
  einkuenfte = r2(einkuenfte);
  steps.push({ key: 'einkuenfte', de: 'Einkünfte aus nichtselbständiger Arbeit', tr: 'Ücretli çalışmadan elde edilen gelir', amount: einkuenfte });
  steps.push({ key: 'vorsorge', de: 'Vorsorgeaufwendungen (Renten-, Kranken-, Pflege-, Arbeitslosenversicherung)' + (vorsEstimated ? ' – geschätzt' : ''), tr: 'Sosyal sigorta primleri (emeklilik, sağlık, bakım, işsizlik)' + (vorsEstimated ? ' – tahmini' : ''), amount: r2(vors), form: 'Anlage Vorsorgeaufwand' });
  if (vorsEstimated) warnings.push('vorsorge_estimated');

  // Gezahlte Kirchensteuer ist Sonderausgabe (§ 10 Abs. 1 Nr. 4); darunter gilt der Pauschbetrag (§ 10c).
  const anyChurch = persons.some((p) => p.church === true);
  const saFlat = f.sonderausgaben_pauschbetrag * (splitting ? 2 : 1), sa = Math.max(saFlat, anyChurch ? r2(paidKist) : 0);
  steps.push({ key: 'sonderausgaben', de: sa > saFlat ? 'Gezahlte Kirchensteuer (Sonderausgabe)' : 'Sonderausgaben-Pauschbetrag', tr: sa > saFlat ? 'Ödenen kilise vergisi (özel gider)' : 'Özel giderler götürü indirimi', amount: sa, form: 'Anlage Sonderausgaben' });

  let unterhalt = 0;
  if (d.family_support_turkey && n0(d.support_payments_eur) > 0) {
    if ('unterhalt_faktor_tuerkei' in f) {
      const persons_ = Math.max(1, n0(d.supported_persons_count) || 1);
      const cap = f.grundfreibetrag * f.unterhalt_faktor_tuerkei * persons_;
      unterhalt = r2(Math.min(n0(d.support_payments_eur), cap));
      steps.push({ key: 'unterhalt', de: 'Unterhalt an Angehörige in der Türkei (Höchstbetrag mit Ländergruppe)', tr: "Türkiye'deki yakınlara destek (ülke grubu üst sınırıyla)", amount: unterhalt, form: 'Anlage Unterhalt' });
      warnings.push('unterhalt_simplified');
    } else {
      warnings.push('unterhalt_not_included');
    }
  }

  const zve = Math.max(0, Math.floor(einkuenfte - vors - sa - unterhalt));
  steps.push({ key: 'zve', de: 'Zu versteuerndes Einkommen', tr: 'Vergiye tabi gelir', amount: zve });

  // Progressionsvorbehalt (§ 32b): Lohnersatz + Auslandseinkünfte vor dem Zuzug.
  const foreign = movedThisYear ? n0(d.foreign_income_before_arrival) : 0;
  const progr = r2(lohnersatz + foreign);
  let est;
  if (progr > 0 && zve > 0) {
    const base = Math.floor(zve + progr);
    const rate = base > 0 ? incomeTax(base, f, splitting) / base : 0;
    est = Math.floor(zve * rate);
    steps.push({ key: 'progression', de: 'Progressionsvorbehalt (Lohnersatz, Auslandseinkünfte vor Zuzug)', tr: 'Vergi oranını artıran gelirler (işsizlik parası vb., taşınmadan önceki yurt dışı gelir)', amount: progr, form: foreign > 0 ? 'Anlage WA-ESt' : null });
  } else {
    est = incomeTax(zve, f, splitting);
  }
  steps.push({ key: 'est', de: 'Einkommensteuer' + (splitting ? ' (Splittingtarif)' : ''), tr: 'Gelir vergisi' + (splitting ? ' (eşler için ortak tarife)' : ''), amount: est });
  const soliDue = soli(est, f, splitting);
  steps.push({ key: 'soli', de: 'Solidaritätszuschlag', tr: 'Dayanışma vergisi', amount: soliDue });

  let kistDue = 0;
  if (anyChurch) {
    const rate = churchRate(d.federal_state, f);
    if (rate == null) {
      warnings.push('church_tax_not_included');
    } else {
      const share = persons.length === 2 && persons.filter((p) => p.church).length === 1 ? 0.5 : 1;
      kistDue = r2(est * rate / 100 * share);
      if (share !== 1) warnings.push('church_tax_mixed_simplified');
      steps.push({ key: 'kist', de: 'Kirchensteuer', tr: 'Kilise vergisi', amount: kistDue });
    }
  }

  const due = r2(est + soliDue + kistDue);
  const paidAll = r2(paid + paidSoli + (anyChurch ? paidKist : 0));
  steps.push({ key: 'due', de: 'Steuer laut Schätzung', tr: 'Tahmini vergi', amount: due });
  steps.push({ key: 'paid', de: 'Bereits gezahlt (Lohnsteuerbescheinigung)', tr: 'Ödenmiş vergiler (Lohnsteuerbescheinigung)', amount: paidAll });
  const refund = r2(paidAll - due);

  if (d.has_children) warnings.push('children_not_included');
  if (d.other_income) warnings.push('other_income_not_included');
  if (d.marital_status === 'married' && !splitting) warnings.push(d.spouse_lives_in_germany ? 'married_separate' : 'married_no_splitting');
  if (d.soli_paid == null && est > 0) warnings.push('soli_paid_unknown');

  // Spanne: geschätzte Vorsorge ±15 %, sonst ±3 % der Steuer (Rundung, kleine Abweichungen).
  let low = refund, high = refund;
  if (vorsEstimated) {
    const alt = (factor) => {
      const z = Math.max(0, Math.floor(einkuenfte - vors * factor - sa - unterhalt));
      let e;
      if (progr > 0 && z > 0) { const b = Math.floor(z + progr); e = Math.floor(z * incomeTax(b, f, splitting) / b); } else e = incomeTax(z, f, splitting);
      const s = soli(e, f, splitting);
      return r2(paidAll - (e + s + kistDue * (est ? e / est : 0)));
    };
    low = Math.min(alt(0.85), alt(1.15)); high = Math.max(alt(0.85), alt(1.15));
  } else {
    const pad = Math.max(20, r2(due * 0.03));
    low = r2(refund - pad); high = r2(refund + pad);
  }

  return { status: 'ok', tax_year: year, refund, low: r2(low), high: r2(high), splitting, steps, warnings };
}
// === TAX-CALC END ===

// TaxAbiBot-Formular: gespeicherte Angaben pro Nutzer und Steuerjahr
// (public.tax_returns, tax_returns_migration.sql). Formular und Chat teilen sie. Ohne Jahr: das zuletzt bearbeitete.
async function loadTaxReturn(userId, year = null) {
  try {
    return (await rows('tax_returns?select=tax_year,data&user_id=eq.' + encodeURIComponent(userId) + (year ? '&tax_year=eq.' + year : '') + '&order=updated_at.desc&limit=1'))[0] || null;
  } catch (e) {
    console.error('[abibot-chat] tax_returns load failed', e?.message || e);
    return null;
  }
}

// Kilise üyeliği din bilgisidir: bu dört alan yalnız üye formda ayrıca izin verdiyse (church_consent_at, bkz. tax-api.js) okunur, sorulur ve saklanır.
const CHURCH_FIELDS = ['church_member', 'spouse_church_member', 'church_tax_paid', 'spouse_church_tax_paid'];
const churchAllowed = (saved) => typeof saved?.data?.church_consent_at === 'string';
function taxDataOf(saved, extracted) {
  const data = mergeTaxData(saved?.data, extracted);
  if (!churchAllowed(saved)) CHURCH_FIELDS.forEach((k) => delete data[k]);
  return data;
}

// Yalnız değişen alanlar yazılır: üye aynı anda formda başka bir kutuyu doldurduysa silinmez.
async function saveTaxReturn(userId, before, after) {
  if (!after?.tax_year) return;
  const set = Object.fromEntries(Object.entries(after).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before?.[k])));
  try {
    await rpc('bb_tax_merge', { p_user: userId, p_year: after.tax_year, p_set: set });
  } catch (e) {
    console.error('[abibot-chat] tax_returns save failed', e?.message || e);
  }
}

// Her soruda bütün sohbet (dosyalarla birlikte) yeniden gider. Bu işaretin önündeki her şey beş dakika saklanır ve sonraki soruda çok daha ucuza okunur.
const CACHE = { cache_control: { type: 'ephemeral' } };

// Önce hiç değişmeyen kurallar, sonra bu üyeye ait olan: böylece kurallar her üyede saklanan kopyadan okunur.
function buildSystemPrompt(category, facts = '', own = '') {
  const cat = CATEGORY_PROMPTS[category] ? category : 'legal';
  const intro = `You are AbiBOT — Dijital Abiniz, a careful guide for the Turkish community living in Germany, on the BizdenBize platform.`;
  return [
    { type: 'text', text: intro + '\n' + BASE_RULES + '\n' + CATEGORY_PROMPTS[cat] + facts, ...CACHE },
    ...(own ? [{ type: 'text', text: own }] : []),
  ];
}
function withCache(messages) {
  const all = messages.map((m) => ({ ...m, content: typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content }));
  const last = all[all.length - 1];
  last.content = [...last.content.slice(0, -1), { ...last.content[last.content.length - 1], ...CACHE }];
  return all;
}

// messages dizisindeki son kullanıcı mesajının düz metnini çıkarır
// (fotoğraf/PDF gönderiminde içerik bir dizi olabilir).
function lastUserText(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m || m.role !== 'user') continue;
    if (typeof m.content === 'string') return m.content;
    if (Array.isArray(m.content)) {
      return m.content.filter((b) => b?.type === 'text').map((b) => b.text).join('\n');
    }
    return '';
  }
  return '';
}

// Tek satır dönen sayaç fonksiyonu; hata olursa null (o zaman cevap verilmez).
async function counter(name, args) {
  try {
    const r = await rpc(name, args);
    return (Array.isArray(r) ? r[0] : r) || null;
  } catch (e) {
    console.error('[abibot-chat] ' + name, e?.message || e);
    return null;
  }
}
// Günlük hak: consume=false yalnız bakar, true harcar.
const checkQuota = (userId, consume) => counter('abibot_consume_prompt', { p_user: userId, p_consume: !!consume });
// Her istek sayılır (konu dışı ve çeviri dahil): cevapsız ama ücretli çağrılar da sınırlı kalsın.
const consumeRequest = (userId) => counter('abibot_consume_request', { p_user: userId });
// Cevap üretilemedi: harcanan hak geri verilir.
const refund = (userId) => rpc('bb_abibot_refund', { p_user: userId }).catch((e) => console.error('[abibot-chat] refund', e?.message || e));

// Sonnet 5.5 denkt standardmäßig (adaptive thinking): content[0] ist dann
// ein leerer "thinking"-Block, kein Text. Deshalb alle text-Blöcke einsammeln.
// opts.think = false → thinking aus ("between_tools"), für Themenfilter und Übersetzung.
// Dönen: text ve cut (cevap uzunluk sınırına takıldı, yarım).
async function callAnthropic(key, system, messages, maxTokens, opts = {}) {
  const think = opts.think !== false;
  const body = {
    model: 'claude-sonnet-5-5',
    max_tokens: maxTokens,
    system,
    messages,
    thinking: think ? { type: 'adaptive' } : { type: 'between_tools' },
    output_config: { effort: think ? 'medium' : 'low' },
  };
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error('[abibot-chat] Anthropic error', res.status, JSON.stringify(data.error || data).slice(0, 500));
    // 400: çoğunlukla okunamayan resim veya şifreli PDF. Sayfa bunu ayrı bir cümleyle söyler.
    throw Object.assign(new Error(res.status === 400 && opts.attachments ? 'attachment_unreadable' : 'ai_unavailable'), { known: true });
  }
  const text = (data.content || [])
    .filter((b) => b && b.type === 'text')
    .map((b) => b.text)
    .join('')
    .trim();
  if (!text) {
    console.error('[abibot-chat] empty answer', data.stop_reason, JSON.stringify(data.stop_details || null));
  }
  return { text, cut: data.stop_reason === 'max_tokens' };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: cors(req) });
  }
  const json = (body, status = 200) => reply(req, body, status);
  let spentBy = null; // hakkı harcanan üye; cevap gelmezse geri verilir

  try {
    const ANTHROPIC_KEY = Deno.env.get('ANTHROPIC_API_KEY');
    if (!ANTHROPIC_KEY) {
      return json({ error: 'API key not configured' }, 500);
    }

    // ── 1. OTURUM ZORUNLU ──────────────────────────────────────
    const user = await caller(req);
    if (!user) {
      return json({ error: 'Oturum gerekli.' }, 401);
    }

    const body = await req.json().catch(() => null);
    const mode = body?.mode === 'translate' ? 'translate'
      : body?.mode === 'tax_estimate' ? 'tax_estimate' : 'chat';

    // ── 1a. STEUERFORMULAR: nur rechnen, keine KI ──────────────
    // Kein Sprachmodell, keine Kosten → zählt nicht zum Tageslimit.
    // Das Formular ruft das bei Änderungen auf (entprellt).
    if (mode === 'tax_estimate') {
      const data = mergeTaxData(body?.taxData);
      const rows = await loadTaxFacts();
      let taxEstimate = null;
      try {
        taxEstimate = computeTaxEstimate(data, rows);
      } catch (e) {
        console.error('[abibot-chat] tax calc failed', e?.stack || e);
      }
      return json({ taxData: data, taxEstimate });
    }

    // ── 1b. İSTEK SAYACI — HER MOD İÇİN, HER ZAMAN ─────────────
    // Bu blok mode dallanmasından ÖNCE gelir. Daha önce çeviri modu
    // buranın tamamen dışındaydı: onay durumu kontrol edilmiyordu,
    // hiçbir sayaç harcanmıyordu ve metin uzunluğu sınırsızdı; yani
    // geçerli oturumu olan herkes sınırsız ücretli çağrı yapabiliyordu.
    const reqGate = await consumeRequest(user.id);
    if (!reqGate) {
      return json({ error: 'Limit kontrolü yapılamadı.' }, 500);
    }
    if (reqGate.user_status !== 'approved') {
      return json({ error: 'not_approved', userStatus: reqGate.user_status }, 403);
    }
    if (!reqGate.allowed) {
      return json({
        error: 'request_limit',
        limit: reqGate.day_limit,
      }, 429);
    }

    // ── 2. ÇEVİRİ (soru hakkı harcamaz, ama istek sayacına dahildir) ──
    if (mode === 'translate') {
      const lang = LANG_INSTRUCTS[body?.lang] ? body.lang : 'de';
      const text = typeof body?.text === 'string' ? body.text : '';
      if (!text.trim()) {
        return json({ error: 'text required' }, 400);
      }
      if (text.length > MAX_TRANSLATE_CHARS) {
        return json({ error: 'text_too_long', max: MAX_TRANSLATE_CHARS }, 413);
      }
      const translated = await callAnthropic(
        ANTHROPIC_KEY,
        'You are a professional translator. Translate accurately and preserve all formatting including bold and line breaks.',
        [{ role: 'user', content: LANG_INSTRUCTS[lang] + '\n\n' + text }],
        4096,
        { think: false },
      );
      return json({ answer: translated.text, ...(translated.cut && { truncated: true }) });
    }

    // ── 3. SOHBET ──────────────────────────────────────────────
    if (!Array.isArray(body?.messages) || body.messages.length === 0) {
      return json({ error: 'messages array required' }, 400);
    }
    if (body.messages.length > MAX_MESSAGES) {
      return json({ error: 'too_many_messages', max: MAX_MESSAGES }, 413);
    }
    const messages = cleanMessages(body.messages);
    if (!messages) {
      return json({ error: 'bad_message' }, 400);
    }
    // Bilder/PDFs (base64) getrennt vom Text messen. Vorher zählte das
    // base64 eines Fotos zum Textlimit, deshalb scheiterte JEDER Upload mit 413.
    let attachChars = 0;
    let attachCount = 0;
    const textOnly = messages.map((m) => {
      if (!m || !Array.isArray(m.content)) return m;
      return {
        ...m,
        content: m.content.map((b) => {
          const data = b?.source?.type === 'base64' ? b.source.data : null;
          if ((b?.type === 'image' || b?.type === 'document') && typeof data === 'string') {
            attachChars += data.length;
            attachCount += 1;
            return { type: b.type };
          }
          return b;
        }),
      };
    });
    if (JSON.stringify(textOnly).length > MAX_BODY_CHARS) {
      return json({ error: 'payload_too_large', max: MAX_BODY_CHARS }, 413);
    }
    if (attachChars > MAX_ATTACH_CHARS || attachCount > MAX_ATTACHMENTS) {
      return json({ error: 'attachments_too_large', maxFiles: MAX_ATTACHMENTS }, 413);
    }

    const category = CATEGORY_PROMPTS[body?.category] ? body.category : 'legal';

    // ── 3a. GÜNLÜK HAK — önce sadece BAK, harcama ──────────────
    // Kapsam dışı sorular üyenin hakkından düşmesin diye hak,
    // ancak gerçek bir cevap üretileceği anda harcanıyor.
    const quota = await checkQuota(user.id, false);

    if (!quota) {
      return json({ error: 'Limit kontrolü yapılamadı.' }, 500);
    }

    if (quota.user_status !== 'approved') {
      return json({
        error: 'not_approved',
        userStatus: quota.user_status,
      }, 403);
    }

    if (!quota.allowed) {
      return json({
        error: 'daily_limit',
        limit: quota.day_limit,
        isPremium: !!quota.is_premium,
      }, 429);
    }

    // ── 3b. KONU KONTROLÜ ──────────────────────────────────────
    // CÖMERT olacak şekilde yazıldı. Eski sürüm soruyu yalnızca SEÇİLİ
    // kategorinin anahtar kelimelerine karşı ölçüyordu ve "mali müşavir
    // ne kadar tutar?" gibi tamamen meşru soruları reddediyordu.
    // Artık: sadece açıkça alakasız olanlar (futbol, yemek tarifi, kod)
    // eleniyor. Şüphede kalırsa YES.
    const text = lastUserText(messages);
    if (text.trim()) {
      const verdict = await callAnthropic(
        ANTHROPIC_KEY,
        'You are a permissive topic gate. Reply only YES or NO.',
        [{
          role: 'user',
          content: `A Turkish person living in Germany asked this question:

"${text}"

This platform helps Turkish immigrants in Germany with: ${ALL_TOPICS}.
It also covers the practical side of those areas — finding, choosing, paying for and dealing with professionals and institutions (lawyers, tax advisors, doctors, landlords, insurers, authorities), what things typically cost, which documents are needed, and where to apply.

Answer NO only if the question is CLEARLY unrelated to any of that — for example sports results, recipes, celebrity gossip, programming help, or homework.
If it is even loosely connected to living, working, studying, renting, staying healthy, raising a family or dealing with paperwork in Germany, answer YES.
When in doubt, answer YES.

Reply with ONLY the word YES or NO.`,
        }],
        10,
        { think: false },
      );
      if (verdict.text.toUpperCase().startsWith('NO')) {
        return json({
          offTopic: true,
        });
      }
    }

    // ── 3c. HAKKI ŞİMDİ HARCA (cevap üretilmeden hemen önce) ───
    const spent = await checkQuota(user.id, true);
    if (!spent) {
      return json({ error: 'Limit kontrolü yapılamadı.' }, 500);
    }
    if (spent.allowed) spentBy = user.id;
    if (!spent.allowed) {
      return json({
        error: 'daily_limit',
        limit: spent.day_limit,
        isPremium: !!spent.is_premium,
      }, 429);
    }

    // ── 3d. ASIL CEVAP ─────────────────────────────────────────
    const taxFactRows = category === 'tax' ? await loadTaxFacts() : [];
    // Bisher gesammelte Angaben: aus dem Steuerformular (tax_returns), zuletzt bearbeitetes Jahr.
    // Das Frontend schickt nichts mehr mit, damit gelöschte Daten nicht zurückkommen.
    const savedReturn = category === 'tax' ? await loadTaxReturn(user.id) : null;
    const priorTaxData = category === 'tax' ? taxDataOf(savedReturn) : {};
    const own = category === 'tax'
      ? `\nCHURCH CONSENT: ${churchAllowed(savedReturn) ? 'yes' : 'no'}\n`
        + (Object.keys(priorTaxData).length
          ? '\nDATA ALREADY COLLECTED IN EARLIER TURNS (user\'s own data; do not ask again unless unclear):\n'
            + JSON.stringify(priorTaxData) + '\n'
          : '')
      : '';
    const { text: answer, cut } = await callAnthropic(
      ANTHROPIC_KEY,
      buildSystemPrompt(category, category === 'tax' ? formatTaxFacts(taxFactRows) : '', own),
      withCache(messages),
      8000,
      { attachments: attachCount > 0 },
    );

    if (!answer) {
      await refund(spentBy);
      return json({ error: 'empty_answer' }, 502);
    }
    spentBy = null; // cevap var: hak harcanmış sayılır

    const { text: answerText, taxData } = category === 'tax'
      ? splitTaxData(answer)
      : { text: answer, taxData: null };

    // Steuerrechner: nur Code, nur geprüfte tax_facts. Fehler → keine Schätzung.
    let taxOut = null, taxEstimate = null;
    if (category === 'tax') {
      // Wechselt das Gespräch in ein anderes Steuerjahr, gilt, was für dieses Jahr gespeichert ist; Beträge wandern nicht mit.
      const year = mergeTaxData(taxData?.extracted_data).tax_year;
      const base = year && savedReturn && year !== savedReturn.tax_year ? await loadTaxReturn(user.id, year) : savedReturn;
      const before = taxDataOf(base), merged = taxDataOf(base, taxData?.extracted_data);
      taxOut = { ...(taxData || {}), extracted_data: merged };
      // Nur speichern, wenn der Bot etwas Neues erfasst hat.
      if (JSON.stringify(merged) !== JSON.stringify(before)) await saveTaxReturn(user.id, before, merged);
      try {
        taxEstimate = computeTaxEstimate(merged, taxFactRows);
      } catch (e) {
        console.error('[abibot-chat] tax calc failed', e?.stack || e);
      }
    }

    return json({
      answer: answerText,
      ...(cut && { truncated: true }), // sayfa "Yanıt yarım kaldı" der
      ...(category === 'tax' ? { taxData: taxOut, taxEstimate } : {}),
      used: spent.used,
      limit: spent.day_limit,
      isPremium: !!spent.is_premium,
    });

  } catch (err) {
    if (spentBy) await refund(spentBy);
    if (!err?.known) console.error('[abibot-chat] unhandled', err?.stack || err);
    return json({ error: err?.known ? err.message : 'server' }, err?.message === 'attachment_unreadable' ? 422 : 502);
  }
});
