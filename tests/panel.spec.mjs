// Tests for admin.html, the page of the administrators.
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { visit } from './lib/visit.mjs';
import { expiredSession } from './lib/fake-supabase.mjs';
import { STORAGE } from './lib/answers/mahallem.mjs';
import { ME, id, ago, rows, attackRows, database, refuse } from './lib/answers/panel.mjs';

const FAIL = refuse('fake failure', 'XX000', 500);
const NOTHING = { json: [] }; // the database let the request through but changed no row
const READS = /^(GET|HEAD) |rpc\/(bb_is_admin|bb_admin_(counts|errors|documents|reports|user_files|try_delete)|admin_user_email|bb_search_members)$/;

// Opens the panel at one of its addresses ("#events"). The rows of answers/panel.mjs stand behind it and are really changed.
// answers: { 'PATCH events': (query, body) => FAIL, NOTHING, … or undefined for the usual answer }
// asked: every question, sent: every change, in this order: 'PATCH events', 'POST rpc/bb_…', 'DELETE storage/object/<bucket>', 'POST functions/newsletter'
async function open(browser, at = '', { tables = rows(), answers = {}, functions = {}, ...options } = {}) {
  const asked = [], sent = [], db = database(tables, functions);
  const early = {
    newContext: async (o) => {
      const context = await browser.newContext({ ...o, timezoneId: 'Europe/Berlin' }), make = context.newPage.bind(context);
      context.newPage = async () => {
        const page = await make();
        await page.route(/\.supabase\.co\/(rest|storage|functions)\/v1\//, async (route) => {
          const req = route.request(), url = new URL(req.url()), method = req.method(), token = req.headers().authorization || '';
          if (method === 'OPTIONS' || (options.expired && token.includes(expiredSession.access_token))) return route.fallback();
          const name = `${method} ${url.pathname.slice(1).replace('/v1/', '/').replace('rest/', '')}`, body = JSON.parse(req.postData() || 'null');
          (READS.test(name) ? asked : sent).push({ name, query: url.searchParams, body });
          let answer = answers[name] && await answers[name](url.searchParams, body);
          if (answer === undefined) {
            if (name.startsWith('DELETE storage/')) {
              tables.files = tables.files.filter((f) => !(name.endsWith(`/${f.bucket}`) && body.prefixes.includes(f.path)));
              answer = { json: body.prefixes.map((path) => ({ name: path })) };
            } else if (name.includes(' storage/')) answer = { json: { signedURL: `/object/sign/verification-docs/${name.split('verification-docs/')[1]}?token=abc` } };
            else if (name.includes(' functions/')) answer = { json: { ok: true } };
            else answer = await db(method, name.split(' ')[1], url.searchParams, body);
          }
          const headers = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', 'content-range': `*/${answer.count ?? 0}` };
          return route.fulfill({ status: answer.status || 200, headers, json: answer.json }).catch(() => {}); // the page may be closed by now
        });
        return page;
      };
      return context;
    },
  };
  return { ...await visit(early, { path: `admin.html${at}`, ...options }), asked, sent, tables };
}

const names = (calls) => calls.map((c) => c.name);
const box = (page, list) => page.locator(`[data-list="${list}"]`);
const row = (page, list, text) => box(page, list).locator('[data-id]').filter({ hasText: text });
const press = (where, name) => where.getByRole('button', { name, exact: true }).click();
const field = (where, name) => where.getByRole('textbox', { name, exact: true }).or(where.getByRole('combobox', { name, exact: true }));
const ask = (page) => page.getByRole('dialog');
const toast = (page) => page.locator('#toast');
const go = (page, hash) => page.evaluate((h) => { location.hash = h; }, hash);
const day = (days) => new Date(Date.now() + days * 864e5).toLocaleDateString('sv', { timeZone: 'Europe/Berlin' }); // the browser of these tests stands in Germany, the computer may not

// ── Who gets in ──
test('kimin yönetici olduğunu veritabanı söylüyor; başkası yalnız bir cümle görüyor, hiçbir liste sorulmuyor', async ({ browser }) => {
  const { page, asked, close } = await open(browser, '#users', { functions: { bb_is_admin: () => false } });
  await expect(page.getByText('Bu sayfa yalnız yöneticiler için.')).toBeVisible();
  await expect(page.locator('#gate').getByRole('link', { name: "← Mahallem'e dön" })).toHaveAttribute('href', 'mahallem.html');
  await expect(page.locator('#panel, #menu, #mobile-nav-select, #admin-role').filter({ visible: true })).toHaveCount(0);
  expect(names(asked).filter((n) => !/bb_is_admin|GET profiles$/.test(n))).toEqual([]);
  expect(asked.filter((a) => a.name === 'GET profiles').every((a) => a.query.get('id') === `eq.${ME}`)).toBe(true); // only the own picture
  await close();
});

test('yönetici sorusu cevapsız kalırsa bu yazıyor ve yeniden denenebiliyor', async ({ browser }) => {
  let broken = true;
  const { page, close } = await open(browser, '', { answers: { 'POST rpc/bb_is_admin': () => (broken ? FAIL : undefined) } });
  await expect(page.getByRole('alert')).toContainText('Yüklenemedi');
  broken = false;
  await page.getByRole('button', { name: 'Tekrar dene' }).click();
  await expect(page.locator('#dashboard-stats')).toBeVisible();
  await close();
});

test('panel uzun süre açık kalınca da çalışıyor: giriş kendiliğinden yenileniyor', async ({ browser }) => {
  const { page, tables, close } = await open(browser, '#jobs', { expired: true });
  await press(row(page, 'jobs', 'Garson aranıyor'), '✓ Onayla');
  await expect(toast(page)).toHaveText('Onaylandı ✓');
  expect(tables.jobs[0].status).toBe('approved');
  await close();
});

test('vergi paketleri sayfasına menüden gidiliyor, telefonda da', async ({ browser }) => {
  const wide = await open(browser);
  await expect(wide.page.locator('#menu').getByRole('link', { name: '🧾 Vergi Paketleri' })).toHaveAttribute('href', 'admin-steuer.html');
  await wide.close();
  const { page, log, close } = await open(browser, '#jobs', { width: 375 });
  await page.getByLabel('Bölüm').selectOption({ label: '🧾 Vergi Paketleri' });
  await expect.poll(() => log.left).toEqual(['/admin-steuer.html']);
  await expect(page.getByLabel('Bölüm')).toHaveValue('jobs'); // right again for whoever comes back
  await close();
});

