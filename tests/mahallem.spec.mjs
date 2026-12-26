// Tests for the start page of the members (mahallem.html) with popular.js, kampanya.js and gundem-spotlight.js.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { visit } from './lib/visit.mjs';
import { STORAGE } from './lib/answers/mahallem.mjs';

const ME = '11111111-1111-4111-8111-111111111111', OTHER = '22222222-2222-4222-8222-222222222222';
const POST = (n) => `5555555${n}-5555-4555-8555-55555555555${n}`; // the posts of lib/answers/mahallem.mjs: 1 my own, 2 with a photo, 3 of a former member
const COMMENT = '33333330-3333-4333-8333-333333333330'; // my own comment (first row of the table comments)
const AYSE = { first_name: 'Ayşe', last_name: 'Yılmaz', avatar_url: null };
const post = (n, more) => ({
  id: `66666666-6666-4666-8666-${String(n).padStart(12, '0')}`, author_id: OTHER, author: AYSE, content: `Yazı ${n}`, image_urls: [], city: 'Berlin', country: 'de', tags: [], category: 'tax',
  likes_count: 0, comments_count: 0, created_at: new Date(Date.now() - n * 36e5).toISOString(), liked: false, saved: false, last_comments: [], ...more,
});
const PNG = { name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') };
const FAIL = { failed: true };

// Opens the page. "answers" come before those of the fake backend: { 'GET profiles': (body, query) => rows, FAIL or undefined }.
// "asked" holds every question to the database, also those while the page opens.
async function open(browser, { answers = {}, ...options } = {}) {
  const asked = [];
  const early = {
    newContext: async (o) => {
      const context = await browser.newContext(o), make = context.newPage.bind(context);
      context.newPage = async () => {
        const page = await make();
        await page.route(/\.supabase\.co\/rest\/v1\//, async (route) => {
          const req = route.request(), url = new URL(req.url()), name = `${req.method()} ${url.pathname.split('/rest/v1/')[1]}`;
          if (req.method() === 'OPTIONS') return route.fallback();
          const body = JSON.parse(req.postData() || 'null');
          asked.push({ name, body, query: url.searchParams });
          const own = answers[name] && await answers[name](body, url.searchParams);
          if (own === undefined) return route.fallback();
          return route.fulfill({ status: own === FAIL ? 500 : 200, headers: { 'access-control-allow-origin': '*' }, json: own }).catch(() => {}); // the page may be closed by now
        });
        return page;
      };
      return context;
    },
  };
  const v = await visit(early, { path: 'mahallem.html', ...options });
  return { ...v, asked, feed: () => asked.filter((q) => q.name === 'POST rpc/bb_feed').map((q) => q.body) };
}
const card = (page, id) => page.locator(`.post-card[data-post-id="${id}"]`);
const act = (where, name) => where.locator(`[data-act="${name}"]`);

