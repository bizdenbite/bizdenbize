// Tests for events.html, event-detail.html and webinar.html, with the part of ilan-ortak.js they share.
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { visit, root, BASE } from './lib/visit.mjs';
import { ME, OTHER, session } from './lib/fake-supabase.mjs';

const uid = (n) => `88888888-8888-4888-8888-${String(n).padStart(12, '0')}`;
const day = (days) => new Date(Date.now() + days * 864e5).toLocaleDateString('sv'); // 2026-12-24
const FAIL = { status: 500, json: { message: 'fake failure' } };
const EVENT = `event-detail.html?id=${uid(1)}`;

const event = (n, more) => ({
  id: uid(n), created_by: OTHER, status: 'approved', title: `Etkinlik ${n}`, description: 'Açıklama', category: 'genel', event_type: 'hosted_free', price: null, capacity: null, event_date: day(n), event_note: '19:00',
  venue: 'Salon', city: 'Berlin', registration_url: null, link_url: null, link_label: null, target_audience: null, agenda: null, organizer_name: null, organizer_info: null, contact_info: null, ...more,
});
const webinar = (n, more) => ({
  id: uid(n), created_by: OTHER, status: 'approved', title: `Webinar ${n}`, topic: '💼 Kariyer', description: 'Açıklama', host_name: 'Ayşe', host_type: 'community', kind: 'upcoming', price: 'free', price_val: 0,
  event_date: day(n), event_time: '19:00:00', duration: '60 dakika', capacity: null, is_featured: false, recording_url: null, ...more,
});

// Answers like the database: the rows that fit the question, only with the columns that were asked for
const fits = (row, column, rule) => {
  const [, how, value] = /^(\w+)\.(.*)$/.exec(rule), v = row[column];
  return { eq: () => String(v) === value, neq: () => String(v) !== value, is: () => v == null, gte: () => v != null && v >= value, in: () => value.slice(1, -1).split(',').includes(String(v)) }[how]();
};
const table = (rows) => (query) => rows.filter((row) => [...query].every(([column, rule]) => /^(select|order|limit)$/.test(column)
  || (column === 'or' ? rule.slice(1, -1).split(',').some((r) => fits(row, r.split('.')[0], r.slice(r.indexOf('.') + 1))) : fits(row, column, rule))))
  .map((row) => (query.get('select') === '*' ? row : Object.fromEntries(query.get('select').split(',').map((c) => [c, row[c]]))));
const person = (more) => table([{ id: ME, first_name: 'Test', last_name: 'Uye', avatar_url: null, is_admin: false, status: 'approved', ...more }]);
const QUIET = { 'GET profiles': person(), ...Object.fromEntries('events event_registrations event_reg_counts event_meeting_links webinars webinar_registrations webinar_reg_counts webinar_links'.split(' ').map((t) => [`GET ${t}`, table([])])) };
const joined = (kind, ...ids) => ({ [`GET ${kind}_registrations`]: table(ids.map((id) => ({ [`${kind}_id`]: id, user_id: ME }))) });
const counts = (n, registered) => ({ 'GET event_reg_counts': table([{ event_id: uid(n), registered }]), 'GET webinar_reg_counts': table([{ webinar_id: uid(n), reg_count: registered }]) });

// Opens a page. "answers" come before those of the fake backend: { 'GET events': (query, body) => rows, { status, json } or undefined }.
// "asked": every question to the database (the number of unread messages is one too), "sent": everything else, both from the first moment on
async function open(browser, path, answers = {}, options = {}) {
  const asked = [], sent = [], all = { ...QUIET, ...answers };
  const early = {
    newContext: async (o) => {
      const context = await browser.newContext({ ...o, timezoneId: 'Europe/Berlin' }), make = context.newPage.bind(context);
      context.newPage = async () => {
        const page = await make();
        await page.route(/\.supabase\.co\/rest\/v1\//, async (route) => {
          const req = route.request(), url = new URL(req.url()), method = req.method();
          if (method === 'OPTIONS') return route.fallback();
          const name = `${method} ${url.pathname.split('/rest/v1/')[1]}`, body = JSON.parse(req.postData() || 'null');
          (method === 'GET' || name === 'POST rpc/unread_message_count' ? asked : sent).push({ name, query: url.searchParams, body, token: req.headers().authorization });
          const own = all[name] && await all[name](url.searchParams, body);
          if (own === undefined) return route.fallback();
          return route.fulfill({ status: own?.status || 200, headers: { 'access-control-allow-origin': '*' }, json: own?.json ?? own }).catch(() => {}); // the page may be closed by now
        });
        return page;
      };
      return context;
    },
  };
  return { ...await visit(early, { path, ...options }), asked, sent };
}
const names = (sent) => sent.map((s) => s.name);
const items = (page) => page.locator('.event-item');
const card = (page, title) => page.locator('#webinar-grid .webinar-card', { hasText: title });

// ── events.html ──
test('etkinlik listesi üyenin kendi girişiyle soruluyor ve bir etkinlik önerildikten sonra dolu kalıyor', async ({ browser }) => {
  const rows = [event(1), event(2), event(3, { event_date: null })];
  const { page, log, asked, sent, close } = await open(browser, 'events.html', {
    'GET events': table(rows), 'POST events': (q, body) => { rows.push(event(9, { ...body, status: 'pending' })); return { status: 201, json: [{ id: uid(9), status: 'pending' }] }; },
  });
  await expect(items(page)).toHaveCount(3);
  await page.getByRole('button', { name: '+ Etkinlik Oluştur' }).click();
  await page.getByLabel('Etkinlik Adı *').fill('Çay buluşması');
  await page.getByLabel('Şehir *').fill('Köln');
  await page.getByLabel('Tarih *').fill(day(9));
  await page.getByRole('button', { name: 'Öneriyi Gönder →' }).click();
  await expect(items(page)).toHaveCount(4);
  await expect(items(page).filter({ hasText: 'Çay buluşması' })).toContainText('⏳ Onay bekliyor');
  expect(log.dialogs).toEqual(['Teşekkürler! Etkinlik önerin alındı. İncelendikten sonra yayınlanacak.']);
  expect(sent.find((s) => s.name === 'POST events').body).not.toHaveProperty('status');
  for (const a of asked.filter((x) => /event/.test(x.name))) {
    expect(a.name).not.toContain('events_public');
    expect(a.token).toBe(`Bearer ${session.access_token}`);
    expect(a.query.get('select')).not.toContain('*');
  }
  expect(log.problems).toEqual([]);
  await close();
});

test('etkinlik listesi yüklenemezse bu yazıyor, tekrar denenebiliyor', async ({ browser }) => {
  let broken = true;
  const { page, close } = await open(browser, 'events.html', { 'GET events': (q) => (broken ? FAIL : table([event(1)])(q)) });
  await expect(page.getByRole('alert')).toContainText('Yüklenemedi');
  await expect(page.getByText('Henüz etkinlik yok')).toHaveCount(0);
  broken = false;
  await page.getByRole('button', { name: 'Tekrar dene' }).click();
  await expect(items(page)).toHaveCount(1);
  await close();
});

