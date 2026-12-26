// Tests for profile.html (the own page), profil.html (the page of another member) and the city field of bb-places.js.
import { test, expect } from '@playwright/test';
import { visit } from './lib/visit.mjs';
import { ME, session } from './lib/fake-supabase.mjs';
import { STORAGE } from './lib/answers/mahallem.mjs';

const id = (n) => `55555555-5555-4555-8555-${String(n).padStart(12, '0')}`;
const OTHER = id(99);
const ago = (days) => new Date(Date.now() - days * 864e5).toISOString(); // a negative number lies ahead
const refuse = (status, code, message = '') => ({ status, json: { code, error_code: code, message, msg: message } });
const FAIL = refuse(500, 'XX000');

// Stands in for Google Maps and knows two places
const GOOGLE = `google = { maps: { places: { AutocompleteSessionToken: class {}, AutocompleteSuggestion: { fetchAutocompleteSuggestions: async ({ input }) => ({
  suggestions: [['Bonn', 'Deutschland'], ['Wien', 'Österreich']].filter(([city]) => city.startsWith(input)).map(([city, country]) => ({ placePrediction: { mainText: { text: city }, secondaryText: { text: country },
    toPlace: () => ({ displayName: city, fetchFields: async () => {}, addressComponents: [{ longText: city, types: ['locality'] }, { longText: country, types: ['country'] }] }) } })) }) } } } };
  bbPlacesReady();`;

// Opens a page. `answers` come before those of the fake backend: { 'GET posts': (query, body) => rows, FAIL, refuse(…) or undefined }.
// `asked`: every question to the database, `sent`: everything written to database, login ('PUT auth/user') and storage, `maps`: requests to Google Maps.
async function open(browser, path, answers = {}, { google = false, ...options } = {}) {
  const asked = [], sent = [], maps = [];
  const early = {
    newContext: async (o) => {
      const context = await browser.newContext(o), make = context.newPage.bind(context);
      context.newPage = async () => {
        const page = await make();
        await page.route('https://maps.googleapis.com/**', (route) => {
          maps.push(route.request().url());
          return google ? route.fulfill({ contentType: 'text/javascript', body: GOOGLE }) : route.abort();
        });
        await page.route(/\.supabase\.co\/(rest|auth|storage)\/v1\//, async (route) => {
          const req = route.request(), url = new URL(req.url()), method = req.method();
          if (method === 'OPTIONS') return route.fallback();
          const name = `${method} ${url.pathname.slice(1).replace('/v1/', '/').replace('rest/', '')}`;
          const body = /json/.test(req.headers()['content-type'] || '') ? req.postDataJSON() : null;
          (/GET|HEAD/.test(method) ? asked : sent).push({ name, query: url.searchParams, body });
          const own = answers[name] && await answers[name](url.searchParams, body);
          if (own === undefined) return route.fallback();
          const rows = own.json || own, single = /pgrst\.object/.test(req.headers().accept || '') && Array.isArray(rows);
          const headers = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', 'content-range': rows.length ? `0-${rows.length - 1}/${own.count || rows.length}` : '*/0' };
          return route.fulfill({ status: own.status || 200, headers, json: single ? rows[0] : rows }).catch(() => {}); // the page may be closed by now
        });
        return page;
      };
      return context;
    },
  };
  const v = await visit(early, { path, ...options });
  return { ...v, asked, sent, maps, to: (name) => sent.filter((s) => s.name === name) };
}

const own = (more) => [{ id: ME, first_name: 'Elif', last_name: 'Demir', username: 'elif', bio: 'Merhaba', city: 'Köln', country: 'Almanya', languages: ['tr'], interests: ['sport'], avatar_url: null,
  is_premium: false, is_verified: false, is_admin: false, abibot_credits: 0, expert_credits: 0, account_role: 'member', status: 'approved', created_at: ago(400), ...more }];
const toast = (page) => page.locator('#toast');
const save = (page) => page.click('text=Değişiklikleri Kaydet');