// ── What members wrote ──
test('üyelerin yazdığı her şey her listede, her pencerede ve hazırlanan e-postalarda düz yazı', async ({ browser }) => {
  test.slow();
  const text = (c) => `q');__x('${c}');//" data-xq="${c}" q2="<img src=x onerror="__x('${c}')">`;
  const { page, log, close } = await open(browser, '', { tables: attackRows({ text, url: (c) => `javascript:__x('${c}')//" data-xq="${c}" q="` }) });
  const look = (where) => page.evaluate((w) => { // what a text of a member must never become
    const out = [...document.querySelectorAll('[data-xq], [onerror], [onclick]')].map((e) => e.outerHTML.slice(0, 120));
    const links = [...document.querySelectorAll('a[href], img[src]')].map((e) => e.getAttribute('href') || e.getAttribute('src')).filter((a) => !/^(https:|mailto:|tel:|#|[\w-]+\.html)/.test(a));
    return [...out, ...links, ...window.__ran].map((x) => `${w}: ${x}`);
  }, where);
  let lists = 0, windows = 0;
  for (const at of ['dashboard', 'users', 'experts', 'documents', 'events', 'webinars', 'businesses', 'businesses/claims', 'jobs', 'resources', 'gundem', 'messages', 'notifications', 'reports', 'deletions', 'modlog',
    ...'listings emlak swaps reviews doctors tutors seekers suggestions'.split(' ').map((l) => `content/${l}`)]) {
    await go(page, at);
    for (const list of await page.locator('[data-list]').filter({ visible: true }).evaluateAll((all) => all.map((b) => b.dataset.list))) {
      await expect(box(page, list).locator('[data-id]').first(), list).toBeVisible();
      await expect(box(page, list), list).toContainText("__x('"); // the texts really stand there
      await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
      expect(await look(`${at} ${list}`)).toEqual([]);
      lists++;
      const kinds = await box(page, list).locator('[data-do]').evaluateAll((all) => [...new Set(all.map((b) => b.dataset.do))]);
      for (const kind of kinds.filter((k) => !/^(approve|admit|email|premium|expertActive|verified|hide|show|answered|suggestionDone|pinNews|reviewed|checked)$/.test(k))) { // these change something without a window
        await box(page, list).locator(`[data-do="${kind}"]`).first().click();
        if (await ask(page).isVisible()) {
          windows++;
          expect(await look(`${at} ${list} ${kind}`)).toEqual([]);
          await press(ask(page), 'Vazgeç');
        }
      }
    }
  }
  expect(lists).toBe(26);
  expect(windows).toBeGreaterThan(30);

  // the box after a deletion, with the prepared e-mail
  await go(page, 'deletions');
  await box(page, 'deletions').getByRole('button', { name: '🗑️ Uygula' }).click();
  await press(ask(page), '🗑️ Kalıcı olarak sil');
  await expect(page.locator('#notices')).toContainText('Bu kişiye haber vermen gerekiyor');
  expect(await look('notice')).toEqual([]);
  expect(log.problems).toEqual([]);
  await close();
});

// ── First page and menu ──
test('açılışta bekleyen işler sayılarıyla menüde ve ana sayfada; bağlantı doğru listeyi açıyor', async ({ browser }) => {
  const { page, close } = await open(browser);
  const menu = page.locator('#menu');
  for (const [name, n] of [['Kullanıcılar', 2], ['Uzmanlar', 1], ['Belgeler', 2], ['Etkinlikler', 1], ['İşletmeler', 2], ['İş İlanları', 1], ['Webinarlar', 1], ['İçerik', 5], ['Mesajlar', 1], ['Şikayetler', 3], ['Silme Talepleri', 1]]) {
    await expect(menu.getByRole('link', { name: new RegExp(`${name}\\s*${n}$`) }), name).toBeVisible();
  }
  await expect(menu.getByRole('link', { name: 'Gündem' }).locator('.nav-badge:visible')).toHaveCount(0);
  await page.locator('#open-work').getByRole('link', { name: '🏷️ Sahiplik talebi: 1' }).click();
  await expect(row(page, 'businesses', 'Usta Oto')).toBeVisible();
  await expect(box(page, 'businesses').getByRole('button', { name: /Sahiplik Talepleri/ })).toHaveAttribute('aria-pressed', 'true');
  await page.goBack();
  await expect(page.locator('#open-work')).toBeVisible();
  await close();
});

test('bekleyen iş yoksa bu yazıyor; sayılar okunamazsa "yok" denmiyor', async ({ browser }) => {
  let broken = true;
  const { page, close } = await open(browser, '', { tables: { profiles: rows().profiles.slice(0, 2) }, answers: { 'POST rpc/bb_admin_counts': () => (broken ? FAIL : { json: { members: 2, new_members_7d: 1, open_contact: 0, open_questions: 0, pending_experts: 0 } }) } });
  const work = page.locator('#open-work');
  await expect(work).toContainText('Yüklenemedi');
  broken = false;
  await press(work, 'Tekrar dene');
  await expect(work).toHaveText('Bekleyen iş yok 🎉');
  await close();
});

test('ana sayfadaki sayılar satırları indirmeden geliyor, biri okunamazsa ötekiler duruyor', async ({ browser }) => {
  const { page, asked, close } = await open(browser, '', { answers: { 'HEAD experts': () => FAIL } });
  const card = (name) => page.locator('.stat-card', { hasText: name });
  await expect(card('Onaylı Üye')).toContainText('5');
  await expect(card('Aktif Uzman')).toContainText('Yüklenemedi');
  await expect(card('Premium Üye')).toContainText('1');
  await expect(card('Yayındaki İlan')).toContainText('2 ikinci el, 1 emlak'); // hidden and expired ones do not count
  await expect(card('Platform Puanı')).toContainText('4.8 ★');
  expect(names(asked)).not.toContain('GET listings');
  expect(names(asked)).not.toContain('POST rpc/get_admin_user_list');
  await close();
});

test('üyelerin tarayıcısında çıkan son hatalar listeleniyor', async ({ browser }) => {
  const { page, close } = await open(browser);
  await expect(box(page, 'errors')).toContainText('x is not defined');
  await expect(box(page, 'errors')).toContainText('Safari 17');
  await close();
});

// ── Every list ──
test('yüklenemeyen her liste bunu söylüyor, boş olandan ayrılıyor ve yeniden denenebiliyor', async ({ browser }) => {
  test.slow();
  let broken = true;
  const only = (q) => (broken && !(q.get('id') || '').startsWith('eq.') ? FAIL : undefined);
  const lists = {
    'GET profiles': 'users', 'GET experts': 'experts', 'POST rpc/bb_admin_documents': 'documents', 'GET events': 'events', 'GET businesses': 'businesses', 'GET jobs': 'jobs', 'GET webinars': 'webinars', 'GET community_news': 'gundem', 'GET resources': 'resources',
    'GET contact_messages': 'messages', 'GET notifications': 'notifications', 'POST rpc/bb_admin_reports': 'reports', 'GET deletion_requests': 'deletions', 'GET moderation_actions': 'modlog', 'GET classified_listings': 'content/listings',
    'GET emlak_listings': 'content/emlak', 'GET swap_offers': 'content/swaps', 'GET swap_reviews': 'content/reviews', 'GET doctors': 'content/doctors', 'GET tutors': 'content/tutors', 'GET seeker_requests': 'content/seekers', 'GET suggestions': 'content/suggestions',
  };
  const { page, close } = await open(browser, '#modlog', { tables: { profiles: rows().profiles.slice(0, 1) }, answers: Object.fromEntries(Object.keys(lists).map((name) => [name, only])) });
  const visible = page.locator('.section [data-list]').filter({ visible: true });
  for (const at of Object.values(lists)) {
    broken = true;
    await go(page, at);
    await expect(visible.first().getByRole('alert'), at).toContainText('Yüklenemedi');
    broken = false;
    const again = visible.getByRole('button', { name: 'Tekrar dene' });
    for (let n = await again.count(); n; n--) await again.first().click();
    await expect(visible.first().locator('.empty-state, [data-id]').first(), at).toBeVisible();
    await expect(visible.first(), at).not.toContainText('Yüklen');
  }
  await close();
});

test('uzun listeler ellişer satır geliyor; devamı gelmezse gelenler duruyor', async ({ browser }) => {
  const many = Array.from({ length: 120 }, (_, i) => ({ id: id(1000 + i), author_id: id(2), status: 'pending', title: `İlan ${i + 1}`, city: 'Köln', created_at: ago(i) }));
  let broken = false;
  const { page, asked, close } = await open(browser, '#jobs', { tables: { ...rows(), jobs: many }, answers: { 'GET jobs': () => (broken ? FAIL : undefined) } });
  const cards = box(page, 'jobs').locator('[data-id]'), more = box(page, 'jobs').getByRole('button', { name: 'Daha fazla göster' });
  await expect(cards).toHaveCount(50);
  expect(asked.find((a) => a.name === 'GET jobs').query.get('limit')).toBe('51'); // one more tells whether there is a next part
  broken = true;
  await more.click();
  await expect(toast(page)).toContainText('Yüklenemedi');
  await expect(cards).toHaveCount(50);
  broken = false;
  await more.click();
  await expect(cards).toHaveCount(100);
  await more.click();
  await expect(cards).toHaveCount(120);
  await expect(more).toHaveCount(0);
  await press(cards.nth(110), '✓ Onayla'); // after a change the list is as long as before
  await expect(cards).toHaveCount(119);
  await close();
});

test('telefonda bütün bölümler ekrana sığıyor, her yazı okunuyor, her alanın adı var', async ({ browser }) => {
  test.slow();
  const { page, close } = await open(browser, '', { width: 375 });
  await page.evaluate(fs.readFileSync(new URL('./node_modules/axe-core/axe.min.js', import.meta.url), 'utf8'));
  const problems = [];
  for (const at of ['dashboard', 'users', 'experts', 'documents', 'events', 'videos', 'resources', 'businesses', 'businesses/claims', 'jobs', 'gundem', 'webinars', 'messages', 'notifications', 'reports', 'deletions', 'modlog',
    ...'listings emlak swaps reviews doctors tutors seekers suggestions'.split(' ').map((l) => `content/${l}`)]) {
    if (at.includes('/')) await go(page, at); else await page.getByLabel('Bölüm').selectOption(at);
    await expect(page.locator('.section').filter({ visible: true })).toHaveCount(1);
    await expect(page.getByText('Yükleniyor…').filter({ visible: true })).toHaveCount(0);
    problems.push(...await page.evaluate(async (name) => {
      document.querySelectorAll('.section:not([hidden]) details').forEach((d) => { d.open = true; });
      const wide = document.documentElement.scrollWidth - innerWidth;
      const cut = [...document.querySelectorAll('.section:not([hidden]) :is(button, a, input, select, textarea, td, dd)')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > innerWidth - 8).map((e) => e.outerHTML.slice(0, 90));
      const { violations } = await axe.run(document, { resultTypes: ['violations'], runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] });
      return [...(wide > 1 ? [`${name}: ${wide} px`] : []), ...cut.map((c) => `${name}: ${c}`), ...violations.flatMap((v) => v.nodes.map((n) => `${name}: ${v.id} ${n.html.slice(0, 90)}`))];
    }, at));
  }
  expect(problems).toEqual([]);
  await close();
});

// ── Members ──
test('üye arama veritabanında: Türkçe harfler, ß, iki kelime ve şehir', async ({ browser }) => {
  const { page, asked, close } = await open(browser, '#users');
  const search = page.getByRole('searchbox', { name: 'Üye ara' }), people = box(page, 'users').locator('[data-id]');
  await expect(people).toHaveCount(9);
  for (const [typed, who] of [['isik', 'Işık Demir'], ['ÖZTÜRK mehmet', 'Mehmet Öztürk'], ['giessen', 'Mehmet Öztürk'], ['uye7@', 'Elif Şahin'], ['aydin', 'Okan Aydın']]) {
    await search.fill(typed);
    await expect(people, typed).toHaveCount(1);
    await expect(people, typed).toContainText(who);
  }
  await search.fill('yok böyle biri');
  await expect(box(page, 'users')).toContainText('Üye bulunamadı.');
  expect(asked.filter((a) => a.name === 'GET profiles' && a.query.has('limit')).every((a) => Number(a.query.get('limit')) <= 51)).toBe(true);
  await close();
});

test('üye listesi: kredi, kayıt cevapları, eksik adres; durum sekmeleri', async ({ browser }) => {
  const { page, asked, close } = await open(browser, '#users');
  await expect(row(page, 'users', 'Ayşe Yılmaz').locator('[data-th="Kredi"]')).toHaveText('3');
  const mehmet = row(page, 'users', 'Mehmet Öztürk');
  await mehmet.getByText('Ayrıntılar').click();
  await expect(mehmet).toContainText('Dil ve iş bulmak');
  await expect(mehmet).toContainText('Aynı yoldan geçenlerle konuşmak');
  await expect(mehmet).toContainText('Instagram');
  await press(mehmet, 'Adresi göster');
  await expect(mehmet).toContainText('gizli@example.com');
  expect(asked.find((a) => a.name === 'POST rpc/admin_user_email').body).toEqual({ p_user_id: id(3) });
  await box(page, 'users').getByRole('button', { name: '🚫 Engelli' }).click();
  await expect(box(page, 'users').locator('[data-id]')).toHaveCount(1);
  await expect(box(page, 'users')).toContainText('Işık Demir');
  await close();
});

test('üye onayı: soruda adı yazıyor, adı eksik olan onaylanmıyor, bu arada değişen kayıt onaylanmıyor', async ({ browser }) => {
  const { page, sent, tables, close } = await open(browser, '#users/pending');
  await press(row(page, 'users', 'Zeynep'), '✓ Onayla');
  await expect(toast(page)).toHaveText('Ad ve soyad eksik: bu üye onaylanamaz.');
  await expect(ask(page)).toHaveCount(0);

  await press(row(page, 'users', 'Mehmet Öztürk'), '✓ Onayla');
  await expect(ask(page)).toContainText('Mehmet Öztürk onaylansın mı?');
  tables.profiles.find((p) => p.id === id(3)).first_name = 'Başka';
  await press(ask(page), '✓ Onayla');
  await expect(toast(page)).toHaveText('Bu kayıt sen bakarken değişti. Listeyi yeniledim, bir daha bak.');
  expect(sent).toEqual([]);
  await press(row(page, 'users', 'Başka Öztürk'), '✓ Onayla');
  await press(ask(page), '✓ Onayla');
  await expect(toast(page)).toHaveText('Üye onaylandı ✓');
  await expect(row(page, 'users', 'Başka Öztürk')).toHaveCount(0);
  expect(sent.map((s) => [s.name, s.query.get('id'), s.body])).toEqual([['PATCH profiles', `eq.${id(3)}`, { status: 'approved' }]]);
  await close();
});

test('engelleme: önce sebep kayda geçiyor; olmayan adımın adı söyleniyor, ikinci denemede kayıt iki kez yazılmıyor', async ({ browser }) => {
  let noRecord = true, noBan = true;
  const { page, sent, tables, close } = await open(browser, '#users', {
    answers: { 'POST moderation_actions': () => (noRecord ? refuse('no', '42501', 403) : undefined), 'PATCH profiles': () => (noBan ? NOTHING : undefined) },
  });
  await press(row(page, 'users', 'Can Kaya'), '⭐ Premium'); // any button: no row came back
  await expect(toast(page)).toContainText('Kaydedilemedi');
  sent.length = 0;

  await press(row(page, 'users', 'Elif Şahin'), '🚫 Engelle');
  await expect(ask(page)).toContainText('Elif Şahin engellensin mi?');
  await press(ask(page), '🚫 Engelle');
  expect(sent).toEqual([]); // a reason is needed
  await field(ask(page), 'Sebep — kişi görür').selectOption('spam');
  await field(ask(page), /^Kısa açıklama/).fill('Aynı mesajı herkese yazdı.');
  await press(ask(page), '🚫 Engelle');
  await expect(ask(page).getByRole('alert')).toHaveText('Moderasyon kaydı yazılamadı, bu yüzden hiçbir şey yapılmadı. Tekrar dene.');
  expect(names(sent)).toEqual(['POST moderation_actions']);
  noRecord = false;
  await press(ask(page), '🚫 Engelle');
  await expect(ask(page).getByRole('alert')).toContainText('Sebep kaydedildi, ama üye engellenemedi.');
  noBan = false;
  await press(ask(page), '🚫 Engelle');
  await expect(toast(page)).toHaveText('Üye engellendi. Sebep kaydedildi.');
  expect(names(sent)).toEqual(['POST moderation_actions', 'POST moderation_actions', 'PATCH profiles', 'PATCH profiles']);
  expect(sent[1].body).toEqual({ legal_basis: 'terms', user_id: id(7), action: 'ban', reason_code: 'spam', reason_text: 'Aynı mesajı herkese yazdı.', admin_notes: null, created_by: ME });
  await press(row(page, 'users', 'Elif Şahin'), '↩ Engeli kaldır');
  await press(ask(page), '↩ Engeli kaldır');
  await expect(toast(page)).toHaveText('Engel kaldırıldı ✓');
  expect(tables.profiles.find((p) => p.id === id(7)).status).toBe('approved');
  expect(tables.moderation_actions[0].action).toBe('unban');
  await close();
});

test('yönetici kendi satırında kendini silemiyor, engelleyemiyor', async ({ browser }) => {
  const { page, close } = await open(browser, '#users');
  const own = row(page, 'users', 'Test Uye');
  await expect(own.getByRole('button', { name: '⭐ Premium' })).toBeVisible();
  await expect(own.getByRole('button', { name: /Sil|Engelle|Onay/ })).toHaveCount(0);
  await close();
});

// ── Experts and documents ──
test('uzman başvurusu bütün alanları ve belgeleriyle görünüyor; onay tek kayıt, ikinci bir bildirim yok', async ({ browser }) => {
  const { page, sent, asked, close } = await open(browser, '#experts');
  const okan = row(page, 'applications', 'Okan Aydın');
  for (const text of ['On yıldır oturum', 'Göç hukuku', 'Hukuki, Vize', '+49 221 123456', 'www.example.com', 'uye8@example.com', 'İlk görüşme ücretsiz', '20 dakika, telefonda', 'Ruhsat / izin belgesi: ruhsat.pdf']) await expect(okan, text).toContainText(text);
  await press(okan, '✓ Onayla');
  await expect(toast(page)).toHaveText('Onaylandı ✓');
  await expect(box(page, 'applications')).toContainText('Bekleyen başvuru yok.');
  expect(sent.map((s) => [s.name, s.body])).toEqual([['PATCH experts', { status: 'approved', is_active: true }]]);
  expect(names(asked)).not.toContain('GET expert_rating_summary');
  await close();
});

test('uzman listesi: puan, pasif yapma, "Doğrulandı" yazısı', async ({ browser }) => {
  const { page, tables, close } = await open(browser, '#experts');
  const elif = row(page, 'experts', 'Elif Şahin');
  await expect(elif).toContainText('4.8 ★');
  await press(elif, '✓ Doğrulandı yap');
  await expect(elif.getByRole('button', { name: 'Doğrulamayı kaldır' })).toBeVisible();
  await press(elif, 'Pasif yap');
  await expect(elif).toContainText('Pasif');
  expect(tables.experts.find((e) => e.id === id(22))).toMatchObject({ is_active: false, is_verified: true });
  await close();
});

test('belgeler: beş dakikalık bağlantıyla açılıyor, kabul ediliyor; ret için not gerekiyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, '#documents');
  const okan = row(page, 'documents', 'Okan Aydın');
  await press(okan, '📎 Aç');
  await expect(okan.getByRole('link', { name: '📎 Belgeyi aç ↗ (5 dakika)' })).toHaveAttribute('href', new RegExp(`^https://.+/storage/v1/object/sign/verification-docs/${id(8)}/ruhsat\\.pdf\\?token=abc$`));
  expect(sent.pop()).toMatchObject({ name: `POST storage/object/sign/verification-docs/${id(8)}/ruhsat.pdf`, body: { expiresIn: 300 } });
  await press(okan, '✓ Kabul et');
  await press(ask(page), '✓ Kabul et');
  await expect(toast(page)).toHaveText('Belge kabul edildi ✓');
  await expect(okan).toHaveCount(0);
  await press(row(page, 'documents', 'Derya Aksoy'), '✕ Reddet');
  await press(ask(page), '✕ Reddet');
  expect(sent).toHaveLength(1); // no note, nothing sent
  await ask(page).getByRole('textbox').fill('Fotoğraf bulanık.');
  await press(ask(page), '✕ Reddet');
  await expect(box(page, 'documents')).toContainText('Burada belge yok.');
  expect(sent.map((s) => s.body)).toEqual([{ p_id: id(31), p_accept: true, p_note: null }, { p_id: id(32), p_accept: false, p_note: 'Fotoğraf bulanık.' }]);
  await close();
});

