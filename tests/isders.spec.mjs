// Tests for the pages with listings: jobs (is-guc), tutoring (nachhilfe), home exchange (ev-takasi) and their shared file ilan-ortak.js.
import { test, expect } from '@playwright/test';
import { fillForm, visit } from './lib/visit.mjs';
import { ME, OTHER, session } from './lib/fake-supabase.mjs';

const uid = (n) => `44444444-4444-4444-8444-${String(n).padStart(12, '0')}`;
const when = (days) => new Date(Date.now() + days * 864e5).toISOString();
const day = (days) => when(days).slice(0, 10);
const FAIL = { failed: true };

// Opens a page. "answers" come before those of the fake backend: { 'GET jobs': (query, body) => rows, FAIL or undefined }.
// "asked": every question to the database, "sent": everything that was written, both from the first moment on.
async function open(browser, path, answers = {}, options = {}) {
  const asked = [], sent = [];
  const early = {
    newContext: async (o) => {
      const context = await browser.newContext(o), make = context.newPage.bind(context);
      context.newPage = async () => {
        const page = await make();
        await page.route(/\.supabase\.co\/rest\/v1\//, async (route) => {
          const req = route.request(), url = new URL(req.url()), method = req.method();
          if (method === 'OPTIONS') return route.fallback();
          const name = `${method} ${url.pathname.split('/rest/v1/')[1]}`, body = JSON.parse(req.postData() || 'null');
          (method === 'GET' ? asked : sent).push({ name, query: url.searchParams, body, login: req.headers().authorization });
          const own = answers[name] && await answers[name](url.searchParams, body);
          if (own === undefined) return route.fallback();
          return route.fulfill({ status: own === FAIL ? 500 : 200, headers: { 'access-control-allow-origin': '*' }, json: own }).catch(() => {}); // the page may be closed by now
        });
        return page;
      };
      return context;
    },
  };
  return { ...await visit(early, { path, ...options }), asked, sent };
}
const mine = (query) => query.has('author_id') || query.has('user_id'); // the question for "İlanlarım"
const list = (asked, table) => asked.filter((a) => a.name === `GET ${table}` && !mine(a.query) && !a.query.has('id'));
const LISTS = [['is-guc.html', 'jobs', '#listings', '.listing-card'], ['nachhilfe.html', 'tutors', '#tutor-grid', '.tutor-card'], ['ev-takasi.html', 'swap_offers', '#swap-grid', '.swap-card']];

const job = (n, more) => ({
  id: uid(n), author_id: OTHER, listing_type: 'is_ilani', title: `İlan ${n}`, company: 'Örnek GmbH', contact_name: 'Ayşe', category: 'diger', worktype: 'onsite', city: 'Berlin', country: 'DE',
  salary: null, description: 'Açıklama', website: null, is_featured: false, created_at: when(-n), ...more,
});
const tutor = (n, more) => ({
  id: uid(n), user_id: OTHER, name: `Öğretmen ${n}`, subject: 'Deutsch', city: 'Berlin', levels: ['Abitur'], format: 'online', price_type: 'paid', price_label: '€10-15/saat', description: 'Açıklama',
  turkish: true, status: 'approved', rating: null, review_count: 0, ...more,
});
const swap = (n, more) => ({
  id: uid(n), user_id: OTHER, city: 'Köln', country: 'de', destination: 'Antalya', listing_kind: 'offer', home_type: 'Daire', rooms: '2+1', family_size: '👤 1-2 kişi', availability_type: 'window',
  available_from: day(10), available_to: day(40), suggested_duration: '1week', description: 'Açıklama', verified: false, featured: false, created_at: when(-n), ...more,
});
const booking = (n, more) => ({
  id: uid(n), offer_id: uid(1), host_user_id: OTHER, guest_user_id: ME, offer_city: 'Köln', offer_destination: null, check_in: day(10), check_out: day(14), points_needed: 4, guest_message: null,
  status: 'requested', host_confirmed_at: null, guest_confirmed_at: null, ...more,
});

// ── All three pages ──

test('telefon, e-posta ve ad yardımcıları', async ({ browser }) => {
  const { page, close } = await open(browser, 'nachhilfe.html');
  const got = await page.evaluate(async () => {
    const people = [{ id: 'a', first_name: 'Ayşe', last_name: null }, { id: 'b', first_name: null, last_name: null }];
    const name = await bbNames(async () => people, ['a', 'b', 'c', null]), noName = await bbNames(async () => { throw new Error('x'); }, ['a']);
    return {
      phone: ['0176 123 45 67', '+49 176 1234567', '0049 (0)176/1234567', '+90 532 123 45 67', '49 176 1234567', '176 1234567', 'yalnız mesaj', 'a@b.de', '012', null].map(bbPhone),
      mail: [' a@b.de ', 'a@b', 'a@b.de?bcc=c@d.de', 'Ayşe', null].map(bbMail),
      names: [...['a', 'b', 'c'].map(name), noName('a')],
    };
  });
  expect(got.phone).toEqual(['491761234567', '491761234567', '491761234567', '905321234567', '491761234567', '', '', '', '', '']);
  expect(got.mail).toEqual(['a@b.de', '', '', '', '']);
  expect(got.names).toEqual(['Ayşe', 'Üye', 'Eski üye', 'Üye']);
  await close();
});