// ── profile.html: own entries ──
test('ilanlarım: yalnız kendi ilanları, gerçek durumla; yenile ve sil', async ({ browser }) => {
  const lists = {
    jobs: [{ id: id(1), title: 'Garson aranıyor', status: 'pending', expires_at: ago(-50) }],
    classified_listings: [{ id: id(2), title: 'Bisiklet', status: 'aktif', photos: [`${STORAGE}listing-photos/${ME}/a.jpg`], expires_at: ago(2) }],
    emlak_listings: [{ id: id(3), title: 'Iki oda', tip: 'kiralik', status: 'dolu', photos: [], expires_at: ago(-50) }],
    tutors: [{ id: id(4), subject: 'Matematik', status: 'approved', active: true, expires_at: ago(-50) }],
    seeker_requests: [],
    swap_offers: [{ id: id(5), city: 'Köln', destination: 'İzmir', status: 'pending', availability_type: 'anytime', expires_at: ago(-50) }],
  };
  const { page, asked, to, close } = await open(browser, 'profile.html', {
    ...Object.fromEntries(Object.keys(lists).map((table) => [`GET ${table}`, () => lists[table]])),
    'DELETE classified_listings': () => { lists.classified_listings = []; return [{ id: id(2) }]; },
  });
  const row = (title) => page.locator('#own-listings .own-row', { hasText: title });
  await page.click('#own-listings summary');
  await expect(page.locator('#stat-listings')).toHaveText('5');
  for (const [title, state] of [['Garson', 'Onay bekliyor'], ['Bisiklet', 'Süresi doldu'], ['Iki oda', 'Kiralandı'], ['Matematik', 'Yayında'], ['Köln → İzmir', 'Onay bekliyor']]) await expect(row(title)).toContainText(state);
  await expect(row('Iki oda').locator('a')).toHaveAttribute('href', `emlak-detail.html?id=${id(3)}`);
  for (const table of Object.keys(lists)) {
    const { query } = asked.find((q) => q.name === `GET ${table}`);
    expect(['author_id', 'created_by', 'user_id'].map((column) => query.get(column)).filter(Boolean), table).toEqual([`eq.${ME}`]);
    expect(query.get('select'), table).not.toMatch(/\*|contact|phone|email|whatsapp/);
  }
  expect(asked.some((q) => q.name === 'GET listings')).toBe(false); // the old table nobody writes to

  await row('Bisiklet').getByText('Yenile').click();
  await expect.poll(() => to('POST rpc/bb_renew_listing').map((s) => s.body)).toEqual([{ p_table: 'classified_listings', p_id: id(2) }]);
  await row('Bisiklet').getByText('Sil').click();
  await expect(row('Bisiklet')).toHaveCount(0);
  await expect(page.locator('#stat-listings')).toHaveText('4');
  expect(to('DELETE classified_listings')[0].query.get('id')).toBe(`eq.${id(2)}`);
  await expect.poll(() => to(`DELETE storage/object/listing-photos/${ME}/a.jpg`).length).toBe(1);
  await close();
});

test('etkinliklerim ve paylaşımlarım: bağlantılar, devamı, silme', async ({ browser }) => {
  let posts = Array.from({ length: 23 }, (_, n) => ({ id: id(n + 1), content: `Paylaşım ${n + 1}`, image_urls: n ? [] : [`${STORAGE}post-images/${ME}/a.jpg`], created_at: ago(n) }));
  let refused = true;
  const { page, asked, to, log, close } = await open(browser, 'profile.html', {
    'GET events': () => [{ id: id(1), title: 'Kitap buluşması', event_date: ago(-5).slice(0, 10), status: 'pending' }, { id: id(2), title: 'Piknik', event_date: ago(9).slice(0, 10), status: 'approved' }],
    'GET webinars': () => [{ id: id(3), title: 'Vergi iadesi', event_date: null, status: 'approved' }],
    'GET posts': (q) => { const from = Number(q.get('offset')); return { json: posts.slice(from, from + Number(q.get('limit'))), count: posts.length }; },
    'DELETE posts': (q) => { if (refused) return []; posts = posts.filter((p) => `eq.${p.id}` !== q.get('id')); return [{ id: q.get('id') }]; },
  });
  const events = page.locator('#own-events .own-row'), rows = page.locator('#own-posts .own-row');
  await expect(events).toHaveText([/Kitap buluşması\s+Onay bekliyor/, /Piknik\s+Süresi doldu/, /Vergi iadesi\s+Yayında/]);
  await expect(events.first().locator('a')).toHaveAttribute('href', `event-detail.html?id=${id(1)}`);

  await expect(page.locator('#own-posts summary')).toHaveText('Paylaşımlarım (23)');
  await page.click('#own-posts summary');
  await expect(rows).toHaveCount(20);
  await page.click('text=Daha fazla göster');
  await expect(rows).toHaveCount(23);
  await expect(rows.first().locator('a')).toHaveAttribute('href', `mahallem.html?post=${id(1)}`);
  expect(asked.filter((q) => q.name === 'GET posts').every((q) => q.query.get('author_id') === `eq.${ME}`)).toBe(true);

  await rows.first().getByText('Sil').click(); // nothing was deleted: the post stays and the member is told
  await expect(toast(page)).toContainText('Silinemedi');
  await expect(rows).toHaveCount(23);
  refused = false;
  await rows.first().getByText('Sil').click();
  await expect(rows).toHaveCount(22);
  await expect(page.locator('#own-posts summary')).toHaveText('Paylaşımlarım (22)');
  await expect.poll(() => to(`DELETE storage/object/post-images/${ME}/a.jpg`).length).toBe(1);
  expect(log.dialogs).toEqual(Array(2).fill('Bu paylaşım silinsin mi? Yorumları da silinir.'));
  await close();
});

