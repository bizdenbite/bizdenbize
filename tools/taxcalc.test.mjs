// Test für den TaxAbiBot-Steuerrechner in supabase/functions/abibot-chat/index.ts.
// Aufruf: node tools/taxcalc.test.mjs
// Zieht den Block zwischen "TAX-CALC START" und "TAX-CALC END" heraus und prüft ihn
// mit den Werten aus tax_facts_rechner_werte.sql (2025, 2026).
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const root = new URL('..', import.meta.url);
const src = readFileSync(new URL('supabase/functions/abibot-chat/index.ts', root), 'utf8');
const block = src.slice(src.indexOf('// === TAX-CALC START ==='), src.indexOf('// === TAX-CALC END ==='));
const calc = new Function(block + '\nreturn { computeTaxEstimate, tarif32a, incomeTax, mergeTaxData, factsForYear, soli };')();

// Werte aus der SQL-Vorlage lesen (value_num ist die 6. Spalte der VALUES-Zeilen).
const sql = readFileSync(new URL('tax_facts_rechner_werte.sql', root), 'utf8');
const rows = [];
for (const m of sql.matchAll(/^\s*\('([a-z0-9_]+)',\s*(\d{4}),\s*'[^']*',\s*(?:'[^']*'|NULL),\s*'[^']*',\s*([0-9.]+),/gm)) {
  rows.push({ fact_key: m[1], tax_year: Number(m[2]), value_num: Number(m[3]) });
}
assert.ok(rows.length > 40, 'zu wenige Werte gelesen: ' + rows.length);

const f26 = calc.factsForYear(rows, 2026);
const f25 = calc.factsForYear(rows, 2025);

// Tarif 2026 (§ 32a, von Hand nachgerechnet)
assert.equal(calc.tarif32a(12348, f26), 0);
assert.equal(calc.tarif32a(40000, f26), 7209);
assert.equal(calc.tarif32a(100000, f26), 30864);     // 0,42·100000 − 11135,63
assert.equal(calc.tarif32a(300000, f26), 115529);    // 0,45·300000 − 19470,38
// Tarif 2025
assert.equal(calc.tarif32a(12096, f25), 0);
assert.equal(calc.tarif32a(40000, f25), 7320);
assert.equal(calc.incomeTax(80000, f26, true), 2 * calc.tarif32a(40000, f26));
// Soli-Freigrenze und Milderungszone
assert.equal(calc.soli(20350, f26, false), 0);
assert.equal(calc.soli(21000, f26, false), 77.35);   // (21000−20350)·11,9 %
assert.equal(calc.soli(40000, f26, false), 2200);    // 5,5 %

// Fehlende Angaben
let r = calc.computeTaxEstimate({ tax_year: 2026 }, rows);
assert.equal(r.status, 'missing_data');
assert.ok(r.missing.includes('gross_income_brutto'));

// Fehlende Werte für ein Jahr
r = calc.computeTaxEstimate({ tax_year: 2019, gross_income_brutto: 40000, wage_tax_paid_lohnsteuer: 5000, marital_status: 'single', church_member: false }, rows);
assert.equal(r.status, 'no_facts');

// Lediger Arbeitnehmer 2026, Werte von der Lohnsteuerbescheinigung
const single = {
  tax_year: 2026, marital_status: 'single', church_member: false,
  gross_income_brutto: 48000, wage_tax_paid_lohnsteuer: 6900, soli_paid: 0,
  pension_insurance_employee: 4464, health_insurance_employee: 4200, care_insurance_employee: 1152, unemployment_insurance_employee: 624,
  commute_distance_km: 30, working_days: 200, homeoffice_days: 20, work_equipment_eur: 300,
};
r = calc.computeTaxEstimate(single, rows);
assert.equal(r.status, 'ok');
// WK: 200·30·0,38 = 2280 + 120 + 300 = 2700; Einkünfte 45300
// Vorsorge: 4464 + 4200·0,96 + 1152 = 9648; zvE = 45300 − 9648 − 36 = 35616
const zve = r.steps.find((s) => s.key === 'zve').amount;
assert.equal(zve, 35616);
const est = r.steps.find((s) => s.key === 'est').amount;
assert.equal(est, calc.tarif32a(35616, f26));
assert.equal(r.refund, Math.round((6900 - est) * 100) / 100);
console.log('ledig 2026: zvE', zve, 'ESt', est, 'Erstattung', r.refund, 'Spanne', r.low, r.high);