test('İlanlarım: durum yazıyor, süresi biten uzatılıyor, silinemeyen ilan için bilgi çıkıyor', async ({ browser }) => {
  const own = (n, title, more) => ({ id: uid(n), created_at: when(-n), expires_at: when(50), title, status: 'approved', ...more });
  const { page, sent, log, close } = await open(browser, 'is-guc.html', {
    'GET jobs': (q) => (mine(q) ? [own(1, 'Garson'), own(2, 'Şoför', { status: 'pending' }), own(3, 'Aşçı', { expires_at: when(-2) }), own(4, 'Kasiyer', { status: 'rejected' })] : undefined),
    'DELETE jobs': (q) => (q.get('id') === `eq.${uid(4)}` ? [] : undefined), // no row back: nothing was deleted
  });
  const row = (title) => page.locator('.own-row', { hasText: title });
  await page.getByText('İlanlarım (4)').click(); // a long list starts closed
  await expect(row('Garson')).toContainText('Yayında · Son gün:');
  await expect(row('Şoför')).toContainText('Onay bekliyor');
  await expect(row('Aşçı')).toContainText('Süresi doldu');
  await expect(row('Kasiyer')).toContainText('Reddedildi');
  await expect(row('Garson').getByRole('button')).toHaveText(['Sil']);
  await expect(row('Aşçı').getByRole('button')).toHaveText(['Yenile', 'Sil']);

  await row('Aşçı').getByRole('button', { name: 'Yenile' }).click();
  await expect.poll(() => sent.find((s) => /renew/.test(s.name))).toMatchObject({ name: 'POST rpc/bb_renew_listing', body: { p_table: 'jobs', p_id: uid(3) } });
  await row('Garson').getByRole('button', { name: 'Sil' }).click();
  await expect.poll(() => sent.filter((s) => s.name === 'DELETE jobs').map((s) => s.query.get('id'))).toEqual([`eq.${uid(1)}`]);
  expect(log.dialogs).toEqual(['Bu ilan silinsin mi? Geri alınamaz.']);
  await row('Kasiyer').getByRole('button', { name: 'Sil' }).click();
  await expect.poll(() => log.dialogs.length).toBe(3); // the question once more, then the bad news
  await expect(row('Kasiyer').getByRole('button', { name: 'Sil' })).toBeEnabled();
  await close();
});

test('uzun liste otuzar otuzar açılıyor', async ({ browser }) => {
  const { page, close } = await open(browser, 'is-guc.html', { 'GET jobs': (q) => (mine(q) ? [] : Array.from({ length: 35 }, (_, i) => job(i + 1))) });
  await expect(page.locator('.listing-card:visible')).toHaveCount(30);
  await page.getByRole('button', { name: 'Daha fazla göster' }).click();
  await expect(page.locator('.listing-card:visible')).toHaveCount(35);
  await expect(page.locator('.listing-card').nth(30)).toBeFocused(); // the keyboard goes on with the new cards
  await expect(page.getByRole('button', { name: 'Daha fazla göster' })).toHaveCount(0);
  await close();
});

