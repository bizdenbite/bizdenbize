// Tests for the businesses (business, business-detail) and the health page (saglik).
import { test, expect } from '@playwright/test';
import { visit } from './lib/visit.mjs';
import { ME, OTHER } from './lib/fake-supabase.mjs';
import { STORAGE } from './lib/answers/mahallem.mjs';

const uid = (n) => `99999999-9999-4999-8999-${String(n).padStart(12, '0')}`;
const when = (days) => new Date(Date.now() + days * 864e5).toISOString();
const FAIL = { status: 500, json: { message: 'fake failure' } };
const PNG = { name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') };
const DETAIL = `business-detail.html?id=${uid(1)}`;

const business = (n, more) => ({
  id: uid(n), owner_id: null, status: 'approved', name: `İşletme ${n}`, category: 'restoran', description: 'Açıklama', address: 'Hauptstr. 1', city: 'Köln', phone: '0221 123456', email: 'a@example.com',
  website: 'www.example.com', hours: 'Pzt–Cmt 09:00–19:00', image_url: null, logo_url: null, is_verified: false, is_featured: false, languages: null, source: null, source_name: null, source_url: null,
  claim_status: null, created_at: when(-n), ...more,
});
const doctor = (n, more) => ({
  id: uid(n), name: `Dr. ${n}`, city: 'Berlin', specialty: 'Allgemeinmedizin', insurance: 'GKV (Yasal Sigorta)', phone: '030 123456', description: null, languages: null, verified: false, active: true, ...more,
});
const review = (n, author, more) => ({ id: uid(n), business_id: uid(1), author_id: author, rating: 4, content: `Yorum ${n}`, created_at: when(-n), ...more });

// Answers like the database: the rows that fit the question, only with the columns that were asked for
const fits = (row, column, rule) => {
  const [, how, value] = /^(\w+)\.(.*)$/.exec(rule), v = String(row[column] ?? null);
  return { eq: () => v === value, is: () => v === value, in: () => value.slice(1, -1).split(',').includes(v) }[how]();
};
const table = (rows) => (query) => rows.filter((row) => [...query].every(([column, rule]) => /^(select|order|limit)$/.test(column)
  || (column === 'or' ? rule.slice(1, -1).split(',').some((r) => fits(row, r.split('.')[0], r.slice(r.indexOf('.') + 1))) : fits(row, column, rule))))
  .map((row) => Object.fromEntries(query.get('select').split(',').map((c) => [c, row[c]])));
const PEOPLE = {
  'GET profiles': table([{ id: ME, first_name: 'Test', last_name: 'Uye', avatar_url: null, is_admin: false }]),
  'GET profiles_public': table([{ id: ME, first_name: 'Test', last_name: 'Uye', avatar_url: null }, { id: OTHER, first_name: 'Elif', last_name: 'Demir', avatar_url: null }]),
  'GET business_rating_summary': table([]), 'GET business_reviews': table([]),
};

// Opens a page. "answers" come before those of the fake backend: { 'GET businesses': (query, body) => rows, { status, json } or undefined }.
// Photos are 'POST photo' and 'DELETE photo'. "asked": every question to the database, "sent": everything else, both from the first moment on.
async function open(browser, path, answers = {}, options = {}) {
  const asked = [], sent = [], all = { ...PEOPLE, ...answers };
  const early = {
    newContext: async (o) => {
      const context = await browser.newContext(o), make = context.newPage.bind(context);
      context.newPage = async () => {
        const page = await make();
        await page.route(/\.supabase\.co\/(rest|storage)\/v1\//, async (route) => {
          const req = route.request(), url = new URL(req.url()), method = req.method();
          if (method === 'OPTIONS') return route.fallback();
          const [, part, rest] = /\/(rest|storage)\/v1\/(.+)/.exec(url.pathname);
          const name = `${method} ${part === 'storage' ? 'photo' : rest}`, body = part === 'storage' ? null : JSON.parse(req.postData() || 'null');
          if (!/unread|mark_/.test(name)) (method === 'GET' ? asked : sent).push({ name, query: url.searchParams, body, file: rest });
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
const body = (sent, name) => sent.filter((s) => s.name === name).map((s) => s.body);
const files = (sent, name) => sent.filter((s) => s.name === name).map((s) => s.file.split('business-photos/').pop());
const stored = (file) => `${STORAGE}business-photos/${file}`;
const shown = (page) => page.locator('.biz-name').allTextContents();

// ── Businesses ──
test('işletme arama: her kelime ad, kategori, şehir veya açıklamada geçiyor; şehir ve kategoriyle birlikte', async ({ browser }) => {
  const rows = [business(1, { name: 'Anadolu', description: 'Döner ve ev yemekleri' }), business(2, { name: 'Yıldız', category: 'berber', city: 'Berlin' }), business(3, { name: 'Öz', category: 'hukuk', city: ' köln ' })];
  const { page, log, close } = await open(browser, 'business.html', { 'GET businesses': table(rows) });
  const search = page.getByRole('searchbox', { name: 'İşletme ara' }), city = page.getByRole('combobox', { name: 'Şehir' });
  await expect(page.locator('#result-count')).toHaveText('3 işletme');
  for (const [text, found] of [['DÖNER köln', ['Anadolu']], ['kuafor', ['Yıldız']], ['avukat', ['Öz']], ['avukat berlin', []], ['', ['Anadolu', 'Yıldız', 'Öz']]]) {
    await search.fill(text);
    expect(await shown(page), text).toEqual(found);
    await expect(page.getByText('Uygun işletme bulunamadı')).toBeVisible({ visible: !found.length });
  }
  await expect(city.locator('option')).toHaveText(['📍 Tüm şehirler', 'Berlin', 'Köln']);
  await city.selectOption('Köln');
  expect(await shown(page)).toEqual(['Anadolu', 'Öz']);
  const lawyers = page.getByRole('button', { name: 'Avukat' });
  await lawyers.click();
  await expect(lawyers).toHaveAttribute('aria-pressed', 'true');
  expect(await shown(page)).toEqual(['Öz']);
  await search.press('Enter');
  expect(log.left).toEqual([]);
  await close();

  const german = await open(browser, 'business.html', { 'GET businesses': table(rows) }, { lang: 'de' });
  await german.page.locator('#biz-search').fill('Friseur');
  expect(await shown(german.page)).toEqual(['Yıldız']);
  await german.close();
});

test('telefon, web sitesi, e-posta ve harita gerçek bağlantı; numara ya da adres olmayan bilgi yalnız yazı', async ({ browser }) => {
  const rows = [business(1), business(2, { phone: 'yazarak sorun', website: 'yok', email: 'yok', address: null, source: 'public', source_name: 'Liste', source_url: 'ftp://example.com' })];
  const links = (box) => box.locator('a').evaluateAll((all) => all.map((a) => a.getAttribute('href')));
  const list = await open(browser, 'business.html', { 'GET businesses': table(rows) });
  const map = 'https://www.google.com/maps/search/?api=1&query=Hauptstr.%201%20K%C3%B6ln';
  expect(await links(list.page.locator('.biz-card').nth(0))).toEqual([DETAIL, DETAIL, map, 'tel:+49221123456']);
  expect(await links(list.page.locator('.biz-card').nth(1))).toEqual([DETAIL, DETAIL].map((a) => a.replace(uid(1), uid(2))));
  await list.page.locator('.biz-cover').nth(1).click(); // the whole card leads there
  await expect.poll(() => list.log.left).toEqual([`/business-detail.html?id=${uid(2)}`]);
  await list.close();

  const first = await open(browser, DETAIL, { 'GET businesses': table(rows) });
  expect(await links(first.page.locator('#info-rows'))).toEqual(['tel:+49221123456', 'mailto:a@example.com', 'https://www.example.com/']);
  expect(await links(first.page.locator('#action-btns'))).toEqual(['tel:+49221123456', map, 'https://www.example.com/']);
  await expect(first.page.getByRole('link', { name: '🌐 Web Sitesi' })).toHaveAttribute('rel', /noopener.*nofollow/);
  await first.close();
  const second = await open(browser, DETAIL.replace(uid(1), uid(2)), { 'GET businesses': table(rows) });
  await expect(second.page.locator('#info-rows')).toContainText('yazarak sorun');
  await expect(second.page.locator('#info-rows a, #action-btns a, #provenance a')).toHaveCount(0);
  await second.close();
});

test('işletme listesi: onaylılar ve kendi bekleyenim, gereken sütunlar, önce 30 kart', async ({ browser }) => {
  const rows = [business(1, { owner_id: ME, status: 'pending', name: 'Benimki' }), business(2, { owner_id: OTHER, status: 'pending', name: 'Başkasınınki' }), ...Array.from({ length: 40 }, (_, i) => business(i + 3))];
  const { page, asked, close } = await open(browser, 'business.html', { 'GET businesses': table(rows) });
  const cards = page.locator('.biz-card');
  await expect(page.locator('#result-count')).toHaveText('41 işletme');
  await expect(cards.filter({ visible: true })).toHaveCount(30);
  await page.getByRole('button', { name: 'Daha fazla göster' }).click();
  await expect(cards.filter({ visible: true })).toHaveCount(41);
  await expect(cards.filter({ hasText: 'Onay bekliyor' })).toHaveText(/Benimki/);
  await expect(page.getByText('Başkasınınki')).toHaveCount(0);
  const { query } = asked.find((a) => a.name === 'GET businesses');
  expect(query.get('select')).not.toMatch(/\*|email|claimed_by/);
  expect(query.get('limit')).toBe('1000');
  await close();
});

test('yüklenemeyen liste, işletme ve yorumlar boş gibi görünmüyor; Tekrar dene yeniden yüklüyor', async ({ browser }) => {
  let ok = false;
  const businesses = (query) => (ok ? table([business(1)])(query) : FAIL), again = (page) => page.getByRole('button', { name: 'Tekrar dene' });
  const list = await open(browser, 'business.html', { 'GET businesses': businesses });
  await expect(again(list.page)).toBeVisible();
  await expect(list.page.getByText(/Henüz işletme eklenmedi|\d işletme/)).toHaveCount(0);
  ok = true;
  await again(list.page).click();
  expect(await list.page.locator('.biz-name').first().textContent()).toBe('İşletme 1');
  await list.close();

  ok = false;
  let reviews = false;
  const one = await open(browser, DETAIL, { 'GET businesses': businesses, 'GET business_reviews': () => (reviews ? [] : FAIL) });
  await expect(again(one.page)).toBeVisible();
  await expect(one.page.getByText('İşletme bulunamadı')).toHaveCount(0);
  ok = true;
  await again(one.page).click();
  await expect(one.page.getByRole('heading', { name: 'İşletme 1' })).toBeVisible();
  const write = one.page.getByRole('button', { name: '+ Yorum Yaz' });
  await expect(again(one.page)).toBeVisible(); // now the reviews
  await expect(one.page.getByText('Henüz yorum yok')).toHaveCount(0);
  await expect(write).toBeHidden();
  reviews = true;
  await again(one.page).click();
  await expect(one.page.getByText('Henüz yorum yok — ilk yorumu sen yaz.')).toBeVisible();
  await expect(write).toBeVisible();
  await one.close();

  const none = await open(browser, DETAIL, { 'GET businesses': () => [] });
  await expect(none.page.getByRole('heading', { name: 'İşletme bulunamadı' })).toBeVisible();
  await expect(again(none.page)).toHaveCount(0);
  await expect(none.page.locator('.action-card')).toBeHidden();
  await none.close();
});

test('işletme önermek: öneren sahip olmuyor, hesabı değişmiyor, belge istenmiyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, 'business.html', { 'GET businesses': table([]) });
  const form = page.getByRole('dialog', { name: 'İşletme Ekle' });
  await page.locator('#add-biz-btn').click();
  await form.getByLabel('İşletme adı *').fill('Köşe Fırın');
  await form.getByLabel('Web sitesi').fill('kosefirin.de');
  await form.getByRole('button', { name: 'Gönder' }).click();
  await expect(form.getByRole('alert')).toHaveText('Önce seç: Bu işletme senin mi?');
  await form.getByLabel('Hayır, sadece öneriyorum').check();
  await expect(form.getByRole('checkbox')).toHaveCount(0); // the agreement is for owners
  await form.getByLabel('Telefon').fill('sonra');
  await form.getByRole('button', { name: 'Gönder' }).click();
  await expect(form.getByRole('alert')).toContainText('Telefon numarasını kontrol et');
  await form.getByLabel('Telefon').fill('069 123456');
  await form.getByRole('button', { name: 'Gönder' }).click();
  await expect(form.getByText('Önerin ekibimize ulaştı')).toBeVisible();
  await expect(form.getByText('nachweis')).toHaveCount(0);
  expect(names(sent)).toEqual(['POST businesses']);
  expect(sent[0].body).toEqual({ owner_id: null, name: 'Köşe Fırın', category: 'restoran', city: null, address: null, phone: '069 123456', website: 'https://kosefirin.de/', description: null, image_url: null });
  await form.getByRole('button', { name: 'Tamam' }).click();
  await expect(form).toBeHidden();
  await close();
});

test('kendi işletmem: sözleşme onayından sonra başvuru başlıyor ve işletme bana yazılıyor; başlamazsa hiçbir şey kaydedilmiyor', async ({ browser }) => {
  for (const works of [true, false]) {
    const rows = [];
    const { page, sent, close } = await open(browser, 'business.html', {
      'GET businesses': (query) => table(rows)(query), 'POST businesses': (_, b) => { rows.push(business(1, { ...b, status: 'pending' })); return []; },
      'POST rpc/start_business_verification': () => (works ? when(7) : FAIL),
    });
    const form = page.getByRole('dialog', { name: 'İşletme Ekle' }), send = form.getByRole('button', { name: 'Gönder' });
    await page.locator('#add-biz-btn').click();
    await form.getByLabel('Evet, bu işletme benim').check();
    await form.getByLabel('İşletme adı *').fill('Dükkânım');
    await send.click();
    expect(sent).toEqual([]); // the agreement is open
    for (const box of await form.getByRole('checkbox').all()) await box.check();
    await send.click();
    if (works) {
      await expect(form.getByRole('link', { name: /Belge Yükle/ })).toHaveAttribute('href', 'nachweis.html');
      expect(names(sent)).toEqual(['POST rpc/start_business_verification', 'POST businesses']);
      expect(sent[1].body).toMatchObject({ owner_id: ME, name: 'Dükkânım' });
      expect(Object.keys(sent[1].body)).not.toContain('status');
      await expect(page.locator('.biz-card')).toHaveText(/Onay bekliyor.*Dükkânım/s);
    } else {
      await expect(form.getByRole('alert')).not.toBeEmpty();
      await expect(form.getByLabel('İşletme adı *')).toHaveValue('Dükkânım');
      expect(names(sent)).toEqual(['POST rpc/start_business_verification']);
    }
    await close();
  }
});

test('işletme fotoğrafı: yüklenemezse üye bunu okuyor ve hiçbir şey kaydedilmiyor; kayıt reddedilirse fotoğraf geri siliniyor', async ({ browser }) => {
  for (const [photo, message, requests] of [[FAIL, 'Dosya yüklenemedi', ['POST photo']], [undefined, 'Kaydedilemedi', ['POST photo', 'POST businesses', 'DELETE photo']]]) {
    const { page, sent, close } = await open(browser, 'business.html', { 'GET businesses': table([]), 'POST photo': () => photo, 'POST businesses': () => FAIL });
    const form = page.getByRole('dialog', { name: 'İşletme Ekle' });
    await page.locator('#add-biz-btn').click();
    await form.getByLabel('Hayır, sadece öneriyorum').check();
    await form.getByLabel('İşletme adı *').fill('Köşe Fırın');
    await form.getByLabel('Fotoğraf (opsiyonel)').setInputFiles(PNG);
    await form.getByRole('button', { name: 'Gönder' }).click();
    await expect(form.getByRole('alert')).toContainText(message);
    await expect(form.getByLabel('İşletme adı *')).toHaveValue('Köşe Fırın');
    await expect.poll(() => names(sent)).toEqual(requests);
    expect(files(sent, 'POST photo')[0]).toMatch(new RegExp(`^${ME}/[0-9a-f-]+\\.jpg$`));
    await close();
  }
});

test('işletmeyi düzenlemek: yalnız değişen alan gidiyor, yeniden onay gerekiyorsa üye bunu okuyor, kaydolmayan "kaydedildi" demiyor', async ({ browser }) => {
  const row = business(1, { owner_id: ME });
  let refuse = false;
  const { page, log, sent, close } = await open(browser, DETAIL, {
    'GET businesses': table([row]),
    'PATCH businesses': (query, b) => { if (refuse) return []; Object.assign(row, b, b.phone && { status: 'pending' }); return table([row])(query); },
  });
  const edit = page.getByRole('button', { name: '✏️ İşletmeyi düzenle' }), form = page.getByRole('dialog', { name: 'İşletmeyi düzenle' }), save = form.getByRole('button', { name: 'Kaydet' });
  await edit.click();
  await form.getByLabel('Çalışma saatleri').fill('Her gün 08:00–20:00');
  await save.click();
  await expect(form.getByRole('status')).toHaveText('Kaydedildi ✓');
  await expect(form).toBeHidden();
  await expect(page.locator('#info-rows')).toContainText('Her gün 08:00–20:00');
  await expect(page.locator('#bh-state')).toBeEmpty();

  await edit.click();
  await form.getByLabel('Telefon').fill('0221 999999');
  await form.getByLabel('Web sitesi').fill('ornek');
  await save.click();
  await expect(form.getByRole('status')).toContainText('Web sitesi adresini kontrol et');
  await form.getByLabel('Web sitesi').fill('ornek.de');
  await save.click();
  await expect(page.locator('#bh-state')).toContainText('onayını bekliyor');
  expect(log.dialogs).toEqual(['Kaydedildi. Ekibimiz değişikliğe bakacak. O zamana kadar diğer üyeler işletmeyi göremez.']);
  expect(body(sent, 'PATCH businesses')).toEqual([{ hours: 'Her gün 08:00–20:00' }, { phone: '0221 999999', website: 'https://ornek.de/' }]);

  row.hours = { mon: '09:00' }; // an older entry whose hours are no text
  await edit.click();
  await form.getByLabel('Adres').fill('Domstr. 2');
  await save.click();
  await expect(page.locator('#info-rows')).toContainText('Domstr. 2');
  await expect(page.locator('#info-rows')).not.toContainText('Çalışma Saatleri');

  refuse = true;
  await edit.click();
  await form.getByLabel('Şehir').fill('Bonn');
  await save.click();
  await expect(form.getByRole('status')).toContainText('Kaydedilemedi');
  await expect(form.getByLabel('Şehir')).toHaveValue('Bonn');
  await expect(page.locator('#bh-cat')).toContainText('Köln');
  await close();
});

test('işletme sayfasında fotoğraf: yenisi kendi klasörüme gidiyor, eskisi siliniyor; kaydedilemezse yenisi siliniyor', async ({ browser }) => {
  for (const works of [true, false]) {
    const row = business(1, { owner_id: ME, image_url: stored(`${ME}/eski.jpg`) });
    const { page, log, sent, close } = await open(browser, DETAIL, {
      'GET businesses': table([row]), 'PATCH businesses': (query, b) => (works ? table([Object.assign(row, b)])(query) : []),
    });
    await page.locator('#biz-photo-input').setInputFiles(PNG);
    await expect.poll(() => names(sent)).toEqual(['POST photo', 'PATCH businesses', 'DELETE photo']);
    const [added] = files(sent, 'POST photo');
    expect(added).toMatch(new RegExp(`^${ME}/[0-9a-f-]+\\.jpg$`));
    expect(body(sent, 'PATCH businesses')).toEqual([{ image_url: stored(added) }]);
    expect(files(sent, 'DELETE photo')).toEqual([works ? `${ME}/eski.jpg` : added]);
    await expect(page.locator('#biz-hero')).toHaveAttribute('style', new RegExp(works ? added : 'eski'));
    await expect.poll(() => log.dialogs.join()).toMatch(works ? /^Fotoğraf güncellendi/ : /^Kaydedilemedi/);
    await close();
  }
});

test('işletme fotoğrafı değişince başka bir üyenin klasöründeki dosya silinmiyor', async ({ browser }) => {
  const row = business(1, { owner_id: ME, image_url: stored(`${OTHER}/foto.jpg`) });
  const { page, log, sent, close } = await open(browser, DETAIL, { 'GET businesses': table([row]), 'PATCH businesses': (query, b) => table([Object.assign(row, b)])(query) });
  await page.locator('#biz-photo-input').setInputFiles(PNG);
  await expect.poll(() => log.dialogs.join()).toContain('Fotoğraf güncellendi');
  await page.waitForTimeout(300);
  expect(names(sent)).toEqual(['POST photo', 'PATCH businesses']);
  await close();
});

test('işletme yorumu: ilk yorum ekleniyor, sonraki aynı yorumu değiştiriyor; sahibi kendi işletmesine yazamıyor; ayrılan üye "Eski üye"', async ({ browser }) => {
  const rows = [review(2, uid(7))];
  const { page, asked, sent, close } = await open(browser, DETAIL, {
    'GET businesses': table([business(1, { owner_id: OTHER })]), 'GET business_reviews': (query) => table(rows)(query),
    'POST business_reviews': (_, b) => { rows.push(review(1, ME, b)); return []; },
    'PATCH business_reviews': (query, b) => table([Object.assign(rows[1], b)])(query),
  });
  await expect(page.locator('.review')).toHaveText(/Eski üye.*Yorum 2/s);
  await page.getByRole('button', { name: '+ Yorum Yaz' }).click();
  await expect(page.locator('.star-btn.active')).toHaveCount(5);
  await expect(page.getByText('Her üye bir işletmeye bir yorum yazabilir')).toBeVisible();
  await page.getByRole('button', { name: '4 yıldız' }).click();
  await page.getByRole('textbox', { name: 'Yorumun' }).fill('Güler yüzlü');
  await page.getByRole('button', { name: 'Yorumu Gönder' }).click();
  await expect(page.locator('#rev-msg')).toHaveText('Teşekkürler! Yorumun eklendi.');
  await expect(page.locator('#rc-title')).toHaveText('⭐ Yorumlar (2)');
  await expect(page.locator('#review-form')).toBeHidden();
  await page.getByRole('button', { name: '✏️ Yorumunu düzenle' }).click();
  await expect(page.getByRole('textbox', { name: 'Yorumun' })).toHaveValue('Güler yüzlü');
  await page.getByRole('button', { name: '2 yıldız' }).click();
  await page.getByRole('button', { name: 'Yorumu Gönder' }).click();
  await expect(page.locator('#rev-msg')).toHaveText('Yorumun güncellendi.');
  expect(sent.map((s) => [s.name, s.body])).toEqual([
    ['POST business_reviews', { business_id: uid(1), author_id: ME, rating: 4, content: 'Güler yüzlü' }], ['PATCH business_reviews', { rating: 2, content: 'Güler yüzlü' }]]);
  expect(asked.filter((a) => a.name === 'GET profiles').every((a) => a.query.get('id') === `eq.${ME}`)).toBe(true); // others come from profiles_public
  await close();

  const mine = await open(browser, DETAIL, { 'GET businesses': table([business(1, { owner_id: ME })]) });
  await expect(mine.page.getByText('İşletmene henüz yorum yazılmadı.')).toBeVisible();
  await expect(mine.page.locator('#write-review')).toBeHidden();
  await mine.close();
});

test('işletme sahibi kutusu: her durumda doğru metin, konuşma doğru kişiyle açılıyor', async ({ browser }) => {
  const box = async (more) => {
    const { page, close } = await open(browser, DETAIL, { 'GET businesses': table([business(1, more)]) });
    const card = page.locator('#owner-card');
    await expect(card).toBeVisible();
    const seen = { text: await card.textContent(), claim: await card.getByRole('button').count(), links: await card.locator('a').evaluateAll((all) => all.map((a) => a.getAttribute('href'))) };
    await close();
    return seen;
  };
  const mine = await box({ owner_id: ME });
  expect(mine.text).toContain('Bu senin işletmen');
  expect([mine.claim, mine.links]).toEqual([0, []]);
  const talk = await box({ owner_id: OTHER, is_verified: true });
  expect(talk.text).toContain('Elif Demir');
  const [path, query] = talk.links[0].split('?');
  expect([talk.claim, path, new URLSearchParams(query).get('with')]).toEqual([0, 'messages.html', OTHER]);
  const waiting = await box({ owner_id: OTHER });
  expect(waiting.text).toContain('henüz doğrulanmadı');
  expect([waiting.claim, waiting.links]).toEqual([0, ['iletisim.html']]);
  const unseen = await box({ owner_id: uid(5), is_verified: true }); // the team approved the owner, the profile is not public
  expect(unseen.text).toContain('kayıtlı bir sahibi var. İşletme seninse');
  expect([unseen.claim, unseen.links]).toEqual([0, ['iletisim.html']]);
  expect(await box({ claim_status: 'pending' })).toMatchObject({ text: expect.stringContaining('doğrulama bekleniyor'), claim: 0 });
  expect(await box({})).toMatchObject({ claim: 1 });
});

test('işletmeyi sahiplenmek: talep ekibe gidiyor, sonra bekliyor yazıyor; veritabanının cümlesi üyeye gösteriliyor', async ({ browser }) => {
  let answer = { status: 400, json: { code: 'P0001', message: 'İncelenmeyi bekleyen üç talebin var. Önce onların sonucunu bekle.' } };
  const { page, log, sent, close } = await open(browser, DETAIL, { 'GET businesses': table([business(1)]), 'POST rpc/claim_business': () => answer });
  const claim = page.getByRole('button', { name: '🏷️ Bu işletme benim' });
  await claim.click();
  await expect.poll(() => log.dialogs).toEqual(['Bu işletme gerçekten senin mi? Talebin ekibimize gider.', 'İncelenmeyi bekleyen üç talebin var. Önce onların sonucunu bekle.']);
  answer = { status: 200, json: 'ok' };
  await claim.click();
  await expect(page.locator('#owner-card')).toContainText('doğrulama bekleniyor');
  expect(log.dialogs.at(-1)).toContain('Talebin alındı');
  expect(body(sent, 'POST rpc/claim_business')).toEqual([{ p_business_id: uid(1) }, { p_business_id: uid(1) }]);
  await close();
});

test('işletmeyi paylaşmak: "kopyalandı" yalnız gerçekten kopyalanınca; bildirmek siteden', async ({ browser }) => {
  const { page, log, sent, close } = await open(browser, `${DETAIL}&lang=tr`, { 'GET businesses': table([business(1)]) });
  const share = page.getByRole('button', { name: 'Paylaş' });
  await page.evaluate(() => { navigator.clipboard.writeText = async (text) => { if (window.__refuse) throw new Error('x'); window.__copied = text; }; });
  await share.click();
  await expect.poll(() => log.dialogs).toEqual(['Bağlantı kopyalandı!']);
  expect(await page.evaluate(() => window.__copied)).toBe(`https://bizdenbize.com/${DETAIL}`);
  await page.evaluate(() => { window.__refuse = true; });
  await share.click();
  await expect.poll(() => log.dialogs.length).toBe(2);
  expect(log.dialogs[1]).toContain('Kopyalanamadı');
  await page.locator('#action-btns').getByRole('button', { name: '⚠️ Bildir' }).click();
  await expect(page.getByRole('dialog', { name: 'Bildir' })).toBeVisible();
  expect([sent, log.left]).toEqual([[], []]);
  await close();
});

// ── Health ──
test('doktor listesi: iki sigortayı da kabul eden iki seçimde de var; liste bir kez isteniyor, üstteki sayı değişmiyor', async ({ browser }) => {
  const rows = [doctor(1), doctor(2, { insurance: 'Her İkisi', city: 'Köln', specialty: 'Kadın Doğum' }), doctor(3, { insurance: 'PKV (Özel Sigorta)' }), doctor(4, { insurance: 'Beides', specialty: 'Frauenarzt' })];
  const { page, asked, close } = await open(browser, 'saglik.html', { 'GET doctors_public': table(rows) });
  const found = () => page.locator('.doctor-name').allTextContents();
  await expect(page.locator('.doctor-card')).toHaveCount(4);
  await page.getByRole('combobox', { name: 'Sigorta' }).selectOption('GKV');
  expect(await found()).toEqual(['Dr. 1', 'Dr. 2', 'Dr. 4']);
  await page.getByRole('combobox', { name: 'Sigorta' }).selectOption('PKV');
  expect(await found()).toEqual(['Dr. 2', 'Dr. 3', 'Dr. 4']);
  await page.getByRole('button', { name: '🤰 Kadın Doğum' }).click();
  expect(await found()).toEqual(['Dr. 2', 'Dr. 4']);
  await page.getByRole('textbox', { name: 'Şehir' }).pressSequentially('KÖL');
  expect(await found()).toEqual(['Dr. 2']);
  await expect(page.locator('#stat-doctors')).toHaveText('4');
  expect(asked.filter((a) => a.name === 'GET doctors_public')).toHaveLength(1);
  expect(asked.find((a) => a.name === 'GET doctors_public').query.get('select')).not.toMatch(/\*|address|created_by/);
  await close();
});

test('doktor penceresi: numara varsa arama bağlantısı, yoksa düğme yok; yüklenemeyen liste boş liste gibi görünmüyor', async ({ browser }) => {
  const rows = [doctor(1, { description: 'Güler yüzlü' }), doctor(2, { phone: null, city: null })];
  let ok = false;
  const { page, close } = await open(browser, 'saglik.html', { 'GET doctors_public': (query) => (ok ? table(rows)(query) : FAIL) });
  await expect(page.getByText('Bu liste topluluğumuzla birlikte büyüyor')).toHaveCount(0);
  ok = true;
  await page.getByRole('button', { name: 'Tekrar dene' }).click();
  const call = page.getByRole('link', { name: '📞 Ara' });
  await page.locator('.doctor-card').nth(0).click();
  await expect(page.getByRole('dialog', { name: 'Dr. 1' })).toContainText('Güler yüzlü');
  await expect(call).toHaveAttribute('href', 'tel:+4930123456');
  await page.keyboard.press('Escape');
  await page.locator('.doctor-card').nth(1).getByRole('button').click();
  await expect(page.getByRole('dialog', { name: 'Dr. 2' })).toBeVisible();
  await expect(page.locator('#dm-info')).not.toContainText('null');
  await expect(call).toBeHidden();
  await expect(page.locator('#dm-about')).toBeHidden();
  await close();
});

test('doktor önerisi: seçenekler iki dilde aynı değeri kaydediyor, onay bilgisi gönderilmiyor, gitmezse yazılan kalıyor', async ({ browser }) => {
  let ok = false;
  const { page, sent, close } = await open(browser, 'saglik.html', { 'GET doctors_public': table([]), 'POST doctors': () => (ok ? [] : FAIL) }, { lang: 'de' });
  await page.evaluate(() => openAddModal());
  await page.locator('#a-name').fill('Dr. Kaya');
  await page.locator('#a-city').fill('Bonn');
  await page.locator('#a-spec').selectOption({ label: 'Frauenarzt' });
  await page.locator('#a-insurance').selectOption({ label: 'Beides' });
  await page.locator('#a-submit').click();
  await expect(page.locator('#a-error')).toBeVisible();
  await expect(page.locator('#a-name')).toHaveValue('Dr. Kaya');
  ok = true;
  await page.locator('#a-submit').click();
  await expect(page.locator('#add-success')).toBeVisible();
  expect(body(sent, 'POST doctors')[1]).toEqual({ name: 'Dr. Kaya', city: 'Bonn', country: 'Almanya', specialty: 'Kadın Doğum', phone: null, address: null, insurance: 'Her İkisi', description: null });
  await close();
});

test('sağlık konuları: kartlar kütüphanedeki gerçek kayıtlar; ruh sağlığı doktor listesine götürüyor', async ({ browser }) => {
  const entry = { category: 'medical', is_published: true, title: 'Krankenkasse', source: 'Bakanlık', description: 'Resmî sayfa', url: 'https://example.com/kk', caution: null };
  const doctors = { 'GET doctors_public': table([doctor(1), doctor(2, { specialty: 'Psychiatrie und Psychotherapie' })]) };
  const { page, close } = await open(browser, 'saglik.html?section=kranken', { ...doctors, 'GET resources': table([entry, { ...entry, title: 'Rehberimiz', url: '/form-rehberi.html' }, { ...entry, category: 'family', title: 'Kindergeld' }]) });
  const cards = () => page.locator('.guide-card').evaluateAll((all) => all.map((a) => a.getAttribute('href')));
  await expect(page.locator('.guide-card')).toHaveCount(3);
  expect(await cards()).toEqual(['https://example.com/kk', '/form-rehberi.html', 'library.html']);
  await expect(page.getByText(/\d+ soru/)).toHaveCount(0); // the number of free questions stands in AbiBOT itself
  await page.locator('[data-section="ilac"]').click();
  await expect(page.getByText('Bu konu için henüz bir kaynak eklemedik.')).toBeVisible();
  await page.locator('[data-section="mental"]').click();
  await expect(page.locator('.guide-card').first()).toHaveAttribute('href', 'saglik.html?spec=ruh#page-body');
  await close();
  const list = await open(browser, 'saglik.html?spec=ruh', doctors);
  await expect(list.page.locator('.doctor-name')).toHaveText(['Dr. 2']);
  await list.close();
});