test('kendi listeleri: hiçbiri yoksa tek cümle, yüklenemezse sıfır yerine "tekrar dene"', async ({ browser }) => {
  const none = Object.fromEntries('jobs classified_listings emlak_listings tutors seeker_requests swap_offers events webinars posts expert_reviews'.split(' ').map((t) => [`GET ${t}`, () => []]));
  const empty = await open(browser, 'profile.html', none);
  await expect(empty.page.locator('#own-note')).toHaveText('Henüz ilanın veya paylaşımın yok.');
  await expect(empty.page.locator('#stat-listings')).toHaveText('0');
  await empty.close();

  let failing = true;
  const { page, close } = await open(browser, 'profile.html', { ...none, 'GET jobs': () => (failing ? FAIL : []), 'GET expert_reviews': () => (failing ? FAIL : []) });
  await expect(page.locator('#own-listings')).toContainText('Yüklenemedi');
  await expect(page.locator('#own-note')).toBeHidden();
  await expect(page.locator('#stat-listings')).toHaveText('—');
  await expect(page.locator('#stat-questions')).toHaveText('—');
  failing = false;
  await page.click('#own-listings button');
  await page.click('#activity-list button');
  await expect(page.locator('#own-note')).toBeVisible();
  await expect(page.locator('#stat-listings')).toHaveText('0');
  await expect(page.locator('#stat-questions')).toHaveText('0');
  await close();
});

test('uzman soruları: cevapsız kapanan soru "Yanıtlandı" sayılmıyor', async ({ browser }) => {
  const at = '2026-12-01T10:00:00Z', rows = [['answered', at], ['closed', at], ['closed', null], ['pending', null], ['assigned', null]].map(([status, answered_at]) => ({ category: 'tax', status, created_at: at, answered_at }));
  const { page, close } = await open(browser, 'profile.html', { 'GET expert_reviews': () => rows });
  await expect(page.locator('#activity-list .activity-text')).toContainText(['✅ Yanıtlandı', '✅ Yanıtlandı', '✖️ Kapatıldı', '⏳ Bekliyor', '🔍 İnceleniyor']);
  await expect(page.locator('#stat-questions')).toHaveText('5');
  await expect(page.locator('#stat-reviews')).toHaveText('2');
  await close();
});