for (const [path, table, box, card] of LISTS) {
  test(`${path}: yüklenemeyen liste boş liste gibi görünmüyor, yeniden denenebiliyor`, async ({ browser }) => {
    let broken = true;
    const { page, log, close } = await open(browser, path, { [`GET ${table}`]: () => (broken ? FAIL : undefined) });
    await expect(page.locator(box).getByRole('alert')).toContainText('Yüklenemedi. İnternetini kontrol et.');
    broken = false;
    await page.locator(box).getByRole('button', { name: 'Tekrar dene' }).click();
    if (path === 'ev-takasi.html') await expect.poll(() => log.left).toEqual(['/ev-takasi.html']); // loads the whole page again
    else await expect(page.locator(card).first()).toBeVisible();
    await close();
  });

  test(`${path}: liste girişli üyenin oturumuyla geliyor, oturum eskiyse yenileniyor`, async ({ browser }) => {
    const { page, asked, close } = await open(browser, path);
    await expect(page.locator(card).first()).toBeVisible();
    expect(list(asked, table).map((a) => a.login)).toEqual([`Bearer ${session.access_token}`]);
    expect(list(asked, table)[0].query.get('or')).toMatch(/^\(expires_at\.is\.null,expires_at\.gt\./); // only entries that are not over
    expect(asked.filter((a) => a.name === 'GET profiles').every((a) => a.query.get('id') === `eq.${ME}`)).toBe(true); // other members only through profiles_public
    await close();
    const old = await open(browser, path, {}, { expired: true });
    await expect(old.page.locator(card).first()).toBeVisible();
    await old.close();
  });
}

for (const [name, path, table, show, box] of [
  ['iş ilanı', 'is-guc.html', 'jobs', 'openPostModal()', '#post-modal'],
  ['ders ilanı', 'nachhilfe.html', 'tutors', 'openTutorModal()', '#tutor-modal'],
  ['öğretmen arama', 'nachhilfe.html', 'seeker_requests', 'openSeekModal()', '#seek-modal'],
  ['takas ilanı', 'ev-takasi.html', 'swap_offers', 'openPostModal()', '#post-modal'],
]) {
  test(`${name}: çift tıklama bir kez kaydediyor, olmazsa yazılanlar kalıyor`, async ({ browser }) => {
    let answer = FAIL;
    const { page, sent, close } = await open(browser, path, { [`POST ${table}`]: async () => { await new Promise((r) => setTimeout(r, 200)); return answer; } });
    const saves = () => sent.filter((s) => s.name === `POST ${table}`);
    const typed = () => page.evaluate((b) => [...document.querySelectorAll(`${b} input, ${b} select, ${b} textarea`)].map((e) => e.value), box);
    const press = () => page.evaluate((b) => { const e = [...document.querySelectorAll(`${b} button`)].find((x) => /Yayınla|Gönder/.test(x.innerText) && x.offsetParent); e.click(); e.click(); }, box);
    await page.evaluate(show);
    await expect(page.locator(box)).toBeVisible();
    await fillForm(page);
    const before = await typed();
    await press();
    await expect(page.locator(box).getByRole('alert').filter({ visible: true })).toContainText('Kaydedilemedi');
    expect(await typed()).toEqual(before);
    answer = undefined;
    await press();
    await expect(page.locator(box).getByText(/alındı|kaydedildi/i).filter({ visible: true }).first()).toBeVisible();
    expect(saves().length).toBe(2); // the refused one and the saved one
    for (const own of ['status', 'verified', 'featured', 'is_featured', 'created_at', 'expires_at']) expect(saves()[1].body).not.toHaveProperty(own); // decided by the database
    expect(saves()[1].body.user_id || saves()[1].body.author_id).toBe(ME);
    await close();
  });
}

test('paylaşılan bağlantı ilanı açıyor, ilan kalkmışsa bunu söylüyor', async ({ browser }) => {
  for (const [path, table, make] of [['is-guc.html?ilan=', 'jobs', job], ['ev-takasi.html?listing=', 'swap_offers', swap]]) {
    const answers = { [`GET ${table}`]: (q) => (mine(q) ? [] : [make(1)]) };
    const there = await open(browser, path + uid(1), answers);
    await expect(there.page.locator('#detail-modal')).toBeVisible();
    await expect(there.page.locator('#list-note')).toBeHidden();
    await there.close();
    const gone = await open(browser, path + uid(2), answers);
    await expect(gone.page.locator('#list-note')).toHaveText('Bu ilan artık yayında değil. Diğer ilanları aşağıda görebilirsin.');
    await expect(gone.page.locator('#detail-modal')).toBeHidden();
    await gone.close();
  }
});

test('her ilan bildirilebiliyor', async ({ browser }) => {
  const press = (page, name) => page.getByRole('button', { name }).filter({ visible: true }).last().click();
  for (const [path, table, row, type, show] of [
    ['is-guc.html', 'jobs', job, 'job', async (page) => { await press(page, 'Dolandırıcı Bildir'); await page.getByLabel('Hangi ilan?').selectOption(uid(1)); await press(page, 'Devam'); }],
    ['is-guc.html', 'jobs', job, 'job', async (page) => { await page.locator('.listing-card').click(); await press(page, /bildir/i); }],
    ['nachhilfe.html', 'tutors', tutor, 'tutor', async (page) => { await page.locator('.tutor-card').click(); await press(page, /bildir/i); }],
    ['nachhilfe.html', 'bb_seeker_requests', (n) => ({ id: uid(n), user_id: OTHER, subject: 'Deutsch', level: 'Abitur', city: 'Bonn', created_at: when(-1) }), 'seeker',
      async (page) => { await press(page, /Öğretmen Arayanlar/); await press(page, /bildir/i); }],
    ['ev-takasi.html', 'swap_offers', swap, 'swap', async (page) => { await page.locator('.swap-card').click(); await press(page, /bildir/i); }],
  ]) {
    const { page, sent, close } = await open(browser, path, { [`GET ${table}`]: (q) => (mine(q) ? [] : [row(1)]) });
    await show(page);
    const box = page.getByRole('dialog', { name: 'Bildir', exact: true });
    await box.getByLabel('Sebep').selectOption('scam');
    await box.getByRole('button', { name: 'Gönder' }).click();
    await expect.poll(() => sent.filter((s) => s.name === 'POST rpc/bb_report').map((s) => [s.body.p_type, s.body.p_id])).toEqual([[type, uid(1)]]);
    await close();
  }
});

test('bütün pencereler üyenin yazısını olduğu gibi gösteriyor', async ({ browser }) => {
  for (const [path, windows] of [
    ['is-guc.html', async (page) => { await page.evaluate(() => { toggleScamReport(document.body); window._dbListings.forEach((l) => openDetail(l.id)); }); }],
    ['nachhilfe.html', async (page) => { await page.evaluate(() => { window._tutors.forEach((t) => openDetail(t.id)); switchTab('seekers'); }); }],
    ['ev-takasi.html', async (page) => {
      await page.evaluate(() => { window._swaps.forEach((s) => { openDetail(s.id); openRequestModal(s); }); openRequestsModal(); });
      await expect(page.locator('#requests-list > div')).toHaveCount(3);
      await page.evaluate(() => setRequestsTab('host'));
      await expect(page.locator('#requests-list > div')).toHaveCount(3);
    }],
  ]) {
    const { page, close } = await open(browser, path, {}, { mode: 'attack' }); // the texts of security.spec.mjs
    await windows(page);
    await page.waitForTimeout(500);
    await expect.poll(() => page.locator('.own-row').count(), path).toBeGreaterThan(0);
    expect(await page.evaluate(() => [window.__ran, document.querySelectorAll('[data-xq]').length]), path).toEqual([[], 0]);
    await close();
  }
});

// ── Jobs ──

test('iş ilanları: sekme, konum, arama ve sıralama aynı listeyi süzüyor', async ({ browser }) => {
  const { page, asked, close } = await open(browser, 'is-guc.html', { 'GET jobs': (q) => (mine(q) ? [] : [
    job(1, { title: 'İngilizce bilen garson' }), job(2, { title: 'Şoför', city: 'Köln', is_featured: true }), job(3, { title: 'Bakıcıyım', listing_type: 'is_ariyorum' }),
  ]) });
  const titles = page.locator('.listing-title');
  await expect(titles).toHaveText(['Şoför', 'İngilizce bilen garson', 'Bakıcıyım']); // the highlighted entry first
  await page.getByLabel('Sıralama').selectOption({ label: 'En yeni' });
  await expect(titles).toHaveText(['İngilizce bilen garson', 'Şoför', 'Bakıcıyım']);
  await page.locator('#search-input').fill('ingilizce');
  await expect(titles).toHaveText(['İngilizce bilen garson']);
  await page.locator('#search-input').fill('');
  await page.getByRole('button', { name: 'İş Arayanlar' }).click();
  await page.locator('#loc-select').selectOption('Berlin');
  await expect(titles).toHaveText(['Bakıcıyım']);
  await page.locator('.listing-card').click();
  await expect(page.locator('#detail-title')).toHaveText('Bakıcıyım');
  expect(list(asked, 'jobs').length).toBe(1); // one list for all tabs
  expect(asked.filter((a) => /seekers/.test(a.name))).toEqual([]);
  await close();
});

test('iş ilanı: işverenin e-postası ve WhatsApp numarası ilan açılınca isteniyor', async ({ browser }) => {
  const { page, asked, close } = await open(browser, 'is-guc.html', {
    'GET jobs': (q) => (mine(q) ? [] : q.has('id') ? [{ email: 'is@example.com', whatsapp: '0176 123 45 67' }] : [job(1), job(2, { listing_type: 'hizmet', company: null })]),
  });
  expect(list(asked, 'jobs')[0].query.get('select')).not.toMatch(/\*|email|whatsapp/);
  await page.getByText('İlan 1', { exact: true }).click();
  const link = (name) => page.getByRole('link', { name });
  await expect(link('WhatsApp')).toHaveAttribute('href', /^https:\/\/wa\.me\/491761234567\?text=Merhaba/);
  await expect(link('E-posta')).toHaveAttribute('href', /^mailto:is@example\.com\?subject=/);
  await expect(link('Mesaj Gönder')).toHaveAttribute('href', new RegExp(`^messages\\.html\\?with=${OTHER}&ref=`));
  await page.keyboard.press('Escape');
  await page.getByText('İlan 2', { exact: true }).click();
  await expect(page.locator('#detail-company')).toContainText('Ayşe'); // a private person: the name from the form
  await page.waitForTimeout(300);
  await expect(link('WhatsApp')).toHaveCount(0);
  expect(asked.filter((a) => a.name === 'GET jobs' && a.query.has('id')).length).toBe(1);
  await close();
});

test('iş ilanı: iletişim bilgisi kimsenin göremeyeceği gibi yazılırsa kaydedilmiyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, 'is-guc.html');
  const save = page.locator('#post-submit-btn'), jobs = () => sent.filter((s) => s.name === 'POST jobs').map((s) => s.body);
  await page.getByRole('button', { name: '+ İlan Ver' }).click();
  await fillForm(page);
  for (const [email, whatsapp, text] of [['is@ornek', '', 'Geçerli bir e-posta adresi yaz.'], ['is@example.com', '176 1234567', 'Numaranı ülke koduyla yaz (örn: +49 151 234 5678).']]) {
    await page.locator('#p-email').fill(email); await page.locator('#p-whatsapp').fill(whatsapp);
    await save.click();
    await expect(page.locator('#p-error')).toHaveText(text);
  }
  expect(jobs()).toEqual([]);
  await page.locator('#p-whatsapp').fill('0176 1234567');
  await save.click();
  await expect.poll(jobs).toEqual([expect.objectContaining({ listing_type: 'is_ilani', email: 'is@example.com', whatsapp: '0176 1234567' })]);
  await close();
});

