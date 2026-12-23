// Tests for second-hand (classifieds, listing-detail) and housing (emlak, emlak-detail) with their shared file ilan-ortak.js.
import { test, expect } from '@playwright/test';
import { safari, visit } from './lib/visit.mjs';
import { ME, OTHER } from './lib/fake-supabase.mjs';
import { photo } from './lib/answers/ilanlar.mjs';

const uid = (n) => `77777777-7777-4777-8777-${String(n).padStart(12, '0')}`;
const when = (days) => new Date(Date.now() + days * 864e5).toISOString();
const FAIL = { status: 500, json: { message: 'fake failure' } };
const refused = (code, message = '') => ({ status: 403, json: { code, message } });
const PNG = (name) => ({ name, mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
const PAGES = [
  { list: 'classifieds.html', detail: 'listing-detail.html', table: 'classified_listings', done: 'satildi', type: 'listing' },
  { list: 'emlak.html', detail: 'emlak-detail.html', table: 'emlak_listings', done: 'dolu', type: 'emlak' },
];

// Opens a page. "answers" come before those of the fake backend: { 'GET emlak_listings': (query, body) => rows, { status, json } or undefined }.
// Photos are 'POST photo' and 'DELETE photo'. "asked": every question to the database, "sent": everything else, both from the first moment on.
async function open(browser, path, answers = {}, options = {}) {
  const asked = [], sent = [];
  const early = {
    newContext: async (o) => {
      const context = await browser.newContext(o), make = context.newPage.bind(context);
      context.newPage = async () => {
        const page = await make();
        await page.route(/\.supabase\.co\/(rest|storage|functions)\/v1\//, async (route) => {
          const req = route.request(), url = new URL(req.url()), method = req.method();
          if (method === 'OPTIONS') return route.fallback();
          const [, part, rest] = /\/(rest|storage|functions)\/v1\/(.+)/.exec(url.pathname);
          const upload = part === 'storage', name = `${method} ${upload ? 'photo' : rest}`;
          const body = upload ? req.postDataBuffer() : JSON.parse(req.postData() || 'null');
          (method === 'GET' ? asked : sent).push({ name, query: url.searchParams, body, file: rest, type: req.headers()['content-type'] });
          if (name === 'GET photo') return route.fulfill({ contentType: 'image/png', body: PNG('').buffer });
          const own = answers[name] && await answers[name](url.searchParams, body);
          if (own === undefined) return route.fallback();
          return route.fulfill({ status: own?.status || 200, headers: { 'access-control-allow-origin': '*' }, json: own?.status ? own.json : own }).catch(() => {}); // the page may be closed by now
        });
        return page;
      };
      return context;
    },
  };
  return { ...await visit(early, { path, ...options }), asked, sent };
}
const item = (n, more) => ({
  id: uid(n), created_by: OTHER, title: `İlan ${n}`, category: 'mobilya', condition: 'iyi', delivery: 'elden', tip: 'kiralik', rooms: '2+1', size_sqm: 65, floor: '2', furnished: true, available_from: '2027-03-01',
  nebenkosten: 80, kaution: 1000, price: 100, description: 'Açıklama', city: 'Berlin', location: 'Mitte', photos: [], status: 'aktif', expires_at: when(30), created_at: when(-n), ...more,
});
// Answers like the database: all rows, those of one member, or the one with this id; only the columns that were asked for
const rowsOf = (rows) => (query) => rows.filter((r) => ['id', 'created_by'].every((c) => !query.has(c) || query.get(c) === `eq.${r[c]}`))
  .map((r) => (query.get('select') === '*' ? r : Object.fromEntries(query.get('select').split(',').map((c) => [c, r[c]]))));
const cards = (page) => page.locator('.listing');
const titles = (page) => page.locator('.listing-title').allTextContents();
const files = (sent, name) => sent.filter((s) => s.name === name).map((s) => s.file.split('/').pop());
const saved = (sent, table, method = 'POST') => sent.filter((s) => s.name === `${method} ${table}`).map((s) => s.body);
async function fill(page, values) {
  await page.getByRole('button', { name: /İlan(ı)? Ver$/ }).click();
  await expect(page.locator('#post-modal')).toBeVisible();
  for (const [id, text] of Object.entries(values)) await page.locator(`#cl-${id}`).fill(text);
}

test('yalnız sitenin kendi deposundaki fotoğraflar görünüyor, küçük resme basınca büyüğü değişiyor', async ({ browser }) => {
  const rows = [item(1, { photos: ['https://example.com/a.png', photo('a'), "x');alert(1)//", photo('b')] }), item(2, { photos: ['https://example.com/b.png'] })];
  for (const { list, detail, table } of PAGES) {
    const first = await open(browser, list, { [`GET ${table}`]: rowsOf(rows) });
    await expect(cards(first.page)).toHaveCount(2);
    expect(await first.page.locator('.listing img').evaluateAll((all) => all.map((i) => [i.src, i.loading]))).toEqual([[photo('a'), 'lazy']]);
    await first.close();

    const { page, log, close } = await open(browser, `${detail}?id=${uid(1)}`, { [`GET ${table}`]: rowsOf(rows) });
    const small = page.getByRole('button', { name: /^Fotoğraf \d/ }), large = page.locator('.photo-main img');
    await expect(small).toHaveCount(2);
    await expect(large).toHaveAttribute('src', photo('a'));
    await small.nth(1).press('Enter');
    await expect(large).toHaveAttribute('src', photo('b'));
    await expect(small.nth(1)).toHaveAttribute('aria-pressed', 'true');
    expect(log.problems).toEqual([]);
    await close();
  }
});

test('yalnız yayındaki ilanlar isteniyor: kaldırılan ve süresi biten yok, gereken sütunlar var', async ({ browser }) => {
  for (const { list, detail, table } of PAGES) {
    for (const path of [list, `${detail}?id=${uid(1)}`]) {
      const { asked, close } = await open(browser, path, { [`GET ${table}`]: rowsOf([item(1)]) });
      const query = asked.find((a) => a.name === `GET ${table}` && !a.query.has('created_by')).query;
      expect(query.get('active'), path).toBe('is.true');
      const [, end] = /^\(expires_at\.is\.null,expires_at\.gt\.(.+)\)$/.exec(query.get('or'));
      expect(Math.abs(new Date(end) - Date.now())).toBeLessThan(60000);
      expect(query.get('select')).not.toContain('*');
      if (path === list) expect(query.get('limit')).toBe('500');
      await close();
    }
  }
});

test('İlanlarım: durum yazıyor, süresi biten yenileniyor, düzenleme bütün ilanı açıyor', async ({ browser }) => {
  for (const { list, table, done } of PAGES) {
    const rows = [item(1, { created_by: ME }), item(2, { created_by: ME, expires_at: when(-1) }), item(3, { created_by: ME, status: done, expires_at: when(2) }), item(4)];
    const { page, sent, log, close } = await open(browser, list, { [`GET ${table}`]: rowsOf(rows), 'POST rpc/bb_renew_listing': () => null });
    const own = page.locator('#own-listings .own-row');
    await expect(own).toHaveCount(3);
    await expect(own.nth(0)).toContainText('Yayında');
    await expect(own.nth(1)).toContainText('Süresi doldu');
    await expect(own.nth(2)).toContainText(table === 'emlak_listings' ? 'Kiralandı' : 'Satıldı');
    await expect(own.nth(2).getByRole('button', { name: 'Yenile' })).toHaveCount(0);
    await own.nth(1).getByRole('button', { name: 'Yenile' }).click();
    await expect.poll(() => saved(sent, 'rpc/bb_renew_listing')).toEqual([{ p_table: table, p_id: uid(2) }]);
    await own.nth(1).getByRole('button', { name: 'Düzenle' }).click();
    await expect(page.locator('#cl-title')).toHaveValue('İlan 2');
    await expect(page.locator('#cl-desc')).toHaveValue('Açıklama');
    expect(log.problems).toEqual([]);
    await close();
  }
});

test('ilan silinince fotoğraf dosyaları da gidiyor; silinemezse dosyalar duruyor ve üye bunu okuyor', async ({ browser }) => {
  for (const { list, table } of PAGES) {
    let works = false;
    const rows = [item(1, { created_by: ME, photos: [photo('a', ME), photo('b', ME)] }), item(2)];
    const { page, sent, log, close } = await open(browser, list, { [`GET ${table}`]: rowsOf(rows), [`DELETE ${table}`]: () => (works ? rows.splice(0, 1) : []) });
    const remove = cards(page).first().getByRole('button', { name: 'Sil' });
    await remove.click();
    await expect.poll(() => log.dialogs).toEqual(['Bu ilan silinsin mi? Geri alınamaz.', 'Silinemedi. Sayfayı yenileyip tekrar dene.']);
    await expect(remove).toBeEnabled();
    expect(files(sent, 'DELETE photo')).toEqual([]);
    works = true;
    await remove.click();
    await expect(cards(page)).toHaveCount(1);
    await expect(page.locator('#own-listings')).toBeHidden();
    await expect.poll(() => files(sent, 'DELETE photo').sort()).toEqual(['a.jpg', 'b.jpg']);
    await close();
  }
});

test('satılan ve kiralanan ilan kendi sayfasında da öyle görünüyor; mesaj düğmesi ilanı ve başlığını taşıyor', async ({ browser }) => {
  const cases = [
    [PAGES[0], { status: 'satildi' }, 'SATILDI'], [PAGES[1], { status: 'dolu' }, 'KİRALANDI'], [PAGES[1], { status: 'dolu', tip: 'satilik' }, 'SATILDI'],
    [PAGES[0], { title: '100% "yeni" & temiz' }, ''], [PAGES[1], { title: '100% "yeni" & temiz' }, ''],
  ];
  for (const [{ detail, table }, more, word] of cases) {
    const { page, close } = await open(browser, `${detail}?id=${uid(1)}`, { [`GET ${table}`]: rowsOf([item(1, more)]) });
    const link = page.getByRole('link', { name: 'Mesaj Gönder' });
    if (word) {
      await expect(page.getByText(word, { exact: true })).toBeVisible();
      await expect(link).toHaveCount(0);
    } else {
      const to = new URL(await link.evaluate((a) => a.href));
      expect([to.pathname, to.searchParams.get('with'), to.searchParams.get('listing'), to.searchParams.get('ref').trim()]).toEqual(['/messages.html', OTHER, uid(1), `"${more.title}" ilanı hakkında:`]);
    }
    await close();
  }
});

test('emlak: tip, konum ve fiyat birlikte süzüyor, işlemden sonra seçim duruyor', async ({ browser }) => {
  const rows = [
    item(1, { city: 'Frankfurt am Main', price: 850, created_by: ME }), item(2, { city: 'frankfurt', price: 1900 }), item(3, { city: 'Frankfurt', price: 900, tip: 'sublet' }),
    item(4, { city: 'Münih', price: 700 }), item(5, { city: 'München ', price: null }), item(6, { city: 'Köln', price: 350000, tip: 'satilik' }),
  ];
  const { page, sent, log, close } = await open(browser, 'emlak.html', { 'GET emlak_listings': rowsOf(rows), 'PATCH emlak_listings': () => [{ id: uid(1) }] });
  const city = page.getByLabel('Konum', { exact: true }), price = page.getByLabel('Fiyat', { exact: true });
  await expect(cards(page)).toHaveCount(6);
  expect(await city.locator('option').allTextContents()).toEqual(['📍 Tüm Konumlar', '📍 Frankfurt', '📍 Köln', '📍 München']);
  await city.selectOption({ label: '📍 München' });
  expect(await titles(page)).toEqual(['İlan 4', 'İlan 5']);
  await price.selectOption('500-1000');
  expect(await titles(page)).toEqual(['İlan 4']); // without a price: in no range
  await city.selectOption({ label: '📍 Frankfurt' });
  expect(await titles(page)).toEqual(['İlan 1', 'İlan 3']);
  await page.getByRole('button', { name: 'Kiralık', exact: false }).first().click();
  expect(await titles(page)).toEqual(['İlan 1']);
  await cards(page).getByRole('button', { name: 'Kiralandı' }).click();
  await expect.poll(() => saved(sent, 'emlak_listings', 'PATCH')).toEqual([{ status: 'dolu' }]);
  await page.waitForTimeout(400);
  expect(await titles(page)).toEqual(['İlan 1']);
  await expect(page.locator('.filter-cat.active')).toHaveText('🔑 Kiralık');
  await expect(page.locator('#cl-count')).toHaveText('1 emlak ilanı');
  expect(log.problems).toEqual([]);
  await close();
});

test('fiyat: 350.000 üç yüz elli bin olarak kaydediliyor; rakam olmayan ya da eksi değer alınmıyor', async ({ browser }) => {
  for (const { list, table } of PAGES) {
    const { page, sent, log, close } = await open(browser, list, { [`GET ${table}`]: rowsOf([]) });
    await fill(page, { title: 'Deneme', price: 'bin', ...(table === 'emlak_listings' && { city: 'Köln', nebenkosten: '1.200,50', size: '65,5' }) });
    if (table === 'emlak_listings') await page.locator('#cl-tip').selectOption('satilik');
    const send = page.locator('#cl-submit-btn'), note = page.locator('#cl-form-err'), view = page.locator('#cl-price-view');
    for (const wrong of ['bin', '-5']) {
      await page.locator('#cl-price').fill(wrong);
      await send.click();
      await expect(note).toHaveText(/^“Fiyat.*”: yalnız rakam yaz, örneğin 1\.200$/);
    }
    await page.locator('#cl-price').fill('350.000');
    await expect(view).toHaveText('İlanda görünecek: €350.000');
    expect(saved(sent, table)).toEqual([]);
    await send.click();
    await expect.poll(() => log.dialogs).toEqual(['İlanın yayınlandı! ✓']);
    expect(saved(sent, table)).toMatchObject([{ price: 350000, created_by: ME, active: true, ...(table === 'emlak_listings' && { nebenkosten: 1200.5, size_sqm: 65.5, kaution: null }) }]);
    await close();
  }
});

test('fotoğraflar JPEG olarak gidiyor; biri yüklenemezse ilan kaydedilmiyor, yazılanlar ve fotoğraflar duruyor', async ({ browser }) => {
  for (const { list, table } of PAGES) {
    let tries = 0;
    const { page, sent, log, close } = await open(browser, list, { [`GET ${table}`]: rowsOf([]), 'POST photo': () => (++tries === 2 ? FAIL : undefined) });
    await fill(page, { title: 'Deneme', ...(table === 'emlak_listings' && { city: 'Köln' }) });
    await page.locator('#cl-photos').setInputFiles([1, 2, 3, 4, 5, 6].map((n) => PNG(`${n}.png`)));
    await expect(page.locator('.photo-item')).toHaveCount(5);
    await expect(page.getByText('En fazla 5 fotoğraf ekleyebilirsin.')).toBeVisible();
    for (let n = 0; n < 3; n++) await page.getByRole('button', { name: 'Fotoğrafı çıkar' }).first().click();
    await page.locator('#cl-submit-btn').click();
    await expect(page.locator('#cl-form-err')).toHaveText('Dosya yüklenemedi. İnternetini kontrol edip tekrar dene.');
    expect(saved(sent, table)).toEqual([]);
    await expect.poll(() => files(sent, 'DELETE photo')).toEqual(files(sent, 'POST photo').slice(0, 1)); // the one that had arrived
    await expect(page.locator('#cl-title')).toHaveValue('Deneme');
    await expect(page.locator('.photo-item')).toHaveCount(2);

    await page.locator('#cl-submit-btn').click();
    await expect.poll(() => log.dialogs).toEqual(['İlanın yayınlandı! ✓']);
    const uploads = sent.filter((s) => s.name === 'POST photo');
    expect(uploads.every((u) => u.type === 'image/jpeg' && (safari(browser) || (u.body[0] === 0xff && u.body[1] === 0xd8)))).toBe(true);
    expect(saved(sent, table)[0].photos.map((p) => p.split('/').slice(-2))).toEqual(files(sent, 'POST photo').slice(2).map((f) => [ME, f]));
    await close();
  }
});

test('reddedilen ilan: beş ilanı olan sınırı, olmayan üyelik onayını okuyor; veritabanının cümlesi olduğu gibi çıkıyor', async ({ browser }) => {
  for (const { list, table } of PAGES) {
    for (const [own, answer, text] of [
      [5, refused('42501', 'new row violates row-level security policy'), /^İlan sınırına ulaştın\./], [1, refused('42501', 'new row violates row-level security policy'), /^İlan kaydedilemedi\. Üyeliğin henüz onaylanmamış olabilir\./],
      [0, refused('P0001', 'Bu fotoğraf eklenemedi. Lütfen yeniden seç.'), 'Bu fotoğraf eklenemedi. Lütfen yeniden seç.'], [0, FAIL, 'Kaydedilemedi. Yazdığını kopyala, sayfayı yenile ve tekrar dene. Sorun sürerse support@bizdenbize.com adresine yaz.'],
    ]) {
      const rows = Array.from({ length: own }, (_, n) => item(n, { created_by: ME }));
      const { page, log, close } = await open(browser, list, { [`GET ${table}`]: rowsOf(rows), [`GET ${PAGES.find((p) => p.table !== table).table}`]: () => [], [`POST ${table}`]: () => answer });
      await fill(page, { title: 'Deneme', ...(table === 'emlak_listings' && { city: 'Köln' }) });
      await page.locator('#cl-submit-btn').click();
      await expect(page.locator('#cl-form-err')).toHaveText(text);
      await expect(page.locator('#cl-submit-btn')).toBeEnabled();
      await expect(page.locator('#cl-title')).toHaveValue('Deneme');
      expect(log.dialogs).toEqual([]);
      await close();
    }
  }
});

test('düzenleme: bütün alanlar geliyor, "güncellendi" yazıyor, çıkarılan fotoğrafın dosyası siliniyor, taslak değişmiyor', async ({ browser }) => {
  for (const { list, table } of PAGES) {
    const row = item(1, { created_by: ME, price: 1200.5, photos: [photo('a', ME), photo('b', ME)] });
    const { page, sent, log, close } = await open(browser, list, { [`GET ${table}`]: rowsOf([row]), [`PATCH ${table}`]: () => [{ id: row.id }] });
    await cards(page).getByRole('button', { name: 'Düzenle' }).click();
    await expect(page.locator('#cl-price')).toHaveValue('1.200,50');
    await page.getByRole('button', { name: 'Fotoğrafı çıkar' }).first().click();
    await page.locator('#cl-title').fill('Yeni başlık');
    await page.waitForTimeout(700);
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => /draft/.test(k) && k !== 'bb_draft_owner'))).toEqual([]);
    await page.locator('#cl-submit-btn').click();
    await expect.poll(() => log.dialogs).toEqual(['İlanın güncellendi! ✓']);
    const [body] = saved(sent, table, 'PATCH');
    expect(row).toMatchObject({ ...body, title: row.title, photos: row.photos }); // nothing else has changed
    expect([body.title, body.photos]).toEqual(['Yeni başlık', [photo('b', ME)]]);
    expect(sent.find((s) => s.name === `PATCH ${table}`).query.get('id')).toBe(`eq.${row.id}`);
    await expect.poll(() => files(sent, 'DELETE photo')).toEqual(['a.jpg']);
    await close();
  }
});