// ── profile.html: changing the profile ──
test('kaydet: ad, diller ve ilgi alanları tek seferde; boş kullanıcı adı boş kalır; kaydedilen gösterilir', async ({ browser }) => {
  const { page, to, close } = await open(browser, 'profile.html', {
    'GET profiles': () => own({ username: null, languages: ['🇹🇷 Türkisch'] }), // as older profiles have it
    'PATCH profiles': (q, body) => [{ ...body, bio: 'Kısaltıldı' }], // the database may clean what was typed
  });
  await expect(page.locator('#lang-tags [data-val=tr]')).toHaveAttribute('aria-pressed', 'true');
  await page.click('#lang-tags [data-val=en]');
  await page.click('#interest-tags [data-val=food]');
  await page.fill('#inp-first-name', 'Elif Su');
  await save(page);
  await expect(toast(page)).toHaveText('✅ Profil kaydedildi!');
  expect(to('PATCH profiles')).toHaveLength(1);
  expect(to('PATCH profiles')[0].query.get('id')).toBe(`eq.${ME}`);
  expect(to('PATCH profiles')[0].body).toMatchObject({ first_name: 'Elif Su', last_name: 'Demir', username: null, city: 'Köln', country: 'Almanya', languages: ['tr', 'en'], interests: ['sport', 'food'] });
  await expect(page.locator('#disp-name')).toHaveText('Elif Su Demir');
  await expect(page.locator('#inp-bio')).toHaveValue('Kısaltıldı');
  await expect(page.locator('#lang-tags [data-val=en]')).toHaveAttribute('aria-pressed', 'true');
  await page.click('text=Tercihleri Kaydet'); // the second button does the same
  await expect.poll(() => to('PATCH profiles').length).toBe(2);
  expect(to('PATCH profiles')[1].body).toMatchObject({ first_name: 'Elif Su', languages: ['tr', 'en'] });
  await close();
});

test('kaydedilemezse yazılanlar durur; alınmış kullanıcı adı söylenir', async ({ browser }) => {
  let answer = refuse(409, '23505', 'duplicate key');
  const { page, close } = await open(browser, 'profile.html', { 'GET profiles': () => own(), 'PATCH profiles': () => answer });
  await page.fill('#inp-username', '@ayse');
  await page.fill('#inp-bio', 'Uzun bir yazı');
  await save(page);
  await expect(page.locator('#username-hint')).toHaveText('Bu kullanıcı adı alınmış. Başka bir ad yaz.');
  answer = FAIL;
  await save(page);
  await expect(toast(page)).toHaveText('Kaydedilemedi. Yazdığını kopyala, sayfayı yenile ve tekrar dene. Sorun sürerse support@bizdenbize.com adresine yaz.');
  await expect(page.locator('#username-hint')).toBeEmpty();
  await page.route(/rest\/v1\/profiles/, (route) => (route.request().method() === 'PATCH' ? route.abort() : route.fallback())); // no connection
  await save(page);
  await expect(toast(page)).toHaveText('Kaydedilemedi. İnternetini kontrol edip tekrar dene.');
  await expect(page.locator('#inp-bio')).toHaveValue('Uzun bir yazı');
  await expect(page.locator('[data-save]').first()).toBeEnabled();
  await expect(page.locator('#disp-username')).toHaveText('@elif');
  await close();
});

test('şehir: boş kaydedilmez; öneriler çalışmazsa elle yazılan geçerli', async ({ browser }) => {
  const { page, to, maps, close } = await open(browser, 'profile.html', { 'GET profiles': () => own() });
  expect(maps).toEqual([]); // nothing goes to Google before the field is touched
  await expect(page.locator('#inp-country')).toHaveAttribute('readonly', '');
  await page.fill('#inp-city', '');
  await expect(page.locator('#maps-hinweis')).toHaveText('Şehir önerileri şu an çalışmıyor — şehrinizi elle yazabilirsiniz.');
  expect(maps).toHaveLength(1);
  await save(page);
  await expect(page.locator('#city-hint')).toContainText('Şehrini de yaz');
  expect(to('PATCH profiles')).toEqual([]);

  await page.fill('#inp-city', 'Münih');
  await expect(page.locator('#inp-country')).toHaveValue(''); // the old one belonged to the old city
  await page.fill('#inp-country', 'Deutschland');
  await save(page);
  await expect(toast(page)).toHaveText('✅ Profil kaydedildi!');
  expect(to('PATCH profiles')[0].body).toMatchObject({ city: 'München', country: 'Almanya' }); // one spelling for everybody
  await expect(page.locator('#disp-city')).toHaveText('📍 München, Almanya');
  await close();
});

