// Tests for "Görüşler" (blog, blog-post, blog-admin, gorus-gonder, api/gorus.js), the contact form and the newsletter form.
import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';
import { visit } from './lib/visit.mjs';
import { ME, OTHER } from './lib/fake-supabase.mjs';
import { STORAGE } from './lib/answers/mahallem.mjs';
import { VIDEO, comment, database, member, post, refuse, submission } from './lib/answers/blog.mjs';

const FAIL = refuse('fake failure', 'XX000', 500), DONE = { status: 201, json: null };
const OFF = 'no connection';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// Opens a page. "tables" are really changed, "answers" come before them: { 'POST blog_posts': (query, body) => FAIL, OFF, rows, … or undefined }.
// asked: every question, sent: every change ('POST blog_posts', 'POST functions/newsletter', 'POST storage/object/blog-images'),
// out: every address of another company, all of them from the first moment on
async function open(browser, path, { tables = {}, answers = {}, ...options } = {}) {
  const asked = [], sent = [], out = [], db = database(tables);
  const early = {
    newContext: async (o) => {
      const context = await browser.newContext(o), make = context.newPage.bind(context);
      context.newPage = async () => {
        const page = await make();
        page.on('request', (r) => { if (!/^(http:\/\/127\.0\.0\.1|https:\/\/[^/]+\.supabase\.co\/|data:|blob:)/.test(r.url())) out.push(r.url()); });
        await page.route(/\.supabase\.co\/(rest|storage|functions)\/v1\//, async (route) => {
          const req = route.request(), url = new URL(req.url()), method = req.method();
          if (method === 'OPTIONS') return route.fallback();
          if (/\/object\/public\//.test(url.pathname)) return /kayip/.test(url.pathname) ? route.fulfill({ status: 404 }) : route.fulfill({ contentType: 'image/png', body: PNG });
          const name = url.pathname.replace(/^\/(rest\/v1\/)?/, '').replace('/v1/', '/').replace(/(object\/[^/]+)\/.*/, '$1');
          let body = null;
          try { body = JSON.parse(req.postData() || 'null'); } catch { /* a file */ }
          (/GET|HEAD/.test(method) ? asked : sent).push({ name: `${method} ${name}`, query: url.searchParams, body, login: req.headers().authorization, prefer: req.headers().prefer || '', path: url.pathname });
          let answer = answers[`${method} ${name}`] && await answers[`${method} ${name}`](url.searchParams, body);
          if (answer === undefined && tables[name]) answer = db(method, name, url.searchParams, body);
          if (answer === undefined) return route.fallback();
          if (answer === OFF) return route.abort();
          if (Array.isArray(answer)) answer = { json: answer };
          if (/pgrst\.object/.test(req.headers().accept || '') && Array.isArray(answer.json)) answer = answer.json.length === 1 ? { ...answer, json: answer.json[0] } : refuse('0 rows', 'PGRST116', 406);
          const headers = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', 'content-range': `*/${answer.count ?? 0}` };
          return route.fulfill({ status: answer.status || 200, headers, json: answer.json }).catch(() => {}); // the page may be closed by now
        });
        return page;
      };
      return context;
    },
  };
  return { ...await visit(early, { path, ...options }), asked, sent, out, tables };
}
const to = (calls, name) => calls.filter((c) => c.name === name);
const twice = (locator) => locator.evaluate((e) => { e.click(); e.click(); });
// From now on the page is told "no" (false), "yes" (true) or this text; the questions come back from said()
const reply = (page, value) => page.evaluate((v) => { window.__asked = []; window.confirm = window.prompt = (text) => { window.__asked.push(text); return v; }; }, value);
const said = (page) => page.evaluate(() => window.__asked);
const button = (where, name) => where.getByRole('button', { name, exact: true });

// ── Reading: blog.html and blog-post.html ──

test('liste: sayfa açılınca başka firmaya istek gitmiyor; yalnız bizdeki kapaklar gösteriliyor, diğerleri işaret alıyor', async ({ browser }) => {
  const own = `${STORAGE}blog-images/a.jpg`;
  const { page, out, close } = await open(browser, 'blog.html', { loggedIn: false, tables: { blog_posts: [
    post(1, { media_type: 'video', youtube_id: VIDEO }), post(2, { media_type: 'video', youtube_id: VIDEO, cover_url: `https://i.ytimg.com/vi/${VIDEO}/hqdefault.jpg` }), post(3, { cover_url: own }),
    post(4, { media_type: 'audio', embed_url: 'https://open.spotify.com/episode/abc' }), post(5, { cover_url: `${STORAGE}blog-images/kayip.jpg` }),
  ] } });
  await expect(page.locator('.post-card')).toHaveCount(5);
  await expect(page.locator('.post-card .cover-fallback')).toHaveText(['🎬', '🎬', '🎧', '✍️']);
  expect(await page.locator('.post-card img').evaluateAll((list) => list.map((i) => i.src))).toEqual([own]);
  expect(out).toEqual([]);
  await close();
});

for (const [kind, more, name, player] of [
  ['YouTube', { media_type: 'video', youtube_id: VIDEO }, 'Videoyu oynat', `https://www.youtube-nocookie.com/embed/${VIDEO}?autoplay=1&rel=0`],
  ['Spotify', { media_type: 'audio', embed_url: 'https://open.spotify.com/episode/abc' }, 'Bölümü dinle', 'https://open.spotify.com/embed/episode/abc'],
  ['Apple Podcasts', { media_type: 'audio', embed_url: 'https://podcasts.apple.com/de/podcast/x/id1?i=2' }, 'Bölümü dinle', 'https://embed.podcasts.apple.com/de/podcast/x/id1?i=2'],
]) {
  test(`yazı: ${kind} oynatıcısı ancak düğmesine basınca yükleniyor`, async ({ browser }) => {
    const { page, out, close } = await open(browser, 'blog-post.html?slug=yazi-1', { loggedIn: false, tables: { blog_posts: [post(1, { cover_url: 'https://i.ytimg.com/vi/x/0.jpg', ...more })] } });
    const play = page.locator('#p-play');
    await expect(play).toContainText(name);
    await expect(play).toContainText(kind);
    await expect(page.locator('#post-area img, iframe')).toHaveCount(0);
    expect(out).toEqual([]);
    await play.click();
    await expect(page.locator('.p-embed iframe')).toHaveAttribute('src', player);
    await expect.poll(() => out).toEqual([player]);
    await close();
  });
}

test('yazı: ses dosyası dinlemeden önce yüklenmiyor; tanınmayan hizmet yalnız bağlantı; bozuk adres hiç gösterilmiyor', async ({ browser }) => {
  for (const [more, found] of [
    [{ audio_url: 'https://ses.example.com/a.mp3', duration_seconds: 754 }, 'audio[preload="none"][src="https://ses.example.com/a.mp3"]'], [{ embed_url: 'https://podcast.example.com/1' }, 'a[href="https://podcast.example.com/1"]'],
    [{ embed_url: 'javascript:__x(1)', audio_url: 'http://ses.example.com/a.mp3' }, null],
  ]) {
    const { page, out, close } = await open(browser, 'blog-post.html?slug=yazi-1', { loggedIn: false, tables: { blog_posts: [post(1, { media_type: 'audio', ...more })] } });
    await expect(page.locator('#post-area h1')).toBeVisible();
    await expect(page.locator('.p-media')).toHaveCount(found ? 1 : 0);
    if (found) await expect(page.locator(`.p-media ${found}`)).toHaveCount(1);
    if (more.duration_seconds) await expect(page.locator('.p-media')).toContainText('🎧 13 dk');
    expect(out).toEqual([]);
    await close();
  }
});

