// Tests for the tax pages: vergi-formu.html, paket-checkout.html, uzman-paket-fiyatlari.html and admin-steuer.html.
import { test, expect } from '@playwright/test';
import { visit } from './lib/visit.mjs';
import { ME, OTHER } from './lib/fake-supabase.mjs';

const FAIL = { status: 500, json: { message: 'fake failure' } }, CUT = {}; // the server refuses · there is no connection
const LATER_ON = 'Biraz sonra tekrar dene. Sorun sürerse support@bizdenbize.com adresine yaz.', OFFLINE = 'İnternetini kontrol edip tekrar dene.';
const FORM = 'vergi-formu.html?yil=2025';

// Opens a page. "answers" come before those of the fake backend: { 'GET tax_returns': (query, body) => rows, { status, json } or undefined }.
// "sent": every request that is not a GET, from the first moment on; "asked": the others. clock: the test moves the time of the page
async function open(browser, path, answers = {}, { clock, ...options } = {}) {
  const asked = [], sent = [];
  const early = {
    newContext: async (o) => {
      const permissions = browser.browserType().name() === 'chromium' ? ['clipboard-read', 'clipboard-write'] : []; // only Chrome knows them
      const context = await browser.newContext({ ...o, permissions }), make = context.newPage.bind(context);
      context.newPage = async () => {
        const page = await make();
        if (clock) await page.clock.install();
        await page.route(/\.supabase\.co\/(rest|functions)\/v1\//, async (route) => {
          const req = route.request(), url = new URL(req.url()), method = req.method();
          if (method === 'OPTIONS') return route.fallback();
          const name = `${method} ${url.pathname.replace(/^\/(rest|functions)\/v1\//, '')}`, body = JSON.parse(req.postData() || 'null');
          (method === 'GET' || name === 'POST rpc/unread_message_count' ? asked : sent).push({ name, query: url.searchParams, body, token: req.headers().authorization });
          const own = answers[name] && await answers[name](url.searchParams, body);
          if (own === undefined) return route.fallback();
          if (own === CUT) return route.abort();
          return route.fulfill({ status: own?.status || 200, headers: { 'access-control-allow-origin': '*' }, json: own?.json ?? own }).catch(() => {}); // the page may be closed by now
        });
        return page;
      };
      return context;
    },
  };
  const tab = await visit(early, { path, ...options });
  return { ...tab, asked, sent };
}
const names = (sent) => sent.map((s) => s.name).filter((n) => n !== 'POST abibot-chat');

// The table tax_returns with the function that saves into it (db/60-vergi.sql)
function taxTable(rows = {}) {
  const db = {
    rows: structuredClone(rows),
    down: null, // FAIL or CUT: the answer to everything
    slow: 0,
    'GET tax_returns': () => (db.down || Object.entries(db.rows).map(([y, data]) => ({ tax_year: +y, data, updated_at: '2026-01-01T00:00:00Z' }))),
    'POST rpc/bb_tax_save': async (_, { p_year: y, p_set, p_remove = [] }) => {
      await new Promise((r) => { setTimeout(r, db.slow); });
      if (db.down) return db.down;
      db.rows[y] = { ...db.rows[y], ...p_set, tax_year: y };
      p_remove.forEach((k) => delete db.rows[y][k]);
      return db.rows[y];
    },
    'DELETE tax_returns': (query) => {
      if (db.down) return db.down;
      const y = query.get('tax_year');
      Object.keys(db.rows).filter((k) => !y || y === `eq.${k}`).forEach((k) => delete db.rows[k]);
      return [];
    },
    'POST abibot-chat': (_, { taxData }) => ({ taxData, taxEstimate: { status: 'missing_data', missing: ['gross_income_brutto'] } }),
  };
  return db;
}
const field = (page, k) => page.locator(`#f_${k}`);
const state = (page) => page.locator('#save-state');
const saved = (sent) => sent.filter((s) => s.name === 'POST rpc/bb_tax_save').map((s) => s.body);

test('vergi formu: "45.000" kırk beş bin olarak kaydediliyor ve öyle görünüyor', async ({ browser }) => {
  const db = taxTable({ 2025: { tax_year: 2025, wage_tax_paid_lohnsteuer: 6000.5 } });
  const { page, close } = await open(browser, FORM, db);
  await page.locator('#mode-toggle').click();
  await expect(field(page, 'wage_tax_paid_lohnsteuer')).toHaveValue('6.000,50');
  for (const [typed, number, shown] of [['45.000', 45000, '45.000'], ['1.234,5', 1234.5, '1.234,50'], ['38500', 38500, '38.500']]) {
    await field(page, 'gross_income_brutto').fill(typed);
    await field(page, 'gross_income_brutto').blur();
    await expect(state(page)).toHaveText('✓ Kaydedildi');
    await expect.poll(() => db.rows[2025].gross_income_brutto).toBe(number);
    await expect(field(page, 'gross_income_brutto')).toHaveValue(shown);
  }
  await close();
});

test('vergi formu: yanlış sayı kaydedilmiyor, altında ne yazılacağı duruyor', async ({ browser }) => {
  const db = taxTable({ 2025: { tax_year: 2025, working_days: 200 } });
  const { page, sent, log, close } = await open(browser, FORM, db);
  await page.locator('#mode-toggle').click();
  await page.locator('summary', { hasText: "Almanya'ya taşınma" }).click();
  for (const [k, typed, sentence] of [
    ['gross_income_brutto', 'kırk bin', 'Bu bir sayı değil. Örnek: 45.000 veya 1.234,50'],
    ['gross_income_brutto', '-500', 'Eksi işareti olmadan yaz.'],
    ['gross_income_brutto', '450.000.000', 'En fazla 10.000.000 € yazılabilir.'],
    ['working_days', '2200', 'En fazla 366 gün yazılabilir.'],
    ['working_days', '12,5', 'Tam sayı yaz.'],
    ['commute_distance_km', '12.500', 'En fazla 1.000 km yazılabilir.'],
    ['arrival_date_germany', '1890-01-01', '1950 ile bugün arasında bir tarih yaz.'],
  ]) {
    await field(page, k).fill(typed);
    await field(page, k).blur();
    await expect(field(page, k)).toHaveAccessibleDescription(sentence);
    await expect(state(page)).toHaveText(/^Kaydedilmedi: /);
    await expect(field(page, k)).toHaveValue(typed); // what was typed stays
    await field(page, k).fill('');
    await field(page, k).blur();
    await expect(field(page, k)).not.toHaveAttribute('aria-invalid', 'true');
  }
  await expect(state(page)).toHaveText('✓ Kaydedildi');
  for (const body of saved(sent)) expect(body).toEqual({ p_year: 2025, p_set: {}, p_remove: ['working_days'] }); // only the emptied field, never a wrong number
  expect(log.problems).toEqual([]);
  await close();
});