test('üye kendi geçmiş etkinliğini görüyor ve silebiliyor, soruda kayıtlı kişi sayısı var', async ({ browser }) => {
  const rows = [event(1), event(2, { created_by: ME, event_date: day(-3) }), event(3, { event_date: day(-3) })];
  const { page, log, sent, close } = await open(browser, 'events.html', {
    'GET events': (q) => table(rows)(q), ...counts(2, 3), 'DELETE events': (q) => rows.splice(1, 1).map((r) => ({ id: r.id, q: q.get('id') })),
  });
  await expect(items(page)).toHaveCount(2);
  await page.getByText('Geçmiş etkinliklerin (1)').click();
  const past = items(page).filter({ hasText: 'Etkinlik 2' });
  await expect(past).toContainText('👥 3 kişi kayıtlı');
  await expect(past.getByRole('button', { name: /Kayıt Ol|Takvime/ })).toHaveCount(0);
  await past.getByRole('button', { name: '🗑️ Sil' }).click();
  await expect(items(page)).toHaveCount(1);
  expect(log.dialogs[0]).toBe('Bu etkinliğe 3 kişi kayıtlı. Silersen kayıtları da iptal olur.\n\nYine de silinsin mi?');
  expect(sent.map((s) => `${s.name} ${s.query.get('id')}`)).toEqual([`DELETE events eq.${uid(2)}`]);
  await close();
});

for (const path of ['events.html', EVENT]) {
  test(`kayıt olma ve iptal veritabanı fonksiyonuyla, kalan yer doğru (${path.split('?')[0]})`, async ({ browser }) => {
    const mine = [];
    let taken = 48, answer = 'full';
    const { page, log, sent, close } = await open(browser, path, {
      'GET events': table([event(1, { capacity: 50 })]), 'GET event_registrations': (q) => table(mine)(q),
      'GET event_reg_counts': (q) => table([{ event_id: uid(1), registered: taken }])(q),
      'POST rpc/bb_register_event': () => { if (answer === 'full') taken = 50; else { taken += 1; mine.push({ event_id: uid(1), user_id: ME }); } return { status: 200, json: answer }; },
      'POST rpc/bb_cancel_event': () => { taken -= 1; mine.pop(); return { status: 200, json: null }; },
    });
    const join = page.getByRole('button', { name: '✓ Ücretsiz Kayıt Ol' });
    await expect(page.getByText('2 yer kaldı')).toBeVisible();
    await join.click(); // meanwhile somebody else took the last places
    await expect(page.getByText('Kontenjan dolu')).toBeVisible();
    await expect(join).toHaveCount(0);
    expect(log.dialogs).toEqual(['Kontenjan doldu. Biri kaydını iptal ederse yeniden yer açılır.']);

    taken = 48; answer = 'registered';
    await page.reload().catch(() => {}); // visit() stops every navigation after the start
    await page.evaluate(() => (window.loadEvents || window.loadEventDetail)());
    await join.click();
    await expect(page.getByText('✓ Kayıtlısın')).toBeVisible();
    await expect(page.getByText('1 yer kaldı')).toBeVisible();
    await page.getByRole('button', { name: 'Kaydımı iptal et' }).click();
    await expect(join).toBeVisible();
    await expect(page.getByText('2 yer kaldı')).toBeVisible();
    expect(sent.filter((s) => /event/.test(s.name)).map((s) => [s.name, s.body])).toEqual(
      ['register', 'register', 'cancel'].map((what) => [`POST rpc/bb_${what}_event`, { p_event: uid(1) }]));
    await close();
  });
}

test('kapatılan düzenleme penceresi yeni etkinliğe karışmıyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, 'events.html', { 'GET events': table([event(1, { created_by: ME, title: 'Eski' })]), 'POST events': () => ({ status: 201, json: [{ id: uid(5), status: 'pending' }] }) });
  await page.getByRole('button', { name: '✏️ Düzenle' }).click();
  await expect(page.getByLabel('Etkinlik Adı *')).toHaveValue('Eski');
  await page.getByRole('button', { name: 'Kapat', exact: true }).click();
  await page.getByRole('button', { name: '+ Etkinlik Oluştur' }).click();
  await expect(page.getByRole('heading', { name: 'Etkinlik Öner', exact: true })).toBeVisible();
  for (const label of ['Etkinlik Adı *', 'Şehir *', 'Tarih *', 'Mekan']) await expect(page.getByLabel(label)).toHaveValue('');
  await page.getByLabel('Etkinlik Adı *').fill('Yeni');
  await page.getByLabel('Şehir *').fill('Bonn');
  await page.getByLabel('Tarih *').fill(day(5));
  await page.getByRole('button', { name: 'Öneriyi Gönder →' }).click();
  await expect.poll(() => names(sent)).toEqual(['POST events']);
  expect(sent[0].body.title).toBe('Yeni');
  await close();
});

test('etkinlik düzenleme: yalnız formdaki alanlar gidiyor, bağlantı adresi tamamlanıyor, sonuç veritabanından okunuyor', async ({ browser }) => {
  let state = 'pending';
  const { page, log, sent, close } = await open(browser, 'events.html', {
    'GET events': table([event(1, { created_by: ME, event_type: 'external', registration_url: 'https://bilet.example.com/a' })]), 'PATCH events': () => [{ id: uid(1), status: state }],
  });
  const edit = page.getByRole('button', { name: '✏️ Düzenle' }), link = page.getByLabel('Bağlantı (bilet/bilgi)'), save = page.getByRole('button', { name: 'Değişiklikleri Kaydet →' });
  await edit.click();
  await expect(link).toHaveValue('https://bilet.example.com/a');
  await link.fill('javascript:alert(1)');
  await save.click();
  await expect(page.locator('#ev-form-err')).toHaveText('Bu bağlantı geçerli değil. Örnek: https://www.ornek.de');
  expect(sent).toEqual([]);
  await link.fill('www.ornek.de/bilet');
  await save.click();
  await expect.poll(() => log.dialogs.length).toBe(1);
  expect(log.dialogs[0]).toContain('tekrar onaya düştü');
  expect(names(sent)).toEqual(['PATCH events']);
  expect(sent[0].query.get('id')).toBe(`eq.${uid(1)}`);
  expect(sent[0].body).toMatchObject({ link_url: 'https://www.ornek.de/bilet', registration_url: 'https://www.ornek.de/bilet' });
  for (const field of ['status', 'country', 'created_by', 'price']) expect(sent[0].body).not.toHaveProperty(field);

  state = 'approved';
  await edit.click();
  await save.click();
  await expect.poll(() => log.dialogs[1]).toBe('Değişiklikler kaydedildi.');

  state = 'rejected'; // nothing the team has to look at was changed: the page must not promise a new look
  await edit.click();
  await save.click();
  await expect.poll(() => log.dialogs[2]).toBe('Değişiklikler kaydedildi. Şu an yayında değil.');
  await close();
});