// ── Approval ──
const SHOWN = {
  events: ['Çay buluşması', 'Tanışma akşamı.', 'Köln Kültür Derneği', 'dernek@example.com', 'https://meet.example.com/abc', 'Ayşe Yılmaz'],
  webinars: ['Vergi beyannamesi', 'Adım adım.', 'https://zoom.example.com/j/1', '60 dakika', 'Elif Şahin'],
  businesses: ['Lezzet Lokantası', 'Weidengasse 1', '0221 98765', 'lezzet.example.com', 'lezzet@example.com', 'Öneren', 'Ayşe Yılmaz'],
  jobs: ['Garson aranıyor', 'Lezzet Lokantası', 'Ali Bey', '14 €/saat', 'Akşam vardiyası.', 'www.example.com', 'is@example.com', '0176 1234567'],
  swaps: ['Köln → İzmir', 'Yazın iki hafta.', '~2 hafta', 'Ayşe Yılmaz'],
  tutors: ['Matematik', 'Gymnasium', 'Lise öğretmeniyim.', 'Yüz yüze veya online'],
};
for (const [list, texts] of Object.entries(SHOWN)) {
  test(`${list}: onaydan önce yazılan her alan görünüyor; Onayla, Reddet ve hata cümlesi doğru`, async ({ browser }) => {
    const table = { swaps: 'swap_offers' }[list] || list;
    let answer = NOTHING;
    const { page, sent, tables, close } = await open(browser, `#${/swaps|tutors/.test(list) ? 'content/' : ''}${list}`, { answers: { [`PATCH ${table}`]: () => answer } });
    const first = box(page, list).locator('[data-id]').first();
    for (const text of texts) await expect(first.getByText(text).first(), text).toBeVisible();

    await press(first, '✓ Onayla'); // the database changed no row
    await expect(toast(page)).toContainText('Kaydedilemedi');
    await expect(first.getByRole('button', { name: '✓ Onayla' })).toBeEnabled();
    answer = refuse('Bu kayıt onaylanamaz.');
    await press(first, '✓ Onayla');
    await expect(toast(page)).toHaveText('Bu kayıt onaylanamaz.');
    answer = undefined;
    await press(first, '✕ Reddet');
    await press(ask(page), '✕ Reddet');
    await expect(toast(page)).toHaveText('Reddedildi.');
    expect(tables[table][0].status).toBe('rejected');
    await box(page, list).getByRole('button', { name: 'Tümü' }).click();
    await press(row(page, list, texts[0]), '✓ Onayla');
    await expect(row(page, list, texts[0])).toContainText('✓ Yayında');
    expect(tables[table][0].status).toBe('approved');
    expect(names(sent)).toEqual(Array(4).fill(`PATCH ${table}`));
    await close();
  });
}