test('taslak: yarım kalan ilan geri geliyor, yayınlanınca siliniyor; ikinci basış ikinci ilan açmıyor', async ({ browser }) => {
  for (const { list, table } of PAGES) {
    const { page, sent, log, close } = await open(browser, list, { [`GET ${table}`]: rowsOf([]), [`POST ${table}`]: () => new Promise((r) => setTimeout(() => r({ status: 201, json: null }), 500)) });
    await fill(page, { title: 'Yarım ilan', price: '850', desc: 'Uzun bir açıklama', ...(table === 'emlak_listings' && { city: 'Köln' }) });
    await page.waitForTimeout(700);
    await page.keyboard.press('Escape');
    await expect(page.locator('#post-modal')).toBeHidden();
    await fill(page, {});
    await expect(page.locator('#cl-title')).toHaveValue('Yarım ilan');
    await expect(page.locator('#cl-desc')).toHaveValue('Uzun bir açıklama');
    await expect(page.locator('#cl-price-view')).toContainText('€850');
    await page.evaluate(() => { submitAd(); submitAd(); });
    await expect(page.locator('#cl-submit-btn')).toBeDisabled();
    await expect.poll(() => log.dialogs).toEqual(['İlanın yayınlandı! ✓']);
    expect(saved(sent, table)).toHaveLength(1);
    await fill(page, {});
    await expect(page.locator('#cl-title')).toHaveValue('');
    await close();
  }
});