test('eski bir ücretli etkinlikte yazım hatası düzeltilince türü, kontenjanı ve online bağlantısı kalıyor', async ({ browser }) => {
  const { page, log, sent, close } = await open(browser, 'events.html', {
    'GET events': table([event(1, { created_by: ME, event_type: 'hosted_paid', price: 12.5, capacity: 30 })]), 'GET event_meeting_links': table([{ event_id: uid(1), meeting_url: 'https://zoom.us/j/1' }]),
    'PATCH events': () => [{ id: uid(1), status: 'approved' }],
  });
  await page.getByRole('button', { name: '✏️ Düzenle' }).click();
  await expect(page.getByLabel('Etkinlik Türü *')).toBeDisabled();
  await expect(page.getByLabel('Etkinlik Türü *')).toHaveValue('hosted_paid');
  await expect(page.getByLabel('Kontenjan (boş = sınırsız)')).toHaveValue('30');
  await page.getByLabel('Etkinlik Adı *').fill('Düzeltilmiş ad');
  await page.getByRole('button', { name: 'Değişiklikleri Kaydet →' }).click();
  await expect.poll(() => log.dialogs[0]).toBe('Değişiklikler kaydedildi.');
  expect(names(sent)).toEqual(['PATCH events']);
  expect(sent[0].body).toMatchObject({ title: 'Düzeltilmiş ad', event_type: 'hosted_paid', capacity: 30 });
  expect(sent[0].body).not.toHaveProperty('price');
  await page.getByRole('button', { name: '+ Etkinlik Oluştur' }).click(); // the next new event starts free again
  await expect(page.getByLabel('Etkinlik Türü *')).toBeEnabled();
  await expect(page.getByLabel('Etkinlik Türü *')).toHaveValue('external');
  await close();
});

test('adres kontrolü: yalnız gerçek web adresleri, hep https ile', async ({ browser }) => {
  const { page, close } = await open(browser, 'events.html');
  const all = { 'www.ornek.de': 'https://www.ornek.de/', 'http://ornek.de/a?b=1': 'https://ornek.de/a?b=1', ' https://zoom.us/j/1 ': 'https://zoom.us/j/1', 'javascript:alert(1)': '', 'a@b.de': '', 'ornek': '', 'iki kelime.de': '', '': '' };
  expect(await page.evaluate((list) => list.map(bbWeb), Object.keys(all))).toEqual(Object.values(all));
  await close();
});

test('online bağlantı forma geliyor; değişince, silinince ve aynı kalınca doğru istek gidiyor', async ({ browser }) => {
  let link = 'https://zoom.us/j/1';
  const { page, log, sent, close } = await open(browser, 'events.html', {
    'GET events': table([event(1, { created_by: ME })]), 'GET event_meeting_links': (q) => table(link ? [{ event_id: uid(1), meeting_url: link }] : [])(q), 'PATCH events': () => [{ id: uid(1), status: 'approved' }],
    'PATCH event_meeting_links': (q, body) => { link = body.meeting_url; return [{ event_id: uid(1) }]; }, 'DELETE event_meeting_links': () => { link = ''; return [{ event_id: uid(1) }]; },
  });
  const field = page.getByLabel('🔗 Online Bağlantı (Zoom/Meet)');
  const change = async (before, after) => {
    sent.length = 0;
    const said = log.dialogs.length;
    await page.getByRole('button', { name: '✏️ Düzenle' }).click();
    await expect(field).toHaveValue(before);
    await field.fill(after);
    await page.getByRole('button', { name: 'Değişiklikleri Kaydet →' }).click();
    await expect.poll(() => log.dialogs.length).toBe(said + 1);
    return names(sent);
  };
  expect(await change('https://zoom.us/j/1', 'https://zoom.us/j/1')).toEqual(['PATCH events']);
  expect(await change('https://zoom.us/j/1', 'zoom.us/j/2')).toEqual(['PATCH event_meeting_links', 'PATCH events']);
  expect(await change('https://zoom.us/j/2', '')).toEqual(['DELETE event_meeting_links', 'PATCH events']);
  await close();
});

test('yeni etkinliğin online bağlantısı kaydedilemezse form açık kalıyor, ikinci deneme aynı etkinliği tamamlıyor', async ({ browser }) => {
  let broken = true;
  const { page, log, sent, close } = await open(browser, 'events.html', {
    'POST events': () => ({ status: 201, json: [{ id: uid(7), status: 'pending' }] }), 'PATCH events': () => [{ id: uid(7), status: 'pending' }],
    'PATCH event_meeting_links': () => [], 'POST event_meeting_links': () => (broken ? FAIL : { status: 201, json: [{ event_id: uid(7) }] }),
  });
  await page.getByRole('button', { name: '+ Etkinlik Oluştur' }).click();
  await page.getByLabel('Etkinlik Adı *').fill('Sohbet');
  await page.getByLabel('Etkinlik Türü *').selectOption('hosted_free');
  await page.getByLabel('Tarih *').fill(day(7));
  await page.getByLabel('Şehir *').fill('Ulm');
  await page.getByLabel('🔗 Online Bağlantı (Zoom/Meet)').fill('https://zoom.us/j/7');
  await page.getByRole('button', { name: 'Öneriyi Gönder →' }).click();
  await expect(page.locator('#ev-form-err')).toHaveText('Etkinliğin bize ulaştı, ama online bağlantı kaydedilemedi. Tekrar dene.');
  await expect(page.getByLabel('Etkinlik Adı *')).toHaveValue('Sohbet');
  expect(log.dialogs).toEqual([]);
  broken = false;
  await page.getByRole('button', { name: 'Değişiklikleri Kaydet →' }).click();
  await expect(page.locator('#event-modal')).toBeHidden();
  expect(names(sent).filter((n) => n === 'POST events')).toHaveLength(1);
  expect(sent.filter((s) => s.name === 'POST event_meeting_links').at(-1).body).toEqual({ event_id: uid(7), meeting_url: 'https://zoom.us/j/7' });
  await close();
});

test('ücretli etkinlik türü formda yok; eski ücretli etkinliğin fiyatı kuruşuyla yazıyor', async ({ browser }) => {
  const paid = event(1, { event_type: 'hosted_paid', price: 12.5 });
  for (const path of ['events.html', EVENT]) {
    const { page, close } = await open(browser, path, { 'GET events': table([paid]) });
    await expect(page.getByText('€12,50')).toBeVisible();
    await expect(page.getByText('Bu etkinliğe buradan kayıt olunmuyor.')).toBeVisible();
    if (path === 'events.html') expect(await page.locator('#ev-type option').evaluateAll((all) => all.filter((o) => !o.hidden).map((o) => o.value))).toEqual(['external', 'hosted_free']);
    await close();
  }
});