test('doktor önerisi adresi, telefonu, sigortası ve açıklamasıyla görünüyor', async ({ browser }) => {
  const own = rows(); own.doctors.push({ ...own.doctors[0], id: 99, name: 'Dr. Ekipten', languages: null, lang: 'Deutsch, Türkisch' });
  const { page, tables, close } = await open(browser, '#content/doctors', { tables: own });
  await expect(row(page, 'doctors', 'Dr. Ekipten')).toContainText('Deutsch, Türkisch'); // entries of the team have one text instead of a list
  const doctor = row(page, 'doctors', 'Dr. Aylin Kurt');
  for (const text of ['Ringstr. 5', '0221 555666', 'Her İkisi', 'Türkçe konuşuyor.', 'Türkçe, Almanca']) await expect(doctor.getByText(text), text).toBeVisible();
  await press(doctor, '✓ Onayla');
  await expect(toast(page)).toHaveText('Onaylandı ✓');
  expect(tables.doctors[0].active).toBe(true);
  await close();
});

test('etkinlik ve webinar kendi sayfasında düzenleniyor; webinarda öne çıkarma ve kayıt adresi panelde', async ({ browser }) => {
  const { page, sent, close } = await open(browser, '#events');
  await expect(row(page, 'events', 'Çay buluşması').getByRole('link', { name: '✏️ Düzenle' })).toHaveAttribute('href', `events.html?edit=${id(41)}`);
  await go(page, 'webinars');
  const webinar = row(page, 'webinars', 'Vergi beyannamesi');
  await expect(webinar.getByRole('link', { name: '✏️ Düzenle' })).toHaveAttribute('href', `webinar.html?edit=${id(51)}`);
  await press(webinar, '⭐ Öne çıkar / kayıt');
  await ask(page).getByLabel('⭐ Öne çıkan').check();
  await ask(page).getByLabel('⭐ BizdenBize düzenliyor').check();
  await field(ask(page), 'Tür').selectOption('recorded');
  await press(ask(page), '💾 Kaydet');
  await expect(ask(page).getByRole('alert')).toHaveText('Kayıtlı bir webinar için kayıt adresini yaz.');
  await field(ask(page), /^Kayıt adresi/).fill('youtu.be/xyz');
  await press(ask(page), '💾 Kaydet');
  await expect(webinar).toContainText('⭐ BizdenBize');
  await expect(webinar).toContainText('▶️ Kayıtlı');
  expect(sent.map((s) => s.body)).toEqual([{ is_featured: true, host_type: 'bizdenbize', kind: 'recorded', recording_url: 'https://youtu.be/xyz' }]);
  await close();
});

test('sahiplik talepleri talep eden üye ve belgeleriyle; onay ve ret veritabanı fonksiyonuyla', async ({ browser }) => {
  const { page, sent, tables, close } = await open(browser, '#businesses/claims');
  const shop = row(page, 'businesses', 'Usta Oto');
  await expect(box(page, 'businesses').locator('[data-id]')).toHaveCount(1);
  await expect(shop).toContainText('Derya Aksoy');
  await expect(shop).toContainText('gewerbe.jpg');
  await press(shop, '✕ Talebi reddet');
  await ask(page).getByRole('textbox').fill('Belge başka bir işletmenin.');
  await press(ask(page), '✕ Talebi reddet');
  await expect(box(page, 'businesses')).toContainText('İşletme yok.');
  Object.assign(tables.businesses[1], { claim_status: 'pending', claimed_by: id(9) });
  await box(page, 'businesses').getByRole('button', { name: 'Tümü' }).click();
  await press(shop, '✓ Talebi onayla');
  await expect(ask(page)).toContainText('Derya Aksoy işletmenin sahibi olur');
  await press(ask(page), '✓ Talebi onayla');
  await expect(toast(page)).toHaveText('Talep onaylandı ✓');
  expect(sent.map((s) => s.body)).toEqual([{ p_business: id(62), p_accept: false, p_note: 'Belge başka bir işletmenin.' }, { p_business: id(62), p_accept: true, p_note: null }]);
  await close();
});