test('iş ilanı taslağı ilanın türünü de saklıyor', async ({ browser }) => {
  const { page, close } = await open(browser, 'is-guc.html');
  const kind = page.getByRole('button', { name: 'İş Arıyorum' });
  await page.getByRole('button', { name: '+ İlan Ver' }).click();
  await kind.click();
  await page.locator('#p-title').fill('Garsonluk arıyorum');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('bb_draft_is_veren') || '')).toContain('Garsonluk');
  await page.evaluate(() => { closePostModal(); selectPostType('job'); document.getElementById('p-title').value = ''; openPostModal(); }); // as after a new start
  await expect(page.locator('#p-title')).toHaveValue('Garsonluk arıyorum');
  await expect(kind).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#employer-contact')).toBeHidden();
  await close();
});

test('iş ilanı taslağı bütün alanları saklıyor', async ({ browser }) => {
  const { page, close } = await open(browser, 'is-guc.html');
  const text = { 'p-title': 'Garson', 'p-name': 'Örnek GmbH', 'p-website': 'https://example.com', 'p-email': 'is@example.com', 'p-whatsapp': '0176 1234567' };
  await page.getByRole('button', { name: '+ İlan Ver' }).click();
  for (const [id, value] of Object.entries(text)) await page.locator(`#${id}`).fill(value);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('bb_draft_is_veren') || '')).toContain('0176 1234567');
  await page.evaluate((ids) => { closePostModal(); ids.forEach((id) => { document.getElementById(id).value = ''; }); openPostModal(); }, Object.keys(text)); // as after a new start
  for (const [id, value] of Object.entries(text)) await expect(page.locator(`#${id}`)).toHaveValue(value);
  await close();
});