test('taslak: ziyaretçi ve üye yalnız yayındakini soruyor ve "bulunamadı" görüyor; yönetici TASLAK yazısıyla görüyor, yorumsuz', async ({ browser }) => {
  const draft = () => [post(1, { slug: 'taslak', is_published: false })];
  for (const loggedIn of [false, true]) {
    const { page, asked, close } = await open(browser, 'blog-post.html?slug=taslak', { loggedIn, tables: { blog_posts: draft(), profiles: [member()] } });
    await expect(page.getByText('Bu içerik bulunamadı ya da yayından kaldırıldı.')).toBeVisible();
    expect(to(asked, 'GET blog_posts').map((q) => q.query.get('is_published'))).toEqual(['eq.true']);
    await close();
  }
  const list = await open(browser, 'blog.html', { loggedIn: false, tables: { blog_posts: draft() } });
  expect(to(list.asked, 'GET blog_posts').map((q) => q.query.get('is_published'))).toEqual(['eq.true']);
  await list.close();
  const { page, close } = await open(browser, 'blog-post.html?slug=taslak', { tables: { blog_posts: draft(), profiles: [member({ is_admin: true })] } });
  await expect(page.locator('#post-area')).toContainText('TASLAK');
  await expect(page.locator('#post-area h1')).toHaveText('Yazı 1');
  await expect(page.locator('#c-sec, .share').filter({ visible: true })).toHaveCount(0);
  await close();
});