test('işletme: sahibi görünüyor ve boşaltılabiliyor, "Doğrulandı" açılıp kapanıyor', async ({ browser }) => {
  const { page, tables, close } = await open(browser, '#businesses/approved');
  const shop = row(page, 'businesses', 'Kuaför Deniz');
  await shop.getByText('Ayrıntılar').click();
  await expect(shop).toContainText('SahibiElif Şahin');
  await press(shop, 'Doğrulamayı kaldır');
  await expect(shop.getByRole('button', { name: '✓ Doğrulandı yap' })).toBeVisible();
  await press(shop, 'Sahibini boşalt');
  await expect(ask(page)).toContainText('Elif Şahin artık bu işletmeyi düzenleyemez');
  await press(ask(page), 'Sahibini boşalt');
  await expect(toast(page)).toHaveText('İşletmenin artık sahibi yok.');
  expect(tables.businesses[2]).toMatchObject({ owner_id: null, created_by: id(7), is_verified: false });
  await close();
});

// ── Taking something off the site ──
for (const [list, title, type] of [['listings', 'Bisiklet', 'listing'], ['emlak', 'İki odalı ev', 'emlak']]) {
  test(`${list}: kaldırma sebep istiyor, fotoğrafı da siliyor; olmazsa "kaldırıldı" demiyor`, async ({ browser }) => {
    let refused = true;
    const { page, sent, close } = await open(browser, `#content/${list}`, { answers: { 'POST rpc/bb_admin_remove_content': () => (refused ? refuse('Bu tür buradan kaldırılamaz.') : undefined) } });
    const ad = row(page, list, title);
    await expect(ad.getByRole('link', { name: title })).toHaveAttribute('href', `${type}-detail.html?id=${id(list === 'emlak' ? 91 : 81)}`);
    await press(ad, '🗑 Kaldır');
    await expect(ask(page)).toContainText(`“${title}”`);
    await press(ask(page), '🗑 Kaldır');
    expect(sent).toEqual([]);
    await ask(page).getByRole('textbox').fill('Fiyat gerçek değil.');
    await press(ask(page), '🗑 Kaldır');
    await expect(ask(page).getByRole('alert')).toHaveText('Bu tür buradan kaldırılamaz.');
    await expect(ask(page).getByRole('textbox')).toHaveValue('Fiyat gerçek değil.');
    expect(names(sent)).toEqual(['POST rpc/bb_admin_remove_content']);
    refused = false;
    await press(ask(page), '🗑 Kaldır');
    await expect(toast(page)).toHaveText('Kaldırıldı. Sebep kayda geçti.');
    await expect(ad).toHaveCount(0);
    expect(sent[1].body).toEqual({ p_type: type, p_id: id(list === 'emlak' ? 91 : 81), p_reason: 'Fiyat gerçek değil.' });
    expect(sent[2]).toMatchObject({ name: 'DELETE storage/object/listing-photos', body: { prefixes: [`${id(2)}/a.jpg`] } });
    await go(page, 'modlog');
    await expect(box(page, 'modlog').locator('[data-id]').first()).toContainText('🗑 İçerik kaldırma');
    await expect(box(page, 'modlog').locator('[data-id]').first()).toContainText('Fiyat gerçek değil.');
    await close();
  });
}

test('gizlenen ilan geri getirilebiliyor; satılmış ve süresi dolmuş olanlar böyle yazıyor', async ({ browser }) => {
  const { page, tables, close } = await open(browser, '#content/listings');
  await expect(row(page, 'listings', 'Telefon')).toContainText('Satıldı');
  await expect(row(page, 'listings', 'Mont')).toContainText('Süresi doldu');
  await press(row(page, 'listings', 'Dolap'), '↩︎ Geri getir');
  await expect(row(page, 'listings', 'Dolap')).toContainText('✓ Yayında');
  await press(row(page, 'listings', 'Bisiklet'), '🙈 Gizle');
  await expect(row(page, 'listings', 'Bisiklet')).toContainText('🙈 Gizli');
  expect(tables.classified_listings.map((l) => l.active)).toEqual([false, true, true, true]);
  await close();
});

test('takas değerlendirmesi: kayıt, silme ve haber sırayla; silinemezse bu yazıyor', async ({ browser }) => {
  let stuck = true;
  const { page, sent, close } = await open(browser, '#content/reviews', { answers: { 'DELETE swap_reviews': () => (stuck ? NOTHING : undefined) } });
  await expect(row(page, 'reviews', 'Ev tertemizdi.')).toContainText('★★★★');
  await press(row(page, 'reviews', 'Ayşe Yılmaz'), '🗑 Kaldır');
  await ask(page).getByRole('textbox').fill('Hakaret içeriyor.');
  await press(ask(page), '🗑 Kaldır');
  await expect(ask(page).getByRole('alert')).toContainText('Sebep kayda geçti, ama değerlendirme silinemedi.');
  stuck = false;
  await press(ask(page), '🗑 Kaldır');
  await expect(box(page, 'reviews')).toContainText('Değerlendirme bulunamadı.');
  expect(names(sent)).toEqual(['POST moderation_actions', 'DELETE swap_reviews', 'DELETE swap_reviews', 'POST rpc/bb_admin_notify']);
  expect(sent[0].body).toMatchObject({ action: 'content_removed', reason_code: 'rules_violation' }); // the words the database allows
  expect(sent[3].body.p_user).toBe(id(2));
  await close();
});

// ── Suggestions and library ──
test('öneri kütüphaneye: konu, tür ve kurum önerisi doğru; adres temiz kaydediliyor; öneren haber alıyor', async ({ browser }) => {
  const { page, sent, tables, close } = await open(browser, '#content/suggestions');
  await expect(row(page, 'suggestions', 'Oturum izni')).toContainText('🚗 Ehliyet · Video');
  const older = row(page, 'suggestions', 'Dil kursu'); // ogrenim.html has other topics than the library
  await expect(older).toContainText('Öğrenim');
  await expect(older).toContainText('📜 Diploma Denkliği · Bağlantı');
  await press(older, '✎ Düzenle & Ekle');
  await expect(field(ask(page), 'Kategori *')).toHaveValue('recognition');
  await press(ask(page), 'Vazgeç');
  await press(row(page, 'suggestions', 'Oturum izni'), '✎ Düzenle & Ekle');
  await expect(field(ask(page), 'Kaynak kurum *')).toHaveValue('Bundesamt für Migration und Flüchtlinge (BAMF)');
  await expect(field(ask(page), 'Kategori *')).toHaveValue('driving');
  await expect(field(ask(page), 'Tür')).toHaveValue('video');
  await expect(ask(page).getByLabel('Türkçe var')).toBeChecked();
  expect(await field(ask(page), 'Kategori *').locator('option').count()).toBe(15); // the 14 of library.html and "seç"
  await field(ask(page), 'Bağlantı *').fill('http://www.bamf.de/a');
  await press(ask(page), '📚 Kütüphaneye ekle');
  await expect(ask(page).getByRole('alert')).toHaveText('Bağlantı https:// ile başlayan tam bir adres olmalı. Kendi sayfamız için: /sayfa.html');
  await field(ask(page), 'Bağlantı *').fill('https://www.bamf.de/a?b="c');
  await press(ask(page), '📚 Kütüphaneye ekle');
  await expect(toast(page)).toHaveText('📚 Kaynak eklendi, öneren üyeye haber verildi ✓');
  expect(names(sent)).toEqual(['POST resources', 'PATCH suggestions', 'POST rpc/bb_admin_notify']);
  expect(sent[0].body).toMatchObject({ url: 'https://www.bamf.de/a?b=%22c', category: 'driving', type: 'video', lang: ['TR', 'DE'], is_published: true, last_verified: day(0) });
  expect(sent[2].body).toEqual({ p_title: '💡 Önerin kütüphaneye eklendi', p_body: '"Oturum izni" artık Kütüphane\'de. Paylaştığın için teşekkürler!', p_link: 'library.html', p_user: id(2) });
  expect(tables.suggestions[0].status).toBe('done');
  await close();
});