test('sayfa bir saatten uzun açık kalınca ilan yine kaydediliyor', async ({ browser }) => {
  for (const { list, table } of PAGES) {
    const { page, log, close } = await open(browser, list, {}, { expired: true });
    await fill(page, { title: 'Deneme', ...(table === 'emlak_listings' && { city: 'Köln' }) });
    await page.locator('#cl-photos').setInputFiles([PNG('a.png')]);
    await page.locator('#cl-submit-btn').click();
    await expect.poll(() => log.dialogs).toEqual(['İlanın yayınlandı! ✓']);
    expect(log.refused).toEqual([]);
    await close();
  }
});

test('ilan bildirilebiliyor; kendi ilanında ne mesaj ne bildirme düğmesi var', async ({ browser }) => {
  for (const { detail, table, type } of PAGES) {
    const { page, sent, close } = await open(browser, `${detail}?id=${uid(1)}`, { [`GET ${table}`]: rowsOf([item(1)]), 'POST rpc/bb_report': () => null });
    await page.getByRole('button', { name: 'Bu ilanı bildir' }).click();
    await page.getByRole('dialog').getByLabel('Sebep').selectOption('scam');
    await page.getByRole('dialog').getByRole('button', { name: 'Gönder' }).click();
    await expect(page.getByText('Teşekkürler, bildirimin ulaştı.')).toBeVisible();
    expect(saved(sent, 'rpc/bb_report')).toMatchObject([{ p_type: type, p_id: uid(1), p_reason: 'scam' }]);
    await close();

    const own = await open(browser, `${detail}?id=${uid(1)}`, { [`GET ${table}`]: rowsOf([item(1, { created_by: ME })]) });
    await expect(own.page.getByText('Bu senin kendi ilanın.')).toBeVisible();
    await expect(own.page.getByRole('button', { name: 'Bu ilanı bildir' })).toHaveCount(0);
    await expect(own.page.getByRole('link', { name: 'Mesaj Gönder' })).toHaveCount(0);
    await own.close();
  }
});