test('yüklenemeyen liste ve yazı bunu söylüyor, "Tekrar dene" ile açılıyor; "bulunamadı" ya da "henüz yok" demiyor', async ({ browser }) => {
  for (const [path, found] of [['blog.html', '.post-card'], ['blog-post.html?slug=yazi-1', '#post-area h1']]) {
    let broken = true;
    const { page, close } = await open(browser, path, { loggedIn: false, tables: { blog_posts: [post(1)] }, answers: { 'GET blog_posts': () => (broken ? FAIL : undefined) } });
    await expect(page.getByRole('alert').filter({ hasText: 'Yüklenemedi' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/bulunamadı|Henüz içerik/);
    broken = false;
    await button(page, 'Tekrar dene').click();
    await expect(page.locator(found)).toContainText('Yazı 1');
    await close();
  }
});

test('yazının gövdesi: yalnız birkaç işaret biçim oluyor, geri kalanı metin; https bağlantısı noktalamayı yutmuyor, liste satırı kaybolmuyor', async ({ browser }) => {
  const body = ['## Başlık', '### Alt başlık', 'Bir **kalın** kelime <img src=x onerror=__x(1)> <script>__x(2)</script>\nyeni satır', '- ilk madde\n  devamı\n- ikinci', '> alıntı',
    'Bak (https://ornek.de/a_(b)). Eski http://ornek.de ve javascript:__x(3) ile "https://ornek.de/x?a=1&b=2", tamam.'].join('\n\n');
  const { page, close } = await open(browser, 'blog-post.html?slug=yazi-1', { loggedIn: false, tables: { blog_posts: [post(1, { body })] } });
  const got = await page.locator('.p-body').evaluate((e) => ({
    tags: [...new Set([...e.querySelectorAll('*')].map((x) => x.tagName))].sort(), links: [...e.querySelectorAll('a')].map((a) => [a.getAttribute('href'), a.textContent]),
    items: [...e.querySelectorAll('li')].map((x) => x.innerText.replace(/\s+/g, ' ')), text: e.textContent, ran: window.__ran,
  }));
  expect(got.tags).toEqual(['A', 'BLOCKQUOTE', 'BR', 'H2', 'H3', 'LI', 'P', 'STRONG', 'UL']);
  expect(got.links).toEqual([['https://ornek.de/a_%28b%29', 'https://ornek.de/a_(b)'], ['https://ornek.de/x?a=1&b=2', 'https://ornek.de/x?a=1&b=2']]);
  expect(got.items).toEqual(['ilk madde devamı', 'ikinci']);
  for (const text of ['<script>__x(2)</script>', 'Bak (https://ornek.de/a_(b)). Eski http://ornek.de ve javascript:__x(3) ile "https://ornek.de/x?a=1&b=2", tamam.']) expect(got.text).toContain(text);
  expect(got.ran).toEqual([]);
  await close();
});

// ── Comments ──
const ARTICLE = 'blog-post.html?slug=yazi-1';
const talk = (more, me) => ({ blog_posts: [post(1)], blog_comments: [comment(1, { user_id: ME }), comment(2), comment(3, { user_id: 'gone' })], profiles: [member(me)], profiles_public: [member(), { ...member(), id: OTHER, first_name: 'Ayşe' }], ...more });

test('yorum: kendi yorumunu siliyor, başkasınınkini bildiriyor; hesabı silinen kişi "Eski üye"', async ({ browser }) => {
  const { page, sent, asked, close } = await open(browser, ARTICLE, { tables: talk() });
  const item = (text) => page.locator('.c-item').filter({ hasText: text });
  await expect(page.locator('.c-name')).toHaveText(['Test Uye', 'Ayşe Uye', 'Eski üye']);
  await expect(page.locator('.c-item [data-act]')).toHaveText(['Sil', 'Bildir', 'Bildir']);
  expect(to(asked, 'GET profiles').every((q) => q.query.get('id') === `eq.${ME}`)).toBe(true); // names of others: profiles_public
  await button(item('Yorum 2'), 'Bildir').click();
  await page.getByRole('dialog').getByRole('combobox').selectOption({ index: 1 });
  await page.getByRole('dialog').getByRole('button', { name: 'Gönder' }).click();
  await expect.poll(() => to(sent, 'POST rpc/bb_report').map((s) => [s.body.p_type, s.body.p_id])).toEqual([['blog_comment', '2']]);
  await page.getByRole('button', { name: 'Tamam' }).click();
  await reply(page, false);
  await button(item('Yorum 1'), 'Sil').click();
  expect(await said(page)).toHaveLength(1);
  expect(to(sent, 'DELETE blog_comments')).toEqual([]);
  await reply(page, true);
  await button(item('Yorum 1'), 'Sil').click();
  await expect(item('Yorum 1')).toHaveCount(0);
  await expect(page.locator('#c-head')).toHaveText('Yorumlar (2)');
  expect(to(sent, 'DELETE blog_comments').map((s) => s.query.get('id'))).toEqual(['eq.1']);
  await close();
});

test('yorum: gönderilemeyince sebebi yazıyor, metin duruyor; gönderilince bir kere kaydediliyor ve bu yazıyor', async ({ browser }) => {
  let answer;
  const { page, sent, close } = await open(browser, ARTICLE, { tables: talk(), answers: { 'POST blog_comments': () => answer } });
  const text = page.locator('#c-input'), send = page.locator('#c-send'), msg = page.locator('#c-msg');
  await text.fill('Uzun uzun yazdım.');
  for (const [given, sentence] of [
    [OFF, 'Yorumun gönderilemedi. İnternetini kontrol edip tekrar dene.'], [FAIL, 'Yorumun kabul edilmedi. Sayfayı yenileyip tekrar dene; yine olmazsa support@bizdenbize.com adresine yaz.'],
    [refuse('blog_comments_body', '23514'), 'Yorum boş olamaz ve 2000 karakteri geçemez.'], [refuse('Çok hızlı yazıyorsun.'), 'Çok hızlı yazıyorsun.'],
  ]) {
    answer = given;
    await send.click();
    await expect(msg).toHaveText(sentence);
    await expect(text).toHaveValue('Uzun uzun yazdım.');
    await expect(send).toBeEnabled();
  }
  await expect.poll(() => page.evaluate(() => localStorage.getItem('bb_draft_yorum_1'))).toContain('Uzun uzun');
  answer = undefined;
  await twice(send);
  await expect(msg).toHaveText('Yorumun yayınlandı.');
  await expect(page.locator('.c-item')).toHaveCount(4);
  await expect(text).toHaveValue('');
  await expect(msg).toHaveText('Yorumun yayınlandı.'); // still there after the list was drawn again
  expect(to(sent, 'POST blog_comments').slice(4).map((s) => s.body)).toEqual([{ post_id: 1, user_id: ME, body: 'Uzun uzun yazdım.' }]);
  expect(await page.evaluate(() => localStorage.getItem('bb_draft_yorum_1'))).toBeNull();
  await close();
});

test('yorum: yarım kalan metin sayfa yeniden açılınca geri geliyor', async ({ browser }) => {
  const { page, close } = await open(browser, 'hakkimizda.html', {});
  await page.evaluate(() => localStorage.setItem('bb_draft_yorum_1', JSON.stringify({ t: Date.now(), v: { 'c-input': 'Yarım kalan yorum' } })));
  const kept = await page.context().storageState();
  await close();
  const again = await open({ newContext: (o) => browser.newContext({ ...o, storageState: kept }) }, ARTICLE, { tables: talk() });
  await expect(again.page.locator('#c-input')).toHaveValue('Yarım kalan yorum');
  await expect(again.page.locator('#c-count')).toHaveText('17 / 2000');
  await again.close();
});

test('yorum: kapatılan hesap itiraz yolunu görüyor, ziyaretçinin giriş bağlantısı bu yazıya dönüyor, yorumlar yüklenemezse bu yazıyor', async ({ browser }) => {
  const closed = await open(browser, ARTICLE, { tables: talk({}, { status: 'banned' }) });
  await expect(closed.page.locator('#c-gate')).toContainText('Hesabın kapatılmış. Bu karara itiraz etmek istersen support@bizdenbize.com adresine yaz.');
  await expect(closed.page.locator('#c-input, .c-item')).toHaveCount(0);
  await closed.close();
  const visitor = await open(browser, ARTICLE, { loggedIn: false, tables: talk() });
  await expect(visitor.page.locator('#c-gate a')).toHaveAttribute('href', '/login.html?redirect=blog-post.html%3Fslug%3Dyazi-1');
  await expect(visitor.page.locator('nav .nav-login')).toHaveAttribute('href', '/login.html?redirect=blog-post.html%3Fslug%3Dyazi-1');
  await visitor.close();
  let broken = true;
  const { page, close } = await open(browser, ARTICLE, { tables: talk(), answers: { 'GET blog_comments': () => (broken ? FAIL : undefined) } });
  await expect(page.locator('#c-list')).toContainText('Yüklenemedi');
  await page.locator('#c-input').fill('Bu metin kalmalı');
  broken = false;
  await button(page.locator('#c-list'), 'Tekrar dene').click();
  await expect(page.locator('.c-item')).toHaveCount(3);
  await expect(page.locator('#c-input')).toHaveValue('Bu metin kalmalı');
  await close();
});

test('yönetici yorumu gizliyor ve geri getiriyor; kaldırırken yazılan gerekçe veritabanına gidiyor, gerekçesiz kaldırılmıyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, ARTICLE, { tables: talk({}, { is_admin: true }) });
  const item = page.locator('.c-item').filter({ hasText: 'Yorum 2' });
  await button(item, '🚫 Gizle').click();
  await expect(item).toHaveCount(0);
  await page.locator('#c-toggle-hidden').click();
  await expect(page.locator('#c-toggle-hidden')).toHaveText('Gizlenenleri gizle');
  await button(item, '↩︎ Geri getir').click();
  await expect(item).not.toContainText('gizlendi');
  expect(to(sent, 'PATCH blog_comments').map((s) => [s.query.get('id'), s.body])).toEqual([['eq.2', { status: 'hidden' }], ['eq.2', { status: 'visible' }]]);
  await reply(page, '  ');
  await button(item, '🗑 Kaldır').click();
  expect(await said(page)).toEqual(['Neden kaldırılıyor? Yazan kişi bu açıklamayı görür.']);
  expect(to(sent, 'POST rpc/bb_admin_remove_content')).toEqual([]);
  await reply(page, 'Hakaret içeriyor');
  await button(item, '🗑 Kaldır').click();
  await expect.poll(() => to(sent, 'POST rpc/bb_admin_remove_content').map((s) => s.body)).toEqual([{ p_type: 'blog_comment', p_id: '2', p_reason: 'Hakaret içeriyor' }]);
  await close();
});

// ── The contact form ──
async function contact(browser, answers, more = '') {
  const v = await open(browser, `iletisim.html${more}`, { loggedIn: false, answers: { 'POST contact_messages': () => DONE, 'POST functions/notify-user': () => ({ json: { ok: true } }), ...answers } });
  await v.page.locator('#c-name').fill('Ayşe Yılmaz');
  await v.page.locator('#c-email').fill('ayse@example.com');
  await v.page.locator('#c-message').fill('Merhaba, bir sorum var.');
  return v;
}

test('iletişim: mesaj iki yoldan birine ulaştıysa "iletildi" yazıyor; çift tıklama bir mesaj', async ({ browser }) => {
  for (const broken of ['', 'POST contact_messages', 'POST functions/notify-user']) {
    const { page, sent, close } = await contact(browser, broken ? { [broken]: () => FAIL } : {}, '?konu=paket&paket=uzman-gorunur&donem=yillik');
    await twice(button(page, 'Gönder →'));
    await expect(page.locator('#contact-success')).toBeVisible();
    await expect(page.locator('#contact-form')).toBeHidden();
    expect(to(sent, 'POST contact_messages').map((s) => [s.body, s.prefer])).toEqual([[{ name: 'Ayşe Yılmaz', email: 'ayse@example.com', subject: 'paket', message: '[Paket: Uzman · Görünür (yıllık)]\nMerhaba, bir sorum var.' }, 'return=minimal']]);
    expect(to(sent, 'POST functions/notify-user')).toHaveLength(1);
    await close();
  }
});

test('iletişim: hiçbir yere ulaşmayan mesaj "iletildi" demiyor, metin duruyor ve destek adresi yazıyor; yeniden gönderilebiliyor', async ({ browser }) => {
  let broken = true;
  const answer = () => (broken ? OFF : DONE);
  const { page, close } = await contact(browser, { 'POST contact_messages': answer, 'POST functions/notify-user': answer });
  await button(page, 'Gönder →').click();
  await expect(page.locator('#c-error')).toHaveText('Mesajın gönderilemedi. İnternetini kontrol edip tekrar dene ya da support@bizdenbize.com adresine yaz. Yazdıkların burada duruyor.');
  await expect(page.locator('#contact-success')).toBeHidden();
  await expect(page.locator('#c-message')).toHaveValue('Merhaba, bir sorum var.');
  broken = false;
  await button(page, 'Gönder →').click();
  await expect(page.locator('#contact-success')).toBeVisible();
  await close();
});

test('iletişim: saatlik sınırda veritabanının cümlesi çıkıyor, e-posta da gitmiyor; logo ve geri bağlantısı ziyaretçiyi ana sayfaya götürüyor', async ({ browser }) => {
  const sentence = 'Kısa sürede çok fazla mesaj geldi. Lütfen bir saat sonra yeniden dene.';
  const { page, sent, close } = await contact(browser, { 'POST contact_messages': () => refuse(sentence) });
  await button(page, 'Gönder →').click();
  await expect(page.locator('#c-error')).toHaveText(sentence);
  await expect(page.locator('#c-message')).toHaveValue('Merhaba, bir sorum var.');
  expect(to(sent, 'POST functions/notify-user')).toEqual([]);
  expect(await page.locator('nav a').first().getAttribute('href')).toBe('/');
  await close();
});

test('iletişim: yanlış adres ve robotların doldurduğu alan hiçbir şey göndermiyor', async ({ browser }) => {
  const { page, sent, close } = await contact(browser, {});
  await page.locator('#c-email').fill('ayse@example');
  await button(page, 'Gönder →').click();
  await expect(page.locator('#c-error')).toHaveText('Geçerli bir e-posta adresi girin.');
  await expect(page.locator('#c-email')).toBeFocused();
  await page.locator('#c-email').fill('ayse@example.com');
  await page.locator('#c-website').evaluate((e) => { e.value = 'x'; });
  await button(page, 'Gönder →').click();
  await expect(page.locator('#c-error')).toContainText('gönderilemedi');
  await expect(page.locator('#contact-success')).toBeHidden();
  expect(sent.filter((s) => /contact_messages|notify-user/.test(s.name))).toEqual([]);
  await close();
});

// ── The newsletter form ──
test('bülten: her cevap kendi cümlesini gösteriyor, adres yazılı kalıyor; başarıda yalnız "e-postana bak" deniyor', async ({ browser }) => {
  let answer;
  const { page, sent, close } = await open(browser, 'blog.html', { loggedIn: false, tables: { blog_posts: [post(1)] }, answers: { 'POST functions/newsletter': () => answer } });
  const email = page.locator('#bbn-email'), send = page.locator('#bbn-send'), msg = page.locator('#bbn-msg');
  await email.fill('ayse@example.com');
  await send.click();
  await expect(msg).toHaveText('Devam etmek için kutucuğu işaretle.');
  await page.locator('#bbn-ok').check();
  for (const [given, text] of [
    [OFF, 'Şu an gönderilemedi. İnternetini kontrol edip tekrar dene.'], [{ status: 400, json: { error: 'invalid_email' } }, 'Bu adres kabul edilmedi. Yazımını bir kontrol eder misin?'],
    [{ status: 429, json: { error: 'too_many' } }, 'Kısa sürede çok fazla istek geldi. Lütfen bir saat sonra yeniden dene.'], [{ status: 502, json: {} }, 'Şu an gönderilemedi — sorun bizde. Biraz sonra tekrar dener misin?'],
  ]) {
    answer = given;
    await send.click();
    await expect(msg).toHaveText(text);
    await expect(email).toHaveValue('ayse@example.com');
    await expect(send).toBeEnabled();
  }
  answer = { json: { ok: true } };
  await twice(send);
  await expect(page.locator('.bbn-done')).toContainText('ayse@example.com adresine bir onay bağlantısı gönderdik.');
  await expect(page.locator('.bbn-done h3')).toBeFocused();
  const calls = to(sent, 'POST functions/newsletter');
  expect(calls).toHaveLength(5);
  expect([calls[4].query.get('action'), calls[4].body]).toEqual(['subscribe', { email: 'ayse@example.com' }]);
  await close();
});

// ── A text of a reader: gorus-gonder.html ──
async function guest(browser, answers = {}, me = {}) { // only the editors may read what was sent: who asks for the row is refused
  return open(browser, 'gorus-gonder.html', { tables: { profiles: [member(me)] }, answers: { 'POST blog_submissions': (query) => (query.has('select') ? refuse('row-level security', '42501', 403) : DONE), ...answers } });
}
const LONG = 'Almanya\'daki ilk yılım. '.repeat(20).trim();

test('okur yazısı: üye gönderebiliyor (kayıt geri okunmuyor), onayladığı cümle aynen kaydediliyor, çift tıklama bir yazı', async ({ browser }) => {
  const { page, sent, close } = await guest(browser);
  await page.locator('#f-title').fill('İlk yılım');
  await page.locator('#f-body').fill(LONG);
  await page.locator('#f-ok').check();
  const words = await page.evaluate(() => document.getElementById('f-consent')?.innerText.replace(/\s+/g, ' ').trim());
  await twice(page.locator('#f-send'));
  await expect(page.getByRole('heading', { name: 'Yazın bize ulaştı' })).toBeFocused();
  const calls = to(sent, 'POST blog_submissions');
  expect(calls).toHaveLength(1);
  expect(calls[0].body).toEqual({ user_id: ME, author_name: 'Test Uye', author_email: 'test@example.com', author_note: null, title: 'İlk yılım', body: LONG, consent_text: words });
  expect(await page.evaluate(() => localStorage.getItem('bb_draft_gorus_gonder'))).toBeNull();
  await close();
});

test('okur yazısı: reddedilince ya da internet kesilince metin duruyor, sebebi yazıyor; sayfa yenilense de geri geliyor', async ({ browser }) => {
  let answer;
  const { page, close } = await guest(browser, { 'POST blog_submissions': () => answer });
  await page.locator('#f-title').fill('İlk yılım');
  await page.locator('#f-body').fill(LONG);
  await page.locator('#f-ok').check();
  for (const [given, text] of [[OFF, /gönderilemedi, ama burada duruyor/], [refuse('submission_rate_limit', 'P0001'), 'Bir saat içinde en fazla 5 yazı gönderebilirsin.'], [refuse('Bugün yazı alamıyoruz.'), 'Bugün yazı alamıyoruz.'], [refuse('row-level security', '42501', 403), /kabul edilmedi, ama burada duruyor/]]) {
    answer = given;
    await page.locator('#f-send').click();
    await expect(page.locator('#f-msg')).toHaveText(text);
    await expect(page.locator('#f-body')).toHaveValue(LONG);
    await expect(page.locator('#f-send')).toBeEnabled();
  }
  await expect.poll(() => page.evaluate(() => localStorage.getItem('bb_draft_gorus_gonder'))).toContain('ilk yılım');
  const kept = await page.context().storageState();
  await close();
  const again = await open({ newContext: (o) => browser.newContext({ ...o, storageState: kept }) }, 'gorus-gonder.html', { tables: { profiles: [member()] } });
  await expect(again.page.locator('#f-body')).toHaveValue(LONG);
  await expect(again.page.locator('#f-title')).toHaveValue('İlk yılım');
  await again.close();
});

test('okur yazısı: hesabın durumu yüklenemezse yeniden denenebiliyor; kapatılan hesap itiraz yolunu, ziyaretçi giriş bağlantısını görüyor', async ({ browser }) => {
  let broken = true;
  const { page, close } = await guest(browser, { 'GET profiles': () => (broken ? FAIL : undefined) });
  await expect(page.locator('#gate')).toContainText('Yüklenemedi');
  broken = false;
  await button(page, 'Tekrar dene').click();
  await expect(page.locator('#f-title')).toBeVisible();
  await expect(page.locator('#gate')).toBeHidden();
  await close();
  const closed = await guest(browser, {}, { status: 'banned' });
  await expect(closed.page.locator('#gate')).toContainText('Bu karara itiraz etmek istersen support@bizdenbize.com adresine yaz.');
  await expect(closed.page.locator('#form-area')).toBeHidden();
  await closed.close();
  const visitor = await open(browser, 'gorus-gonder.html', { loggedIn: false });
  await expect(visitor.page.locator('#gate a')).toHaveAttribute('href', 'login.html?redirect=gorus-gonder.html');
  await visitor.close();
});

// ── The editor: blog-admin.html ──
const boss = (more) => ({ blog_posts: [], blog_comments: [], blog_submissions: [], profiles: [member({ is_admin: true }), member({ id: OTHER, first_name: 'Ayşe', last_name: 'Kaya' })], ...more });
const admin = (browser, { tables, ...options } = {}) => open(browser, 'blog-admin.html', { tables: boss(tables), ...options });
const tab = (page, name) => page.locator(`.tab[data-tab="${name}"]`).click();
const drafts = (page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('bb_draft_blog:')));
// Does the browser ask before it closes the page?
const leaving = (page) => page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
const OLD = (more) => post(7, { slug: 'eski-yazi', title: 'Eski yazı', body: 'Eski metin', ...more });
async function edit(browser, options) { // opens the only article in the form
  const v = await admin(browser, options);
  await tab(v.page, 'posts');
  await button(v.page, 'Düzenle').click();
  await expect(v.page.locator('#f-title')).toHaveValue('Eski yazı');
  return { ...v, body: v.page.locator('#f-body'), msg: v.page.locator('#write-msg'), publish: v.page.locator('#btn-publish') };
}