test('öneri eklendi ama işaretlenemedi: bu yazıyor, kaynak ikinci kez eklenmiyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, '#content/suggestions', { answers: { 'PATCH suggestions': () => NOTHING } });
  await expect(row(page, 'suggestions', 'Dil kursu').getByRole('link')).toHaveAttribute('href', 'https://www.example.com/kurs');
  await press(row(page, 'suggestions', 'Dil kursu'), '✎ Düzenle & Ekle');
  await expect(field(ask(page), 'Kategori *')).toHaveValue('recognition');
  await field(ask(page), 'Kaynak kurum *').fill('Örnek Okul');
  await field(ask(page), 'Türkçe açıklama *').fill('Kurs listesi');
  await press(ask(page), '📚 Kütüphaneye ekle');
  await expect(toast(page)).toHaveText('📚 Kaynak eklendi, ama öneri “işlendi” olarak işaretlenemedi. Listeden elle işaretle.');
  await expect(ask(page)).toHaveCount(0);
  expect(names(sent)).toEqual(['POST resources', 'PATCH suggestions']);
  await close();
});

test('kütüphane: "Kontrol ettim", "Bozuk" ve "Düzenle" gerçek sonucu söylüyor, liste yenileniyor', async ({ browser }) => {
  let answer;
  const { page, sent, tables, close } = await open(browser, '#resources', { answers: { 'PATCH resources': () => answer } });
  const source = row(page, 'resources', 'Anmeldung');
  await expect(row(page, 'resources', 'Entgeltatlas')).toContainText('Yayında değil');
  await expect(page.locator('#lib-stat-todo')).toHaveText('1');
  await press(source, '✓ Kontrol ettim');
  await expect(toast(page)).toHaveText('✓ Kontrol tarihi güncellendi.');
  await expect(page.locator('#lib-stat-todo')).toHaveText('0');
  expect(sent[0].body).toEqual({ last_verified: day(0), is_published: true, caution: null }); // only our own note goes, a real warning stays
  answer = NOTHING;
  await press(source, 'Bozuk');
  await press(ask(page), 'Bozuk, yayından kaldır');
  await expect(ask(page).getByRole('alert')).toContainText('Kaydedilemedi');
  answer = undefined;
  await press(ask(page), 'Bozuk, yayından kaldır');
  await expect(source).toContainText('Yayında değil');
  await press(source, '✎ Düzenle');
  await field(ask(page), 'Bağlantı *').fill('https://verwaltung.bund.de/yeni');
  await press(ask(page), 'Kaydet');
  await expect(source.getByRole('link')).toHaveAttribute('href', 'https://verwaltung.bund.de/yeni');
  await press(source, '✎ Düzenle');
  await field(ask(page), 'Bağlantı *').fill('//example.com/form-rehberi.html'); // looks like one of our pages, leads elsewhere
  await press(ask(page), 'Kaydet');
  await expect(ask(page).getByRole('alert')).toContainText('Kendi sayfamız için: /sayfa.html');
  await field(ask(page), 'Bağlantı *').fill('/form-rehberi.html');
  await press(ask(page), 'Kaydet');
  await expect(source.getByRole('link')).toHaveAttribute('href', '/form-rehberi.html');
  expect(tables.resources[0]).toMatchObject({ is_published: true, title: 'Anmeldung', lang: ['DE'] });
  await page.getByRole('searchbox', { name: 'Kaynak ara' }).fill('is & calisma');
  await expect(box(page, 'resources').locator('[data-id]')).toHaveCount(1);
  await close();
});

test('yeni kaynak: eksik alan söyleniyor, yazılanlar kalıyor, kaydedilince form boşalıyor', async ({ browser }) => {
  let refused = true;
  const { page, tables, close } = await open(browser, '#resources', { answers: { 'POST resources': () => (refused ? refuse('no', '42501', 403) : undefined) } });
  const form = page.locator('form', { hasText: 'Yeni Kaynak Ekle' });
  await field(form, 'Başlık *').fill('Kindergeld');
  await field(form, 'Kaynak kurum *').fill('Familienkasse');
  await field(form, 'Bağlantı *').fill('https://www.arbeitsagentur.de/kindergeld');
  await field(form, 'Türkçe açıklama *').fill('Çocuk parası');
  await field(form, 'Kategori *').selectOption('family');
  await form.getByLabel('Bağlantıyı şimdi açıp kontrol ettim').uncheck();
  await press(form, 'Kaynağı Ekle');
  await expect(form.getByRole('alert')).toHaveText('Veritabanı bunu yapmadı (42501).');
  await expect(field(form, 'Başlık *')).toHaveValue('Kindergeld');
  refused = false;
  await press(form, 'Kaynağı Ekle');
  await expect(toast(page)).toHaveText('📚 Kaynak eklendi ve yayına alındı.');
  await expect(field(form, 'Başlık *')).toHaveValue('');
  await expect(row(page, 'resources', 'Kindergeld')).toBeVisible();
  expect(tables.resources[0]).toMatchObject({ last_verified: null, caution: 'Bağlantı henüz test edilmedi.', is_published: true });
  await close();
});

// ── Messages, notices, news ──
test('iletişim mesajları: yeni ve cevaplanan ayrı, cevap e-postası hazır, işaret kaydediliyor', async ({ browser }) => {
  const { page, tables, close } = await open(browser, '#messages');
  const message = row(page, 'messages', 'Burak');
  await expect(box(page, 'messages').locator('[data-id]')).toHaveCount(1);
  await expect(message).toContainText('Teknik Sorun');
  await expect(message.getByRole('link', { name: '✉️ Cevap yaz' })).toHaveAttribute('href', 'mailto:burak@example.com?subject=BizdenBize%3A%20Teknik%20Sorun');
  await press(message, '✓ Cevaplandı');
  await expect(box(page, 'messages')).toContainText('Burada mesaj yok.');
  expect(tables.contact_messages[0].status).toBe('answered');
  await expect(page.locator('#menu').getByRole('link', { name: '📬 Mesajlar' }).locator('.nav-badge:visible')).toHaveCount(0);
  await close();
});

test('iletişim mesajı silinebiliyor: önce soruyor, sonra gerçekten gidiyor', async ({ browser }) => {
  const { page, tables, close } = await open(browser, '#messages');
  const id = tables.contact_messages[0].id, ask = page.getByRole('dialog');
  await press(row(page, 'messages', 'Burak'), '🗑 Sil');
  await expect(ask).toContainText('Mesaj silinsin mi?');
  await press(ask, 'Vazgeç');
  expect(tables.contact_messages.some((m) => m.id === id)).toBe(true);
  await press(row(page, 'messages', 'Burak'), '🗑 Sil');
  await press(ask, '🗑 Sil');
  await expect(toast(page)).toHaveText('Mesaj silindi.');
  expect(tables.contact_messages.some((m) => m.id === id)).toBe(false);
  await expect(box(page, 'messages')).toContainText('Burada mesaj yok.');
  await close();
});

test('bildirim: üye adıyla bulunuyor, gönderim tek istek, kaç kişiye gittiği yazıyor', async ({ browser }) => {
  let nobody = false;
  const { page, sent, close } = await open(browser, '#notifications', { answers: { 'POST rpc/bb_admin_notify': () => (nobody ? refuse('Bu seçime uyan üye yok. Bildirim gönderilmedi.') : undefined) } });
  const form = page.locator('#notice-form'), send = '🔔 Bildirimi Gönder';
  await field(form, 'Alıcı').selectOption('member');
  await field(form, 'Başlık').fill('Merhaba');
  await field(form, 'Mesaj').fill('Belgen geldi.');
  await press(form, send);
  await expect(form.getByRole('alert')).toHaveText('Önce bir üye ara ve seç.');
  await form.getByRole('searchbox', { name: 'Üye ara' }).fill('elif');
  await form.getByLabel('Elif Şahin').check();
  await press(form, send);
  await expect(ask(page)).toContainText('Kime: Elif Şahin');
  await press(ask(page), '🔔 Gönder');
  await expect(toast(page)).toHaveText('✅ 1 kişiye gönderildi.');
  await expect(field(form, 'Başlık')).toHaveValue('');

  await field(form, 'Başlık').fill('Bakım var');
  await field(form, 'Mesaj').fill('Bu gece.');
  await press(form, send);
  await expect(ask(page)).toContainText('Bütün onaylı üyeler (5)');
  nobody = true;
  await press(ask(page), '🔔 Gönder');
  await expect(ask(page).getByRole('alert')).toHaveText('Bu seçime uyan üye yok. Bildirim gönderilmedi.');
  await expect(field(form, 'Başlık')).toHaveValue('Bakım var');
  expect(sent.map((s) => s.body)).toEqual([
    { p_title: 'Merhaba', p_body: 'Belgen geldi.', p_link: null, p_user: id(7), p_city: null }, { p_title: 'Bakım var', p_body: 'Bu gece.', p_link: null, p_user: null, p_city: null }]);
  await expect(box(page, 'sent')).toContainText('Bu gece kısa bir ara var.');
  await close();
});