test('yüklenemeyen liste ve ilan bunu söylüyor, "Tekrar dene" çalışıyor; olmayan ilan için sunucu hatası denmiyor', async ({ browser }) => {
  for (const { list, detail, table } of PAGES) {
    for (const path of [list, `${detail}?id=${uid(1)}`]) {
      let broken = true;
      const { page, close } = await open(browser, path, { [`GET ${table}`]: (q) => (broken ? FAIL : rowsOf([item(1)])(q)) });
      const box = page.locator('#listings-grid, #listing-root');
      await expect(box).toContainText('Yüklenemedi. İnternetini kontrol et.');
      broken = false;
      await box.getByRole('button', { name: 'Tekrar dene' }).click();
      await expect(box).toContainText('İlan 1');
      await close();
    }
    for (const id of [uid(9), 'yok', '']) {
      const { page, asked, close } = await open(browser, `${detail}?id=${id}`, { [`GET ${table}`]: rowsOf([item(1)]) });
      await expect(page.locator('#listing-root')).toContainText('İlan bulunamadı ya da kaldırılmış.');
      expect(asked.filter((a) => a.name === `GET ${table}`)).toHaveLength(id === uid(9) ? 1 : 0);
      await close();
    }
  }
});

test('fiyat listede ve ilan sayfasında aynı yazıyor', async ({ browser }) => {
  test.slow(); // opens 14 pages
  for (const [{ list, detail, table }, more, text] of [
    [PAGES[0], { price: 1200.5 }, '€1.200,50'], [PAGES[0], { price: null }, 'Pazarlık'], [PAGES[0], { price: 0 }, '€0'],
    [PAGES[1], { price: 850 }, '€850/ay'], [PAGES[1], { price: null }, 'Kira belirtilmemiş'], [PAGES[1], { price: 350000, tip: 'satilik' }, '€350.000'], [PAGES[1], { price: null, tip: 'satilik' }, 'Pazarlık'],
  ]) {
    for (const [path, place] of [[list, '.listing-price'], [`${detail}?id=${uid(1)}`, '.li-price']]) {
      const { page, close } = await open(browser, path, { [`GET ${table}`]: rowsOf([item(1, more)]) });
      await expect(page.locator(place), path).toHaveText(text);
      await close();
    }
  }
});