test('yönetim: yalnız yönetici giriyor; hesabı yüklenemeyen yeniden deneyebiliyor, giriş yapmamış kişi girişe gidiyor', async ({ browser }) => {
  const other = await open(browser, 'blog-admin.html', { tables: boss({ profiles: [member()] }) });
  await expect(other.page.getByText('Bu sayfa yalnızca yöneticiler içindir.')).toBeVisible();
  await expect(other.page.locator('#app')).toBeHidden();
  expect(other.asked.filter((q) => /blog_/.test(q.name))).toEqual([]);
  expect(await leaving(other.page)).toBe(false);
  await other.close();
  const broken = await admin(browser, { answers: { 'GET profiles': () => FAIL } });
  await expect(broken.page.locator('#denied')).toContainText('Yüklenemedi');
  await expect(broken.page.locator('#app')).toBeHidden();
  await broken.close();
  const visitor = await admin(browser, { loggedIn: false });
  await expect.poll(visitor.goesTo).toMatch(/^login/);
  await visitor.close();
});

test('yönetim: adres hep temiz kaydediliyor, çift tıklama bir yazı, ikinci kayıt aynı yazıyı değiştiriyor; önizleme taslakta da açılıyor', async ({ browser }) => {
  const { page, sent, tables, close } = await admin(browser);
  const msg = page.locator('#write-msg');
  await page.evaluate(() => { window.__opened = []; window.open = (url) => { window.__opened.push(url); }; });
  await page.locator('#f-title').fill("Almanya'da İş & Göç: ilk yıl!");
  await expect(page.locator('#f-slug')).toHaveValue('almanyada-is-goc-ilk-yil');
  await page.locator('#f-body').fill('Metin');
  await page.locator('#f-tags').fill('Gurbet, gurbet , İZİN,');
  await twice(page.locator('#btn-save-draft'));
  await expect(msg).toHaveText('Taslak kaydedildi. ✓');
  expect(to(sent, 'POST blog_posts')).toHaveLength(1);
  expect(tables.blog_posts).toMatchObject([{ id: 1, slug: 'almanyada-is-goc-ilk-yil', is_published: false, published_at: null, author_id: ME, tags: ['gurbet', 'izin'], category: 'Genel', is_guest: false }]);
  await button(page, 'Önizle').click();
  await page.locator('#f-slug').fill('İş ve Göç__2');
  await page.locator('#btn-publish').click();
  await expect(msg).toHaveText('Yayınlandı. ✓');
  await expect(page.locator('#f-slug')).toHaveValue('is-ve-goc-2');
  await expect(page.locator('#edit-state')).toHaveText('Yayında');
  await button(page, 'Önizle').click();
  expect(await page.evaluate(() => window.__opened)).toEqual(['/blog-post.html?slug=almanyada-is-goc-ilk-yil', '/gorus/is-ve-goc-2']);
  expect(to(sent, 'POST blog_posts')).toHaveLength(1);
  expect(tables.blog_posts).toMatchObject([{ id: 1, slug: 'is-ve-goc-2', is_published: true, published_at: expect.any(String) }]);
  await close();
});