test('vergi formu: kayıt yüklenemezse boş form açılmıyor, tekrar denenebiliyor', async ({ browser }) => {
  const db = taxTable({ 2025: { tax_year: 2025, gross_income_brutto: 45000 } });
  db.down = FAIL;
  const { page, sent, close } = await open(browser, FORM, db);
  await expect(page.getByRole('alert')).toContainText('Vergi bilgilerin yüklenemedi.');
  await expect(page.locator('#app')).toBeHidden();
  db.down = null;
  await page.getByRole('button', { name: 'Tekrar dene' }).click();
  await page.locator('#mode-toggle').click();
  await expect(field(page, 'gross_income_brutto')).toHaveValue('45.000');
  await expect(page.locator('#gate')).toBeHidden();
  expect(names(sent)).toEqual([]);
  await close();
});

test('vergi formu: yalnız değişen alan gidiyor, başka pencerede yazılan duruyor ve görünüyor', async ({ browser }) => {
  const db = taxTable({ 2025: { tax_year: 2025, homeoffice_days: 10 } });
  const { page, sent, close } = await open(browser, FORM, db);
  await page.locator('#mode-toggle').click();
  db.rows[2025] = { tax_year: 2025, homeoffice_days: 40, gross_income_brutto: 45000 }; // meanwhile, in the chat
  await field(page, 'working_days').fill('180');
  await expect(state(page)).toHaveText('✓ Kaydedildi');
  await expect(field(page, 'gross_income_brutto')).toHaveValue('45.000');
  await expect(field(page, 'homeoffice_days')).toHaveValue('40');
  expect(saved(sent)).toEqual([{ p_year: 2025, p_set: { working_days: 180 }, p_remove: [] }]);
  expect(db.rows[2025]).toEqual({ tax_year: 2025, homeoffice_days: 40, gross_income_brutto: 45000, working_days: 180 });
  // Back in the window: what was saved elsewhere appears, the field somebody is typing in stays
  await page.waitForTimeout(2100);
  db.rows[2025] = { ...db.rows[2025], wage_tax_paid_lohnsteuer: 6000, working_days: 150 };
  await page.evaluate(() => { window.dispatchEvent(new Event('focus')); });
  await expect(field(page, 'wage_tax_paid_lohnsteuer')).toHaveValue('6.000');
  await expect(field(page, 'working_days')).toHaveValue('180');
  await close();
});

test('vergi formu: kaydedilemeyen "Kaydedildi" demiyor, duruyor ve tekrar gönderiliyor', async ({ browser }) => {
  const db = taxTable({ 2025: { tax_year: 2025 }, 2024: { tax_year: 2024 } });
  const { page, close } = await open(browser, FORM, { ...db, 'POST abibot-chat': () => FAIL });
  await page.locator('#mode-toggle').click();
  await expect(page.locator('#estimate')).toContainText('Hesaplama şu anda yapılamadı.');
  await expect(page.locator('#estimate')).not.toContainText('kaydedildi');
  db.down = FAIL;
  await field(page, 'gross_income_brutto').fill('45.000');
  await field(page, 'gross_income_brutto').blur();
  await expect(state(page)).toHaveText(`Kaydedilemedi. ${LATER_ON}`);
  db.down = CUT;
  await page.locator('#save-again').click();
  await expect(state(page)).toHaveText(`Kaydedilemedi. ${OFFLINE}`);
  await page.locator('#year-select').selectOption('2024'); // the other year would hide it
  await expect(page.locator('#year-select')).toHaveValue('2025');
  await expect(field(page, 'gross_income_brutto')).toHaveValue('45.000');
  db.down = null;
  await page.locator('#save-again').click();
  await expect(state(page)).toHaveText('✓ Kaydedildi');
  await expect(page.locator('#save-again')).toBeHidden();
  expect(db.rows[2025].gross_income_brutto).toBe(45000);
  await page.locator('#year-select').selectOption('2024');
  await expect(field(page, 'gross_income_brutto')).toHaveValue('');
  await close();
});

test('vergi formu: veritabanının ret cümlesi görünüyor', async ({ browser }) => {
  const sentence = 'Bu yıl için çok fazla bilgi var. Lütfen uzun yazıları kısalt.';
  const { page, close } = await open(browser, FORM, { ...taxTable(), 'POST rpc/bb_tax_save': () => ({ status: 400, json: { code: 'P0001', message: sentence } }) });
  await field(page, 'has_children').selectOption('true');
  await expect(state(page)).toHaveText(`Kaydedilemedi. ${sentence}`);
  await close();
});

test('vergi formu: yazdıktan hemen sonra kapatılınca son yazılan da gidiyor', async ({ browser }) => {
  const db = taxTable({ 2025: { tax_year: 2025 } });
  const { page, sent, close } = await open(browser, FORM, db);
  await page.locator('#mode-toggle').click();
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 5000); // the pause before saving never ends now: only the closing can send
  await field(page, 'gross_income_brutto').fill('45.000');
  await page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); });
  await expect.poll(() => saved(sent)).toEqual([{ p_year: 2025, p_set: { gross_income_brutto: 45000 }, p_remove: [] }]);
  await close();
});