test('şehir: öneriler çalışırken listeden seçiliyor, ülke kendiliğinden doluyor', async ({ browser }) => {
  const { page, to, close } = await open(browser, 'profile.html', { 'GET profiles': () => own() }, { google: true });
  const city = page.locator('#inp-city'), country = page.locator('#inp-country');
  await city.click();
  await city.fill('Wie');
  await expect(country).toHaveValue(''); // it belonged to the city before
  await expect(page.getByRole('option')).toHaveText(/Wien/);
  await save(page);
  await expect(page.locator('#city-hint')).toHaveText('Lütfen şehri listeden seç — elle yazılan şehirler kaydedilmiyor.');
  expect(to('PATCH profiles')).toEqual([]);
  await city.fill('Wien');
  await page.getByRole('option').click();
  await expect(page.locator('#city-hint')).toHaveText('✓ Wien, Avusturya');
  await expect(country).toHaveValue('Avusturya');
  await save(page);
  await expect(toast(page)).toHaveText('✅ Profil kaydedildi!');
  expect(to('PATCH profiles')[0].body).toMatchObject({ city: 'Wien', country: 'Avusturya' });
  await close();
});

test('fotoğraf: kendi klasörüne yeni adla, eskisi silinir', async ({ browser }) => {
  const old = `avatars/${ME}/eski.jpg`;
  const { page, to, sent, close } = await open(browser, 'profile.html', { 'GET profiles': () => own({ avatar_url: STORAGE + old }) });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await page.setInputFiles('#avatar-input', { name: 'ben.png', mimeType: 'image/png', buffer: png });
  await expect(toast(page)).toHaveText('✅ Fotoğraf güncellendi!');
  const [upload] = sent.filter((s) => s.name.startsWith('POST storage/'));
  expect(upload.name).toMatch(new RegExp(`^POST storage/object/avatars/${ME}/[0-9a-f-]{36}\\.jpg$`));
  const url = upload.name.replace('POST storage/object/', STORAGE);
  expect(to('PATCH profiles').map((s) => s.body)).toEqual([{ avatar_url: url }]);
  await expect(page.locator('#avatar-display img')).toHaveAttribute('src', url);
  await expect.poll(() => to(`DELETE storage/object/${old}`).length).toBe(1);
  await close();
});

test('süresi dolan oturum yenilenir; açılmayan sayfa tekrar denenebilir', async ({ browser }) => {
  const long = await open(browser, 'profile.html', {}, { expired: true });
  await save(long.page);
  await expect(toast(long.page)).toHaveText('✅ Profil kaydedildi!');
  await long.close();

  let failing = true;
  const { page, close } = await open(browser, 'profile.html', { 'GET profiles': () => (failing ? FAIL : own()) });
  await expect(page.locator('#page-failed')).toContainText('Yüklenemedi');
  await expect(page.locator('#page')).toBeHidden();
  failing = false;
  await page.click('#page-failed button');
  await expect(page.locator('#disp-name')).toHaveText('Elif Demir');
  await expect(page.locator('#page-failed')).toBeHidden();
  await close();
});

test('uzman kendi sayfasına, işletme belgelerine buradan gidiyor', async ({ browser }) => {
  const expert = await open(browser, 'profile.html', { 'GET profiles': () => own({ account_role: 'expert' }), 'GET experts': () => [{ id: id(7), status: 'approved' }] });
  await expect(expert.page.locator('#expert-box a')).toHaveAttribute('href', `expert-profile.html?id=${id(7)}`);
  await expect(expert.page.locator('#documents-link')).toBeVisible();
  await expert.close();
  const { page, close } = await open(browser, 'profile.html', { 'GET profiles': () => own(), 'GET experts': () => [] });
  await expect(page.locator('#stat-since')).not.toHaveText('—');
  await expect(page.locator('#expert-box')).toBeHidden();
  await expect(page.locator('#documents-link')).toBeHidden();
  await close();
});