test('yönetim: yarım kalan yazı kaybolmuyor; sayfa yeniden açılınca teklif ediliyor, her alan geri geliyor, kaydedilince siliniyor', async ({ browser }) => {
  const first = await edit(browser, { tables: { blog_posts: [OLD()] } });
  await first.body.fill('Uzun bir metin');
  await first.page.locator('#f-guest').check();
  await expect.poll(() => first.page.evaluate(() => Object.entries(localStorage).filter(([k, v]) => k.startsWith('bb_draft_blog:') && /Uzun bir metin.*"is_guest":true/.test(v)).length)).toBe(1);
  expect(await leaving(first.page)).toBe(true);
  const kept = await first.page.context().storageState();
  await first.close();
  const { page, sent, close } = await admin({ newContext: (o) => browser.newContext({ ...o, storageState: kept }) }, { tables: { blog_posts: [OLD()] } });
  const offer = page.locator('#drafts .offer');
  await expect(offer).toContainText('Eski yazı');
  await expect(page.locator('#f-title')).toHaveValue('');
  await button(offer, 'Devam et').click();
  await expect(page.locator('#f-body')).toHaveValue('Uzun bir metin');
  await expect(page.locator('#f-guest')).toBeChecked();
  await expect(page.locator('#edit-label')).toHaveText('Düzenleniyor: Eski yazı');
  await expect(offer).toHaveCount(0);
  expect(await drafts(page)).toHaveLength(1); // now under the name of this page
  await page.locator('#btn-publish').click();
  await expect(page.locator('#write-msg')).toHaveText('Değişiklikler yayında. ✓');
  expect(await drafts(page)).toEqual([]);
  expect(await leaving(page)).toBe(false);
  expect(to(sent, 'PATCH blog_posts').map((s) => [s.query.get('id'), s.body.body, s.body.is_guest])).toEqual([['eq.7', 'Uzun bir metin', true]]);
  await page.locator('#f-body').fill('Son metin');
  await expect.poll(() => drafts(page)).toHaveLength(1);
  await page.evaluate(() => { localStorage.clear(); dispatchEvent(new Event('pagehide')); }); // logged out in another tab: nothing comes back
  expect(await drafts(page)).toEqual([]);
  await close();
});

test('yönetim: kaydedilmemiş yazı, başka yazı açılmadan önce soruluyor; "hayır" denince duruyor', async ({ browser }) => {
  const { page, body, close } = await edit(browser, { tables: { blog_posts: [OLD()] } });
  await body.fill('Benim metnim');
  await reply(page, false);
  await page.locator('#btn-new').click();
  await tab(page, 'posts');
  await button(page, 'Düzenle').click();
  await expect.poll(() => said(page)).toEqual(Array(2).fill('Formda kaydetmediğin değişiklikler var. Devam edersen silinir.'));
  await tab(page, 'write');
  await expect(body).toHaveValue('Benim metnim');
  await reply(page, true);
  await page.locator('#btn-new').click();
  await expect(body).toHaveValue('');
  await expect(page.locator('#edit-label')).toHaveText('Yeni içerik');
  expect(await drafts(page)).toEqual([]);
  await close();
});

test('yönetim: başka yerde değişen yazı sorulmadan ezilmiyor; okunamazsa ya da silinmişse bu yazıyor, metin duruyor', async ({ browser }) => {
  let broken = false;
  const { page, body, msg, publish, sent, tables, close } = await edit(browser, { tables: { blog_posts: [OLD()] }, answers: { 'GET blog_posts': () => (broken ? FAIL : undefined) } });
  await body.fill('Benim metnim');
  tables.blog_posts[0].body = 'Başkasının metni';
  await reply(page, false);
  await publish.click();
  await expect.poll(() => said(page)).toEqual([expect.stringContaining('başka bir yerde değiştirildi')]);
  await expect(publish).toBeEnabled();
  broken = true;
  await publish.click();
  await expect(msg).toHaveText('Kaydedilemedi. Yazdığını kopyala, sayfayı yenile ve tekrar dene. Sorun sürerse support@bizdenbize.com adresine yaz.');
  broken = false;
  expect(to(sent, 'PATCH blog_posts')).toEqual([]);
  await reply(page, true);
  await publish.click();
  await expect(msg).toHaveText('Değişiklikler yayında. ✓');
  expect(tables.blog_posts[0].body).toBe('Benim metnim');
  tables.blog_posts = [];
  await body.fill('Yeni metin');
  await publish.click();
  await expect(msg).toContainText('Bu yazı bu arada silinmiş.');
  await expect(body).toHaveValue('Yeni metin');
  expect(to(sent, 'POST blog_posts')).toEqual([]);
  await publish.click();
  await expect(msg).toHaveText('Yayınlandı. ✓');
  expect(tables.blog_posts).toMatchObject([{ body: 'Yeni metin' }]);
  await close();
});