test('açılışta az soru soruluyor, hiçbiri iki kez; kapatılan eski dosyalar yüklenmiyor', async ({ browser }) => {
  for (const [width, most] of [[375, 16], [1280, 27]]) {
    const { page, asked, log, close } = await open(browser, { width });
    await expect(page.locator('.post-card')).toHaveCount(3);
    const mine = asked.filter((q) => q.name !== 'POST rpc/unread_message_count'); // nav-msg-badge.js, on every page
    const list = mine.map((q) => `${q.name} ${q.query} ${JSON.stringify(q.body)}`);
    expect(list.filter((q, i) => list.indexOf(q) !== i)).toEqual([]);
    expect(list.length, `${width} px`).toBeLessThanOrEqual(most);
    expect(mine.filter((q) => q.name === 'GET profiles').every((q) => q.query.get('id') === `eq.${ME}`)).toBe(true); // other members only through profiles_public
    expect(list.filter((q) => /expert_rating_summary|GET experts select=(?!id&profile_id=eq)|post_likes|post_bookmarks|select=\*/.test(q))).toEqual([]);
    expect(await page.locator('script[src*="sso"], script[src*="platform-config"], script[src*="i18n"]').count()).toBe(0);
    expect(log.writes.filter((w) => !/\/rpc\//.test(w))).toEqual([]); // opening the page changes nothing
    await close();
  }
});

test('arama, konu ve bölge birlikte sunucuya gidiyor, yazarken tek soru soruluyor', async ({ browser }) => {
  const { page, feed, close } = await open(browser, { answers: { 'POST rpc/bb_feed': (b) => (b.p_text === 'yok' ? [] : undefined) } });
  await page.locator('#tag-search').evaluate((field) => { // seven letters in a row; real key presses would depend on the speed of the computer
    for (const letter of 'merhaba') { field.value += letter; field.dispatchEvent(new Event('input', { bubbles: true })); }
  });
  await expect.poll(() => feed().length).toBe(2);
  expect(feed()[1]).toMatchObject({ p_area: 'europe', p_text: 'merhaba', p_category: null }); // a search looks in all places
  await expect(page.locator('#tier-filter .active')).toHaveAttribute('data-tier', 'europe');

  await page.locator('#tag-search').fill('');
  await expect.poll(() => feed().length).toBe(3);
  expect(feed()[2]).toMatchObject({ p_area: 'city', p_text: null }); // the own city comes back

  const last = (expected) => expect(() => expect(feed().at(-1)).toMatchObject(expected)).toPass({ timeout: 5000 });
  await page.locator('#tier-filter [data-tier="komsularim"]').click();
  await page.locator('#cat-filter [data-cat="tax"]').click();
  await last({ p_area: 'komsularim', p_category: 'tax' });
  await page.locator('#tier-filter [data-tier="saved"]').click();
  await last({ p_area: 'saved', p_category: 'tax' });

  await act(page.locator('#trending-tags'), 'tag').first().click();
  await last({ p_area: 'europe', p_text: 'ornek' });
  await page.locator('#tag-search').fill('yok');
  await expect(page.locator('#posts-feed')).toHaveText('Bu aramaya uyan paylaşım yok.');
  await close();
});

test('geç gelen cevap, sonradan seçilen bölgenin yerine geçmiyor', async ({ browser }) => {
  const { page, close } = await open(browser, { answers: { 'POST rpc/bb_feed': async (b) => {
    if (b.p_area !== 'germany') return [post(1, { content: 'Şehir yazısı' })];
    await new Promise((r) => setTimeout(r, 700));
    return [post(2, { content: 'Almanya yazısı' })];
  } } });
  await page.locator('#tier-filter [data-tier="germany"]').click();
  await page.locator('#tier-filter [data-tier="city"]').click();
  await page.waitForTimeout(1000);
  await expect(page.locator('.post-body')).toHaveText(['Şehir yazısı']);
  await expect(page.locator('#feed-status')).toHaveText('📍 Örnek city: 1 paylaşım');
  await close();
});

test('bağlantıdaki gönderi yüklenirken seçilen bölge yerinde kalıyor', async ({ browser }) => {
  const { page, close } = await open(browser, { path: `mahallem.html?post=${POST(1)}`, answers: { 'POST rpc/bb_feed': async (b) => {
    if (!b.p_post) return [post(1, { content: 'Almanya yazısı' })];
    await new Promise((r) => setTimeout(r, 2500));
    return [post(2, { content: 'Bağlantıdaki yazı' })];
  } } });
  await page.locator('#tier-filter [data-tier="germany"]').click();
  await expect(page.locator('.post-body')).toHaveText(['Almanya yazısı']);
  await page.waitForTimeout(2000); // now the shared post has arrived too
  await expect(page.locator('.post-body')).toHaveText(['Almanya yazısı']);
  await expect(page.locator('#feed-status')).toHaveText('🇩🇪 Almanya: 1 paylaşım');
  await close();
});

test('eski paylaşımlar "Daha fazla göster" ile geliyor', async ({ browser }) => {
  let broken = true;
  const all = Array.from({ length: 25 }, (_, i) => post(i));
  const { page, feed, close } = await open(browser, { width: 375, answers: { 'POST rpc/bb_feed': (b) => {
    if (b.p_before && broken) { broken = false; return FAIL; }
    return all.filter((p) => !b.p_before || p.created_at < b.p_before).slice(0, b.p_limit);
  } } });
  const more = page.locator('#feed-more');
  await expect(page.locator('.post-card')).toHaveCount(20);
  await expect(page.locator('#feed-status')).toHaveText('📍 Örnek city: 20+ paylaşım');
  await more.click();
  await expect(more).toHaveText('Yüklenemedi. Tekrar dene');
  await expect(page.locator('.post-card')).toHaveCount(20);
  await more.click();
  await expect(page.locator('.post-card')).toHaveCount(25);
  expect(feed().at(-1).p_before).toBe(all[19].created_at);
  await expect(page.locator('.post-body').last()).toHaveText('Yazı 24');
  await expect(more).toBeHidden();
  await close();
});

test('yüklenemeyen bölüm boş gibi görünmüyor, "Tekrar dene" ile geliyor', async ({ browser }) => {
  let broken = true;
  const fail = () => (broken ? FAIL : undefined);
  const { page, close } = await open(browser, { answers: {
    'POST rpc/bb_feed': fail, 'GET webinars': fail, 'GET campaigns': fail, 'GET businesses': fail, 'GET posts': fail, 'GET notifications': fail, 'GET profiles_public': fail,
  } });
  const places = ['#posts-feed', '#bbp-block .bbp >> nth=0', '#bbp-block .bbp >> nth=1', '#trending-tags', '#new-members-list', '#bbt-card'];
  for (const place of places) await expect(page.locator(place), place).toContainText(/(Yüklenemedi|yüklenemedi)\.\s*Tekrar dene/);
  await expect(page.locator('#posts-feed')).not.toContainText('Henüz paylaşım yok');
  await expect(page.locator('#bbt-card')).toContainText('Örnek title'); // the other parts are there
  broken = false;
  for (const place of places) await page.locator(place).getByRole('button', { name: 'Tekrar dene' }).click();
  for (const place of places) await expect(page.locator(place), place).not.toContainText('üklenemedi');
  await expect(page.locator('.post-card')).toHaveCount(3);
  await page.locator('#notif-bell-btn').click();
  await expect(page.locator('#notif-list .notif-item')).toHaveCount(3);
  await close();

  const second = await open(browser, { answers: { 'GET profiles': () => FAIL } }); // my own row: nobody is sent to the login page for this
  expect(second.landedOn()).toBe('mahallem.html');
  await expect(second.page.locator('#posts-feed')).toContainText('Yüklenemedi.');
  await second.close();
});

test('kendi paylaşımını ve yorumunu silme: önce kayıt, sonra fotoğraf; olmazsa kart kalıyor', async ({ browser }) => {
  const photo = `${STORAGE}post-images/${ME}/a.jpg`;
  const answers = { 'POST rpc/bb_feed': () => [post(1, { author_id: ME, image_urls: [photo], comments_count: 3 }), post(2)] };
  const { page, log, close } = await open(browser, { answers });
  const own = card(page, post(1).id);
  await expect(act(card(page, post(2).id), 'delete')).toHaveCount(0); // not at the posts of others
  await act(own, 'comments').first().click();
  await expect(own.locator('[data-comment-id]')).toHaveCount(3);
  await act(own.locator(`[data-comment-id="${COMMENT}"]`), 'delete').click();
  await expect(own.locator('[data-comment-id]')).toHaveCount(2);
  await expect(act(own.locator('.post-actions'), 'comments')).toHaveText('💬 Yorum yaz 2');
  await act(own.locator('.post-actions'), 'delete').click();
  await expect(own).toHaveCount(0);
  await expect.poll(() => log.writes.filter((w) => w.startsWith('DELETE')).map((w) => w.split(' ').slice(0, 2).join(' '))).toEqual(['DELETE /rest/v1/comments', 'DELETE /rest/v1/posts', `DELETE /storage/v1/object/post-images/${ME}/a.jpg`]);
  expect(log.dialogs).toEqual(['Bu yorum silinsin mi?', 'Bu paylaşım silinsin mi? Yorumları da silinir.']);
  await close();

  const refused = await open(browser, { answers, rejectWrites: true });
  await act(card(refused.page, post(1).id).locator('.post-actions'), 'delete').click();
  await expect.poll(() => refused.log.dialogs.length).toBe(2);
  await expect(card(refused.page, post(1).id)).toBeVisible();
  expect(refused.log.writes.filter((w) => w.includes('/storage/'))).toEqual([]);
  await refused.close();
});

test('bildirilen gönderi yöneticiye açılıyor, sebep yazılarak kaldırılıyor; üye bildirebiliyor', async ({ browser }) => {
  const photo = `${STORAGE}post-images/${OTHER}/a.jpg`;
  const { page, log, asked, feed, close } = await open(browser, { path: `mahallem.html?post=${POST(2)}&mod=1`, answers: { 'POST rpc/bb_admin_remove_content': () => [photo] } });
  expect(feed()).toEqual([expect.objectContaining({ p_post: POST(2) })]);
  const reported = card(page, POST(2));
  await expect(page.locator('#posts-feed')).toContainText('Bildirilen gönderi');
  await expect(reported.locator('[data-comment-id]')).toHaveCount(3); // the report may be about a comment
  await act(reported.locator('.post-actions'), 'report').click();
  await page.locator('dialog input[type="radio"], dialog select').first().waitFor();
  await page.keyboard.press('Escape');
  await page.evaluate(() => { window.prompt = () => ''; });
  await act(reported.locator('.post-actions'), 'remove').click();
  await expect(reported).toBeVisible(); // no reason, no removal
  await page.evaluate(() => { window.prompt = () => ' Hakaret '; });
  await act(reported.locator('.post-actions'), 'remove').click();
  await expect(page.locator('#posts-feed')).toContainText('Paylaşım silindi.');
  expect(asked.filter((q) => q.name === 'POST rpc/bb_admin_remove_content').map((q) => q.body)).toEqual([{ p_type: 'post', p_id: POST(2), p_reason: 'Hakaret' }]);
  await expect.poll(() => log.writes.filter((w) => w.startsWith('DELETE'))).toEqual([expect.stringContaining(`/post-images/${OTHER}/a.jpg`)]);
  await close();

  const member = await open(browser, { answers: { 'GET profiles': (b, q) => [{ first_name: 'Ali', last_name: 'Kaya', city: 'Berlin', status: 'approved', is_admin: false, onboarding_completed: true, id: q.get('id').slice(3) }] } });
  await expect(member.page.locator('.post-card')).toHaveCount(3);
  await expect(member.page.locator('[data-act="remove"]')).toHaveCount(0);
  await expect(act(card(member.page, POST(1)), 'report')).toHaveCount(0); // not at my own post
  await expect(act(card(member.page, POST(2)), 'report')).toHaveCount(1);
  await member.close();
});

test('fotoğraf yalnız kendi paylaşımıyla gidiyor, gönderilmezse sunucuda kalmıyor', async ({ browser }) => {
  let broken = false;
  const { page, log, asked, close } = await open(browser, { answers: { 'POST posts': () => (broken ? FAIL : undefined) } });
  const send = async (text) => {
    await page.locator('#compose-input').fill(text);
    await page.locator('#compose-category').selectOption('tax');
    await page.locator('#compose-submit-btn').click();
    await expect(page.locator('#compose-submit-btn')).toBeEnabled();
  };
  const files = () => log.writes.filter((w) => /^\w+ \/storage\//.test(w)).map((w) => w.split(' ').slice(0, 2).join(' '));
  const sent = () => asked.filter((q) => q.name === 'POST posts').map((q) => q.body);

  await page.locator('#compose-photo-input').setInputFiles(PNG);
  await expect(page.locator('#compose-photo-preview img')).toBeVisible();
  expect(files()).toEqual([]); // nothing is uploaded before the text is sent
  await page.locator('#compose-tags').fill('Münih, #Aile<b>, münih');
  await send('Birinci yazı');
  await expect(page.locator('.post-body').first()).toHaveText('Birinci yazı');
  expect(sent()[0]).toMatchObject({ content: 'Birinci yazı', category: 'tax', tags: ['münih', 'aileb'], image_urls: [expect.stringMatching(`^${STORAGE}post-images/${ME}/[0-9a-f-]+\\.jpg$`)] });
  await expect(page.locator('#compose-photo-preview')).toBeHidden();
  await send('İkinci yazı');
  expect(sent()[1].image_urls).toEqual([]);

  broken = true;
  await page.locator('#compose-photo-input').setInputFiles(PNG);
  await send('Üçüncü yazı');
  await expect(page.locator('#compose-error')).toHaveText('Paylaşım yapılamadı. Tekrar deneyin.');
  await expect(page.locator('#compose-input')).toHaveValue('Üçüncü yazı');
  await expect(page.locator('#compose-photo-preview img')).toBeVisible(); // text and photo stay for the next try
  await expect.poll(files).toEqual([expect.stringMatching(/^POST/), expect.stringMatching(/^POST/), expect.stringMatching(/^DELETE/)]);
  expect(files()[2].replace('DELETE', 'POST')).toBe(files()[1]);
  await close();
});

test('düzenleme: Vazgeç eski metni getiriyor, kutu çeviriyi değil yazılan metni gösteriyor', async ({ browser }) => {
  const { page, asked, close } = await open(browser, { lang: 'de', answers: {
    'POST rpc/bb_feed': () => [post(1, { author_id: ME, content: 'Hayır' })],
    'GET comments': () => [{ id: COMMENT, author_id: ME, author: AYSE, content: 'Evet', image_urls: [], created_at: '2026-12-20T10:00:00Z' }],
  } });
  const own = card(page, post(1).id), box = own.locator('textarea');
  await act(own, 'edit').click();
  await expect(box).toHaveValue('Hayır');
  await box.fill('Başka');
  await act(own, 'cancel-edit').click();
  await expect(own.locator('.post-body')).toHaveText('Hayır');
  await act(own, 'edit').click();
  await box.fill('Belki');
  await own.locator('.post-edit [type="submit"]').click();
  await expect(own.locator('.post-body')).toHaveText('Belki');
  expect(asked.at(-1)).toMatchObject({ name: 'PATCH posts', body: { content: 'Belki' } });
  await own.locator('.post-body').click(); // the text opens the comments
  await act(own.locator('[data-comment-id]'), 'edit').click();
  await expect(box).toHaveValue('Evet');
  await close();
});

test('yarım kalan yorum düzenlemesi, başka yorum gönderilince kaybolmuyor', async ({ browser }) => {
  const mine = (n, content) => ({ id: `${COMMENT.slice(0, -1)}${n}`, author_id: ME, author: AYSE, content, image_urls: [], created_at: `2026-12-20T1${n}:00:00Z` });
  const { page, close } = await open(browser, { answers: {
    'POST rpc/bb_feed': () => [post(1)], 'GET comments': () => [mine(1, 'Birinci'), mine(2, 'İkinci')], 'POST comments': (b) => [{ ...mine(3, b.content) }],
  } });
  const own = card(page, post(1).id), rows = own.locator('[data-comment-id]'), box = rows.first().locator('textarea');
  await act(own, 'comments').click();
  await act(rows.first(), 'edit').click();
  await box.fill('Birinci, düzeltiyorum');
  await own.locator('.comment-form [name=text]').fill('Üçüncü');
  await own.locator('.comment-form [type=submit]').click();
  await expect(rows).toHaveCount(3);
  await expect(box).toHaveValue('Birinci, düzeltiyorum');
  await rows.first().locator('[type=submit]').click();
  await expect(rows.locator('.comment-content-text')).toHaveText(['Birinci, düzeltiyorum', 'İkinci', 'Üçüncü']);
  await expect(own.locator('textarea')).toHaveCount(0);
  await close();
});

test('paylaşım giderken kutuya yazılamıyor, yazılan kaybolmuyor', async ({ browser }) => {
  let done;
  const { page, close } = await open(browser, { answers: { 'POST posts': async (b) => { await new Promise((r) => { done = r; }); return [post(9, b)]; } } });
  const box = page.locator('#compose-input'), send = page.locator('#compose-submit-btn');
  await box.fill('Merhaba komşular');
  await page.locator('#compose-category').selectOption({ index: 1 });
  await send.click();
  await expect(send).toBeDisabled();
  await expect(box).not.toBeEditable();
  await expect(page.locator('#compose-category')).toBeDisabled();
  await expect.poll(() => typeof done).toBe('function');
  done();
  await expect(send).toBeEnabled();
  await expect(box).toBeEditable();
  await expect(box).toHaveValue('');
  await expect(page.locator('.post-body').first()).toHaveText('Merhaba komşular');
  await close();
});

test('paylaşılan bağlantı telefonda doğrudan gönderiyi gösteriyor', async ({ browser }) => {
  const { page, log, asked, feed, close } = await open(browser, { path: `mahallem.html?post=${POST(1)}`, width: 375 });
  const shared = card(page, POST(1));
  await expect(shared).toBeInViewport();
  expect(asked.some((q) => /community_news|campaigns/.test(q.name))).toBe(false); // nothing is loaded above it
  await act(shared, 'edit').click();
  await expect(shared.locator('textarea')).toBeFocused();
  await act(shared, 'cancel-edit').click();
  await shared.locator('.post-body').click();
  await expect(shared.locator('[data-comment-id]')).toHaveCount(3);
  expect(log.left).toEqual([]);
  await page.locator('#tier-filter [data-tier="germany"]').click(); // a filter leads back to the list
  await expect(page.locator('.post-card')).toHaveCount(3);
  expect(feed().at(-1)).toMatchObject({ p_area: 'germany', p_post: null });
  expect(page.url()).not.toContain('post=');
  await close();

  const gone = await open(browser, { path: 'mahallem.html?post=yok' });
  await expect(gone.page.locator('#posts-feed')).toContainText('Gönderi bulunamadı');
  expect(gone.feed()).toEqual([]);
  await gone.close();
});

test('bildirim yalnız bu sitenin sayfalarını açıyor', async ({ browser }) => {
  const links = ['https://example.org/giris', 'javascript:void(document.title=1)', '//example.org', 'messages.html?conv=1'];
  const { page, log, close } = await open(browser, { answers: {
    'GET notifications': () => links.map((link, i) => ({ id: `7777777${i}-7777-4777-8777-777777777777`, title: `Bildirim ${i}`, body: 'Metin', link, is_read: false, created_at: '2026-12-20T10:00:00Z' })),
  } });
  for (let i = 0; i < links.length; i++) {
    await page.locator('#notif-bell-btn').click();
    await page.locator('#notif-list .notif-item').nth(i).click();
    await page.waitForTimeout(200);
    await page.locator('#feed-status').click(); // closes the list
  }
  await expect.poll(() => log.left).toEqual(['/messages.html?conv=1']);
  await expect.poll(() => log.writes.filter((w) => w.startsWith('PATCH /rest/v1/notifications')).length).toBe(4); // read
  expect(await page.title()).not.toBe('1');
  await close();
});

test('çeviri: altında yapay zekâ notu var, sınır dolunca sebebi yazıyor', async ({ browser }) => {
  const { page } = await open(browser, { answers: { 'POST rpc/bb_feed': () => [post(1), post(2)] } }); // two texts: the same one would not be sent again
  const sent = [];
  let limit = false;
  await page.route(/functions\/v1\/abibot-chat/, (route) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
    sent.push(route.request().postDataJSON());
    return limit ? route.fulfill({ status: 429, headers, json: { error: 'request_limit' } }) : route.fulfill({ status: 200, headers, json: { answer: 'Beispieltext' } });
  });
  const translate = (where) => expect(async () => { // scrolling closes the menu: open it again then
    const german = where.locator('.msg-translate-opt', { hasText: 'Almanca' }).first();
    if (!await german.isVisible()) await where.locator('.msg-translate-btn').first().click();
    await german.click({ timeout: 1000 });
  }).toPass();

  const mine = card(page, post(1).id), other = card(page, post(2).id);
  await translate(mine);
  await expect(mine.locator('.msg-translation-text')).toHaveText('Beispieltext');
  await expect(mine.locator('.msg-translation-note')).toContainText('yapay zeka ile yapıldı');
  expect(sent).toEqual([{ mode: 'translate', lang: 'de', text: (await mine.locator('.post-body').innerText()).trim() }]);

  limit = true;
  await translate(other);
  await expect(other.locator('.msg-translation-text')).toHaveText('Bugünlük istek sınırına ulaştın.');
});

test('Almanca modda düğmeler Almanca, üyelerin yazdıkları olduğu gibi', async ({ browser }) => {
  const day = new Date(Date.now() + 864e5).toISOString().slice(0, 10), month = new Date(`${day}T00:00:00`).toLocaleDateString('de-DE', { month: 'long' }).slice(0, 3);
  const EYLUL = { first_name: 'Eylül', last_name: '', avatar_url: null }; // as a word the dictionary makes "September" of it
  const { page, asked, close } = await open(browser, { lang: 'de', answers: {
    'POST rpc/bb_feed': () => [post(1, { author: EYLUL, content: 'Satıldı', tags: ['Hayır'], last_comments: [{ id: COMMENT, author: EYLUL, content: 'Evet' }] })],
    'GET profiles_public': () => [{ id: OTHER, ...EYLUL, city: 'Berlin' }],
    'GET follows': () => [],
    'GET webinars': () => [],
    'GET events': () => [{ id: 'e1', title: 'Kahvaltı', event_date: day, event_note: '10:30 – 12:00', venue: 'Park', city: 'Berlin', created_at: day }],
    'GET community_news': () => [{ id: 1, kind: 'news', title_tr: 'Haber', title_de: 'Nachricht aus Berlin', pinned: false, sponsored: false }],
  } });
  const only = page.locator('.post-card');
  await expect(only.locator('.post-name')).toHaveText('Eylül');
  await expect(only.locator('.post-body')).toHaveText('Satıldı');
  await expect(only.locator('.trend-tag')).toHaveText('#Hayır');
  await expect(only.locator('.cp-text')).toHaveText('Eylül Evet');
  await expect(only.locator('.post-type-badge')).toContainText('Steuer');
  await expect(page.locator('#bbt-card')).toContainText('Nachricht aus Berlin');
  await expect(page.locator('#bbt-card .bbt-db')).toHaveText([`${+day.slice(8)}${month}`]);
  await expect(page.locator('#bbt-card .bbt-ls')).toHaveText(['10:30 · Park, Berlin']);
  const follow = act(page.locator('#new-members-list'), 'follow');
  await expect(page.locator('#new-members-list .nu-name')).toHaveText('Eylül');
  for (const word of ['Folgen', 'Folge ich ✓']) { // the button knows its state without reading its own words
    await follow.evaluate((b, w) => { b.textContent = w; }, word);
    await follow.click();
    await expect(follow).toBeEnabled();
  }
  expect(asked.filter((q) => /follows$/.test(q.name) && !/GET|HEAD/.test(q.name)).map((q) => q.name)).toEqual(['POST follows', 'DELETE follows']);
  await close();
});

// Found on the live site: the card asked with the clock of the device, but a new entry starts with the clock of the database.
test('yeni gündem ve kampanya hemen görünüyor, cihazın saati geri kalsa da', async ({ browser }) => {
  const rows = { community_news: [], campaigns: [] };
  const time = (condition) => { const at = condition.slice(condition.indexOf('.') + 1); return at === 'now' ? Date.now() : Date.parse(at); }; // like the database: "now" is its own clock
  const answers = { 'POST rpc/bb_is_news_editor': () => true, 'GET businesses': () => [{ id: 'b1', name: 'Fırın', category: 'saglik', city: 'Berlin' }] };
  for (const [name, list] of Object.entries(rows)) {
    answers[`GET ${name}`] = (body, query) => list.filter((r) => r.starts_at <= time(query.get('starts_at')) && r.expires_at > time(query.get('expires_at')));
    answers[`POST ${name}`] = (body) => { list.push({ id: list.length + 1, ...body, starts_at: Date.now(), expires_at: Date.parse(body.expires_at) }); return list.slice(-1); };
  }
  const { page, close } = await open(browser, { answers });
  await page.clock.setFixedTime(Date.now() - 60000); // the device is one minute late
  await page.locator('#bbt-toggle').click();
  await page.locator('#bbt-ttr').fill('Yeni haber');
  await page.locator('.bbt-save').click();
  await expect(page.locator('#bbt-card .bbt-item .bbt-ttl')).toHaveText(['Yeni haber']);
  await page.locator('[data-add="c"]').click();
  await page.locator('#bbp-biz').selectOption('b1');
  await page.locator('#bbp-ttr').fill('Yeni indirim');
  await page.locator('[data-form="c"] .bbp-save').click();
  await expect(page.locator('.bbc-tile')).toContainText(['Yeni indirim']);
  await close();
});

test('ücretli tanıtım her yerde işaretli; işletmenin türü seçilen dilde yazıyor; webinarın sunucusu görünüyor', async ({ browser }) => {
  for (const [lang, mark, choice, kinds] of [['tr', 'Anzeige / Reklam', 'Editörün seçimi', ['Doktor · Berlin', 'Eğitim · Berlin']], ['de', 'Anzeige', 'Redaktionelle Auswahl', ['Arzt · Berlin', 'Bildung · Berlin']]]) {
    const news = (id, more) => ({ id, kind: 'news', title_tr: 'Başlık', title_de: 'Titel', pinned: false, sponsored: false, ref_id: null, ...more });
    const { page, close } = await open(browser, { lang, answers: {
      'GET community_news': () => [news(1, { sponsored: true }), news(2), news(3, { kind: 'business', ref_id: 'b1', sponsored: true }), news(4, { kind: 'expert', ref_id: 'u1' })],
      'GET businesses': () => [{ id: 'b1', name: 'Fırın', category: 'saglik', city: 'Berlin' }, { id: 'b2', name: 'Berber', category: 'egitim', city: 'Berlin' }],
      'GET experts_public': () => [{ id: 'u1', ...AYSE, title: 'Avukat' }],
      'GET campaigns': () => [{ id: 1, business_id: 'b1', title_tr: 'İndirim', title_de: 'Rabatt', sponsored: true, expires_at: '2027-01-12T10:00:00Z' }],
      'GET classified_listings': () => [{ id: 'c1', title: 'Masa', price: 90, city: 'Tüm Almanya', photos: [] }],
      'GET events': () => [],
      'GET webinars': () => [{ id: 1, title: 'Vergi', host_name: 'Can Demir', event_date: '2027-01-12', event_time: '19:00:00' }],
    } });
    await expect(page.locator('#bbt-card .bbt-item')).toHaveCount(2); // introductions stand further down, with the name from the profile
    await expect(page.locator('#bbt-card .bbt-kind .bbt-tg')).toHaveText([mark]);
    await expect(page.locator('#bbt-card .bbt-ls')).toHaveText(['19:00 · Can Demir']);
    await expect(page.locator('.bbc-tile .bbc-ad')).toHaveText([mark]);
    const tiles = page.locator('#bbp-block .bbp-card');
    await expect(tiles).toHaveCount(2); // nobody twice
    await expect(tiles.first()).toContainText('Fırın');
    await expect(tiles.locator('.bbp-sub')).toHaveText(kinds); // not the key from the database
    await expect(tiles.locator('.bbp-bdg')).toHaveText([mark]);
    await page.locator('[data-tab="exp"]').click();
    await expect(tiles).toHaveCount(1);
    await expect(tiles.locator('.bbp-bdg')).toHaveText([choice]);
    await page.locator('[data-tab="ls"]').click();
    await expect(tiles.locator('.bbp-sub')).toHaveText([lang === 'de' ? '€90 · Ganz Deutschland' : '€90 · Tüm Almanya']);
    await close();
  }
});

test('şehrini yazmayan üye sayfada kalıyor ve bütün yerleri görüyor', async ({ browser }) => {
  const { page, feed, landedOn, close } = await open(browser, { answers: { 'GET profiles': () => [{ first_name: 'Ali', last_name: "O'Neil", city: null, country: 'de', status: 'approved', is_admin: false, onboarding_completed: true }] } });
  expect(landedOn()).toBe('mahallem.html');
  await expect(page.locator('#sidebar-name')).toHaveText("Ali O'Neil");
  await expect(page.locator('#filter-city')).toBeHidden();
  await expect(page.locator('#tier-filter .active')).toHaveAttribute('data-tier', 'europe');
  await expect(page.locator('.post-card')).toHaveCount(3);
  expect(feed().length).toBe(1);
  await close();
});

test('beğeni sayısı sıfırın altına inmiyor; kaydedilemeyen işlem söyleniyor', async ({ browser }) => {
  let refuse = false;
  const { page, close } = await open(browser, { answers: {
    'POST rpc/bb_feed': () => [post(1, { liked: true, likes_count: 0 })],
    'POST post_bookmarks': () => (refuse ? FAIL : undefined),
  } });
  const only = card(page, post(1).id), like = act(only, 'like'), save = act(only, 'save');
  await like.click();
  await expect(like).toHaveText('👍 Beğen 0');
  await expect(like).toHaveAttribute('aria-pressed', 'false');
  await like.click();
  await expect(like).toHaveText('👍 Beğen 1');
  refuse = true;
  await save.click();
  await expect(page.getByText('Kaydedilemedi, tekrar dener misin?')).toBeVisible();
  await expect(save).toHaveAttribute('aria-pressed', 'false');
  await close();
});

test('başka sekmede beğenilmiş gönderi yine beğenilebiliyor; takipten çıkma hatası kendi cümlesiyle', async ({ browser }) => {
  const NEIGHBOUR = { id: OTHER, first_name: 'Ayşe', last_name: 'Yılmaz', city: 'Örnek city', avatar_url: null };
  const { page, close } = await open(browser, { answers: {
    'POST rpc/bb_feed': () => [post(1, { likes_count: 4 })],
    'GET follows': () => [{ following_id: OTHER }],
    'GET profiles_public': () => [NEIGHBOUR],
    'DELETE follows': () => FAIL,
  } });
  await page.route(/rest\/v1\/post_likes/, (route) => route.fulfill({ status: 409, headers: { 'access-control-allow-origin': '*' }, json: { code: '23505', message: 'duplicate key value' } }));
  const like = act(card(page, post(1).id), 'like');
  await like.click();
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await expect(like).toHaveText('👍 Beğen 5');
  const follow = act(page.locator('#new-members-list'), 'follow').first();
  await expect(follow).toHaveText('Takip Ediliyor ✓');
  await follow.click();
  await expect(page.getByText(/^Takipten çıkılamadı/)).toBeVisible();
  await expect(follow).toHaveText('Takip Ediliyor ✓');
  await expect(page.locator('#new-members-title')).toHaveText('👥 Yeni üyeler · Örnek city');
  await close();
});

test('yönetici kampanya ve grup ekleyebiliyor; silinemeyen kampanya yerinde kalıyor', async ({ browser }) => {
  let refuse = false;
  const { page, log, asked, close } = await open(browser, { answers: { 'POST community_groups': () => (refuse ? FAIL : undefined), 'DELETE campaigns': () => FAIL } });
  const tiles = page.locator('.bbc-tile');
  await tiles.first().locator('.bbc-x').click();
  await expect.poll(() => log.dialogs).toEqual(['Bunu kaldırmak istiyor musun?', 'Kaldırılamadı. Birazdan tekrar dene.']);
  await expect(tiles).toHaveCount(3);

  await page.locator('[data-tab="grp"]').click();
  await expect(page.locator('#bbp-block .bbp-sub').first()).toHaveText('12 üye');
  const form = page.locator('[data-form="g"]');
  const send = async () => {
    await page.locator('[data-add="g"]').click();
    await form.locator('#bbp-ntr').fill('Berlin Anneleri');
    await form.locator('#bbp-file').setInputFiles(PNG);
    await form.locator('.bbp-save').click();
  };
  await send();
  await expect(form).toBeHidden(); // saved: the block was loaded again
  expect(asked.find((q) => q.name === 'POST community_groups').body).toMatchObject({ name_tr: 'Berlin Anneleri', image_url: expect.stringMatching(`^${STORAGE}group-images/${ME}/`) });
  refuse = true;
  await send();
  await expect(form.locator('.bbp-err')).toHaveText('Kaydedilemedi. Yetki yok ya da bağlantı sorunu.');
  await expect.poll(() => log.writes.filter((w) => w.startsWith('DELETE /storage/v1/object/group-images/')).length).toBe(1); // the picture without a group
  await close();
});

test('sonradan açılan kutular da okunuyor, adı var ve telefonda taşmıyor', async ({ browser }) => {
  const AXE = fs.readFileSync(new URL('./node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
  const look = async (page) => { // the same as in gorunum.spec.mjs, which only sees the page as it opens
    await page.evaluate(AXE);
    return page.evaluate(async () => {
      const r = await axe.run(document, { resultTypes: ['violations'], runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] });
      const wide = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      const out = [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && getComputedStyle(e).position !== 'fixed');
      return [...r.violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html.replace(/\s+/g, ' ').slice(0, 140)} ${n.any[0]?.data?.contrastRatio || ''}`)), ...(wide > 1 ? [`yana kayıyor: ${wide} px, ${out.slice(0, 3).map((e) => e.outerHTML.slice(0, 80))}`] : [])];
    });
  };
  const long = 'Donaudampfschifffahrtsgesellschaft'.repeat(4);
  const answers = { 'POST rpc/bb_feed': (b) => (b.p_area === 'komsularim' ? [] : [post(1, { author_id: ME, content: long, tags: ['uzun etiket '.repeat(2)], city: long, author: { first_name: long, last_name: 'Kaya' } }), post(2)]), 'GET follows': () => [], 'POST rpc/bb_is_news_editor': () => true };
  const { page, close } = await open(browser, { width: 375, answers });
  const own = card(page, post(1).id);
  await act(own.locator('.post-actions'), 'comments').click();
  await act(own.locator('[data-comment-id]').first(), 'edit').click();
  await act(own.locator('.post-actions'), 'edit').click();
  await page.locator('#compose-photo-input').setInputFiles(PNG);
  await page.locator('#compose-input').fill('Metin');
  await page.locator('#compose-submit-btn').click(); // no topic yet: the page says so
  await page.locator('#bbt-toggle').click();
  await page.locator('[data-add="c"]').click();
  await page.locator('#bbp-block .bbp').nth(1).scrollIntoViewIfNeeded();
  await page.locator('[data-tab="grp"]').click();
  await page.locator('[data-add="g"]').click();
  expect(await look(page)).toEqual([]);

  await page.locator('#tier-filter [data-tier="komsularim"]').click();
  await expect(act(page.locator('#posts-feed'), 'follow').first()).toBeVisible();
  await page.locator('#notif-bell-btn').click();
  expect(await look(page)).toEqual([]);
  await page.locator('#nav-avatar').click();
  expect(await look(page)).toEqual([]);
  await page.evaluate(() => openInviteModal());
  expect(await look(page)).toEqual([]);
  await expect(page.getByRole('dialog', { name: 'Arkadaşını davet et' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#invite-modal')).toBeHidden();
  await close();

  const wide = await open(browser);
  await expect(act(wide.page.locator('#new-members-list'), 'follow').first()).toBeVisible();
  expect(await look(wide.page)).toEqual([]);
  await wide.close();
});

test('üyelerin yazdıkları, sonradan açılan yerlerde de yalnız yazı olarak duruyor', async ({ browser }) => {
  const { page, close } = await open(browser, { mode: 'attack', answers: { 'POST rpc/bb_is_news_editor': () => true, 'GET follows': () => [], 'POST rpc/bb_feed': (b) => (b.p_area === 'komsularim' ? [] : undefined) } });
  const nothing = () => expect.poll(() => page.evaluate(() => [...window.__ran, ...[...document.querySelectorAll('[data-xq]')].map((e) => e.outerHTML.slice(0, 80))])).toEqual([]);
  for (const n of [1, 2, 3]) {
    await act(card(page, POST(n)).locator('.post-actions'), 'comments').click();
    await expect(card(page, POST(n)).locator('[data-comment-id]')).toHaveCount(3);
  }
  await act(card(page, POST(1)).locator('.post-actions'), 'edit').click();
  await act(page.locator(`[data-comment-id="${COMMENT}"]`).first(), 'edit').click();
  await nothing();
  for (const tab of ['biz', 'exp', 'ev', 'ls', 'grp']) { await page.locator(`[data-tab="${tab}"]`).click(); await nothing(); }
  await page.locator('[data-add="c"]').click();
  await expect(page.locator('#bbp-biz option')).toHaveCount(4);
  await page.locator('#bbt-toggle').click();
  await page.locator('#bbt-kind').selectOption('expert');
  await expect(page.locator('#bbt-ref option')).toHaveCount(4);
  await page.locator('#notif-bell-btn').click();
  await expect(page.locator('#notif-list .notif-item')).toHaveCount(3);
  await page.locator('#tier-filter [data-tier="komsularim"]').click();
  await expect(act(page.locator('#posts-feed'), 'follow')).toHaveCount(3);
  await act(page.locator('#trending-tags'), 'tag').first().click();
  await expect(page.locator('.post-card')).toHaveCount(3);
  await nothing();
  await close();
});