test('fiyat tahmini: ne gönderildiği yazıyor, fotoğraf küçük gidiyor, ortalama değer alana geçiyor, sunucunun cümlesi çıkıyor', async ({ browser }) => {
  let answer = { min: 800, max: 1205, gerekce: 'Benzer evler <b>bu</b> aralıkta.' };
  const { page, sent, log, close } = await open(browser, 'emlak.html', { 'GET emlak_listings': rowsOf([]), 'POST estimate-price': () => answer });
  await fill(page, { title: 'Daire', city: 'Köln', rooms: '2+1', size: '65' });
  await expect(page.getByText('şehir ve en fazla 3 fotoğraf bir yapay zekâ hizmetine (Google Gemini) gönderilir.')).toBeVisible();
  await page.locator('#cl-photos').setInputFiles([1, 2, 3, 4].map((n) => PNG(`${n}.png`)));
  const ask = page.getByRole('button', { name: 'Fiyat Tahmini Al' }), result = page.locator('#cl-price-help-result');
  await ask.click();
  await expect(result).toContainText('Tahmini fiyat aralığı: €800/ay – €1.205/ay');
  await expect(result).toContainText('Benzer evler <b>bu</b> aralıkta.');
  const [body] = saved(sent, 'estimate-price');
  expect(body).toMatchObject({ title: 'Daire', category: 'Kiralık', city: 'Köln', photoUrls: [], domain: 'real_estate', description: 'Oda: 2+1, Büyüklük: 65 m², Eşyalı: Hayır' });
  expect(body.photoBase64.map((p) => p.mime)).toEqual(['image/jpeg', 'image/jpeg', 'image/jpeg']);
  await result.getByRole('button', { name: 'Ortalama değeri kullan: €1.003/ay' }).click();
  await expect(page.locator('#cl-price')).toHaveValue('1.003');
  await expect(page.locator('#cl-price-view')).toHaveText('İlanda görünecek: €1.003/ay');
  answer = { status: 429, json: { error: 'Saatte en fazla 10 fiyat tahmini alabilirsin. Biraz sonra tekrar dene.' } };
  await ask.click();
  await expect(result).toHaveText('Saatte en fazla 10 fiyat tahmini alabilirsin. Biraz sonra tekrar dene.');
  answer = { ok: true };
  await ask.click();
  await expect(result).toHaveText('Tahmin alınamadı. Lütfen tekrar dene.');
  expect(log.dialogs).toEqual([]);
  await close();
});