test('Almanca modda ay adları Almanca, takvimden bir gün seçilebiliyor', async ({ browser }) => {
  const now = new Date(), year = now.getMonth() === 11 && now.getDate() > 27 ? now.getFullYear() + 1 : now.getFullYear();
  const rows = [event(1, { event_date: `${year}-12-28` }), event(2, { event_date: `${year + 1}-01-15` })];
  const { page, log, close } = await open(browser, 'events.html', { 'GET events': table(rows) }, { lang: 'de' });
  await expect(page.locator('.ei-month')).toHaveText(['Dez', 'Jan']);
  await expect(page.locator('#cal-title')).toHaveText(`Dezember ${year}`);
  await page.getByRole('button', { name: '28. Dezember' }).press('Enter');
  await expect(items(page)).toHaveCount(1);
  await expect(page.getByRole('button', { name: '28. Dezember' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '✕ Datumsfilter zurücksetzen' }).click();
  await expect(items(page)).toHaveCount(2);
  expect(log.problems).toEqual([]);
  await close();
});

test('takvim dosyası bütün günü kapsıyor: bitiş, başlangıçtan bir gün sonra', async ({ browser }) => {
  const { page, close } = await open(browser, 'events.html', { 'GET events': table([event(1, { event_date: '2099-12-31', title: 'Yılbaşı, birlikte' })]) });
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '📅 Takvime ekle' }).click()]);
  const text = fs.readFileSync(await file.path(), 'utf8');
  expect(text).toContain('DTSTART;VALUE=DATE:20991231\r\n');
  expect(text).toContain('DTEND;VALUE=DATE:21000101\r\n');
  expect(text).toContain('SUMMARY:Yılbaşı\\, birlikte\r\n');
  await close();
});

test('düzenleme düğmeleri: üyede yalnız kendi etkinliği, yöneticide hepsi', async ({ browser }) => {
  for (const [admin, expected] of [[false, 1], [true, 2]]) {
    const { page, close } = await open(browser, 'events.html', { 'GET events': table([event(1), event(2, { created_by: ME })]), 'GET profiles': person({ is_admin: admin }) });
    await expect(items(page)).toHaveCount(2);
    await expect(page.getByRole('button', { name: '✏️ Düzenle' })).toHaveCount(expected);
    await close();
  }
});