test('vergi formu: silinen yıl geri gelmiyor; "silindi" ancak satır gerçekten yoksa yazıyor', async ({ browser }) => {
  const db = taxTable({ 2025: { tax_year: 2025, gross_income_brutto: 45000 }, 2024: { tax_year: 2024 } });
  let ignored = true;
  const { page, sent, log, close } = await open(browser, FORM, { ...db, 'DELETE tax_returns': (q) => (ignored ? [] : db['DELETE tax_returns'](q)) });
  await page.locator('#mode-toggle').click();
  db.slow = 400;
  await field(page, 'gross_income_brutto').fill('50.000');
  await page.locator('#delete-year').click();
  await expect(page.locator('#delete-note')).toHaveText('Silinemedi. Tekrar dene.');
  await expect(field(page, 'gross_income_brutto')).toHaveValue('50.000');
  ignored = false;
  await page.locator('#delete-year').click();
  await expect(page.locator('#delete-note')).toHaveText('2025 yılının bilgileri silindi.');
  await expect(state(page)).toHaveText('Henüz kayıt yok');
  await page.waitForTimeout(1300); // longer than the pause before saving
  expect(Object.keys(db.rows)).toEqual(['2024']);
  expect(names(sent).at(-1)).toBe('DELETE tax_returns');
  await expect(field(page, 'gross_income_brutto')).toHaveValue('');
  expect(log.dialogs[0]).toContain('2025 yılına ait tüm vergi bilgileriniz silinsin mi?');
  await close();
});

test('vergi formu: hepsi silinince siparişteki özetin ayrı durduğunu söylüyor', async ({ browser }) => {
  for (const [orders, note] of [[[{ id: 'a' }], /özet ayrı duruyor/], [[], /^Tüm vergi bilgilerin silindi\.$/]]) {
    const db = taxTable({ 2025: { tax_year: 2025 }, 2024: { tax_year: 2024 } });
    const { page, close } = await open(browser, FORM, { ...db, 'GET tax_orders': () => orders });
    await page.locator('#delete-all').click();
    await expect(page.locator('#delete-note')).toHaveText(note);
    await expect(page.locator('#delete-note a')).toHaveCount(orders.length);
    expect(db.rows).toEqual({});
    await close();
  }
});

test('vergi formu: kilise soruları ancak ayrı izinden sonra; izin geri alınınca yanıtlar siliniyor', async ({ browser }) => {
  const db = taxTable({ 2025: { tax_year: 2025, marital_status: 'single' } });
  const estimates = [];
  const { page, sent, log, close } = await open(browser, FORM, { ...db, 'POST abibot-chat': (_, body) => { estimates.push(body.taxData); return db['POST abibot-chat'](_, body); } });
  const box = page.getByRole('checkbox', { name: /Kilise üyeliğiyle ilgili yanıtlarımın .* açıkça izin veriyorum/ });
  await expect(box).not.toBeChecked();
  await expect(field(page, 'church_member')).toBeHidden();
  await expect.poll(() => estimates.at(-1)?.church_member).toBe(false); // only for the calculation, nothing is saved
  expect(names(sent)).toEqual([]);
  await box.check();
  await field(page, 'church_member').selectOption('true');
  await expect.poll(() => db.rows[2025].church_member).toBe(true);
  expect(Date.parse(db.rows[2025].church_consent_at)).toBeGreaterThan(Date.now() - 60000);
  await page.locator('#mode-toggle').click();
  await field(page, 'church_tax_paid').fill('500');
  await expect.poll(() => db.rows[2025].church_tax_paid).toBe(500);
  await box.uncheck();
  await expect(field(page, 'church_member')).toBeHidden();
  await expect(field(page, 'church_tax_paid')).toBeHidden();
  await expect.poll(() => db.rows[2025]).toEqual({ tax_year: 2025, marital_status: 'single' });
  expect(log.dialogs).toHaveLength(1); // asked once: there were answers
  await close();
});

test('vergi formu: izinsiz kalmış eski kilise yanıtı gösterilmiyor, hesaba girmiyor, silinebiliyor', async ({ browser }) => {
  const db = taxTable({ 2025: { tax_year: 2025, church_member: true, church_tax_paid: 300 } });
  const estimates = [];
  const { page, close } = await open(browser, FORM, { ...db, 'POST abibot-chat': (_, body) => { estimates.push(body.taxData); return db['POST abibot-chat'](_, body); } });
  await expect(field(page, 'church_member')).toBeHidden();
  await expect.poll(() => estimates.at(-1)).toEqual({ tax_year: 2025, church_member: false });
  await page.getByRole('button', { name: 'Bu yanıtları sil' }).click();
  await expect.poll(() => db.rows[2025]).toEqual({ tax_year: 2025 });
  await expect(page.getByRole('button', { name: 'Bu yanıtları sil' })).toBeHidden();
  await close();
});

test('vergi formu: tahminin yanında doğru gerekçe ve hangi eşin bilgisinin eksik olduğu yazıyor', async ({ browser }) => {
  const db = taxTable({ 2025: { tax_year: 2025, marital_status: 'married', spouse_lives_in_germany: true, joint_assessment: false } });
  let estimate = { status: 'ok', tax_year: 2025, refund: 120, low: 100, high: 140, steps: [], warnings: ['married_separate'] };
  const { page, close } = await open(browser, FORM, { ...db, 'POST abibot-chat': () => ({ taxEstimate: estimate }) });
  await expect(page.locator('#estimate li')).toHaveText(['Ayrı beyan seçildiği için tek kişilik tarife ile hesaplandı.', 'Kilise üyeliği sorusu yanıtlanmadı; tahminde kilise vergisi yok.']);
  estimate = { status: 'missing_data', missing: ['gross_income_brutto', 'spouse_lives_in_germany', 'spouse_gross_income_brutto'] };
  await field(page, 'joint_assessment').selectOption('true');
  await expect(page.locator('#estimate li')).toHaveText(['Brüt ücret', "Eşiniz Almanya'da mı yaşıyor?", 'Eşiniz: Brüt ücret']);
  await close();
});