// Pauschbetrag greift, wenn Einzelkosten kleiner
r = calc.computeTaxEstimate({ ...single, commute_distance_km: 2, working_days: 100, homeoffice_days: 0, work_equipment_eur: 0 }, rows);
assert.equal(r.steps.find((s) => s.key === 'werbungskosten').amount, 1230);

// Vorsorge geschätzt → Warnung und echte Spanne
const noSv = { ...single };
delete noSv.pension_insurance_employee; delete noSv.health_insurance_employee; delete noSv.care_insurance_employee;
r = calc.computeTaxEstimate(noSv, rows);
assert.equal(r.status, 'ok');
assert.ok(r.warnings.includes('vorsorge_estimated'));
assert.ok(r.low < r.high);

// Zuzug im Jahr: ohne Auslandseinkommen fragt der Rechner nach
r = calc.computeTaxEstimate({ ...single, arrival_date_germany: '2026-07-01' }, rows);
assert.equal(r.status, 'missing_data');
assert.deepEqual(r.missing, ['foreign_income_before_arrival']);
// mit Auslandseinkommen: höhere Steuer als ohne (Progressionsvorbehalt)
const r0 = calc.computeTaxEstimate({ ...single, arrival_date_germany: '2026-07-01', foreign_income_before_arrival: 0 }, rows);
const r1 = calc.computeTaxEstimate({ ...single, arrival_date_germany: '2026-07-01', foreign_income_before_arrival: 15000 }, rows);
assert.ok(r1.refund < r0.refund);

// Verheiratet, Splitting
r = calc.computeTaxEstimate({
  ...single, marital_status: 'married', spouse_lives_in_germany: true, spouse_church_member: false,
  spouse_gross_income_brutto: 12000, spouse_wage_tax_paid: 0,
  spouse_pension_insurance_employee: 1116, spouse_health_insurance_employee: 1050, spouse_care_insurance_employee: 288,
}, rows);
assert.equal(r.status, 'ok');
assert.ok(r.splitting);
assert.ok(r.refund > calc.computeTaxEstimate(single, rows).refund);

// Ehepartner in der Türkei → kein Splitting, Hinweis
r = calc.computeTaxEstimate({ ...single, marital_status: 'married', spouse_lives_in_germany: false }, rows);
assert.ok(!r.splitting);
assert.ok(r.warnings.includes('married_no_splitting'));

// Verheiratet, Frage zum Ehepartner offen → nachfragen statt eine falsche Begründung nennen
r = calc.computeTaxEstimate({ ...single, marital_status: 'married' }, rows);
assert.equal(r.status, 'missing_data');
assert.deepEqual(r.missing, ['spouse_lives_in_germany']);

// Beide in Deutschland, aber Einzelveranlagung → eigener Hinweis
r = calc.computeTaxEstimate({ ...single, marital_status: 'married', spouse_lives_in_germany: true, joint_assessment: false }, rows);
assert.equal(r.status, 'ok');
assert.ok(r.warnings.includes('married_separate') && !r.warnings.includes('married_no_splitting'));

// Unterhalt ohne Ländergruppen-Faktor → nicht eingerechnet, Hinweis
r = calc.computeTaxEstimate({ ...single, family_support_turkey: true, support_payments_eur: 3000 }, rows);
assert.ok(r.warnings.includes('unterhalt_not_included') || r.warnings.includes('unterhalt_simplified'));

// Kirchensteuer NRW 9 %
r = calc.computeTaxEstimate({ ...single, church_member: true, federal_state: 'NW', church_tax_paid: 500 }, rows);
assert.equal(r.steps.find((s) => s.key === 'kist').amount, Math.round(est * 9) / 100);

// Die Kirchenfrage ist freiwillig: ohne Antwort wird ohne Kirchensteuer gerechnet, mit Hinweis
const { church_member, ...unanswered } = single;
const without = calc.computeTaxEstimate(unanswered, rows), answered = calc.computeTaxEstimate(single, rows);
assert.deepEqual([without.status, without.refund], ['ok', answered.refund]);
assert.ok(without.warnings.includes('church_unknown') && !answered.warnings.includes('church_unknown'));

// Merge: nur bekannte Felder, neuere Werte gewinnen, Müll fliegt raus
const m = calc.mergeTaxData({ tax_year: 2025, gross_income_brutto: 1000, evil: 'x' }, { gross_income_brutto: '2.500,50', tax_year: null });
assert.deepEqual(m, { tax_year: 2025, gross_income_brutto: 2500.5 });

console.log('Alle Tests bestanden.');
