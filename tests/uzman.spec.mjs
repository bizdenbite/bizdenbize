// Tests for the pages around experts: list, profile (as a member and as the expert), team panel, application.
import { test, expect } from '@playwright/test';
import { visit } from './lib/visit.mjs';
import { ME, OTHER, session } from './lib/fake-supabase.mjs';

const EXPERT = '33333331-3333-4333-8333-333333333331';
const PROFILE = `expert-profile.html?id=${EXPERT}`;
const uid = (n) => `4444444${n}-4444-4444-8444-44444444444${n}`;
const refuse = (message) => ({ refused: { code: 'P0001', message } }); // a sentence of the database for people

// Opens a page. `answers` replaces the invented rows of single tables or functions:
//   { experts_public: [row], 'rpc/bb_question_pool': [row], 'PATCH experts': (body, address) => row }
// `asked`: the addresses of everything that was read. `sent()`: everything that was written.
async function open(browser, path, answers = {}, { clock, ...options } = {}) {
  const asked = [];
  const all = [];
  const withAnswers = async (page) => {
    if (clock) await page.clock.install();
    await page.route(/\/(rest|functions)\/v1\//, async (route) => {
      const req = route.request();
      const method = req.method();
      if (method === 'OPTIONS') return route.fallback();
      const address = decodeURIComponent(req.url().split(/\/(?:rest\/)?v1\//)[1]);
      const name = address.split('?')[0];
      const body = req.postDataJSON();
      if (method === 'GET') asked.push(address);
      else all.push({ name: `${method} ${name}`, body, login: req.headers().authorization });
      let own = answers[`${method} ${name}`] ?? answers[method === 'GET' || name.startsWith('rpc/') ? name : ''];
      if (typeof own === 'function') own = await own(body, address);
      if (own === undefined) return route.fallback();
      const single = /pgrst\.object/.test(req.headers().accept || '');
      const n = Array.isArray(own) ? own.length : 1;
      return route.fulfill({
        status: own?.refused ? 400 : 200,
        headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', 'content-type': 'application/json', 'content-range': n ? `0-${n - 1}/${n}` : '*/0' },
        body: JSON.stringify(own?.refused || (single && Array.isArray(own) ? own[0] : own)),
      });
    });
    return page;
  };
  const wrapped = {
    newContext: async (o) => {
      const context = await browser.newContext(o);
      const newPage = context.newPage.bind(context);
      context.newPage = async () => withAnswers(await newPage());
      return context;
    },
  };
  const v = await visit(wrapped, { path, ...options });
  return { ...v, asked, sent: () => all.filter((s) => !/bb_is_|bb_question_pool|unread|bb_log_error/.test(s.name)) }; // these only read
}

const person = { id: EXPERT, first_name: 'İbrahim', last_name: 'Işık', title: 'Steuerberater', bio: 'Vergi danışmanıyım.', categories: ['tax', 'visa'], languages: ['tr', 'de'], is_verified: true, website: null,
  free_consult: false, free_consult_note: null, whatsapp_number: null, rating: null, review_count: 0, response_count: 0, avg_response_hours: null };
const own = { ...person, status: 'approved', is_active: true, phone: '+49 30 1234567', phone_verified: false, whatsapp_enabled: false, profiles: { first_name: 'İbrahim', last_name: 'Işık' } };
const question = (n, more) => ({ id: uid(n), expert_id: null, category: 'tax', language: 'tr', question: `Örnek soru ${n}`, abibot_answer: null, expert_response: null, status: 'pending', claim_status: null, is_probono: false,
  rating: null, rating_comment: null, created_at: `2026-12-0${n}T10:00:00Z`, asker: { first_name: 'Ayşe', last_name: 'Demir', city: 'Bonn' }, ...more });
const isAnswered = (address) => /status=in\.\(answered/.test(address);
// the page as the expert sees it
const asExpert = (questions = [], more = {}) => ({
  experts_public: [{ ...person, profile_id: ME }], experts: [own], 'rpc/bb_question_pool': [], expert_reviews: (body, address) => (isAnswered(address) ? [] : questions), 'PATCH experts': (body) => ({ ...own, ...body }), ...more,
});

for (const path of ['uzmanlar.html', PROFILE, 'expert-panel.html', 'uzman-basvuru.html']) {
  test(`${path.split('?')[0]}: yüklenemezse bunu söylüyor, boş liste gibi görünmüyor`, async ({ browser }) => {
    const { page, close } = await open(browser, path, {}, { mode: 'error' });
    await expect(page.getByText('Yüklenemedi').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tekrar dene' })).toBeVisible();
    expect(await page.locator('body').innerText()).not.toMatch(/uzman yok|bulunamadı|Harika|Başvuruyu Gönder/);
    await close();
  });
}

test('uzman listesi: "ibrahim" yazınca İbrahim çıkıyor, yanıt süresi yalnız ölçüldüyse yazıyor', async ({ browser }) => {
  const { page, close } = await open(browser, 'uzmanlar.html', { experts_public: [person, { ...person, id: uid(2), first_name: 'Can', last_name: 'Öz', avg_response_hours: 0.4 }, { ...person, id: uid(3), first_name: 'Ece', last_name: 'Ay', avg_response_hours: 72 }] });
  const cards = page.locator('.expert-card');
  await expect(cards).toHaveCount(3);
  expect(await cards.nth(0).innerText()).not.toContain('ort. süre');
  await expect(cards.nth(1)).toContainText('1 saatten az');
  await expect(cards.nth(2)).toContainText('3 gün');
  await page.fill('#expert-search', 'ibrahim');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('İbrahim Işık');
  await close();
});

test('uzman profili: başka bir üye yalnız herkese açık bilgileri istiyor', async ({ browser }) => {
  const { page, asked, close } = await open(browser, PROFILE);
  await expect(page.locator('#expert-hero')).toBeVisible();
  expect(asked.filter((a) => a.startsWith('experts_public?'))).toHaveLength(1);
  expect(asked.filter((a) => /^experts\?|phone|email|address|select=\*/.test(a))).toEqual([]);
  await expect(page.locator('.owner-panel')).toHaveCount(0);
  await close();
});

test('uzmana soru: ?ask=1 pencereyi uzmanın konularıyla açıyor, soru gidiyor, pencere yeniden açılıyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, `${PROFILE}&ask=1`, { experts_public: [{ ...person, profile_id: OTHER }] });
  await expect(page.locator('#ask-modal')).toBeVisible();
  expect(await page.locator('#ask-category option').evaluateAll((all) => all.map((o) => o.value))).toEqual(['', 'tax', 'visa']);
  await page.selectOption('#ask-category', 'tax');
  await page.fill('#ask-question', 'Evlenince hangi vergi sınıfını seçmeliyiz?');
  await page.click('#ask-confirm-btn');
  await expect(page.locator('#ask-done')).toBeVisible();
  await expect.poll(sent).toEqual([
    { name: 'POST rpc/bb_ask_expert', body: { p_category: 'tax', p_question: 'Evlenince hangi vergi sınıfını seçmeliyiz?', p_expert: EXPERT, p_language: 'tr' }, login: expect.anything() },
    { name: 'POST notify-user', body: { type: 'direct_question', review_id: uid(1) }, login: `Bearer ${session.access_token}` },
  ]);
  await page.click('#ask-cancel-btn');
  await page.getByRole('button', { name: 'Doğrudan Soru Sor' }).click();
  await expect(page.locator('#ask-question')).toBeVisible();
  await expect(page.locator('#ask-question')).toHaveValue('');
  expect(await page.locator('body').innerText()).not.toMatch(/kredi/i);
  await close();
});

test('uzmana soru: kabul edilmezse nedeni yazıyor, yazılan soru duruyor', async ({ browser }) => {
  const why = 'Cevap bekleyen üç sorun var. Biri cevaplanınca yeni soru sorabilirsin.';
  const { page, sent, close } = await open(browser, `${PROFILE}&ask=1`, { experts_public: [{ ...person, profile_id: OTHER }], 'rpc/bb_ask_expert': refuse(why) });
  await page.selectOption('#ask-category', 'visa');
  await page.fill('#ask-question', 'Oturum kartım bitmeden ne yapmalıyım?');
  await page.click('#ask-confirm-btn');
  await expect(page.locator('#ask-error')).toHaveText(why);
  await expect(page.locator('#ask-question')).toHaveValue('Oturum kartım bitmeden ne yapmalıyım?');
  await expect(page.locator('#ask-confirm-btn')).toBeEnabled();
  expect(sent()).toHaveLength(1); // no e-mail
  await close();
});

test('uzmanın sayfası: havuzdaki soruda ad yok, soru yazıldığı gibi görünüyor, yarım cevap kaybolmuyor', async ({ browser }) => {
  const text = 'Kira 900 € < 1.200 € olur mu? <b>Acil</b>';
  const { page, sent, close } = await open(browser, PROFILE, asExpert([question(1, { question: text, expert_id: EXPERT })], { 'rpc/bb_question_pool': [{ id: uid(2), category: 'visa', language: 'tr', question: text, abibot_answer: `- ${text}`, created_at: '2026-12-02T10:00:00Z' }] }));
  const [mine, pool] = [1, 2].map((n) => page.locator(`#owner-card-${uid(n)}`));
  await expect(mine.locator('.owner-question')).toHaveText(text);
  await expect(mine.locator('.owner-card-user')).toContainText('Ayşe Demir');
  await expect(pool.locator('.owner-question')).toHaveText(text);
  await expect(pool.locator('.owner-abibot-body')).toHaveText(text);
  await expect(pool.locator('.owner-card-user')).toContainText('Bir üye');
  await page.getByRole('button', { name: 'Ekip Havuzu' }).click();
  await expect(page.locator('.owner-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Tümü', exact: true }).click();

  await mine.locator('textarea').fill('Yarım kalmış bir cevap');
  await pool.getByRole('button', { name: 'Bu Soruyu Üstlen' }).click();
  await expect(pool).toContainText('onayı bekliyor');
  await expect(mine.locator('textarea')).toHaveValue('Yarım kalmış bir cevap');
  expect(sent().map((s) => [s.name, s.body])).toEqual([['POST rpc/bb_claim_question', { p_review: uid(2) }]]);
  await close();
});

test('uzmanın cevabı: kabul edilmezse yazı duruyor, kaydolunca üyeye e-posta isteniyor', async ({ browser }) => {
  let answer = refuse('Bu soru zaten cevaplandı.');
  const { page, sent, close } = await open(browser, PROFILE, asExpert([question(1, { expert_id: EXPERT })], { 'rpc/bb_answer_question': () => answer }));
  const card = page.locator(`#owner-card-${uid(1)}`);
  await card.locator('textarea').fill('Üçüncü ve beşinci sınıf ancak geliriniz farklıysa uygundur.');
  await card.getByRole('button', { name: 'Yanıtı Gönder' }).click();
  await expect(card.locator('.owner-error')).toHaveText('Bu soru zaten cevaplandı.');
  await expect(card.locator('textarea')).toHaveValue(/^Üçüncü ve beşinci/);
  answer = null;
  await card.getByRole('button', { name: 'Yanıtı Gönder' }).click();
  await expect.poll(() => sent().map((s) => s.name)).toEqual(['POST rpc/bb_answer_question', 'POST rpc/bb_answer_question', 'POST notify-user']);
  expect(sent()[2]).toEqual({ name: 'POST notify-user', body: { type: 'expert_answered', review_id: uid(1) }, login: `Bearer ${session.access_token}` });
  await close();
});

test('uzman bilgisini değiştirince yalnız değişen alan gidiyor ve sayfa "Onay bekliyor" diyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, PROFILE, asExpert([question(1, { expert_id: EXPERT })], { 'PATCH experts': (body) => ({ ...own, ...body, status: 'pending' }) })); // the database decides about the state
  await expect(page.locator('#expert-hero')).not.toContainText('Onay bekliyor');
  await expect(page.locator('.owner-card textarea')).toBeVisible();
  await page.getByRole('button', { name: 'Düzenle' }).click();
  await page.fill('#exp-title', 'Rechtsanwalt');
  await page.click('#exp-save');
  await expect(page.locator('#owner-expertise')).toContainText('Değişikliğin onay bekliyor');
  await expect(page.locator('#expert-hero')).toContainText('Onay bekliyor');
  await expect(page.locator('#expert-hero')).toContainText('Rechtsanwalt');
  await expect(page.locator('.owner-card')).toContainText('Profilin onaylanınca burada yanıt yazabilirsin.'); // an answer would be refused now
  await expect(page.locator('.owner-card textarea')).toHaveCount(0);
  expect(sent().map((s) => [s.name, s.body])).toEqual([['PATCH experts', { title: 'Rechtsanwalt' }]]);
  await close();
});

test('kabul edilmemiş uzmana "onay bekliyor" denmiyor; "(0)" yazılan numaranın WhatsApp bağlantısı çalışıyor', async ({ browser }) => {
  const off = await open(browser, PROFILE, asExpert([], { experts_public: [], experts: [{ ...own, status: 'rejected', is_active: false }], 'PATCH experts': (body) => ({ ...own, ...body, status: 'rejected', is_active: false }) }));
  await off.page.getByRole('button', { name: 'Düzenle' }).click();
  await off.page.fill('#exp-title', 'Rechtsanwalt');
  await off.page.click('#exp-save');
  await expect(off.page.locator('#owner-expertise')).toContainText('Kaydedildi.');
  await expect(off.page.locator('#owner-expertise')).not.toContainText('onay bekliyor');
  await off.close();
  const { page, close } = await open(browser, PROFILE, { experts_public: [{ ...person, whatsapp_number: '+49 (0)151 2345678' }] });
  await expect(page.locator('a[href^="https://wa.me/"]').first()).toHaveAttribute('href', /wa\.me\/491512345678(\?|$)/);
  await close();
});

test('onay bekleyen uzman kendi sayfasını açabiliyor', async ({ browser }) => {
  const { page, close } = await open(browser, PROFILE, asExpert([], { experts_public: [], experts: [{ ...own, status: 'pending', is_active: false }] }));
  await expect(page.locator('#expert-hero')).toContainText('İbrahim Işık');
  await expect(page.locator('#expert-hero')).toContainText('Onay bekliyor');
  await expect(page.getByRole('button', { name: 'Düzenle' })).toBeVisible();
  await close();
});

test('uzmanın telefonu: sayfa yalnız numarayı yolluyor; WhatsApp kapatılınca numara siliniyor', async ({ browser }) => {
  const row = { ...own, whatsapp_enabled: true, whatsapp_number: '+49 151 1111111' };
  const { page, sent, close } = await open(browser, PROFILE, asExpert([], { experts: [row], 'PATCH experts': (body) => ({ ...row, ...body, phone_verified: true }) }));
  await page.fill('#phone-panel-input', '+49 151 2345678');
  await page.click('#phone-panel-send-btn');
  await page.fill('#phone-panel-otp', '123456');
  await page.getByRole('button', { name: 'Onayla' }).click();
  await expect(page.locator('#phone-panel-body')).toContainText('Doğrulandı: +49 151 2345678');
  await page.uncheck('#whatsapp-panel-toggle');
  await expect(page.locator('#whatsapp-panel-msg')).toContainText('silindi');
  expect(sent().map((s) => s.body)).toEqual([{ phone: '+49 151 2345678' }, { whatsapp_enabled: false, whatsapp_number: null }]);
  await close();
});

test('ekip paneli: yeni soru gelince açık kart ve yazılan cevap duruyor', async ({ browser }) => {
  const rows = [question(1), question(2)];
  let wait; // when set, the list needs this long
  const list = async (body, address) => {
    if (address.includes('question')) await wait;
    return isAnswered(address) ? [] : rows;
  };
  const { page, asked, close } = await open(browser, 'expert-panel.html', { expert_reviews: list }, { clock: true });
  const card = page.locator(`#card-${uid(1)}`);
  await card.locator('.rc-header').click();
  await card.locator('textarea').fill('Yarım kalmış bir cevap');
  rows.push(question(3));

  let before = asked.length;
  await page.clock.fastForward(61000);
  await page.waitForTimeout(300);
  expect(asked.slice(before)).toEqual([]); // somebody is typing

  await card.locator('textarea').blur();
  before = asked.length;
  await page.clock.fastForward(61000);
  await expect(page.locator('.review-card')).toHaveCount(3);
  await expect(card.locator('textarea')).toBeVisible();
  await expect(card.locator('textarea')).toHaveValue('Yarım kalmış bir cevap');

  before = asked.length;
  await page.clock.fastForward(61000);
  await expect.poll(() => asked.length).toBe(before + 1); // nothing new: only one short question, no texts
  expect(asked[before]).not.toContain('question');

  let arrive;
  wait = new Promise((done) => { arrive = done; });
  rows.push(question(4));
  before = asked.length;
  await page.clock.fastForward(61000);
  await expect.poll(() => asked.length).toBeGreaterThan(before + 1); // the new list is on its way
  await card.locator('textarea').focus();
  arrive();
  await page.waitForTimeout(500);
  await expect(card.locator('textarea')).toBeFocused(); // it waits for the next look
  await expect(page.locator('.review-card')).toHaveCount(3);
  await close();
});

test('ekip paneli: sorular yüklenemezse "Harika" demiyor, filtreye basınca da', async ({ browser }) => {
  const { page, close } = await open(browser, 'expert-panel.html', { expert_reviews: { refused: { code: 'XX000', message: 'x' } } });
  for (const filter of ['Yanıtlandı', 'Hukuki']) {
    await page.locator('.filter-btn', { hasText: filter }).click();
    await expect(page.locator('#reviews-main')).toContainText('Yüklenemedi');
    await expect(page.locator('#reviews-main')).not.toContainText('Harika');
  }
  await expect(page.locator('#stat-pending, #stat-answered, #count-all')).toHaveText(['—', '—', '—']); // unknown is not 0
  await close();
});

test('ekip paneli: onay, atama ve cevap veritabanı fonksiyonuyla yapılıyor, red sebebi görünüyor', async ({ browser }) => {
  let decide = refuse('Bu soruda bekleyen bir talep yok. Sayfayı yenile.');
  const rows = [question(1, { claim_status: 'pending', expert_id: EXPERT }), question(2)];
  const { page, log, sent, close } = await open(browser, 'expert-panel.html', {
    expert_reviews: (body, address) => (isAnswered(address) ? [] : rows), experts: [{ ...own, profile_id: OTHER }], 'rpc/bb_decide_claim': () => decide,
  });
  const approve = page.locator('#pending-claims-list').getByRole('button', { name: 'Onayla' });
  await expect(page.locator('#pending-claims-list')).toContainText('İbrahim Işık');
  await approve.click();
  await expect.poll(() => log.dialogs).toEqual(['Bu soruda bekleyen bir talep yok. Sayfayı yenile.']);
  decide = null;
  await approve.click();

  const card = page.locator(`#card-${uid(2)}`);
  await card.locator('.rc-header').click();
  await card.locator('select').selectOption(EXPERT);
  await card.locator('textarea').fill('Vergi iadesi için dört yıl zamanınız var.');
  await card.getByRole('button', { name: 'Yanıtı Gönder' }).click();
  await expect.poll(() => sent().map((s) => [s.name, s.body])).toEqual([
    ['POST rpc/bb_decide_claim', { p_review: uid(1), p_approve: true }],
    ['POST rpc/bb_decide_claim', { p_review: uid(1), p_approve: true }],
    ['POST rpc/bb_assign_question', { p_review: uid(2), p_expert: EXPERT }],
    ['POST rpc/bb_answer_question', { p_review: uid(2), p_answer: 'Vergi iadesi için dört yıl zamanınız var.' }],
    ['POST notify-user', { type: 'expert_answered', review_id: uid(2) }],
  ]);
  await close();
});

test('ekip paneli: yönetici olmayan uzman kendi sayfasına gidiyor, soru listesi istenmiyor', async ({ browser }) => {
  const { asked, landedOn, close } = await open(browser, 'expert-panel.html', { 'rpc/bb_is_admin': false, experts: [{ id: EXPERT }] });
  await expect.poll(landedOn).toContain(PROFILE);
  expect(asked.filter((a) => a.startsWith('expert_reviews'))).toEqual([]);
  await close();
});

test('uzman başvurusu: yalnız kişinin yazdıkları gidiyor, durumu ve telefon onayını veritabanı koyuyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, 'uzman-basvuru.html', { experts: [] });
  await page.fill('#app-title', 'Steuerberater');
  await page.fill('#app-bio', 'On yıldır vergi danışmanıyım.');
  await page.fill('#app-phone', '+49 151 2345678');
  await page.click('#app-phone-verify-btn');
  await page.fill('#app-phone-otp', '123456');
  await page.getByRole('button', { name: 'Onayla' }).click();
  await page.fill('#app-website', 'www.ornek.de');
  await expect(page.locator('#app-free-note')).toBeHidden();
  await page.check('#app-free');
  await page.fill('#app-free-note', 'ilk 15 dakika');
  await page.fill('#app-address', 'Örnek Sokak 1, 10115 Berlin');
  await page.getByRole('button', { name: 'Vergi & Finans' }).click();
  await page.getByRole('button', { name: 'Türkçe', exact: false }).last().click();
  for (const box of await page.locator('.bbc-b-cb').all()) await box.check();
  await page.click('#app-submit');
  await expect(page.locator('.status-title')).toHaveText('Başvurunuz alındı!');
  await expect.poll(() => sent().filter((s) => !s.name.includes('start_business')).map((s) => [s.name, s.body])).toEqual([
    ['POST experts', { profile_id: ME, title: 'Steuerberater', bio: 'On yıldır vergi danışmanıyım.', phone: '+49 151 2345678', address: 'Örnek Sokak 1, 10115 Berlin', website: 'https://www.ornek.de',
      free_consult: true, free_consult_note: 'ilk 15 dakika', whatsapp_consent: false, categories: ['tax'], languages: ['tr'] }],
    ['POST notify-user', { type: 'expert_application' }],
  ]);
  await close();
});

test('uzman başvurusu: başvurusu olan üye form yerine durumunu görüyor', async ({ browser }) => {
  const { page, close } = await open(browser, 'uzman-basvuru.html', { experts: [{ id: EXPERT, status: 'pending' }] });
  await expect(page.locator('.status-title')).toHaveText('Onay bekliyor');
  await expect(page.locator('.status-text a')).toHaveAttribute('href', PROFILE);
  await expect(page.locator('#app-submit')).toHaveCount(0);
  await close();
});