test('yönetim: yayındaki yazı yayından kalkmadan ve adresi değişmeden önce soruluyor', async ({ browser }) => {
  const { page, msg, publish, sent, tables, close } = await edit(browser, { tables: { blog_posts: [OLD()] } });
  const offline = page.locator('#btn-save-draft');
  await reply(page, false);
  await offline.click();
  await page.locator('#f-slug').fill('yeni-adres');
  await publish.click();
  expect(await said(page)).toEqual([expect.stringContaining('ziyaretçiler onu artık göremez'), expect.stringContaining('eski linkler artık açılmaz')]);
  expect(to(sent, 'PATCH blog_posts')).toEqual([]);
  await reply(page, true);
  await offline.click();
  await expect(msg).toHaveText('Yayından kaldırıldı ve taslak olarak kaydedildi. ✓');
  expect(tables.blog_posts).toMatchObject([{ slug: 'yeni-adres', is_published: false }]);
  await expect(page.locator('#edit-state')).toHaveText('Taslak');
  await expect(offline).toHaveText('Taslak Olarak Kaydet');
  await expect(publish).toHaveText('Yayınla');
  await close();
});

test('yönetim: kaydedilemeyen yazı "kaydedildi" demiyor, sebebini yazıyor; metin duruyor', async ({ browser }) => {
  let answer;
  const { body, msg, publish, page, close } = await edit(browser, { tables: { blog_posts: [OLD()] }, answers: { 'PATCH blog_posts': () => answer } });
  await body.fill('Benim metnim');
  for (const [given, text] of [
    [OFF, /^Kaydedilemedi\. İnternetini kontrol edip/], [FAIL, /^Kaydedilemedi\. Yazdığını kopyala/], [[], /^Yetki reddedildi/], [refuse('row-level security', '42501', 403), /^Yetki reddedildi/], [refuse('duplicate', '23505', 409), /Bu adres \(slug\) zaten kullanılıyor/],
    [refuse('blog_posts_media_shape', '23514'), /zorunlu alan eksik/], [refuse('Bugün yayın yok.'), /^Bugün yayın yok\./],
  ]) {
    answer = given;
    await publish.click();
    await expect(msg).toHaveText(text);
    await expect(msg).toHaveClass(/err/);
    await expect(body).toHaveValue('Benim metnim');
    await expect(publish).toBeEnabled();
  }
  await expect.poll(() => drafts(page)).toHaveLength(1); // written half a second after the last key
  await close();
});

test('yönetim: eksik ya da tanınmayan alanla hiçbir şey gönderilmiyor; paylaş bağlantısı kaydediliyor', async ({ browser }) => {
  const { page, sent, tables, out, close } = await admin(browser);
  const msg = page.locator('#write-msg'), publish = page.locator('#btn-publish');
  await publish.click();
  await expect(msg).toHaveText('Başlık gerekli.');
  await page.locator('#f-title').fill('Bölüm 1');
  await publish.click();
  await expect(msg).toHaveText('Yazı boş olamaz.');
  await page.locator('#f-type').selectOption('video');
  await page.locator('#f-video').fill('https://example.com/video');
  await publish.click();
  await expect(msg).toHaveText('Geçerli bir YouTube bağlantısı gerekli.');
  await page.locator('#f-type').selectOption('audio');
  await publish.click();
  await expect(msg).toHaveText('Podcast bağlantısı yapıştır ya da bir ses dosyası yükle.');
  await page.locator('#f-embed').fill('https://example.com/podcast');
  await expect(page.locator('#embed-state')).toContainText('tanınmadı');
  await publish.click();
  await expect(msg).toContainText('Bu podcast adresi tanınmadı.');
  await page.locator('#f-embed').fill('https://open.spotify.com/episode/abc?si=1');
  await expect(page.locator('#embed-state')).toHaveText('Spotify tanındı ✓');
  expect(sent.filter((s) => /blog_posts/.test(s.name))).toEqual([]);
  await publish.click();
  await expect(msg).toHaveText('Yayınlandı. ✓');
  expect(tables.blog_posts).toMatchObject([{ media_type: 'audio', embed_url: 'https://open.spotify.com/episode/abc?si=1', youtube_id: null, body: null }]);
  expect(out).toEqual([]);
  await close();
});

test('yönetim: başka sitedeki kapak yüklenmiyor, uyarı çıkıyor; seçilen dosya yüklenince adresi yazılıyor, yüklenmeden kaydetmek soruluyor', async ({ browser }) => {
  const { page, sent, out, msg, publish, close } = await edit(browser, { tables: { blog_posts: [OLD({ cover_url: 'https://i.ytimg.com/vi/x/0.jpg' })] } });
  await expect(page.locator('#cover-state')).toContainText('Bu resim başka bir sitede duruyor');
  await expect(page.locator('#cover-preview')).toBeHidden();
  await page.locator('#f-coverfile').setInputFiles({ name: 'kapak.png', mimeType: 'image/png', buffer: PNG });
  await reply(page, false);
  await publish.click();
  expect(await said(page)).toEqual(['Seçtiğin dosya henüz yüklenmedi. Onsuz kaydedilsin mi?']);
  await button(page, '⬆ Görseli Yükle').click();
  await expect(page.locator('#cover-state')).toHaveText('Yüklendi ✓');
  const files = to(sent, 'POST storage/object/blog-images');
  expect(files).toHaveLength(1);
  const address = await page.locator('#f-cover').inputValue();
  expect(address.startsWith(`${STORAGE}blog-images/${ME}/`)).toBe(true);
  expect(files[0].path.endsWith(address.slice(STORAGE.length))).toBe(true);
  await expect(page.locator('#cover-preview')).toHaveAttribute('src', address);
  await publish.click();
  await expect(msg).toHaveText('Değişiklikler yayında. ✓');
  expect(to(sent, 'PATCH blog_posts').map((s) => s.body.cover_url)).toEqual([address]);
  expect(out).toEqual([]);
  await close();
});