test('paylaşma: kopyalanınca onay çıkıyor, kopyalanamazsa metin gösteriliyor', async ({ browser }) => {
  for (const { detail, table } of PAGES) {
    const { page, log, close } = await open(browser, `${detail}?id=${uid(1)}`, { [`GET ${table}`]: rowsOf([item(1, { price: 850 })]) });
    const copy = async (works) => {
      await page.evaluate((ok) => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { if (!ok) throw new Error('x'); window.copied = t; } } }); }, works);
      await page.getByRole('button', { name: 'E-posta' }).click();
      await page.getByRole('dialog', { name: 'İlanı Paylaş' }).getByRole('button', { name: 'Kopyala' }).click();
    };
    await copy(true);
    await expect(page.getByRole('status')).toHaveText('📋 İlan metni ve bağlantısı kopyalandı!');
    expect(await page.evaluate(() => window.copied)).toContain(`"İlan 1" · €850${table === 'emlak_listings' ? '/ay' : ''}\n\nhttps://bizdenbize.com/${detail}?id=${uid(1)}`);
    await copy(false);
    await expect.poll(() => log.dialogs).toEqual(['Kopyalanamadı. Metni buradan kopyala:']);
    expect(log.problems).toEqual([]);
    await close();
  }
});

test('üst menüde üyenin baş harfleri var, çıkış ortak fonksiyonla', async ({ browser }) => {
  for (const { list, detail } of PAGES) {
    for (const path of [list, `${detail}?id=${uid(1)}`]) {
      const { page, log, close } = await open(browser, path, { 'GET profiles': () => [{ first_name: 'ilknur', last_name: 'Şen', avatar_url: null }] });
      await expect(page.locator('#nav-avatar'), path).toHaveText('İŞ');
      await page.locator('#nav-avatar').click();
      await page.getByRole('button', { name: 'Çıkış Yap' }).click();
      await expect.poll(() => log.left).toEqual(['/login.html']);
      await close();
    }
  }
});