// ── profile.html: account ──
test('şifre: önce şimdiki şifre denenir, sonra öteki cihazlardan çıkılır', async ({ browser }) => {
  let login = refuse(400, 'invalid_credentials', 'Invalid login credentials');
  const { page, to, close } = await open(browser, 'profile.html', { 'POST auth/token': () => login });
  await page.click('text=Şifreyi değiştir');
  const change = async (now, next, again = next) => {
    await page.fill('#pw-now', now); await page.fill('#pw-new', next); await page.fill('#pw-again', again);
    await page.click('text=Şifreyi kaydet');
  };
  await change('eski-sifre', 'kisa');
  await expect(toast(page)).toHaveText('Yeni şifre en az 8 karakter olmalı.');
  await change('eski-sifre', 'yeni-sifre-1', 'yeni-sifre-2');
  await expect(toast(page)).toHaveText('Yeni şifreler aynı değil.');
  expect(to('POST auth/token')).toEqual([]);
  await change('yanlis', 'yeni-sifre-1');
  await expect(toast(page)).toHaveText('Şimdiki şifren doğru değil.');
  expect(to('PUT auth/user')).toEqual([]);

  // An older password may be shorter than today's minimum: the server accepts it and only adds a note
  login = { json: { ...session, weak_password: { reasons: ['length'], message: 'Password should be at least 8 characters.' } } };
  await change('kisa1', 'yeni-sifre-1');
  await expect(toast(page)).toContainText('Şifren değişti');
  expect(to('PUT auth/user').map((s) => s.body.password)).toEqual(['yeni-sifre-1']);
  expect(to('POST auth/logout').map((s) => s.query.get('scope'))).toEqual(['others']);
  await expect(page.locator('#pw-now')).toHaveValue('');
  await close();
});

test('e-posta değişikliği onay ister; öteki cihazlardan çıkılabilir', async ({ browser }) => {
  let answer = refuse(422, 'email_exists', 'A user with this email address has already been registered');
  const { page, to, close } = await open(browser, 'profile.html', { 'PUT auth/user': () => answer });
  await page.click('text=E-posta adresini değiştir');
  await expect(page.locator('#mail-now')).toHaveText('test@example.com');
  await page.fill('#mail-new', 'yeni@example.com');
  await page.click('text=Onay maili gönder');
  await expect(toast(page)).toHaveText('Bu e-posta adresi kullanılamıyor. Başka bir adres yaz.');
  await expect(page.locator('#mail-sent')).toBeHidden();
  answer = refuse(403, 'session_not_found', 'Session from session_id claim in JWT does not exist'); // a new password on another device ended this login
  await page.click('text=Onay maili gönder');
  await expect(toast(page)).toHaveText('Oturumun sona ermiş görünüyor. Lütfen tekrar giriş yap.');
  answer = undefined;
  await page.click('text=Onay maili gönder');
  await expect(page.locator('#mail-sent')).toBeVisible();
  expect(to('PUT auth/user')[2].body.email).toBe('yeni@example.com');
  expect(to('PUT auth/user')[2].query.get('redirect_to')).toBe('https://bizdenbize.com/login.html');

  await page.click('summary:has-text("Öteki cihazlardan")');
  await page.click('#others-out');
  await expect(toast(page)).toHaveText('✅ Öteki cihazlardan çıkış yapıldı.');
  expect(to('POST auth/logout').map((s) => s.query.get('scope'))).toEqual(['others']);
  await close();
});

test('çıkış bu cihazda, dondurma her yerde oturumu kapatır; dondurulamazsa üye içeride kalır', async ({ browser }) => {
  const out = await open(browser, 'profile.html', {});
  await out.page.click('#nav-avatar');
  await out.page.click('#avatar-menu button');
  await expect.poll(() => out.log.left).toEqual(['/login.html']);
  expect(out.to('POST auth/logout').map((s) => s.query.get('scope'))).toEqual(['local']);
  await out.close();

  let frozen = [];
  const { page, to, log, close } = await open(browser, 'profile.html', { 'PATCH profiles': () => frozen });
  await page.click('#deactivate-btn');
  await expect(toast(page)).toContainText('Kaydedilemedi');
  expect(to('POST auth/logout')).toEqual([]);
  frozen = [{ id: ME }];
  await page.click('#deactivate-btn');
  await expect.poll(() => log.left).toEqual(['/login.html']);
  expect(to('PATCH profiles')[1].body).toEqual({ status: 'deactivated' });
  expect(to('POST auth/logout').map((s) => s.query.get('scope'))).toEqual(['global']);
  await close();
});