test('vergi formu: açık kalan kilise sorusunu tahmin bir kez ve kiminki olduğuna göre söylüyor', async ({ browser }) => {
  const couple = { tax_year: 2025, marital_status: 'married', spouse_lives_in_germany: true, joint_assessment: true, church_consent_at: '2026-12-01T10:00:00Z' };
  const nobody = 'Kilise üyeliği sorusu yanıtlanmadı; tahminde kilise vergisi yok.';
  for (const [answers, warnings, text] of [
    [{}, [], nobody], // the server function as it was before
    [{}, ['church_unknown'], nobody],
    [{ church_member: true }, ['church_unknown', 'church_tax_mixed_simplified'], 'Eşlerden birinin kilise üyeliği sorusu yanıtlanmadı; tahminde onun kilise vergisi yok.'],
    [{ church_member: true, spouse_church_member: false }, ['church_tax_mixed_simplified'], 'Eşlerden yalnızca biri kilise üyesi; kilise vergisi basitleştirildi.'],
  ]) {
    const estimate = { status: 'ok', tax_year: 2025, refund: 120, low: 100, high: 140, steps: [], warnings };
    const { page, close } = await open(browser, FORM, { ...taxTable({ 2025: { ...couple, ...answers } }), 'POST abibot-chat': () => ({ taxEstimate: estimate }) });
    await expect(page.locator('#estimate li')).toHaveText([text]);
    await close();
  }
});

test('vergi formu: hesaplanamayan yıl listede belli', async ({ browser }) => {
  const { page, close } = await open(browser, FORM, { ...taxTable({ 2025: { tax_year: 2025 } }), 'GET tax_facts': () => [{ tax_year: 2025 }, { tax_year: 2026 }] });
  await expect(page.locator('#year-select option[value="2023"]')).toHaveText('2023 (tahmin yok)');
  await expect(page.locator('#year-select option[value="2025"]')).toHaveText('2025 ✓');
  await close();
});

test('vergi formu: başka sekmede çıkış yapılınca bilgiler ekrandan gidiyor', async ({ browser }) => {
  const { page, close } = await open(browser, FORM, taxTable({ 2025: { tax_year: 2025, gross_income_brutto: 45000 } }));
  await expect(page.locator('#app')).toBeVisible();
  await page.evaluate(() => { // what the other tab tells this one
    const key = Object.keys(localStorage).find((k) => k.endsWith('-auth-token'));
    localStorage.removeItem(key);
    new BroadcastChannel(key).postMessage({ event: 'SIGNED_OUT', session: null });
  });
  await expect(page.locator('#gate')).toContainText('Vergi formunu kullanmak için giriş yap.');
  await expect(page.locator('#gate a')).toHaveAttribute('href', 'login.html?redirect=vergi-formu.html%3Fyil%3D2025');
  await expect(page.locator('#app')).toBeHidden();
  await expect(field(page, 'gross_income_brutto')).toHaveCount(0);
  await close();
});

test('vergi formu: uzun süre açık kalan sayfa kaydetmeye devam ediyor', async ({ browser }) => {
  const db = taxTable({ 2025: { tax_year: 2025 } });
  const { page, sent, close } = await open(browser, FORM, { 'GET tax_returns': db['GET tax_returns'], 'POST abibot-chat': db['POST abibot-chat'] }, { expired: true });
  await field(page, 'has_children').selectOption('true');
  await expect(state(page)).toHaveText('✓ Kaydedildi');
  expect(saved(sent)[0].p_set).toEqual({ has_children: true });
  await close();
});

test('vergi formu: künye ve gizlilik bağlantıları altta duruyor', async ({ browser }) => {
  const { page, close } = await open(browser, FORM, taxTable());
  for (const name of ['Impressum', 'Gizlilik']) await expect(page.locator('footer').getByRole('link', { name, exact: true })).toBeVisible();
  await close();
});

// ── paket-checkout.html ──
const PACKAGE = { id: 'p1', slug: 'standart', title_tr: 'Standart paket', title_de: 'Standardpaket', description_tr: 'Açıklama', description_de: 'Beschreibung', duration_tr: '1 saat', duration_de: '1 Stunde',
  bb_price_cents: 4900, advisor_price_cents: 14900, duration_minutes: 60 };
const SLOT = '2027-02-01T09:00:00+00:00', LATER = '2027-02-01T10:00:00+00:00', NEXT_DAY = '2027-02-02T09:00:00+00:00';
const STRIPE = 'https://checkout.stripe.com/c/pay/1';
const refuse = (code) => ({ status: 400, json: { code: 'P0001', message: code } });

// The orders of the member, with the function that opens one and the server function for the payment
function orderTable(more = {}, orders = []) {
  const db = {
    orders,
    'GET tax_packages': () => [PACKAGE],
    'GET tax_orders': (query) => db.orders.filter((o) => ['id', 'user_id', 'expert_id', 'slot_start', 'status'].every((c) => {
      const rule = query.get(c);
      return !rule || (rule.startsWith('in.') ? rule.slice(4, -1).split(',').includes(o[c]) : rule === `eq.${o[c]}`);
    })),
    'POST rpc/bb_tax_advisors': () => [
      { expert_id: 'e1', display_name: 'Ayşe Vergi', title: 'Steuerberaterin', bio: 'Berlin', avg_response_hours: 4, price_cents: 14900 },
      { expert_id: 'e2', display_name: 'Can Hesap', title: 'Steuerberater', bio: 'Köln', avg_response_hours: 8, price_cents: 14900 },
    ],
    'POST rpc/bb_tax_slots': () => [SLOT, LATER, NEXT_DAY].map((slot_start) => ({ slot_start })),
    'POST rpc/bb_create_tax_order': (_, b) => {
      const id = `${db.orders.length + 1}`.padStart(8, 'a') + '-0000-4000-8000-000000000000';
      db.orders.push(order({ id, expert_id: b.p_expert, slot_start: b.p_slot, status: b.p_expert ? 'requested' : 'waitlist' }));
      return id;
    },
    'POST tax-pay': () => ({ url: STRIPE }),
    ...more,
  };
  return db;
}
const order = (more) => ({ id: 'bbbbbbb1-0000-4000-8000-000000000000', user_id: ME, expert_id: 'e1', status: 'requested', created_at: '2026-12-20T10:00:00Z', bb_price_cents: 4900, advisor_price_cents: 14900,
  bb_paid_at: null, advisor_paid_at: null, slot_start: SLOT, meet_url: null, tax_packages: PACKAGE, ...more });