test('değiştirilen etkinlik yeniden onay beklerken kayıtlı üyede görünmeye devam ediyor', async ({ browser }) => {
  const changed = { 'GET events': table([event(1, { status: 'pending' })]), ...joined('event', uid(1)), 'GET event_meeting_links': table([{ event_id: uid(1), meeting_url: 'https://zoom.us/j/1', meeting_note: null }]) };
  const list = await open(browser, 'events.html', changed);
  await expect(items(list.page)).toContainText('⏳ Değişti, yeniden onay bekliyor');
  await expect(items(list.page)).toContainText('✓ Kayıtlısın');
  await list.close();
  const { page, close } = await open(browser, EVENT, changed);
  await expect(page.getByRole('heading', { name: 'Etkinlik 1' })).toBeVisible();
  await expect(page.getByText('Kaydın duruyor.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'https://zoom.us/j/1' })).toBeVisible();
  await close();
});

test('telefonda açılan form alt menünün ve "Geri bildirim" düğmesinin üstünde', async ({ browser }) => {
  for (const [path, start] of [['events.html', 'openModal()'], ['webinar.html', 'openHostModal()']]) {
    const { page, close } = await open(browser, path, {}, { width: 375 });
    await expect(page.locator('#bb-feedback-btn')).toBeVisible();
    await page.evaluate(start);
    for (const other of ['.bottom-tabbar', '#bb-feedback-btn']) {
      expect(await page.locator(other).evaluate((e) => { const r = e.getBoundingClientRect(); return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2).closest('.modal-overlay.open'); }), `${path} ${other}`).toBe(true);
    }
    await close();
  }
});

// "Bildir": everybody else's entries have the button, the own ones do not
const REPORTS = {
  'GET events': table([event(1), event(2, { created_by: ME }), event(6, { created_by: ME, event_date: day(-3) })]),
  'GET webinars': table([webinar(3), webinar(4, { created_by: ME }), webinar(5, { kind: 'recorded', event_date: day(-9) })]),
};
const reported = (sent) => sent.filter((s) => s.name === 'POST rpc/bb_report').map((s) => [s.body.p_type, s.body.p_id]);
async function report(page, button) { // presses the button and sends the window that opens
  await button.click();
  const box = page.getByRole('dialog', { name: 'Bildir', exact: true });
  await box.getByLabel('Sebep').selectOption('scam');
  await box.getByRole('button', { name: 'Gönder' }).click();
  await box.getByRole('button', { name: 'Tamam' }).click();
}

for (const is_admin of [false, true]) {
  test(`etkinlik listesinden bildirme: kendi kaydında düğme yok; girişi biten kişi girişe gidiyor (${is_admin ? 'yönetici' : 'üye'})`, async ({ browser }) => {
    const { page, log, sent, close } = await open(browser, 'events.html', { ...REPORTS, 'GET profiles': person({ is_admin }) });
    const button = (title) => items(page).filter({ hasText: title }).getByRole('button', { name: '🚩 Bildir' });
    await expect(items(page)).toHaveCount(5);
    await page.getByText('Geçmiş etkinliklerin (1)').click();
    for (const [title, n] of [['Etkinlik 1', 1], ['Etkinlik 2', 0], ['Webinar 3', 1], ['Webinar 4', 0], ['Etkinlik 6', 0]]) await expect(button(title), title).toHaveCount(n);
    await report(page, button('Etkinlik 1'));
    await report(page, button('Webinar 3'));
    expect(reported(sent)).toEqual([['event', uid(1)], ['webinar', uid(3)]]);
    await page.evaluate(() => localStorage.clear());
    await button('Etkinlik 1').click();
    await expect.poll(() => log.left).toEqual(['/login.html?redirect=events.html']);
    await close();
  });
}

test('webinar bildirme: penceresinde düğme var, kendi webinarında yok; girişi biten kişi girişe gidiyor', async ({ browser }) => {
  const { page, log, sent, close } = await open(browser, 'webinar.html', REPORTS);
  const box = page.locator('#register-modal'), button = box.getByRole('button', { name: '🚩 Bu webinarı bildir' });
  for (const [title, visible] of [['Webinar 3', true], ['Webinar 4', false], ['Webinar 5', true]]) {
    await card(page, title).getByRole('button').click();
    await expect(box.getByRole('heading', { name: title })).toBeVisible();
    await expect(button, title).toBeVisible({ visible });
    if (title !== 'Webinar 5') await box.getByRole('button', { name: 'Kapat' }).click();
  }
  await report(page, button);
  expect(reported(sent)).toEqual([['webinar', uid(5)]]);
  await page.evaluate(() => localStorage.clear());
  await button.click();
  await expect.poll(() => log.left).toEqual(['/login.html?redirect=webinar.html']);
  await close();
});

for (const is_admin of [false, true]) {
  test(`etkinliğin kendi sayfasından bildirme: başkasının etkinliğinde var, geçmişte de; kendi etkinliğinde yok; girişi biten kişi girişe gidiyor (${is_admin ? 'yönetici' : 'üye'})`, async ({ browser }) => {
    const rows = [event(1), event(2, { created_by: ME }), event(3, { event_date: day(-3) })];
    for (const [n, there] of [[2, false], [3, true], [1, true]]) {
      const path = `event-detail.html?id=${uid(n)}`;
      const { page, log, sent, close } = await open(browser, path, { 'GET events': table(rows), 'GET profiles': person({ is_admin }) });
      const button = page.getByRole('button', { name: '🚩 Bu etkinliği bildir' });
      await expect(page.getByRole('heading', { name: `Etkinlik ${n}` })).toBeVisible();
      await expect(button, path).toHaveCount(there ? 1 : 0);
      if (there) {
        await report(page, button);
        expect(reported(sent)).toEqual([['event', uid(n)]]);
        await page.evaluate(() => localStorage.clear());
        await button.click();
        await expect.poll(() => log.left).toEqual([`/login.html?redirect=${encodeURIComponent(path)}`]);
      }
      expect(log.problems).toEqual([]);
      await close();
    }
  });
}

// The two forms: how to open one (for a new entry or for the one with this id), its fields, its button and what it sends
const FORMS = [
  { path: 'events.html', kind: 'events', row: event, create: 'openModal()', edit: 'evEdit', date: '#ev-date', submit: '#ev-submit-btn', error: '#ev-form-err', window: '#event-modal',
    fill: async (page) => { await page.fill('#ev-title', 'Çay'); await page.fill('#ev-city', 'Köln'); } },
  { path: 'webinar.html', kind: 'webinars', row: webinar, create: 'openHostModal()', edit: 'openEditWebinar', date: '#h-date', submit: '#h-submit', error: '#h-error', window: '#host-body',
    fill: async (page) => { await page.fill('#h-title', 'Vergi'); await page.fill('#h-desc', 'Yıllık beyanname'); } },
];
const PAST = 'Geçmiş bir tarih seçemezsin. Bugünü ya da daha sonraki bir günü seç.';

test('yeni etkinlik ve webinar geçmiş bir güne konamıyor, bugüne konabiliyor', async ({ browser }) => {
  for (const f of FORMS) {
    const { page, sent, close } = await open(browser, f.path, { [`POST ${f.kind}`]: () => ({ status: 201, json: [{ id: uid(9), status: 'pending' }] }) });
    const [today, yesterday] = await page.evaluate(() => [bbToday(), new Date(Date.now() - 864e5).toLocaleDateString('sv')]); // the browser stands in Berlin
    await page.evaluate(f.create);
    await f.fill(page);
    await expect(page.locator(f.date), f.path).toHaveAttribute('min', today);
    await page.fill(f.date, yesterday);
    await page.click(f.submit);
    await expect(page.locator(f.error), f.path).toHaveText(PAST);
    expect(sent).toEqual([]);
    await page.fill(f.date, today);
    await page.click(f.submit);
    await expect(page.locator(f.window), f.path).toBeHidden();
    expect(sent.map((s) => [s.name, s.body.event_date])).toEqual([[`POST ${f.kind}`, today]]);
    await close();
  }
});

test('günü geçmiş etkinlik ve webinar düzeltilebiliyor, başka bir geçmiş güne alınamıyor; video kaydının günü serbest', async ({ browser }) => {
  for (const f of FORMS) {
    const rows = [f.row(1, { created_by: ME, event_date: day(-5) }), f.row(2, { created_by: ME, event_date: day(-30), kind: 'recorded' })];
    const { page, sent, close } = await open(browser, f.path, { [`GET ${f.kind}`]: table(rows), [`PATCH ${f.kind}`]: (q) => [{ id: q.get('id').slice(3), status: 'pending' }] });
    const days = () => sent.map((s) => s.body.event_date);
    const save = async (id, value) => { // the form of this entry, with another day or as it is
      await page.evaluate(([edit, x]) => window[edit](x), [f.edit, id]);
      await expect(page.locator(f.window)).toBeVisible();
      if (value) await page.fill(f.date, value);
      await page.click(f.submit);
    };
    await save(uid(1));
    await expect(page.locator(f.window), f.path).toBeHidden();
    expect(days()).toEqual([day(-5)]);
    for (const other of [day(-2), day(-8)]) {
      await save(uid(1), other);
      await expect(page.locator(f.error), f.path).toHaveText(PAST);
    }
    expect(days()).toEqual([day(-5)]);
    await save(uid(1), day(3));
    await expect(page.locator(f.window), f.path).toBeHidden();
    expect(days()).toEqual([day(-5), day(3)]);
    if (f.kind === 'webinars') {
      await save(uid(2), day(-20));
      await expect(page.locator(f.window)).toBeHidden();
      expect(days().at(-1)).toBe(day(-20));
    }
    await close();
  }
});

test('yönetici geçmiş bir güne webinar girebiliyor: bir kez soruluyor, "hayır" hiçbir şey göndermiyor; günü değişmeyen eski webinarda soru yok', async ({ browser }) => {
  const rows = [webinar(1, { created_by: ME, event_date: day(-5) }), webinar(2, { kind: 'recorded', event_date: day(-30) })];
  let link = FAIL;
  const { page, sent, close } = await open(browser, 'webinar.html', {
    'GET profiles': person({ is_admin: true }), 'GET webinars': table(rows), 'POST webinars': () => ({ status: 201, json: [{ id: uid(9), status: 'pending' }] }),
    'PATCH webinars': (q) => [{ id: q.get('id').slice(3), status: 'approved' }], 'PATCH webinar_links': () => [], 'POST webinar_links': () => link,
  });
  const says = (yes) => page.evaluate((v) => { window.__asked = []; window.confirm = (text) => { window.__asked.push(text); return v; }; }, yes);
  const said = () => page.evaluate(() => window.__asked);
  const PAST_DAY = 'Bu gün geçmişte. Webinar listede görünmez; yönetim panelinde “Kayıtlı” yaparsan videosuyla görünür. Yine de kaydedilsin mi?';
  const days = () => sent.filter((s) => / webinars$/.test(s.name)).map((s) => [s.name, s.body.event_date]);
  const box = page.locator('#host-body'), save = page.locator('#h-submit');

  await page.evaluate(() => openHostModal());
  await page.fill('#h-title', 'Vergi');
  await page.fill('#h-date', day(-7));
  await page.fill('#h-link', 'https://zoom.us/j/1');
  expect(await page.locator('#h-date').evaluate((e) => e.checkValidity())).toBe(true); // the calendar offers the day
  await says(false);
  await save.click(); // the description is missing: that comes first
  await expect(page.locator('#h-error')).toHaveText('Lütfen zorunlu alanları doldur.');
  expect(await said()).toEqual([]);
  await page.fill('#h-desc', 'Yıllık beyanname');
  await save.click();
  expect(await said()).toEqual([PAST_DAY]);
  expect(sent).toEqual([]);
  await expect(page.locator('#h-title')).toHaveValue('Vergi');
  await expect(page.locator('#h-date')).toHaveValue(day(-7));
  await expect(save).toBeEnabled();

  await says(true);
  await save.click(); // the webinar is stored, its link is not
  await expect(page.locator('#h-error')).toContainText('katılım bağlantısı kaydedilemedi');
  link = { status: 201, json: [{ webinar_id: uid(9) }] };
  await save.click();
  await expect(box).toBeHidden();
  expect(await said()).toEqual([PAST_DAY]); // the same day is not asked about again
  expect(days()).toEqual([['POST webinars', day(-7)], ['PATCH webinars', day(-7)]]);

  await says(true);
  for (const [n, date, questions] of [[1, null, 0], [2, day(-20), 0], [1, day(-6), 1], [1, day(2), 1]]) {
    await page.evaluate((id) => openEditWebinar(id), uid(n));
    await expect(box).toBeVisible();
    if (date) await page.fill('#h-date', date);
    await save.click();
    await expect(box).toBeHidden();
    expect(await said()).toHaveLength(questions);
    expect(days().at(-1)).toEqual(['PATCH webinars', date || day(-5)]);
  }
  await close();
});

// ── event-detail.html ──
test('etkinlik detayı: organizatör ve iletişim görünüyor, bağlantı kutusu yalnız bağlantı varsa, "bulunamadı" ile "yüklenemedi" ayrı', async ({ browser }) => {
  const rows = [event(1, { created_by: ME, status: 'pending', organizer_info: 'Dernek', contact_info: 'dernek@example.com' })];
  let answer = FAIL;
  const { page, close } = await open(browser, EVENT, { 'GET events': (q) => (answer ? answer : table(rows)(q)) });
  await expect(page.getByRole('alert')).toContainText('Yüklenemedi');
  answer = null;
  await page.getByRole('button', { name: 'Tekrar dene' }).click();
  await expect(page.getByText('dernek@example.com')).toBeVisible();
  await expect(page.getByText('Dernek', { exact: true })).toBeVisible();
  await expect(page.getByText('⏳ Onay bekliyor')).toBeVisible();
  await expect(page.getByText(/Online/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Kayıt Ol/ })).toHaveCount(0);
  await close();

  const none = await open(browser, EVENT);
  await expect(none.page.getByText('Etkinlik bulunamadı ya da henüz onaylanmadı.')).toBeVisible();
  await none.close();
});