// ── Tutoring ──

test('ders verenler: üstteki sayılar süzgeçle değişmiyor, iletişim ilan açılınca geliyor', async ({ browser }) => {
  const { page, asked, close } = await open(browser, 'nachhilfe.html', { 'GET tutors': (q) => (mine(q) ? [] : q.has('id') ? [{ contact: '0176 123 45 67' }] : [
    tutor(1, { name: 'İpek', subject: 'Tarih', price_type: 'free' }), tutor(2, { rating: 4.5, review_count: 3 }), tutor(3, { status: 'pending' }), tutor(4, { status: 'rejected' }),
  ]) });
  const cards = page.locator('.tutor-card');
  await expect(cards).toHaveCount(2); // the one that waits for approval is not in the list
  await expect(page.locator('#tutor-grid')).not.toContainText('değerlendirme'); // nobody can rate a teacher on this site, so a number in the row is never shown
  await page.locator('#f-subject').selectOption('Tarih');
  await expect(cards).toHaveCount(1);
  await expect(page.locator('#stat-total')).toHaveText('2');
  await page.locator('#f-subject').selectOption('all');
  await page.locator('#f-search').fill('ipek');
  await expect(cards).toHaveCount(1);

  expect(list(asked, 'tutors')[0].query.get('select')).not.toMatch(/\*|contact|rating/);
  expect(list(asked, 'tutors')[0].query.get('order')).not.toContain('rating');
  await page.evaluate(() => { window.open = (address) => { window.opened = address; }; });
  await cards.click();
  await page.getByRole('button', { name: 'WhatsApp' }).click();
  expect(await page.evaluate(() => window.opened)).toMatch(/^https:\/\/wa\.me\/491761234567\?text=/);
  await close();
});

test('ders verenin iletişimi yüklenemezse bunu söylüyor, yeniden denenebiliyor', async ({ browser }) => {
  let broken = true;
  const { page, close } = await open(browser, 'nachhilfe.html', { 'GET tutors': (q) => (mine(q) ? [] : q.has('id') ? (broken ? FAIL : [{ contact: '0176 123 45 67' }]) : [tutor(1, { user_id: null })]) });
  await page.locator('.tutor-card').click();
  const box = page.locator('#dm-contact-text');
  await expect(box).toContainText('Yüklenemedi');
  broken = false;
  await box.getByRole('button', { name: 'Tekrar dene' }).click();
  await expect(page.getByRole('button', { name: 'WhatsApp' })).toBeVisible();
  await expect(box).toBeHidden();
  await close();
});

test('öğretmen arayanlar: yalnız ders, seviye ve şehir görünüyor, yazışma mesajla', async ({ browser }) => {
  const { page, asked, close } = await open(browser, 'nachhilfe.html', { 'GET bb_seeker_requests': () => [
    { id: uid(1), user_id: OTHER, subject: 'Tarih', level: 'Abitur', city: 'Bonn', created_at: when(-1) }, { id: uid(2), user_id: ME, subject: 'Deutsch', level: null, city: null, created_at: when(-2) },
  ] });
  await page.getByRole('button', { name: /Öğretmen Arayanlar/ }).click();
  const [other, own] = [page.locator('.seeker-card').first(), page.locator('.seeker-card').last()];
  for (const text of ['Tarih', 'Abitur', 'Bonn']) await expect(other).toContainText(text);
  await expect(other.getByRole('link', { name: 'Mesaj yaz' })).toHaveAttribute('href', new RegExp(`^messages\\.html\\?with=${OTHER}&ref=`));
  await expect(own).toContainText('Senin ilanın');
  await expect(own.locator('a, button')).toHaveCount(0);
  expect(asked.find((a) => a.name === 'GET bb_seeker_requests').query.get('select')).toBe('id,user_id,subject,level,city,created_at');
  expect(asked.filter((a) => a.name === 'GET seeker_requests').map((a) => a.query.get('user_id'))).toEqual([`eq.${ME}`]); // the table itself only for my own entries
  await close();
});