const count = (sent, name) => sent.filter((s) => s.name === name).length;
const buy = async (page) => {
  await page.getByRole('button', { name: '10:00' }).click(); // 09:00 UTC in Berlin
  await page.locator('#ck-consent').check();
  await page.getByRole('button', { name: 'Ödemeye geç' }).click();
};
const NEW = 'paket-checkout.html?paket=standart', ONE = `paket-checkout.html?order=${order().id}`;

test('paket siparişi: ödeme sayfası açılmazsa sipariş duruyor, ikincisi açılmıyor', async ({ browser }) => {
  let up = false;
  const { page, sent, log, close } = await open(browser, NEW, orderTable({ 'POST tax-pay': () => (up ? { url: STRIPE } : FAIL) }));
  await buy(page);
  await expect(page.getByRole('alert')).toHaveText('Siparişin kayıtlı, ama ödeme sayfası açılamadı. Tekrar dene.');
  expect(page.url()).toContain('?order=aaaaaaa1-'); // reloading shows the order too
  up = true;
  await page.getByRole('button', { name: '1. BizdenBize kısmını öde' }).click();
  await expect.poll(() => log.left).toEqual([STRIPE]);
  expect(count(sent, 'POST rpc/bb_create_tax_order')).toBe(1);
  await close();
});

test('paket siparişi: randevuyu kendi ödenmemiş siparişi tutuyorsa o siparişle devam ediyor', async ({ browser }) => {
  const { page, log, close } = await open(browser, NEW, orderTable({ 'POST rpc/bb_create_tax_order': () => refuse('slot_not_available') }, [order()]));
  await buy(page);
  await expect.poll(() => log.left).toEqual([STRIPE]);
  expect(page.url()).toContain(`?order=${order().id}`);
  await close();
  const other = await open(browser, NEW, orderTable({ 'POST rpc/bb_create_tax_order': () => refuse('slot_not_available') })); // somebody else has it
  await buy(other.page);
  await expect(other.page.locator('#ck-err')).toHaveText('Bu randevu artık boş değil. Lütfen başka bir randevu seç.');
  expect(other.log.left).toEqual([]);
  await other.close();
});

test('paket siparişi: gösterilenden başka tutar varsa ödemeye gitmeden gösteriyor', async ({ browser }) => {
  const db = orderTable();
  const { page, log, close } = await open(browser, NEW, { ...db, 'POST rpc/bb_create_tax_order': (_, b) => { const id = db['POST rpc/bb_create_tax_order'](_, b); db.orders[0].advisor_price_cents = 19900; return id; } });
  await buy(page);
  await expect(page.getByRole('alert')).toHaveText('Tutar değişmiş. Ödemeden önce yukarıdaki tutara bak.');
  await expect(page.locator('.av-sum')).toContainText('199 €');
  expect(log.left).toEqual([]);
  await close();
});

test('paket siparişi: onay gecikince ikinci kez ödeme istemiyor', async ({ browser }) => {
  const db = orderTable({}, [order()]);
  const { page, sent, close } = await open(browser, `${ONE}&step=bb`, db, { clock: true });
  await expect(async () => { // the page asks every two seconds, twelve times
    await page.clock.runFor(2000);
    await expect(page.getByRole('alert')).toContainText('Lütfen ikinci kez ödeme yapma', { timeout: 200 });
  }).toPass();
  await expect(page.getByRole('alert')).toContainText('Sipariş no: bbbbbbb1.');
  await expect(page.getByRole('link', { name: 'Bize yaz' })).toHaveAttribute('href', 'iletisim.html?konu=paket');
  await expect(page.getByRole('button', { name: /öde$/ })).toHaveCount(0);
  db.orders[0] = order({ status: 'paid_bb', bb_paid_at: '2026-12-20T10:05:00Z' });
  await page.getByRole('button', { name: 'Durumu yenile' }).click();
  await expect(page.getByRole('button', { name: '2. Danışman ücretini öde' })).toBeVisible();
  expect(count(sent, 'POST tax-pay')).toBe(0);
  await close();
});

test('paket siparişi: ödemeden önce sipariş yeniden okunuyor; ödenmiş kısım için sayfa açılmıyor', async ({ browser }) => {
  const db = orderTable({}, [order()]);
  const { page, sent, log, close } = await open(browser, ONE, db);
  db.orders[0] = order({ status: 'paid_bb', bb_paid_at: '2026-12-20T10:05:00Z' }); // the confirmation came while the page was open
  await page.getByRole('button', { name: '1. BizdenBize kısmını öde' }).click();
  await expect(page.getByRole('button', { name: '2. Danışman ücretini öde' })).toBeVisible();
  expect(count(sent, 'POST tax-pay')).toBe(0);
  expect(log.left).toEqual([]);
  await close();
});