test('geçmiş etkinliğe detay sayfasından kayıt olunamıyor', async ({ browser }) => {
  const { page, close } = await open(browser, EVENT, { 'GET events': table([event(1, { event_date: day(-2) })]) });
  await expect(page.getByText('Bu etkinlik geçti.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Kayıt Ol/ })).toHaveCount(0);
  await close();
});

test('katılımcı listesi organizatörde açılıyor, başka üyede yok', async ({ browser }) => {
  let broken = true;
  const people = { 'POST rpc/bb_event_participants': () => (broken ? FAIL : [{ first_name: 'Ali', last_name: 'Kaya', created_at: '2026-12-01T10:00:00Z' }]) };
  const { page, sent, close } = await open(browser, EVENT, { 'GET events': table([event(1, { created_by: ME })]), ...counts(1, 1), ...people });
  await page.getByText('👥 Katılımcılar (1)').click();
  await expect(page.getByText('Yüklenemedi')).toBeVisible();
  broken = false;
  await page.getByRole('button', { name: 'Tekrar dene' }).click();
  await expect(page.getByText('Ali Kaya')).toBeVisible();
  expect(sent.at(-1).body).toEqual({ p_event: uid(1) });
  await close();

  const other = await open(browser, EVENT, { 'GET events': table([event(1)]), ...counts(1, 1) });
  await expect(other.page.getByRole('button', { name: /Kayıt Ol/ })).toBeVisible();
  await expect(other.page.getByText('Kaydolursan organizatör adını görür.')).toBeVisible();
  await expect(other.page.getByText(/Katılımcılar/)).toHaveCount(0);
  await other.close();
});

test('etkinlik detayı çeviri dosyası gelmese de açılıyor; paylaşım başlığı genel', async ({ browser }) => {
  const { page, log, close } = await open(browser, EVENT, { 'GET events': table([event(1)]) }, { without: 'translate-widget' });
  await expect(page.getByRole('heading', { name: 'Etkinlik 1' })).toBeVisible();
  expect(log.problems).toEqual([]);
  await close();
  const source = fs.readFileSync(new URL('event-detail.html', root), 'utf8');
  expect(source).toContain('<title>BizdenBize — Etkinlik</title>');
  expect(source).toContain('<meta property="og:title" content="BizdenBize — Etkinlik">');
});

// ── webinar.html ──
test('webinar listesi: geçenler yok, sıradaki önce, videolar sonda; "Bu Ay" bu ayı sayıyor', async ({ browser }) => {
  const month = day(0).slice(0, 7), rows = [webinar(2), webinar(1, { event_date: day(0), event_time: null }), webinar(3, { event_date: day(-2) }), webinar(4, { event_date: day(-40), kind: 'recorded' }), webinar(5, { event_date: day(-9), kind: 'recorded' }), webinar(40)];
  const { page, asked, close } = await open(browser, 'webinar.html', { 'GET webinars': table(rows) });
  await expect(page.locator('#webinar-grid .card-title')).toHaveText(['Webinar 1', 'Webinar 2', 'Webinar 40', 'Webinar 5', 'Webinar 4']);
  const shown = rows.filter((w) => w.id !== uid(3));
  await expect(page.locator('#stat-upcoming')).toHaveText(String(shown.filter((w) => w.event_date.startsWith(month)).length));
  await expect(page.locator('#results-count')).toHaveText('5 webinar bulundu');
  await page.getByRole('button', { name: '⭐ BizdenBize' }).click();
  await expect(page.getByText('Bu bölümde webinar yok')).toBeVisible();
  for (const a of asked.filter((x) => x.name === 'GET webinars')) expect(a.query.get('select')).not.toMatch(/\*|recording_url/);
  await close();
});

test('webinar listesi yüklenemezse "henüz webinar yok" yazmıyor, tekrar denenebiliyor', async ({ browser }) => {
  let broken = true;
  const { page, close } = await open(browser, 'webinar.html', { 'GET webinars': (q) => (broken ? FAIL : table([webinar(1)])(q)) });
  await expect(page.getByRole('alert').filter({ hasText: 'Yüklenemedi' })).toBeVisible();
  await expect(page.getByText('Henüz webinar yok')).toHaveCount(0);
  broken = false;
  await page.getByRole('button', { name: 'Tekrar dene' }).click();
  await expect(card(page, 'Webinar 1')).toBeVisible();
  await close();
});

test('ücretli webinar seçilemiyor; eskisi "€0" göstermiyor ve kayıt almıyor', async ({ browser }) => {
  const { page, close } = await open(browser, 'webinar.html', { 'GET webinars': table([webinar(1, { price: 'paid' }), webinar(2, { price: 'paid', price_val: 9.5 })]) });
  await expect(card(page, 'Webinar 1')).toContainText('Ücretli');
  await expect(card(page, 'Webinar 2')).toContainText('€9,50');
  await expect(page.getByText('€0')).toHaveCount(0);
  await card(page, 'Webinar 1').getByRole('button').click();
  const box = page.locator('#register-modal');
  await expect(box).toContainText('Bu webinara buradan kayıt olunmuyor.');
  await expect(box.getByRole('button', { name: /Kayıt Ol/ })).toHaveCount(0);
  await box.getByRole('button', { name: 'Kapat' }).click();
  await page.getByRole('button', { name: '🎥 Webinar Öner' }).click();
  await expect(page.getByLabel('Süre')).toBeVisible();
  await expect(page.getByText('€ Ücretli')).toHaveCount(0);
  await close();
});

test('webinara kaydolunca bağlantı görünüyor ya da nerede görüneceği yazıyor, e-posta sözü yok; kayıt iptal edilebiliyor', async ({ browser }) => {
  let link = [];
  const { page, sent, close } = await open(browser, 'webinar.html', {
    'GET webinars': table([webinar(1, { capacity: 10 })]), ...counts(1, 9), 'GET webinar_links': (q) => table(link)(q),
    'POST rpc/register_webinar': () => ({ status: 200, json: 'ok' }), 'DELETE webinar_registrations': () => [{ webinar_id: uid(1) }],
  });
  const box = page.locator('#register-modal');
  await card(page, 'Webinar 1').getByRole('button', { name: 'Kayıt Ol →' }).click();
  await expect(box).toContainText('1 yer kaldı');
  await box.getByRole('button', { name: 'Kayıt Ol →' }).click();
  await expect(box).toContainText('🎉 Kaydın alındı!');
  await expect(box).toContainText('Katılım bağlantısı eklenince burada görünür.');
  await expect(box).not.toContainText(/posta/i);
  await box.getByRole('button', { name: 'Kapat' }).click();

  link = [{ webinar_id: uid(1), meeting_link: 'zoom.us/j/3' }];
  await card(page, 'Webinar 1').getByRole('button', { name: '✓ Kayıtlısın · Bağlantı' }).click();
  await expect(box.getByRole('link', { name: '🔗 Webinara Katıl' })).toHaveAttribute('href', 'https://zoom.us/j/3');
  await box.getByRole('button', { name: 'Kaydımı iptal et' }).click();
  await expect(box.getByRole('button', { name: 'Kayıt Ol →' })).toBeVisible();
  const last = sent.at(-1);
  expect([last.name, last.query.get('webinar_id'), last.query.get('user_id')]).toEqual(['DELETE webinar_registrations', `eq.${uid(1)}`, `eq.${ME}`]);
  await close();
});

test('webinar kaydında "dolu", "kapalı" ve "giriş gerekli" cevapları doğru yere götürüyor', async ({ browser }) => {
  let answer = 'not_available';
  const { page, log, close } = await open(browser, 'webinar.html', { 'GET webinars': table([webinar(1, { capacity: 10 })]), 'POST rpc/register_webinar': () => ({ status: 200, json: answer }) });
  const box = page.locator('#register-modal'), join = box.getByRole('button', { name: 'Kayıt Ol →' });
  await card(page, 'Webinar 1').getByRole('button').click();
  for (answer of ['not_available', 'not_found', null]) { // only "ok" and "already" mean a seat
    await join.click();
    await expect(box.getByRole('alert')).toHaveText('Bu webinar şu anda kayıda kapalı.');
    await expect(box).not.toContainText('Kaydın alındı');
  }
  answer = 'auth_required';
  await join.click();
  await expect.poll(() => log.left).toEqual(['/login.html?redirect=webinar.html']);
  await close();

  answer = 'full';
  const second = await open(browser, 'webinar.html', { 'GET webinars': table([webinar(1, { capacity: 10 })]), 'POST rpc/register_webinar': () => ({ status: 200, json: answer }) });
  await card(second.page, 'Webinar 1').getByRole('button').click();
  await second.page.locator('#register-modal').getByRole('button', { name: 'Kayıt Ol →' }).click();
  await expect(second.page.locator('#register-modal').getByRole('button', { name: 'Kontenjan dolu' })).toBeDisabled();
  await expect(second.page.locator('#register-modal').getByRole('alert')).toContainText('Kontenjan doldu.');
  await second.close();
});

test('webinar düzenleme: kaydedilmeyen değişiklik "kaydedildi" demiyor, silinen bağlantı siliniyor, onay durumu yazıyor', async ({ browser }) => {
  let answer = [];
  const { page, sent, close } = await open(browser, 'webinar.html', {
    'GET webinars': table([webinar(1, { created_by: ME })]), 'GET webinar_links': table([{ webinar_id: uid(1), meeting_link: 'https://zoom.us/j/1' }]),
    'PATCH webinars': () => answer, 'DELETE webinar_links': () => [{ webinar_id: uid(1) }],
  });
  await page.getByRole('button', { name: '📚 Webinarlarım' }).click();
  await page.getByRole('button', { name: '✏️ Düzenle' }).click();
  await expect(page.getByLabel('Saat *')).toHaveValue('19:00');
  await expect(page.getByLabel('Katılım Bağlantısı')).toHaveValue('https://zoom.us/j/1');
  await page.getByLabel('Katılım Bağlantısı').fill('');
  const save = page.getByRole('button', { name: 'Değişiklikleri Kaydet →' });
  await save.click(); // the database changes no row
  await expect(page.locator('#h-error')).toContainText('Kaydedilemedi');
  await expect(page.locator('#host-success')).toBeHidden();
  answer = [{ id: uid(1), status: 'pending' }];
  await save.click();
  await expect(page.locator('#host-success')).toContainText('Ekibimiz yeniden onaylayınca');
  await page.evaluate(() => closeHostModal());
  answer = [{ id: uid(1), status: 'rejected' }]; // nothing the team has to look at was changed
  await page.getByRole('button', { name: '✏️ Düzenle' }).click();
  await save.click();
  await expect(page.locator('#host-success')).toContainText('Değişiklikler kaydedildi. Şu an yayında değil.');
  expect(names(sent).slice(0, 3)).toEqual(['DELETE webinar_links', 'PATCH webinars', 'PATCH webinars']);
  for (const field of ['status', 'price', 'kind', 'host_type', 'created_by']) expect(sent.at(-1).body).not.toHaveProperty(field);
  await close();
});

test('yeni webinar: ücretsiz ve durumsuz gidiyor, Almanca modda da Türkçe değerler kaydediliyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, 'webinar.html', { 'POST webinars': () => ({ status: 201, json: [{ id: uid(6), status: 'pending' }] }) }, { lang: 'de' });
  await page.evaluate(() => openHostModal());
  await page.locator('#h-title').fill('Vergi');
  await page.locator('#h-topic').selectOption({ label: '💶 Finanzen & Steuern' });
  await page.locator('#h-duration').selectOption({ label: '2 Stunden' });
  await page.locator('#h-date').fill(day(6));
  await page.locator('#h-desc').fill('Yıllık beyanname');
  await page.locator('#h-submit').click();
  await expect(page.locator('#host-success')).toBeVisible();
  expect(sent[0]).toMatchObject({ name: 'POST webinars', body: { topic: '💶 Finans & Vergi', duration: '2 saat', price: 'free', host_name: 'Test Uye', created_by: ME, event_time: '19:00' } });
  expect(sent[0].body).not.toHaveProperty('status');
  await close();
});

test('webinar önerisi: yazılanlar sayfa yenilenince geri geliyor, gönderilince siliniyor; düzenleme taslağa dokunmuyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, 'webinar.html', {
    'GET webinars': table([webinar(1, { created_by: ME })]), 'POST webinars': () => ({ status: 201, json: [{ id: uid(6), status: 'pending' }] }), 'PATCH webinars': () => [{ id: uid(1), status: 'pending' }],
  });
  const typed = { '#h-title': 'Vergi', '#h-desc': 'Yıllık beyanname', '#h-date': day(6), '#h-time': '20:30', '#h-capacity': '40', '#h-link': 'https://zoom.us/j/1', '#h-host': 'Ayşe' }, chosen = { '#h-topic': '💼 Kariyer', '#h-duration': '2 saat' };
  const stored = (p) => p.evaluate(() => localStorage.getItem('bb_draft_webinar'));
  const shows = async (p) => { for (const [field, value] of Object.entries({ ...typed, ...chosen })) await expect(p.locator(field), field).toHaveValue(value); };
  await page.evaluate(() => openHostModal());
  for (const [field, value] of Object.entries(typed)) await page.fill(field, value);
  for (const [field, value] of Object.entries(chosen)) await page.selectOption(field, value);
  await expect.poll(() => stored(page)).toContain('2 saat');
  const before = await stored(page);

  const again = await page.context().newPage(); // the page is loaded anew, with what this browser remembers
  await page.close();
  await again.goto(`${BASE}/webinar.html`);
  await expect(again.getByRole('button', { name: '📚 Webinarlarım' })).toBeVisible();
  await again.evaluate((id) => openEditWebinar(id), uid(1));
  await expect(again.locator('#h-title')).toHaveValue('Webinar 1');
  await expect(again.locator('#h-topic')).toHaveValue('💼 Kariyer');
  await expect(again.locator('#h-duration')).toHaveValue('60 dakika');
  await again.fill('#h-title', 'Başka bir ad');
  await again.waitForTimeout(700); // longer than the draft waits
  await again.locator('#h-submit').click();
  await expect(again.locator('#host-success')).toBeVisible();
  expect(await stored(again)).toBe(before);
  await again.evaluate(() => closeHostModal());

  await again.evaluate(() => openHostModal());
  await shows(again);
  await again.getByRole('button', { name: 'Öneriyi Gönder →' }).click();
  await expect(again.locator('#host-success')).toBeVisible();
  expect(sent.find((s) => s.name === 'POST webinars').body).toMatchObject({ title: 'Vergi', topic: '💼 Kariyer', duration: '2 saat', event_date: day(6), capacity: 40 });
  await again.waitForTimeout(700);
  expect(await stored(again)).toBe(null);
  await again.evaluate(() => { closeHostModal(); openHostModal(); });
  await expect(again.locator('#h-title')).toHaveValue('');
  await expect(again.locator('#h-time')).toHaveValue('19:00');
  await close();
});