test('Almanca modda aynı değerler kaydediliyor', async ({ browser }) => {
  const lesson = await open(browser, 'nachhilfe.html', {}, { lang: 'de' });
  await lesson.page.evaluate(() => openTutorModal());
  await fillForm(lesson.page);
  await lesson.page.locator('#tm-subject').selectOption({ label: 'Geschichte' });
  await lesson.page.locator('#tm-format').selectOption({ label: 'Beides' });
  await lesson.page.locator('#tm-price-type').selectOption('10-15');
  await lesson.page.locator('#tm-footer button').click();
  await expect.poll(() => lesson.sent.find((s) => s.name === 'POST tutors')?.body).toMatchObject({ subject: 'Tarih', format: 'both', price_type: 'paid', price_label: '€10-15/saat' });
  await lesson.close();

  const own = swap(1, { user_id: ME, rooms: '4+1 ve üzeri', family_size: '👨‍👩‍👧 Aile (3-5)' });
  const home = await open(browser, 'ev-takasi.html', { 'GET swap_offers': () => [own] }, { lang: 'de' });
  await home.page.evaluate((id) => openEditSwap(swapById(id)), own.id);
  expect(await home.page.locator('#p-family').evaluate((e) => e.selectedOptions[0].text)).toContain('Familie');
  await home.page.locator('#post-footer button').click();
  await expect.poll(() => home.sent.find((s) => s.name === 'PATCH swap_offers')?.body).toMatchObject({ rooms: '4+1 ve üzeri', family_size: '👨‍👩‍👧 Aile (3-5)' });
  await home.close();
});

// ── Home exchange ──

test('takas ilanları: tarihi geçen görünmüyor, ülkesi bilinmeyen Almanya sayılmıyor, açılışta hiçbir şey yazılmıyor', async ({ browser }) => {
  const { page, asked, sent, close } = await open(browser, 'ev-takasi.html', {
    'GET swap_offers': (q) => (mine(q) ? [] : [
      swap(1, { city: 'İzmir', country: 'tr' }), swap(2, { available_from: day(-5) }), swap(3, { city: 'Lefkoşa', country: null, availability_type: 'anytime', available_from: null, available_to: null }),
      swap(4, { city: 'Bonn', available_from: day(-30), available_to: day(-3) }),
    ]),
    'POST rpc/bb_swap_balance': () => 7,
  });
  const cities = page.locator('.card-city');
  await expect(cities).toHaveText(['İzmir', 'Köln', 'Lefkoşa']);
  await page.getByLabel('Sıralama').selectOption({ label: 'Yakında müsait' });
  await expect(cities).toHaveText(['Köln', 'İzmir', 'Lefkoşa']);
  await page.locator('#f-loc').selectOption('de');
  await expect(cities).toHaveText(['Köln']);
  await page.locator('#f-loc').selectOption('all');
  await page.locator('#f-city').fill('izmir');
  await expect(cities).toHaveText(['İzmir']);

  const { query } = list(asked, 'swap_offers')[0];
  expect([query.get('active'), query.get('status')]).toEqual(['is.true', 'eq.approved']);
  expect(query.get('select')).not.toMatch(/\*|contact|user_name/);
  await expect(page.locator('#my-points-box')).toContainText('Puanınız: 7');
  expect(sent.filter((s) => !s.name.startsWith('POST rpc/')).map((s) => s.name)).toEqual([]);
  await close();
});

test('takas ilanı: elle yazılan şehir için ülke seçiliyor, geçmiş tarih alınmıyor, e-posta kaydedilmiyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, 'ev-takasi.html');
  await page.getByRole('button', { name: 'Takas İlanı Ver' }).click();
  const field = (id) => page.locator(`#p-${id}`), save = () => page.locator('#post-footer button').click();
  await expect(field('city')).toBeVisible(); // the form empties itself before it opens
  await page.evaluate(() => { document.getElementById('p-city').value = 'Roma'; setCountry('it'); }); // what a suggestion of the map does
  await expect(field('country')).toHaveValue('it');
  await field('city').fill('Antalya');
  await expect(field('country')).toHaveValue(''); // the country belonged to the other city
  await field('dest').fill('Berlin');
  await field('desc').fill('Denize yakın');
  await field('from').fill(day(-3));
  await field('to').fill(day(20));
  await save();
  await expect(field('error')).toHaveText('Lütfen zorunlu alanları doldurun.');
  await field('country').selectOption({ label: 'Türkiye' });
  await save();
  await expect(field('error')).toHaveText('Geçmiş bir tarih seçemezsin.');
  await field('from').fill(day(10));
  await save();
  await expect(page.locator('#post-success')).toContainText('yönetici onayına gönderildi');
  const [{ body }] = sent.filter((s) => s.name === 'POST swap_offers');
  expect(body).toMatchObject({ city: 'Antalya', country: 'tr', destination: 'Berlin', available_from: day(10), available_to: day(20) });
  expect(body).not.toHaveProperty('contact');
  expect(JSON.stringify(body)).not.toContain('@');
  await close();
});

test('takas ilanı: listede olmayan ülke boş yazı olarak gidiyor, düzenlerken "Başka bir ülke" seçili geliyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, 'ev-takasi.html', { 'GET swap_offers': (q) => (mine(q) ? [swap(1, { user_id: ME, city: 'Tokyo', country: '', status: 'approved', expires_at: when(30) })] : []) });
  await page.locator('#own-listings').getByRole('button', { name: 'Düzenle' }).click();
  await expect(page.locator('#p-city')).toHaveValue('Tokyo');
  await expect(page.locator('#p-country')).toHaveValue('other');
  await page.getByRole('button', { name: 'Değişiklikleri Kaydet' }).click();
  await expect(page.locator('#post-success')).toContainText('Değişiklikler kaydedildi!');
  expect(sent.find((s) => s.name === 'PATCH swap_offers').body.country).toBe(''); // the column may not be null
  await close();
});