test('paket siparişi: süresi dolan veya reddedilen siparişte ne yapılacağı yazıyor', async ({ browser }) => {
  const paid = { status: 'paid_bb', bb_paid_at: '2026-12-20T10:05:00Z' };
  for (const [row, text, link, href] of [
    [order(), 'Ödeme alınmadı; yeniden randevu seçebilirsin.', 'Yeniden randevu seç', 'paket-checkout.html?paket=standart'],
    [order(paid), 'Yeniden ödeme yapma; bize sipariş numaranla yaz. Sipariş no: bbbbbbb1.', 'Bize yaz', 'iletisim.html?konu=paket'],
    [order({ ...paid, status: 'declined' }), 'İade için bize sipariş numaranla yaz. Sipariş no: bbbbbbb1.', 'Bize yaz', 'iletisim.html?konu=paket'],
    [order({ status: 'declined' }), 'Danışman siparişi reddetti.', 'Yeniden randevu seç', 'paket-checkout.html?paket=standart'],
  ]) {
    const { page, close } = await open(browser, ONE, orderTable({ 'POST tax-pay': () => ({ status: 400, json: { error: 'slot_expired' } }) }, [row]));
    if (row.status !== 'declined') await page.getByRole('button', { name: /öde$/ }).click();
    await expect(page.locator('.av-box.warn')).toContainText(text);
    await expect(page.getByRole('link', { name: link })).toHaveAttribute('href', href);
    await expect(page.getByRole('button', { name: /öde$/ })).toHaveCount(0);
    await close();
  }
});

test('paket siparişi: yüklenemeyen danışman ve randevu listesi "yok" demiyor', async ({ browser }) => {
  let up = false;
  const all = orderTable(), either = (name) => (...a) => (up ? all[name](...a) : FAIL);
  const first = await open(browser, NEW, { ...all, 'POST rpc/bb_tax_advisors': either('POST rpc/bb_tax_advisors') });
  await expect(first.page.getByRole('alert')).toHaveText('Vergi danışmanları şu an yüklenemedi.');
  up = true;
  await first.page.getByRole('button', { name: 'Tekrar dene' }).click();
  await expect(first.page.getByText('Ayşe Vergi')).toBeVisible();
  await first.close();
  up = false;
  const second = await open(browser, NEW, { ...all, 'POST rpc/bb_tax_slots': either('POST rpc/bb_tax_slots') });
  await expect(second.page.locator('#ck-slots').getByRole('alert')).toHaveText('Boş randevular şu an yüklenemedi.');
  up = true;
  await second.page.getByRole('button', { name: 'Tekrar dene' }).click();
  await expect(second.page.getByRole('button', { name: '10:00' })).toBeVisible();
  await second.close();
});

test('paket siparişi: bekleme listesindeki üye bunu görüyor, ikinci kez yazılmıyor', async ({ browser }) => {
  const db = orderTable({ 'POST rpc/bb_tax_advisors': () => [] });
  const { page, sent, close } = await open(browser, NEW, db);
  await page.getByRole('button', { name: 'Beni haberdar et' }).click();
  await expect(page.locator('.av-ok')).toContainText('Teşekkürler!');
  await close();
  const again = await open(browser, NEW, db);
  await expect(again.page.locator('.av-ok')).toHaveText('Listedesin. Danışmanlar hazır olduğunda seni haberdar ederiz.');
  await expect(again.page.getByRole('button', { name: 'Beni haberdar et' })).toHaveCount(0);
  expect(count([...sent, ...again.sent], 'POST rpc/bb_create_tax_order')).toBe(1);
  await again.close();
});

test('paket siparişi: listede yalnız kendi siparişleri var', async ({ browser }) => {
  const { page, close } = await open(browser, 'paket-checkout.html', orderTable({}, [order(), order({ id: 'ccccccc1-0000-4000-8000-000000000000', user_id: OTHER, tax_packages: { ...PACKAGE, title_tr: 'Başkasının paketi' } })]));
  await expect(page.locator('#ck-root .av-opt')).toHaveCount(1);
  await expect(page.locator('#ck-root .av-opt')).toContainText('Standart paket');
  await close();
});

test('paket siparişi: iki dilde de deneme notu ve olmayan özet sözü yok; seçince klavye yerinde kalıyor', async ({ browser }) => {
  for (const [lang, pay, gone, part] of [['tr', 'Ödemeye geç', /Test modunda|AbiBOT özetini|ve özet/, 'hazırlık ve randevu'], ['de', 'Weiter zur Zahlung', /Testmodus|AbiBOT-Zusammenfassung|und Zusammenfassung\)/, 'Vorbereitung und Termin']]) {
    const { page, close } = await open(browser, NEW, orderTable(), { lang });
    await expect(page.getByRole('button', { name: pay })).toBeVisible();
    await expect(page.locator('#ck-root')).not.toContainText(gone);
    await expect(page.locator('#ck-sumbox')).toContainText(part);
    await page.getByRole('radio').first().focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('radio').nth(1)).toBeFocused();
    await expect(page.getByRole('radio').nth(1)).toBeChecked();
    await page.locator('#ck-day').focus();
    await page.locator('#ck-day').selectOption({ index: 1 });
    await expect(page.locator('#ck-day')).toBeFocused();
    await page.locator('.av-slotb').first().focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.av-slotb').first()).toBeFocused();
    await expect(page.locator('.av-slotb').first()).toHaveAttribute('aria-pressed', 'true');
    await close();
  }
});

test('paket siparişi: Almanca telefonda tutar ikiye bölünmüyor, geri bağlantısı Almanca', async ({ browser }) => {
  const { page, close } = await open(browser, NEW, orderTable(), { lang: 'de', width: 375 });
  const rows = page.locator('#ck-sumbox .r');
  await expect(rows).toHaveCount(3);
  const heights = await rows.locator('> div:nth-child(2)').evaluateAll((all) => all.map((d) => { const r = document.createRange(); r.selectNodeContents(d); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; }));
  expect(heights).toEqual([1, 1, 1]);
  await expect(page.locator('#ck-root a').first()).toHaveText('← AbiBOT Steuern');
  await close();
});