test('silme talebi: gönderilir, durumu görünür, geri alınabilir', async ({ browser }) => {
  let request = [], gone = [];
  const { page, to, close } = await open(browser, 'profile.html', {
    'GET deletion_requests': () => request,
    'POST deletion_requests': () => { request = [{ id: id(1), status: 'pending', created_at: ago(0) }]; return { status: 201, json: request }; },
    'DELETE deletion_requests': () => gone,
  });
  await expect(page.locator('#deletion-submit')).toBeDisabled();
  await page.check('#deletion-confirm');
  await page.fill('#deletion-reason', ' Taşınıyorum ');
  await page.click('#deletion-submit');
  await expect(page.locator('#deletion-box')).toContainText('Silme talebin alındı');
  expect(to('POST deletion_requests').map((s) => s.body)).toEqual([{ user_id: ME, reason: 'Taşınıyorum' }]);

  await page.click('text=Talebimi geri al');
  await expect(toast(page)).toContainText('Talebin geri alınamadı. support@bizdenbize.com');
  gone = [{ id: id(1) }];
  await page.click('text=Talebimi geri al');
  await expect(toast(page)).toContainText('Silme talebin geri alındı');
  expect(to('DELETE deletion_requests')[1].query.get('id')).toBe(`eq.${id(1)}`);
  await expect(page.locator('#deletion-submit')).toBeVisible();
  await close();
});

// ── profil.html: another member ──
const them = (more) => [{ id: OTHER, first_name: 'Mehmet', last_name: 'Öztürk', username: 'mehmet', bio: 'Selam', city: 'Berlin', country: 'Almanya', avatar_url: null, languages: ['tr', '🇩🇪 Deutsch'], interests: ['food'],
  is_verified: true, is_premium: false, created_at: ago(800), ...more }];
const listing = (n, more) => ({ id: id(n), title: `İlan ${n}`, price: 10 * n, city: 'Berlin', status: 'aktif', created_at: ago(n), ...more });

test('başka üye: yalnız herkese açık bilgiler; ilan sayısı doğru, ilanlar açılıyor', async ({ browser }) => {
  const { page, asked, close } = await open(browser, `profil.html?id=${OTHER}`, {
    'GET profiles_public': () => them(),
    'GET classified_listings': () => [...[1, 2, 3, 4, 5, 6].map((n) => listing(n)), listing(7, { status: 'satildi' })],
    'GET emlak_listings': () => [listing(8, { tip: 'kiralik' })],
  });
  await expect(page.locator('.hero-name')).toHaveText('Mehmet Öztürk');
  await expect(page.locator('.tag')).toHaveText(['🇹🇷 Türkçe', '🇩🇪 Almanca', '🍽️ Yemek']);
  await expect(page.locator('#listing-count')).toHaveText('7');
  await expect(page.locator('.listing-item')).toHaveCount(7);
  await expect(page.locator('.listing-item').first()).toHaveAttribute('href', `listing-detail.html?id=${id(1)}`);
  await expect(page.locator('.listing-item').last()).toHaveAttribute('href', `emlak-detail.html?id=${id(8)}`);
  await expect(page.locator('.listing-item').last()).toContainText('€80/ay · Berlin');
  expect(asked.filter((q) => q.name === 'GET profiles' && (q.query.get('id') || '').includes(OTHER))).toEqual([]);
  expect(asked.filter((q) => /listings$/.test(q.name)).every((q) => q.query.get('created_by') === `eq.${OTHER}` && q.query.get('active') === 'is.true' && q.query.has('or'))).toBe(true);
  await close();
});

test('başka üye: beklenmeyen bir puan sayfayı bozmuyor', async ({ browser }) => {
  for (const [value, stars] of [[50, '★★★★★'], [-3, '☆☆☆☆☆'], [3.5, '★★★★☆']]) {
    const { page, close } = await open(browser, `profil.html?id=${OTHER}`, { 'GET profiles_public': () => them(), 'GET swap_user_ratings': () => [{ avg_rating: value, review_count: 1 }] });
    await expect(page.locator('.hero-name')).toHaveText('Mehmet Öztürk');
    await expect(page.locator('body')).toContainText(stars);
    await close();
  }
});