test('Almanca kaydedilmiş ya da bilinmeyen konu ve süre düzenlemede kaybolmuyor', async ({ browser }) => {
  const rows = [webinar(1, { created_by: ME, topic: '⚖️ Recht', duration: '90 Minuten' }), webinar(2, { created_by: ME, topic: 'Bahçe', duration: '3 saat' })];
  for (const lang of ['tr', 'de']) {
    const { page, sent, close } = await open(browser, 'webinar.html', { 'GET webinars': table(rows), 'PATCH webinars': (q) => [{ id: q.get('id').slice(3), status: 'pending' }] }, { lang });
    for (const [id, topic, duration] of [[uid(2), 'Bahçe', '3 saat'], [uid(1), '⚖️ Hukuk', '90 dakika']]) {
      await page.evaluate((x) => openEditWebinar(x), id);
      await expect(page.locator('#h-topic')).toHaveValue(topic);
      await page.locator('#h-submit').click();
      await expect(page.locator('#host-success')).toBeVisible();
      expect(sent.at(-1).body).toMatchObject({ topic, duration });
    }
    await expect(page.locator('#h-topic option')).toHaveCount(8); // the added one is gone again
    await close();
  }
});

test('webinar saati kısa ve düz metin olarak yazılıyor', async ({ browser }) => {
  const { page, log, close } = await open(browser, 'webinar.html', { 'GET webinars': table([webinar(1, { event_date: '2099-12-28' }), webinar(2, { event_date: '2099-12-29', event_time: '<b>19' })]) }, { lang: 'de' });
  await expect(card(page, 'Webinar 1')).toContainText('📅 28. Dezember · 19:00');
  await expect(card(page, 'Webinar 1')).not.toContainText('19:00:00');
  await expect(card(page, 'Webinar 2')).toContainText('29. Dezember · <b>19');
  expect(log.problems).toEqual([]);
  await close();
});