test('paket siparişi: randevu saatleri altındaki yazıyı örtmüyor', async ({ browser }) => {
  const { page, close } = await open(browser, NEW, orderTable());
  await expect(page.locator('.av-slotb').first()).toBeVisible();
  const times = await page.locator('.av-slotb').last().boundingBox(), text = await page.locator('#ck-slots + p').boundingBox();
  expect(text.y).toBeGreaterThanOrEqual(times.y + times.height);
  await close();
});

// ── uzman-paket-fiyatlari.html ──
const PANEL = 'uzman-paket-fiyatlari.html';
function advisorTable(more = {}) {
  const db = {
    times: [[1, '09:00:00', '12:00:00'], [3, '14:00:00', '17:00:00']],
    offers: [{ package_id: 'p1', active: true }],
    addFails: false,
    'GET experts': () => [{ id: 'e1', profile_id: ME, is_verified: true, categories: ['tax'], stripe_account_id: 'a', stripe_ready: false }],
    'GET tax_packages': () => [PACKAGE, { ...PACKAGE, id: 'p2', title_tr: 'Uzun paket' }],
    'GET advisor_package_prices': () => db.offers,
    'POST advisor_package_prices': (_, rows) => { db.offers = rows; return rows; },
    'GET tax_orders': () => [],
    'GET advisor_availability': () => db.times.map(([weekday, start_time, end_time]) => ({ weekday, start_time, end_time })),
    'DELETE advisor_availability': (query) => {
      const at = (r) => ['weekday', 'start_time', 'end_time'].every((c, i) => !query.get(c) || String(r[i]).startsWith(query.get(c).slice(3)));
      const gone = db.times.filter(at);
      db.times = db.times.filter((r) => !at(r));
      return gone;
    },
    'POST advisor_availability': (_, rows) => {
      if (db.addFails && rows.some((r) => r.start_time === '18:00')) return FAIL;
      rows.forEach((r) => db.times.push([r.weekday, `${r.start_time}:00`, `${r.end_time}:00`]));
      return rows;
    },
    ...more,
  };
  return db;
}
const lines = (db) => db.times.map((r) => r.join(' ')).sort();

test('danışman paneli: yalnız değişen saat aralığı kaydediliyor; olmazsa takvim boşalmıyor', async ({ browser }) => {
  const db = advisorTable();
  const { page, sent, close } = await open(browser, PANEL, db);
  await page.locator('.av-st').nth(1).selectOption('18:00');
  await page.locator('.av-en').nth(1).selectOption('20:00');
  db.addFails = true;
  await page.getByRole('button', { name: 'Müsaitliği kaydet' }).click();
  await expect(page.locator('#av-err')).toContainText('Kaydedilemedi.');
  expect(lines(db)).toEqual(['1 09:00:00 12:00:00', '3 14:00:00 17:00:00']);
  await expect(page.locator('.av-st').nth(1)).toHaveValue('18:00'); // what was entered stays
  db.addFails = false;
  await page.getByRole('button', { name: 'Müsaitliği kaydet' }).click();
  await expect(page.locator('#av-err')).toHaveText('Kaydedildi ✓');
  expect(lines(db)).toEqual(['1 09:00:00 12:00:00', '3 18:00:00 20:00:00']);
  for (const s of sent.filter((x) => x.name === 'DELETE advisor_availability')) expect(s.query.get('weekday')).toBe('eq.3'); // Monday was never touched
  await close();
});

test('danışman paneli: çakışan aralık kaydedilmiyor; bir bölümü kaydetmek ötekinde yazılanı silmiyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, PANEL, advisorTable());
  await page.getByRole('button', { name: '+ Zaman aralığı ekle' }).click();
  await page.locator('.av-st').nth(2).selectOption('11:00'); // Monday 09:00–12:00 is there already
  await page.getByRole('button', { name: 'Müsaitliği kaydet' }).click();
  await expect(page.locator('#av-err')).toHaveText('Aynı günde iki aralık çakışıyor. Birini değiştir veya sil.');
  await page.locator('.ad-on').nth(1).check();
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(page.locator('#ad-prerr')).toHaveText('Kaydedildi ✓');
  await expect(page.locator('.av-st').nth(2)).toHaveValue('11:00');
  await expect(page.getByRole('checkbox', { name: 'Sunuyorum: Uzun paket' })).toBeChecked();
  expect(names(sent)).toEqual(['POST advisor_package_prices']);
  await close();
});

test('danışman paneli: yüklenemezse ve Stripe yanıt vermezse bunu söylüyor', async ({ browser }) => {
  let up = false;
  const all = advisorTable();
  const { page, close } = await open(browser, `${PANEL}?stripe=return`, { ...all, 'GET tax_packages': (...a) => (up ? all['GET tax_packages'](...a) : FAIL), 'POST tax-pay': () => FAIL });
  await expect(page.getByRole('alert')).toHaveText(`Yüklenemedi. ${LATER_ON}`);
  up = true;
  await page.getByRole('button', { name: 'Tekrar dene' }).click();
  await expect(page.locator('#ad-sterr')).toHaveText('Stripe şu an yanıt vermedi, tekrar dene.');
  await expect(page.getByLabel('Gün (1)')).toBeVisible();
  await close();
});

test('danışman paneli: siparişin durumu her aşamada okunur bir sözle yazıyor', async ({ browser }) => {
  const states = ['waitlist', 'requested', 'paid_bb', 'paid_advisor', 'paid', 'completed', 'declined', 'cancelled'];
  const orders = states.map((status, i) => ({ id: `o${i}`, status, created_at: '2026-12-01T10:00:00Z', advisor_price_cents: 14900, summary_text: '', slot_start: null, meet_url: null, tax_packages: PACKAGE }));
  for (const lang of ['tr', 'de']) {
    const { page, close } = await open(browser, PANEL, advisorTable({ 'GET tax_orders': () => orders }), { lang });
    await expect(page.locator('.av-sum')).toHaveCount(states.length);
    for (const [i, raw] of states.entries()) await expect(page.locator('.av-sum').nth(i)).not.toContainText(raw);
    await close();
  }
});