test('takas ilanını düzenlemek taslağa dokunmuyor ve eski değeri boşaltmıyor', async ({ browser }) => {
  const own = swap(1, { user_id: ME, destination: null, rooms: '3+1', family_size: '👨‍👩‍👧 Familie (3–5)' }); // a value that is not in the list any more
  const { page, sent, close } = await open(browser, 'ev-takasi.html', { 'GET swap_offers': (q) => (mine(q) ? [{ ...own, status: 'approved', expires_at: when(30) }] : [own]) });
  await page.locator('#own-listings').getByRole('button', { name: 'Düzenle' }).click();
  await expect(page.locator('#p-city')).toHaveValue('Köln');
  await expect(page.locator('#p-country')).toHaveValue('de');
  await page.locator('#p-desc').fill('Yeni açıklama');
  await page.waitForTimeout(700); // a draft would be written after half a second
  expect(await page.evaluate(() => localStorage.getItem('bb_draft_ev_takasi'))).toBe(null);
  await page.getByRole('button', { name: 'Değişiklikleri Kaydet' }).click();
  await expect(page.locator('#post-success')).toContainText('Değişiklikler kaydedildi!');
  const { query, body } = sent.find((s) => s.name === 'PATCH swap_offers');
  expect(query.get('id')).toBe(`eq.${uid(1)}`);
  expect(body).toMatchObject({ rooms: '3+1', description: 'Yeni açıklama' });
  expect(body).not.toHaveProperty('family_size');
  await page.evaluate(() => closePostModal());
  await page.getByRole('button', { name: 'Takas İlanı Ver' }).click();
  await expect(page.locator('#post-modal')).toBeVisible();
  await expect(page.locator('#p-city')).toHaveValue(''); // a new entry starts empty
  await close();
});

test('ayrıntı penceresi her ilanda kendi başlığını ve düğmelerini gösteriyor', async ({ browser }) => {
  const { page, close } = await open(browser, 'ev-takasi.html', { 'GET swap_offers': (q) => (mine(q) ? [] : [swap(1, { listing_kind: 'seeking' }), swap(2), swap(3, { user_id: ME })]) });
  for (const [n, title, request, message] of [[1, 'Gitmek İstediği Tarihler', false, true], [2, 'Tarih', true, true], [3, 'Tarih', false, false]]) {
    await page.evaluate((id) => openDetail(id), uid(n));
    await expect(page.locator('#d-dates-label')).toHaveText(title);
    await expect(page.locator('#d-request-btn')).toBeVisible({ visible: request });
    await expect(page.locator('#d-msg-btn')).toBeVisible({ visible: message });
  }
  await close();
});

test('konaklama talebi: tarih ve puan denetleniyor, bir kez gidiyor, ev sahibine düz yazı mesaj düşüyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, 'ev-takasi.html', {
    'GET swap_offers': (q) => (mine(q) ? [] : [swap(1, { city: "Köln & 'Ren'", destination: null })]),
    'POST rpc/bb_swap_balance': () => 5,
    'POST rpc/bb_swap_request': async () => { await new Promise((r) => setTimeout(r, 200)); return uid(8); },
  });
  await page.locator('.swap-card').click();
  await page.getByRole('button', { name: 'Konaklama Talep Et' }).click();
  const box = page.locator('#request-modal'), from = box.getByLabel('Giriş Tarihi'), to = box.getByLabel('Çıkış Tarihi');
  const send = () => page.evaluate(() => { const b = document.querySelector('#request-footer button'); b.click(); b.click(); });
  for (const [a, b, text] of [[day(-3), day(2), 'Geçmiş bir tarih seçemezsin.'], [day(12), day(11), 'Çıkış tarihi giriş tarihinden sonra olmalı.'], [day(38), day(45), 'müsaitlik aralığının']]) {
    await from.fill(a); await to.fill(b);
    await send();
    await expect(box.getByRole('alert')).toContainText(text);
  }
  await from.fill(day(12)); await to.fill(day(20));
  await expect(box.getByRole('status')).toHaveText('🪙 8 gece = 8 puan. Sende 5 puan var, bu tarihler için yetmiyor.');
  await to.fill(day(15));
  await expect(box.getByRole('status')).toHaveText('🪙 3 gece = 3 puan.');
  await box.getByLabel('Mesajınız').fill('Merhaba');
  await send();
  await expect(page.locator('#request-success')).toBeVisible();
  const steps = sent.filter((s) => !/balance|unread|bb_is_/.test(s.name));
  expect(steps.map((s) => s.name)).toEqual(['POST rpc/bb_swap_request', 'POST messages']);
  expect(steps[0].body).toEqual({ p_offer: uid(1), p_check_in: day(12), p_check_out: day(15), p_message: 'Merhaba' });
  expect(steps[1].body.content).toContain("Ev: Köln & 'Ren'");
  await close();
});

test('konaklama talebi: Almanca kullanan misafirin talebi de ev sahibine Türkçe gidiyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, 'ev-takasi.html', { 'GET swap_offers': (q) => (mine(q) ? [] : [swap(1)]), 'POST rpc/bb_swap_balance': () => 5, 'POST rpc/bb_swap_request': () => uid(8) }, { lang: 'de' });
  await page.locator('.swap-card').click();
  await page.locator('#detail-modal').getByRole('button', { name: /anfragen/i }).click();
  await page.locator('#rq-checkin').fill(day(12)); await page.locator('#rq-checkout').fill(day(13));
  await page.locator('#request-footer button').first().click();
  await expect.poll(() => sent.find((s) => s.name === 'POST messages')?.body.content).toMatch(/^📅 Konaklama talebi gönderdim\.\nEv: Köln\nTarihler: .*\(1 gece\)\nPuan: 1\nTalebi “Taleplerim”/);
  await close();
});