test('gündem: sekmelerde sayılar; düzenleme, sabitleme ve bitirme gerçekten kaydediliyor', async ({ browser }) => {
  const { page, sent, tables, close } = await open(browser, '#gundem');
  const list = box(page, 'gundem');
  await expect(list.getByRole('button', { name: /Yayında/ })).toHaveText(/1$/);
  await press(row(page, 'gundem', 'Yeni oturum kuralı'), '✏️ Düzenle');
  await field(ask(page), /^Link/).fill('http://example.com');
  await press(ask(page), '💾 Kaydet');
  await expect(ask(page).getByRole('alert')).toHaveText('Link https:// ile başlamalı.');
  await field(ask(page), /^Link/).fill('https://example.com/b');
  await field(ask(page), 'Başlık (TR)').fill('Oturumda yenilik');
  await press(ask(page), '💾 Kaydet');
  await expect(toast(page)).toHaveText('Gündem güncellendi ✓');
  expect(sent[0].body).toMatchObject({ kind: 'news', title_tr: 'Oturumda yenilik', title_de: 'Neue Regel', url: 'https://example.com/b', pinned: true });
  expect(Math.abs(new Date(sent[0].body.starts_at) - new Date(rows().community_news[0].starts_at))).toBeLessThan(120000); // the time stays the same on every clock
  await press(row(page, 'gundem', 'Oturumda yenilik'), '⏹ Şimdi bitir');
  await press(ask(page), '⏹ Şimdi bitir');
  await expect(list).toContainText('Kayıt yok.');
  expect(new Date(tables.community_news[0].expires_at) <= new Date()).toBe(true);
  await close();
});

// ── Reports ──
test('şikayetler: kim, kimi, neyi; içerik açılıyor, kaldırılıyor, üye engelleniyor', async ({ browser }) => {
  const { page, sent, tables, close } = await open(browser, '#reports');
  const post = row(page, 'reports', 'Kapora gönderin');
  await expect(box(page, 'reports').getByRole('columnheader')).toHaveCount(8);
  expect(await post.locator('tr').first().locator('td').allInnerTexts()).toEqual(['Ayşe Yılmaz', 'Işık Demir', 'Paylaşım', 'Dolandırıcılık', 'Para istedi.', expect.any(String), '⏳ Bekliyor', expect.stringContaining('İçeriği kaldır')]);
  await expect(post.getByRole('link', { name: 'Işık Demir' })).toHaveAttribute('href', `profil.html?id=${id(4)}`);
  await expect(post.getByRole('link', { name: 'Aç ↗' })).toHaveAttribute('href', `mahallem.html?mod=1&post=${id(182)}`);
  await expect(row(page, 'reports', 'Kötü bir yorum').getByRole('link', { name: 'Aç ↗' })).toHaveAttribute('href', `mahallem.html?mod=1&post=${id(185)}`); // the post the comment stands under
  await expect(row(page, 'reports', 'Avukat').getByRole('link', { name: 'Aç ↗' })).toHaveAttribute('href', `expert-profile.html?id=${id(22)}`);
  await expect(row(page, 'reports', 'Avukat').getByRole('button', { name: '🗑 İçeriği kaldır' })).toHaveCount(0);

  await press(post, '🗑 İçeriği kaldır');
  await expect(ask(page)).toContainText('“Kapora gönderin”');
  await ask(page).getByRole('textbox').fill('Dolandırıcılık denemesi.');
  await press(ask(page), '🗑 Kaldır');
  await expect(post).toHaveCount(0);
  expect(sent[0]).toMatchObject({ name: 'POST rpc/bb_admin_remove_content', body: { p_type: 'post', p_id: id(182), p_reason: 'Dolandırıcılık denemesi.' } });
  await press(row(page, 'reports', 'Avukat'), '🚫 Üyeyi engelle');
  await expect(ask(page)).toContainText('Elif Şahin engellensin mi?');
  await press(ask(page), 'Vazgeç');
  await press(row(page, 'reports', 'Avukat'), '✓ İncelendi');
  await expect(row(page, 'reports', 'Avukat')).toHaveCount(0);
  expect(tables.reports[2].status).toBe('reviewed');
  await close();
});

test('şikayet edilen webinar kendi numarasıyla açılıyor', async ({ browser }) => {
  const tables = rows();
  tables.reports.push({ ...tables.reports[0], id: id(188), target_type: 'webinar', target_id: id(51), target_text: 'Vergi beyannamesi' });
  const { page, close } = await open(browser, '#reports', { tables });
  await expect(row(page, 'reports', 'Vergi beyannamesi').getByRole('link', { name: 'Aç ↗' })).toHaveAttribute('href', `webinar.html?edit=${id(51)}`);
  await close();
});

// ── Deleting an account ──
const DELETE_STEPS = ['POST functions/newsletter', 'DELETE storage/object/avatars', 'DELETE storage/object/listing-photos', 'POST rpc/bb_admin_forget_user', 'POST rpc/record_user_deletion', 'POST rpc/admin_delete_user'];
async function startDeletion(page) {
  await press(row(page, 'deletions', 'Ayşe Yılmaz'), '🗑️ Uygula');
  await expect(ask(page)).toContainText('Ayşe Yılmaz silinsin mi?');
}

test('hesap silme: adres her talepte sorulur, adımlar sırayla, sonunda haber kutusu ve doğru e-posta', async ({ browser }) => {
  const { page, sent, tables, log, close } = await open(browser, '#deletions', { functions: { admin_user_email: ({ p_user_id }) => (p_user_id === id(2) ? 'yeni-adres@example.com' : null) } });
  await expect(row(page, 'deletions', 'Ayşe Yılmaz')).toContainText('yeni-adres@example.com'); // not the older copy in the profile
  await startDeletion(page);
  await expect(ask(page)).toContainText('Artık kullanmıyorum');
  await press(ask(page), '🗑️ Kalıcı olarak sil');
  const notice = page.locator('#notices');
  await expect(notice).toContainText('yeni-adres@example.com');
  expect(names(sent)).toEqual(DELETE_STEPS);
  expect(sent[0].query.get('action')).toBe('forget');
  expect(sent[0].body).toEqual({ email: 'yeni-adres@example.com' });
  expect(sent[4].body).toEqual({ p_user_id: id(2), p_deletion_type: 'user_request', p_reason_code: 'user_request', p_notes: null }); // not what the member wrote
  expect(tables.profiles.some((p) => p.id === id(2))).toBe(false);
  await expect(box(page, 'deletions')).toContainText('Talep yok.');

  const mail = new URL(await notice.getByRole('link').getAttribute('href')), body = mail.searchParams.get('body');
  expect(mail.pathname).toBe('yeni-adres@example.com');
  for (const text of ['Merhaba Ayşe Yılmaz,', 'Talebin üzerine', 'bülten listemizden de çıkarıldın', '24 ay', '10 yıl', 'yazı yayında kalır', 'legal.html#privacy']) expect(body).toContain(text);
  expect(body).not.toContain('hiçbir verin');

  await go(page, 'users'); // the box stays, the address stands nowhere else
  await expect(notice).toBeVisible();
  await press(notice, 'Haber verdim, kapat');
  await expect(ask(page)).toContainText('yeni-adres@example.com');
  await press(ask(page), 'Haber verdim, kapat');
  await expect(notice).toBeEmpty();
  expect(log.problems).toEqual([]);
  await close();
});

test('üye silme talebini geri aldıysa hesap silinmiyor, liste yenileniyor', async ({ browser }) => {
  const { page, sent, tables, close } = await open(browser, '#deletions');
  await startDeletion(page);
  tables.deletion_requests.shift(); // meanwhile the member changed his mind
  await press(ask(page), '🗑️ Kalıcı olarak sil');
  await expect(toast(page)).toHaveText('Üye talebini geri aldı. Hesap silinmedi.');
  await expect(ask(page)).toHaveCount(0);
  await expect(box(page, 'deletions')).toContainText('Talep yok.');
  expect(sent).toEqual([]);
  await expect(page.locator('#notices')).toBeEmpty();
  await close();
});

test('veritabanı hesabı silemeyecekse bu önce sorulur: hiçbir şey silinmez, sebebi yazar', async ({ browser }) => {
  for (const [answers, functions, text] of [[{}, { bb_admin_try_delete: () => 'blog_posts' }, 'ona bağlı bir kayıt var (blog_posts)'], [{ 'POST rpc/bb_admin_try_delete': () => FAIL }, {}, 'Hesap silinmedi;']]) {
    const { page, asked, sent, tables, close } = await open(browser, '#deletions', { answers, functions });
    await startDeletion(page);
    await press(ask(page), '🗑️ Kalıcı olarak sil');
    await expect(ask(page).getByRole('alert')).toContainText('Durdu: “Durum kontrolü” olmadı.');
    await expect(ask(page).getByRole('alert')).toContainText(text);
    expect(asked.filter((a) => a.name.endsWith('try_delete')).map((a) => a.body)).toEqual([{ p_user: id(2) }]);
    expect(sent).toEqual([]);
    expect(tables.profiles.some((p) => p.id === id(2))).toBe(true);
    expect(tables.files.some((f) => f.user_id === id(2))).toBe(true);
    await close();
  }
});