test('danışman paneli: kaydedilen şeye, yalnız yeniden okunamadı diye "olmadı" demiyor', async ({ browser }) => {
  let done = false;
  const db = advisorTable(), sold = { id: 'o1', status: 'paid', created_at: '2026-12-01T10:00:00Z', advisor_price_cents: 14900, summary_text: '', slot_start: null, meet_url: null, tax_packages: PACKAGE };
  const { page, log, close } = await open(browser, PANEL, { ...db, 'GET tax_orders': () => (done ? FAIL : [sold]), 'GET advisor_package_prices': () => (done ? FAIL : db.offers),
    'POST advisor_package_prices': (_, rows) => { done = true; return rows; }, 'POST rpc/bb_tax_order_set_status': () => null });
  await page.locator('.ad-on').nth(1).check();
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(page.locator('#ad-prerr')).toHaveText('Kaydedildi ✓');
  await expect(page.locator('.ad-on').nth(1)).toBeChecked();
  await page.getByRole('button', { name: 'Tamamlandı' }).click();
  await expect(page.getByRole('button', { name: 'Tamamlandı' })).toHaveCount(0);
  await expect(page.locator('.av-sum')).toContainText('Tamamlandı');
  expect(log.dialogs).toEqual([]);
  await close();
});

// ── admin-steuer.html ──
const ADMIN = 'admin-steuer.html';
const adminTable = (more) => ({
  'POST rpc/bb_is_admin': () => true, 'GET tax_packages': () => [PACKAGE], 'GET experts': () => [], 'GET tax_orders': () => [], 'GET profiles': () => undefined, ...more,
});

test('vergi yönetimi: tutar yazıldığı gibi okunuyor, yalnız değişen alan gidiyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, ADMIN, adminTable({ 'PATCH tax_packages': (_, body) => [{ ...PACKAGE, ...body }] }));
  const price = page.getByLabel('Danışman ücreti (€)'), save = page.getByRole('button', { name: 'Kaydet' });
  await expect(page.locator('[data-total]')).toHaveText('198 €');
  await price.fill('yüz elli');
  await save.click();
  await expect(page.locator('.av-f .av-err')).toHaveText('BizdenBize ücreti 1–1.000 €, danışman ücreti 10–5.000 € olmalı.');
  await expect(price).toBeFocused();
  await price.fill('1.250');
  await expect(page.locator('[data-total]')).toHaveText('1.299 €'); // before saving
  await save.click();
  await expect(page.locator('.av-f .av-err')).toHaveText('Kaydedildi ✓');
  await page.getByLabel('Başlık (DE)').fill('');
  await save.click();
  await expect(page.locator('.av-f .av-err')).toHaveText('Başlık iki dilde de dolu olmalı.');
  expect(sent.filter((s) => s.name === 'PATCH tax_packages').map((s) => s.body)).toEqual([{ advisor_price_cents: 125000 }]);
  await close();
});

test('vergi yönetimi: siparişte kimin olduğu görünüyor, bekleyenlere gizli kopyayla yazılabiliyor', async ({ browser }) => {
  const people = [{ id: ME, first_name: 'Ayşe', last_name: 'Yılmaz', email: 'ayse@example.com' }, { id: OTHER, first_name: 'Can', last_name: 'Demir', email: 'can@example.com' }];
  let known = people;
  const answers = adminTable({ 'GET tax_orders': () => [order({ status: 'waitlist' }), order({ id: 'ccccccc1-0000-4000-8000-000000000000', user_id: OTHER, status: 'waitlist' })], 'GET profiles': (query) => (query.get('id')?.startsWith('in.') ? known : undefined) });
  const { page, close } = await open(browser, ADMIN, answers);
  await expect(page.locator('.av-tbl tbody tr').first()).toContainText('Ayşe Yılmaz');
  await expect(page.locator('.av-tbl tbody tr').first()).toContainText('bbbbbbb1'); // the number the member sees in the order
  await expect(page.getByRole('link', { name: 'can@example.com' })).toHaveAttribute('href', 'mailto:can@example.com');
  await expect(page.getByRole('link', { name: 'Bekleyenlere e-posta yaz' })).toHaveAttribute('href', /^mailto:\?bcc=ayse@example\.com,can@example\.com&subject=/);
  await close();
  known = FAIL;
  const second = await open(browser, ADMIN, answers);
  await expect(second.page.locator('#am-root')).toContainText('Üyelerin adı ve e-postası yüklenemedi.');
  await expect(second.page.locator('.av-tbl tbody tr')).toHaveCount(2);
  await second.close();
});

test('vergi yönetimi: yönetici olmayana ne olduğu ve danışman paneli gösteriliyor', async ({ browser }) => {
  const { page, asked, close } = await open(browser, ADMIN, adminTable({ 'POST rpc/bb_is_admin': () => false }));
  await expect(page.locator('#am-root')).toContainText('Bu sayfa yalnızca adminler içindir.');
  await expect(page.getByRole('link', { name: 'Danışman paneline git' })).toHaveAttribute('href', 'uzman-paket-fiyatlari.html');
  expect(asked.map((s) => s.name)).not.toContain('GET tax_orders');
  await close();
});

// ── all four ──
for (const [path, name, start] of [[FORM, 'GET tax_returns', taxTable], ['paket-checkout.html', 'GET tax_orders', orderTable], [PANEL, 'GET tax_packages', advisorTable], [ADMIN, 'GET tax_packages', adminTable]]) {
  test(`${path.split('?')[0]}: bağlantı yoksa interneti, sunucu hata verirse beklemeyi öneriyor`, async ({ browser }) => {
    for (const [answer, advice] of [[CUT, OFFLINE], [FAIL, LATER_ON]]) {
      const { page, close } = await open(browser, path, { ...start(), [name]: () => answer });
      await expect(page.getByRole('alert')).toContainText(advice);
      await expect(page.getByRole('button', { name: 'Tekrar dene' })).toBeVisible();
      await close();
    }
  });
}