test('webinar iptali: kayıtlı kişi sayısı soruluyor, yalnız gerçekten kaldırılan listeden düşüyor', async ({ browser }) => {
  const rows = [webinar(1, { created_by: ME })];
  let works = false;
  const { page, log, sent, close } = await open(browser, 'webinar.html', {
    'GET webinars': (q) => table(rows)(q), ...counts(1, 4), 'PATCH webinars': (q, body) => { if (works) Object.assign(rows[0], body); return [{ id: uid(1), status: rows[0].status }]; },
  });
  await page.getByRole('button', { name: '📚 Webinarlarım' }).click();
  const cancel = page.getByRole('button', { name: '✗ İptal Et' });
  await cancel.click();
  await expect.poll(() => log.dialogs).toEqual(['Bu webinara 4 kişi kayıtlı. Yine de iptal edilsin mi?', 'İptal edilemedi, lütfen tekrar dene.']);
  works = true;
  await cancel.click();
  await expect(cancel).toHaveCount(0);
  expect(sent.map((s) => s.body)).toEqual([{ status: 'removed' }, { status: 'removed' }]);
  await close();
});

test('webinar videosunun adresi pencere açılınca isteniyor', async ({ browser }) => {
  const rows = [webinar(1, { kind: 'recorded', event_date: day(-5), recording_url: 'https://video.example.com/1' }), webinar(2, { kind: 'recorded', event_date: day(-9) })];
  const { page, asked, close } = await open(browser, 'webinar.html', { 'GET webinars': table(rows) });
  const box = page.locator('#register-modal');
  await card(page, 'Webinar 1').getByRole('button', { name: '▶️ İzle' }).click();
  await expect(box.getByRole('link', { name: '▶️ İzle' })).toHaveAttribute('href', 'https://video.example.com/1');
  expect(asked.at(-1).query.get('select')).toBe('recording_url');
  await box.getByRole('button', { name: 'Kapat' }).click();
  await card(page, 'Webinar 2').getByRole('button').click();
  await expect(box).toContainText('Video yakında yüklenecek.');
  await expect(box.getByRole('link')).toHaveCount(0);
  await close();
});