test('yönetim: ses dosyası yüklenince adresi yazılıyor; reddedilen dosya ve kesilen bağlantı ayrı ayrı söyleniyor', async ({ browser }) => {
  let answer = OFF;
  const { page, sent, close } = await admin(browser, { answers: { 'POST storage/object/podcasts': () => answer } });
  const state = page.locator('#up-state'), upload = button(page, '⬆ Yükle');
  await page.locator('#f-title').fill('Bölüm 1');
  await page.locator('#f-type').selectOption('audio');
  await upload.click();
  await expect(state).toHaveText('Önce bir dosya seç.');
  await page.locator('#f-audiofile').setInputFiles({ name: 'Kayıt 1.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('x') });
  for (const [given, text] of [[OFF, 'Yüklenemedi. İnternetini kontrol edip tekrar dene.'], [{ status: 415, json: { statusCode: '415', error: 'invalid_mime_type', message: 'mime type not supported' } }, 'Dosya kabul edilmedi. MP3, M4A, WAV ya da OGG dosyası seç.'], [undefined, /^Yüklendi ✓/]]) {
    answer = given;
    await upload.click();
    await expect(state).toHaveText(text);
    await expect(upload).toBeEnabled();
  }
  expect(await page.locator('#f-audio').inputValue()).toMatch(new RegExp(`^${STORAGE}podcasts/bolum-1-\\d+\\.mp3$`));
  expect(to(sent, 'POST storage/object/podcasts')).toHaveLength(3);
  await close();
});

test('yönetim, liste: yayınla / yayından kaldır; değişmeyen ya da reddedilen satır söyleniyor, yayın tarihi kaymıyor', async ({ browser }) => {
  let answer;
  const date = '2026-01-05T10:00:00.000Z';
  const { page, sent, log, tables, close } = await admin(browser, { tables: { blog_posts: [OLD({ published_at: date }), post(8, { title: 'Yeni taslak', is_published: false, published_at: null })] }, answers: { 'PATCH blog_posts': () => answer } });
  await tab(page, 'posts');
  const row = (title) => page.locator('.p-row').filter({ hasText: title });
  const [live, draft] = await Promise.all(['Eski yazı', 'Yeni taslak'].map((t) => row(t).locator('.pill').evaluate((e) => e.offsetHeight)));
  expect(draft).toBe(live);
  await twice(button(row('Yeni taslak'), 'Yayınla'));
  await expect(row('Yeni taslak')).toContainText('Yayında');
  await button(row('Eski yazı'), 'Yayından kaldır').click();
  await expect(row('Eski yazı')).toContainText('Taslak');
  await button(row('Eski yazı'), 'Yayınla').click();
  await expect(row('Eski yazı')).toContainText('Yayında');
  expect(tables.blog_posts).toMatchObject([{ is_published: true, published_at: date }, { is_published: true, published_at: expect.any(String) }]);
  expect(to(sent, 'PATCH blog_posts')).toHaveLength(3);
  expect(log.dialogs).toEqual([]);
  answer = [];
  await button(row('Eski yazı'), 'Yayından kaldır').click();
  await expect.poll(() => log.dialogs.pop()).toContain('Değişmedi');
  answer = OFF;
  await button(row('Eski yazı'), 'Yayından kaldır').click();
  await expect.poll(() => log.dialogs.pop()).toContain('Kaydedilemedi');
  await expect(row('Eski yazı')).toContainText('Yayında');
  await close();
});

test('yönetim, liste: yalnız taslak siliniyor, adıyla sorularak; silinmeyen "silindi" demiyor, formda açık olan yeni yazı olarak geri gelmiyor', async ({ browser }) => {
  let answer;
  const { page, sent, log, tables, close } = await admin(browser, { tables: { blog_posts: [OLD(), post(8, { title: 'Yarım yazı', is_published: false }), post(9, { title: 'Öteki taslak', is_published: false })] }, answers: { 'DELETE blog_posts': () => answer } });
  const row = (title) => page.locator('.p-row').filter({ hasText: title }), remove = (title) => button(row(title), '🗑 Sil');
  const gone = () => to(sent, 'DELETE blog_posts').map((s) => [s.query.get('id'), s.query.get('is_published')]);
  await tab(page, 'posts');
  await expect(remove('Yarım yazı')).toBeVisible();
  await expect(remove('Eski yazı')).toHaveCount(0); // online: first "Yayından kaldır"

  await button(row('Yarım yazı'), 'Düzenle').click();
  await expect(page.locator('#f-title')).toHaveValue('Yarım yazı');
  await page.locator('#f-body').fill('Kaydetmediğim metin');
  await tab(page, 'posts');
  await reply(page, false);
  await remove('Yarım yazı').click();
  expect(await said(page)).toEqual(['"Yarım yazı" silinsin mi? Varsa yorumları da silinir. Geri alınamaz.']);
  expect(gone()).toEqual([]);

  await reply(page, true);
  answer = OFF;
  await remove('Yarım yazı').click();
  await expect.poll(() => log.dialogs.pop()).toBe('Silinemedi. Lütfen tekrar dene.');
  await expect(remove('Yarım yazı')).toBeEnabled();
  await expect(page.locator('#f-body')).toHaveValue('Kaydetmediğim metin');
  answer = undefined;
  await reply(page, true);
  await remove('Yarım yazı').click();
  await expect.poll(() => log.dialogs.pop()).toBe('Taslak silindi.');
  expect(await said(page)).toEqual([expect.stringContaining('"Yarım yazı" silinsin mi?'), 'Formda kaydetmediğin değişiklikler var. Devam edersen silinir.']);
  await expect(row('Yarım yazı')).toHaveCount(0);
  await tab(page, 'write');
  await expect(page.locator('#edit-label')).toHaveText('Yeni içerik');
  for (const field of ['#f-title', '#f-slug', '#f-body']) await expect(page.locator(field)).toHaveValue('');
  expect(await drafts(page)).toEqual([]);
  await page.locator('#btn-save-draft').click();
  await expect(page.locator('#write-msg')).toHaveText('Başlık gerekli.');
  expect(to(sent, 'POST blog_posts')).toEqual([]);

  await tab(page, 'posts');
  await expect(row('Öteki taslak')).toContainText('Taslak');
  tables.blog_posts.find((p) => p.id === 9).is_published = true; // somebody else puts it online
  await remove('Öteki taslak').click();
  await expect.poll(() => log.dialogs.pop()).toContain('Değişmedi');
  await expect(row('Öteki taslak')).toContainText('Yayında');
  expect(gone()).toEqual([...Array(2).fill(['eq.8', 'eq.false']), ['eq.9', 'eq.false']]);
  expect(tables.blog_posts.map((p) => p.id)).toEqual([7, 9]);
  expect(log.dialogs).toEqual([]);
  await close();
});

test('yönetim, okur yazısı: konuk yazısı olarak taslak açılıyor; yarıda kalırsa söyleniyor, yeniden denenince ikinci taslak çıkmıyor', async ({ browser }) => {
  let broken = true;
  const { page, log, tables, close } = await admin(browser, { tables: { blog_submissions: [submission(4, { title: 'Berlin\'de İlk Yıl' })] }, answers: { 'PATCH blog_submissions': () => (broken ? FAIL : undefined) } });
  await tab(page, 'subs');
  await expect(page.locator('#subs-list')).toContainText('Mehmet Kaya');
  await twice(button(page, '✓ Yazıya dönüştür'));
  await expect.poll(() => log.dialogs).toEqual([expect.stringContaining('Kaydedilemedi')]);
  broken = false;
  await button(page, '✓ Yazıya dönüştür').click();
  await expect.poll(() => log.dialogs[1]).toBe('Taslak oluşturuldu. "İçerikler" sekmesinde düzenleyip yayınlayabilirsin.');
  expect(tables.blog_posts).toMatchObject([{ id: 1, slug: 'berlinde-ilk-yil-okur-4', is_guest: true, is_published: false, published_at: null, category: 'Okurdan', author_name: 'Mehmet Kaya', author_id: ME }]);
  expect(tables.blog_submissions).toMatchObject([{ status: 'accepted', post_id: 1, reviewed_by: ME }]);
  await expect(page.locator('#subs-list')).toContainText('Burada gönderi yok.');
  await close();
});

test('yönetim, okur yazısı: yazısı silinmiş gönderi bunu söylüyor ve yeniden taslak olabiliyor; yazısı duran eskisi gibi', async ({ browser }) => {
  const taken = (n, more) => submission(n, { status: 'accepted', ...more });
  const { page, sent, log, tables, close } = await admin(browser, { tables: { blog_posts: [post(7)], blog_submissions: [taken(4), taken(5, { post_id: 7 }), taken(6)] } });
  const item = (n) => page.locator('#subs-list .c-item').filter({ hasText: `Gönderi ${n}` }), again = (n) => button(item(n), '✓ Yeniden yazıya dönüştür');
  const GONE = 'Bu gönderinin yazısı silinmiş.', MADE = 'Taslak oluşturuldu — "İçerikler" sekmesinde düzenle';
  await tab(page, 'subs');
  await button(page, 'Kabul edilen').click();
  await expect(item(4)).toContainText(GONE);
  await expect(item(4)).not.toContainText(MADE);
  await expect(item(5)).toContainText(MADE);
  await expect(item(5)).not.toContainText(GONE);
  await expect(item(5).getByRole('button')).toHaveText(['🗑 Sil']);

  await twice(again(4));
  await expect.poll(() => log.dialogs.pop()).toBe('Taslak oluşturuldu. "İçerikler" sekmesinde düzenleyip yayınlayabilirsin.');
  await expect(item(4)).toContainText(MADE);
  await expect(again(4)).toHaveCount(0);
  expect(tables.blog_posts).toHaveLength(2);
  expect(tables.blog_posts[1]).toMatchObject({ id: 8, slug: 'gonderi-4-okur-4', title: 'Gönderi 4', is_guest: true, is_published: false });
  expect(tables.blog_submissions[0]).toMatchObject({ status: 'accepted', post_id: 8 });

  tables.blog_submissions[2].post_id = 7; // somebody else was faster
  await again(6).click();
  await expect.poll(() => log.dialogs.pop()).toBe('Değişmedi: bu gönderi bu arada başka bir yerde işlenmiş. Liste yenilendi.');
  await expect(item(6)).toContainText(MADE);
  expect(tables.blog_submissions[2].post_id).toBe(7);
  expect(to(sent, 'PATCH blog_submissions').map((s) => ['id', 'status', 'post_id'].map((c) => s.query.get(c)))).toEqual([['eq.4', 'eq.accepted', 'is.null'], ['eq.6', 'eq.accepted', 'is.null']]);
  expect(log.dialogs).toEqual([]);
  await close();
});

test('yönetim, okur yazısı: reddetme ve silme gerçekten olduysa söyleniyor; başka yerde işlenmiş gönderi değişmiyor', async ({ browser }) => {
  const { page, sent, log, tables, close } = await admin(browser, { tables: { blog_submissions: [submission(4), submission(5), submission(6)] } });
  await tab(page, 'subs');
  const item = (n) => page.locator('#subs-list .c-item').filter({ hasText: `Gönderi ${n}` });
  await button(item(4), 'Reddet').click();
  await expect.poll(() => log.dialogs.pop()).toContain('Gönderi reddedildi.');
  await expect(item(4)).toHaveCount(0);
  await expect(item(5)).toBeVisible(); // the list has been loaded again
  tables.blog_submissions.find((s) => s.id === 5).status = 'accepted';
  await button(item(5), 'Reddet').click();
  await expect.poll(() => log.dialogs.pop()).toContain('Değişmedi');
  expect(tables.blog_submissions.map((s) => s.status)).toEqual(['rejected', 'accepted', 'new']);
  await expect(item(5)).toHaveCount(0);
  await reply(page, false);
  await button(item(6), '🗑 Sil').click();
  expect(to(sent, 'DELETE blog_submissions')).toEqual([]);
  await reply(page, true);
  await button(item(6), '🗑 Sil').click();
  await expect.poll(() => log.dialogs.pop()).toBe('Gönderi silindi.');
  expect(tables.blog_submissions.map((s) => s.id)).toEqual([4, 5]);
  await close();
});

test('yönetim, yorumlar: gizleme, geri getirme ve gerekçeli kaldırma; reddedilince bu yazıyor', async ({ browser }) => {
  let refused = false;
  const { page, sent, log, close } = await admin(browser, { tables: { blog_posts: [post(1)], blog_comments: [comment(1), comment(2)] }, answers: { 'POST rpc/bb_admin_remove_content': () => (refused ? refuse('Bu içerik zaten yok.') : undefined) } });
  await tab(page, 'mod');
  const item = (n) => page.locator('#mod-list .c-item').filter({ hasText: `Yorum ${n}` });
  await expect(item(1)).toContainText('Ayşe Kaya');
  await expect(item(1).locator('a')).toHaveAttribute('href', '/gorus/yazi-1');
  await button(item(1), '🚫 Gizle').click();
  await expect(item(1)).toHaveCount(0);
  await button(page, 'Gizlenmiş').click();
  await expect(item(1)).toContainText('gizlendi');
  await button(item(1), '↩︎ Geri getir').click();
  await expect(page.locator('#mod-list')).toContainText('Gizlenmiş yorum yok.');
  await button(page, 'Görünür').click();
  await reply(page, null);
  await button(item(2), '🗑 Kaldır').click();
  expect(to(sent, 'POST rpc/bb_admin_remove_content')).toEqual([]);
  await reply(page, 'Hakaret içeriyor');
  refused = true;
  await button(item(2), '🗑 Kaldır').click();
  await expect.poll(() => log.dialogs.pop()).toBe('Bu içerik zaten yok.');
  refused = false;
  await button(item(2), '🗑 Kaldır').click();
  await expect.poll(() => to(sent, 'POST rpc/bb_admin_remove_content').map((s) => s.body)).toEqual(Array(2).fill({ p_type: 'blog_comment', p_id: '2', p_reason: 'Hakaret içeriyor' }));
  expect(log.dialogs).toEqual([]);
  await close();
});

test('yönetim: yüklenemeyen her liste bunu söylüyor ve "Tekrar dene" ile geliyor', async ({ browser }) => {
  let broken = true;
  const answer = () => (broken ? FAIL : undefined);
  const { page, close } = await admin(browser, { tables: { blog_posts: [post(1)], blog_comments: [comment(1)], blog_submissions: [submission(1)] }, answers: { 'GET blog_posts': answer, 'GET blog_comments': answer, 'GET blog_submissions': answer } });
  for (const [name, list, text] of [['posts', '#posts-list', 'Yazı 1'], ['mod', '#mod-list', 'Yorum 1'], ['subs', '#subs-list', 'Gönderi 1']]) {
    broken = true;
    await tab(page, name);
    await expect(page.locator(list)).toContainText('Yüklenemedi');
    broken = false;
    await button(page.locator(list), 'Tekrar dene').click();
    await expect(page.locator(list)).toContainText(text);
  }
  await close();
});

// ── The function behind /gorus/<slug> on Vercel ──
const gorus = createRequire(import.meta.url)('../api/gorus.js');
async function call(slug, rows, shell = '<html><head><meta charset="UTF-8"><title>x</title><meta property="og:title" content="x"></head><body>kabuk</body></html>') {
  const real = globalThis.fetch, asked = [], res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.code = n; return this; }, send(t) { this.text = t; return this; }, end() { return this; } };
  globalThis.fetch = async (url) => {
    asked.push(new URL(String(url)));
    if (/blog-post\.html$/.test(String(url))) return { ok: !!shell, status: shell ? 200 : 500, text: async () => shell };
    return { ok: !!rows, status: rows ? 200 : 500, json: async () => rows };
  };
  try { await gorus({ query: { slug }, headers: { host: 'bizdenbize.com' } }, res); } finally { globalThis.fetch = real; }
  return { ...res, question: asked.find((u) => /blog_posts/.test(u.pathname)) };
}