test('Almanca modda aynı değerler kaydediliyor ve süzgeç aynı ilanları buluyor', async ({ browser }) => {
  for (const { list, detail, table } of PAGES) {
    const { page, sent, log, close } = await open(browser, list, { [`GET ${table}`]: rowsOf([item(1), item(2, { tip: 'satilik', category: 'arac' })]) }, { lang: 'de' });
    expect(await page.locator('select option:not([value])').count()).toBe(0);
    await page.locator('.filter-cat').nth(table === 'emlak_listings' ? 2 : 1).click();
    expect(await titles(page)).toEqual(['İlan 2']);
    await page.locator('.post-btn').click();
    await page.locator('#cl-title').fill('Test');
    if (table === 'emlak_listings') {
      await page.locator('#cl-tip').selectOption({ index: 2 });
      await page.locator('#cl-furnished').selectOption({ index: 1 });
      await page.locator('#cl-city').fill('Köln');
    } else {
      await page.locator('#cl-category').selectOption({ index: 2 });
      await page.locator('#cl-delivery').selectOption({ index: 1 });
      await page.locator('#cl-city').selectOption({ index: 1 });
    }
    await page.locator('#cl-submit-btn').click();
    await expect.poll(() => log.dialogs).toHaveLength(1);
    expect(saved(sent, table)).toMatchObject([table === 'emlak_listings' ? { tip: 'sublet', furnished: true, city: 'Köln' } : { category: 'mobilya', delivery: 'elden', city: 'Tüm Almanya' }]);
    await close();
    const one = await open(browser, `${detail}?id=${uid(1)}`, { [`GET ${table}`]: rowsOf([item(1, { title: 'Araç', description: 'Mobilya' })]) }, { lang: 'de' });
    await expect(one.page.locator('.li-title')).toHaveText('Araç'); // the words of a member stay as they are
    await one.close();
  }
});

test('"Tüm Almanya" Almanca modda çevriliyor, üyenin yazdığı semt olduğu gibi kalıyor', async ({ browser }) => {
  for (const [path, place] of [['classifieds.html', '.listing-meta'], [`listing-detail.html?id=${uid(1)}`, '.li-title + div']]) {
    const { page, close } = await open(browser, path, { 'GET classified_listings': rowsOf([item(1, { city: 'Tüm Almanya', location: 'Market' })]) }, { lang: 'de' });
    await expect(page.locator(place), path).toContainText('📍 Market, Ganz Deutschland');
    await close();
  }
});