test('silme talebi bu arada reddedildiyse hesap silinmiyor; okunamazsa da silinmiyor', async ({ browser }) => {
  let broken = false;
  const { page, sent, tables, close } = await open(browser, '#deletions', { answers: { 'GET deletion_requests': (q) => (broken && q.has('id') ? FAIL : undefined) } });
  await startDeletion(page);
  broken = true;
  await press(ask(page), '🗑️ Kalıcı olarak sil');
  await expect(ask(page).getByRole('alert')).toContainText('Durdu: “Durum kontrolü” olmadı.');
  broken = false;
  tables.deletion_requests[0].status = 'rejected';
  await press(ask(page), '🗑️ Kalıcı olarak sil');
  await expect(toast(page)).toHaveText('Bu talep artık beklemiyor. Hesap silinmedi.');
  expect(sent).toEqual([]);
  await close();
});

for (const [call, step, answer, done] of [
  ['POST rpc/admin_user_email', 'E-posta adresini okuma', FAIL, 0],
  ['POST functions/newsletter', 'Bülten listesinden çıkarma', { status: 502, json: { error: 'upstream' } }, 1], // an outside service: nothing is deleted yet
  ['DELETE storage/object/listing-photos', 'Dosyaları silme', { status: 400, json: { message: 'no', error: 'no', statusCode: '400' } }, 3],
  ['DELETE storage/object/avatars', 'Dosyaları silme', { json: [] }, 3], // an empty answer: the file is still there
  ['POST rpc/bb_admin_forget_user', 'Gönderdiği yazıları ve iletişim mesajlarını silme', FAIL, 4],
  ['POST rpc/record_user_deletion', 'Silme kaydını yazma', refuse('no', '42501', 403), 5],
  ['POST rpc/admin_delete_user', 'Hesabı silme', FAIL, 6],
]) {
  test(`hesap silme "${step}" adımında durursa bunu söylüyor ve kaldığı yerden tamamlanabiliyor (${call.split('/').pop()})`, async ({ browser }) => {
    let broken = false;
    const { page, sent, tables, close } = await open(browser, '#deletions', { answers: { [call]: () => (broken ? answer : undefined) } });
    await startDeletion(page);
    broken = true;
    await press(ask(page), '🗑️ Kalıcı olarak sil');
    await expect(ask(page).getByRole('alert')).toContainText(`Durdu: “${step}” olmadı.`);
    await expect(ask(page).getByRole('alert')).toContainText({ 3: 'Hesap silinmedi, ama dosyalarının bir kısmı silinmiş olabilir;' }[done] || (done > 3 ? 'Hesap silinmedi, ama dosyaları silindi;' : 'Hesap silinmedi;')); // what cannot be taken back is said
    expect(names(sent)).toEqual(DELETE_STEPS.slice(0, done));
    expect(tables.profiles.some((p) => p.id === id(2))).toBe(true);
    await expect(page.locator('#notices')).toBeEmpty();
    broken = false;
    await press(ask(page), '🗑️ Kalıcı olarak sil');
    await expect(page.locator('#notices')).toContainText('uye2@example.com');
    expect(names(sent).filter((n) => n === 'POST rpc/record_user_deletion')).toHaveLength(call.includes('record') ? 2 : 1); // written once
    await close();
  });
}

test('hesap gerçekten silindiyse cevap yolda kaybolsa da haber kutusu çıkıyor', async ({ browser }) => {
  const t = rows();
  const { page, close } = await open(browser, '#deletions', { tables: t, answers: { 'POST rpc/admin_delete_user': () => { t.profiles = t.profiles.filter((p) => p.id !== id(2)); return { status: 504, json: {} }; } } });
  await startDeletion(page);
  await press(ask(page), '🗑️ Kalıcı olarak sil');
  await expect(page.locator('#notices')).toContainText('uye2@example.com');
  await close();
});

test('son adımda hiç cevap gelmezse "silinmedi" denmiyor, adres pencerede duruyor', async ({ browser }) => {
  let offline = false;
  const { page, close } = await open(browser, '#deletions', { answers: {
    'POST rpc/admin_delete_user': () => { offline = true; return FAIL; },
    'GET profiles': () => (offline ? FAIL : undefined),
  } });
  await startDeletion(page);
  await press(ask(page), '🗑️ Kalıcı olarak sil');
  const said = ask(page).getByRole('alert');
  await expect(said).toContainText('hesap silinmiş olabilir');
  await expect(said).toContainText('uye2@example.com');
  await expect(said).not.toContainText('silinmedi');
  await close();
});

test('üye listesinden silme: neden gerekiyor, not kayda geçiyor, e-postada neden yazıyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, '#users');
  await press(row(page, 'users', 'Işık Demir'), '🗑️ Sil');
  await expect(ask(page)).toContainText('Işık Demir (uye4@example.com) kalıcı olarak silinecek');
  await press(ask(page), '🗑️ Kalıcı olarak sil');
  expect(sent).toEqual([]);
  await field(ask(page), 'Silme nedeni').selectOption('scam');
  await field(ask(page), /^Kısa not/).fill('Üç şikayet.');
  await press(ask(page), '🗑️ Kalıcı olarak sil');
  const body = new URL(await page.locator('#notices').getByRole('link').getAttribute('href')).searchParams.get('body');
  expect(body).toContain('Sebep: Dolandırıcılık');
  expect(body).not.toContain('Talebin üzerine');
  expect(sent.find((s) => /record/.test(s.name)).body).toEqual({ p_user_id: id(4), p_deletion_type: 'admin_removal', p_reason_code: 'scam', p_notes: 'Üç şikayet.' });
  await expect(row(page, 'users', 'Işık Demir')).toHaveCount(0);
  await close();
});

test('silme talebini reddetmek de önce güncel duruma bakıyor', async ({ browser }) => {
  const { page, sent, tables, close } = await open(browser, '#deletions');
  await press(row(page, 'deletions', 'Ayşe Yılmaz'), '✕ Reddet');
  await press(ask(page), '✕ Talebi reddet');
  await expect(toast(page)).toHaveText('Talep reddedildi.');
  expect(tables.deletion_requests[0].status).toBe('rejected');
  expect(names(sent)).toEqual(['PATCH deletion_requests']);
  await close();
});

test('pencere iş sürerken kapanmıyor, düğme ikinci kez basılamıyor', async ({ browser }) => {
  let go2;
  const wait = new Promise((ok) => { go2 = ok; });
  const { page, sent, close } = await open(browser, '#jobs', { answers: { 'POST rpc/bb_admin_remove_content': async () => { await wait; } } });
  await press(row(page, 'jobs', 'Garson aranıyor'), '🗑 Kaldır');
  await ask(page).getByRole('textbox').fill('Sahte ilan.');
  await press(ask(page), '🗑 Kaldır');
  await expect(ask(page).getByRole('button', { name: '🗑 Kaldır' })).toBeDisabled();
  await expect(ask(page).getByRole('button', { name: 'Vazgeç' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(ask(page)).toBeVisible();
  go2();
  await expect(toast(page)).toHaveText('Kaldırıldı. Sebep kayda geçti.');
  await expect(ask(page)).toHaveCount(0);
  expect(names(sent)).toEqual(['POST rpc/bb_admin_remove_content']);
  await close();
});

test('fotoğraf dosyası silinemezse bu da yazıyor', async ({ browser }) => {
  const { page, close } = await open(browser, '#content/listings', { answers: { 'DELETE storage/object/listing-photos': () => ({ json: [] }) } });
  await expect(row(page, 'listings', 'Bisiklet').locator('img')).toHaveAttribute('src', `${STORAGE}listing-photos/${id(2)}/a.jpg`);
  await press(row(page, 'listings', 'Bisiklet'), '🗑 Kaldır');
  await ask(page).getByRole('textbox').fill('Sahte.');
  await press(ask(page), '🗑 Kaldır');
  await expect(toast(page)).toHaveText('Kaldırıldı ve kayda geçti. Resim dosyası silinemedi ya da zaten yoktu.');
  await close();
});