test('paylaşım önizlemesi: yalnız yayındaki yazı soruluyor; metin kaçışlı, video resmi her videoda olan boyutta', async () => {
  const row = { slug: 'yazi-1', title: 'Başlık "x" <b>', excerpt: 'Özet & devamı', media_type: 'video', youtube_id: VIDEO, cover_url: null, published_at: '2026-01-05T10:00:00Z', tags: ['iş'], author_name: 'Ayşe' };
  const { code, text, headers, question } = await call('yazi-1', [row]);
  expect(code).toBe(200);
  expect([question.searchParams.get('slug'), question.searchParams.get('is_published')]).toEqual(['eq.yazi-1', 'eq.true']);
  expect(text).toContain('<meta property="og:title" content="Başlık &quot;x&quot; &lt;b&gt;">');
  expect(text).toContain(`<meta property="og:image" content="https://i.ytimg.com/vi/${VIDEO}/hqdefault.jpg">`);
  expect(text).toContain('<meta name="bb-slug" content="yazi-1">');
  expect(text).toContain('kabuk');
  expect(text.match(/og:title/g)).toHaveLength(1);
  expect(headers['Cache-Control']).toBe('public, s-maxage=300, stale-while-revalidate=600');
  const without = await call('yazi-1', [row], ''); // the page itself cannot be fetched: the preview works all the same
  expect([without.code, without.text.includes('url=/blog-post.html?slug=yazi-1')]).toEqual([200, true]);
});

test('paylaşım önizlemesi: olmayan yazı ve taslak 404, veritabanı cevap vermezse 503; ikisi de iki dilde ve saklanmıyor', async () => {
  const none = await call('yok', []);
  expect([none.code, none.headers['Cache-Control']]).toEqual([404, 'public, s-maxage=30']);
  for (const text of ['Bu yazı bulunamadı ya da yayından kaldırıldı.', 'Dieser Beitrag wurde nicht gefunden', 'href="/blog.html"', 'noindex']) expect(none.text).toContain(text);
  const broken = await call('yazi-1', null);
  expect([broken.code, broken.headers['Cache-Control'], broken.headers['Retry-After']]).toEqual([503, 'no-store', '60']);
  for (const text of ['Bu yazı şu an açılamıyor.', 'gerade nicht öffnen', 'href="/blog-post.html?slug=yazi-1"']) expect(broken.text).toContain(text);
  expect((await call('../x', [])).code).toBe(302);
});