test('başka üye: takip ve engel; reddedilince düğme değişmiyor ve sebep yazıyor', async ({ browser }) => {
  let follow = refuse(403, '42501', 'limit'), block = FAIL;
  const { page, to, log, close } = await open(browser, `profil.html?id=${OTHER}`, {
    'GET profiles_public': () => them(), 'GET follows': () => [], 'GET blocked_users': () => [],
    'POST follows': () => follow, 'POST blocked_users': () => block,
    'DELETE follows': () => [{ following_id: OTHER }], 'DELETE blocked_users': () => [{ blocked_id: OTHER }],
  });
  const following = page.locator('#follow-btn'), blocking = page.locator('#block-btn');
  await following.click();
  await expect.poll(() => log.dialogs[0]).toContain('Bir günde en fazla 20 kişiyi');
  await expect(following).toHaveText('Takip Et');
  follow = refuse(409, '23505', 'duplicate key'); // followed already, from another device
  await following.click();
  await expect(following).toHaveText('Takip Ediliyor ✓');
  await following.click();
  await expect(following).toHaveText('Takip Et');
  expect(Object.fromEntries(to('DELETE follows')[0].query)).toMatchObject({ follower_id: `eq.${ME}`, following_id: `eq.${OTHER}` });

  await blocking.click();
  await expect.poll(() => log.dialogs.slice(1)).toEqual(['Bu kullanıcıyı engellemek istediğinize emin misiniz? Artık size mesaj gönderemeyecek.', 'Üye engellenemedi. Biraz sonra tekrar dene.']);
  await expect(blocking).toHaveText('🚫 Kullanıcıyı Engelle');
  block = [{ blocked_id: OTHER }];
  await blocking.click();
  await expect(blocking).toHaveText('✓ Engeli Kaldır');
  expect(to('POST blocked_users')[1].body).toEqual({ blocker_id: ME, blocked_id: OTHER });
  await blocking.click();
  await expect(blocking).toHaveText('🚫 Kullanıcıyı Engelle');
  await close();
});

test('başka üye: art arda iki şikayet gönderilebiliyor', async ({ browser }) => {
  const { page, to, close } = await open(browser, `profil.html?id=${OTHER}`, { 'GET profiles_public': () => them() });
  for (const n of [1, 2]) {
    await page.click('#report-btn');
    await page.locator('dialog select').selectOption({ index: 1 });
    await page.locator('dialog button', { hasText: 'Gönder' }).click();
    await expect.poll(() => to('POST rpc/bb_report').length).toBe(n);
    await page.locator('dialog button', { hasText: /Kapat|Tamam/ }).click();
    await expect(page.locator('dialog')).toHaveCount(0);
  }
  expect(to('POST rpc/bb_report')[1].body).toMatchObject({ p_type: 'user', p_id: OTHER });
  await close();
});

test('başka üye: artık olmayan üye ve yüklenemeyen sayfa ayrı ayrı söyleniyor', async ({ browser }) => {
  let rows = FAIL;
  const { page, close } = await open(browser, `profil.html?id=${OTHER}`, { 'GET profiles_public': () => rows });
  await expect(page.locator('#page-content')).toContainText('Yüklenemedi');
  rows = [];
  await page.click('#page-content button');
  await expect(page.locator('#page-content')).toContainText('Eski üye');
  await expect(page.locator('#page-content')).not.toContainText('Mesaj Gönder');
  await close();
});

test('kendi açık profili: takip ve şikayet yerine düzenleme', async ({ browser }) => {
  const { page, close } = await open(browser, `profil.html?id=${ME}`, { 'GET profiles': () => own() });
  await expect(page.locator('.hero-name')).toHaveText('Elif Demir');
  await expect(page.locator('#edit-btn')).toBeVisible();
  await expect(page.locator('#follow-btn, #block-btn, #report-btn')).toHaveCount(0);
  await close();
});

test('uzun bir bağlantı ya da ad telefonda sayfayı yana taşırmıyor', async ({ browser }) => {
  const long = { first_name: 'A'.repeat(60), bio: `https://www.instagram.com/${'bizdenbize'.repeat(9)}` };
  for (const [path, answers] of [[`profil.html?id=${OTHER}`, { 'GET profiles_public': () => them(long) }], ['profile.html', { 'GET profiles': () => own(long) }]]) {
    const { page, close } = await open(browser, path, answers, { width: 375 });
    await expect(page.getByText(long.first_name).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(375);
    await close();
  }
});