test('Taleplerim: her adım kendi fonksiyonuyla gidiyor, düğmeler duruma göre çıkıyor', async ({ browser }) => {
  const host = { host_user_id: ME, guest_user_id: OTHER };
  const { page, sent, close } = await open(browser, 'ev-takasi.html', {
    'GET swap_bookings': (q) => (q.has('host_user_id')
      ? [booking(1, host), booking(2, host), booking(3, { ...host, status: 'accepted', check_in: day(-2) }), booking(4, { ...host, status: 'cancelled' })]
      : [booking(5), booking(6, { status: 'accepted' }), booking(7, { status: 'completed', check_in: day(-9), check_out: day(-5) })]),
    'GET swap_reviews': () => [],
  });
  const row = (n) => page.locator('#requests-list > div').nth(n), button = (n, name) => row(n).getByRole('button', { name });
  const steps = () => sent.filter((s) => /decide|cancel|confirm|PATCH/.test(s.name)).map((s) => [s.name, s.body]);
  await page.getByRole('button', { name: 'Taleplerim' }).click();
  await expect(row(0).getByRole('button')).toHaveText(['İptal et']);
  await expect(row(1).getByRole('button')).toHaveText(['İptal et']);
  await expect(row(1)).toContainText('Konaklama başlayınca burada onaylayabilirsin.');
  await expect(row(2).getByRole('button')).toHaveText(['⭐ Değerlendir']);
  await button(0, 'İptal et').click();
  await expect.poll(() => steps().length).toBe(1);

  await page.getByRole('button', { name: 'Gelen Talepler' }).click();
  await expect(row(0).getByRole('button')).toHaveText(['Kabul Et', 'Reddet']);
  await expect(row(2).getByRole('button')).toHaveText(['Konaklama Tamamlandı ✓']);
  await expect(row(3)).toContainText('İptal edildi');
  await expect(row(3).getByRole('button')).toHaveCount(0);
  for (const [i, [n, name]] of [[0, 'Kabul Et'], [1, 'Reddet'], [2, 'Konaklama Tamamlandı ✓']].entries()) {
    await button(n, name).click();
    await expect.poll(() => steps().length).toBe(2 + i);
  }
  expect(steps()).toEqual([
    ['POST rpc/bb_swap_cancel', { p_booking: uid(5) }],
    ['POST rpc/bb_swap_decide', { p_booking: uid(1), p_accept: true }],
    ['POST rpc/bb_swap_decide', { p_booking: uid(2), p_accept: false }],
    ['POST rpc/confirm_swap_completion', { p_booking_id: uid(3) }],
  ]);
  await close();
});

test('bildirimden gelince doğru talep listesi açılıyor', async ({ browser }) => {
  for (const [from, tab] of [['gelen', 'Gelen Talepler'], ['giden', 'Gönderdiklerim']]) {
    const { page, close } = await open(browser, `ev-takasi.html?talepler=${from}`, { 'GET swap_bookings': () => [booking(1)] });
    await expect(page.locator('#requests-list > div')).toHaveCount(1);
    await expect(page.locator('.req-tab.active')).toHaveText(tab);
    await close();
  }
});

test('sekme hızlı değişince liste seçili sekmenin kalıyor', async ({ browser }) => {
  const { page, close } = await open(browser, 'ev-takasi.html', { 'GET swap_bookings': async (q) => {
    if (q.has('host_user_id')) return [booking(2, { host_user_id: ME, guest_user_id: OTHER, offer_city: 'Bonn' })];
    await new Promise((r) => setTimeout(r, 700)); // my own requests come later
    return [booking(1)];
  } });
  await page.getByRole('button', { name: 'Taleplerim' }).click();
  await page.getByRole('button', { name: 'Gelen Talepler' }).click();
  await expect(page.locator('#requests-list')).toContainText('Bonn');
  await page.waitForTimeout(1000);
  await expect(page.locator('#requests-list > div')).toHaveCount(1);
  await expect(page.locator('#requests-list')).toContainText('Bonn');
  await close();
});

test('değerlendirme klavyeyle verilebiliyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, 'ev-takasi.html', {
    'GET swap_bookings': () => [booking(1, { status: 'completed', check_in: day(-9), check_out: day(-5) })],
    'GET swap_reviews': () => [],
  });
  await page.getByRole('button', { name: 'Taleplerim' }).click();
  await page.getByRole('button', { name: 'Değerlendir' }).click();
  const box = page.locator('#review-modal'), star = box.getByRole('button', { name: '4 yıldız' });
  await box.getByRole('button', { name: 'Gönder' }).click();
  await expect(box.getByRole('alert')).toHaveText('Lütfen bir puan seçin.');
  await star.focus();
  await page.keyboard.press('Enter');
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(star).toBeFocused();
  await box.getByRole('button', { name: 'Gönder' }).click();
  await expect(box).toContainText('Teşekkürler!');
  expect(sent.find((s) => s.name === 'POST swap_reviews').body).toEqual({ booking_id: uid(1), reviewer_id: ME, reviewee_id: OTHER, rating: 4, comment: null });
  await close();
});
