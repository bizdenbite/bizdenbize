// Tests for messages.html, the groups (gruppen, gruppe), campaigns and news,
// and for the two scripts that most pages load: nav-msg-badge.js and translate-widget.js.
import { test, expect } from '@playwright/test';
import { visit } from './lib/visit.mjs';
import { ME, OTHER } from './lib/fake-supabase.mjs';
import { STORAGE } from './lib/answers/mahallem.mjs';

const uid = (n) => `4444444${n}-4444-4444-8444-44444444444${n}`;
const ago = (minutes) => new Date(Date.now() - minutes * 6e4).toISOString();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const FAIL = { status: 500, json: { code: 'XX000', message: 'fake failure' } };
const refuse = (message) => ({ status: 400, json: { code: 'P0001', message } }); // a sentence of the database for the member

// Opens a page. "answers" come before those of the fake backend: { 'GET messages': (query, body) => rows, FAIL, refuse(…) or undefined }.
// "asked": every question to the database, "sent": everything that was written, both from the first moment on.
// "keep": what the browser tab still remembers from the page before.
// "live": the connection over which the database reports new rows, see liveRows().
async function open(browser, path, answers = {}, { keep = {}, live, ...options } = {}) {
  const asked = [], sent = [];
  const early = {
    newContext: async (o) => {
      const context = await browser.newContext(o), make = context.newPage.bind(context);
      await context.addInitScript((k) => Object.entries(k).forEach(([name, v]) => sessionStorage.setItem(name, v)), keep);
      context.newPage = async () => {
        const page = await make();
        if (live) await page.routeWebSocket(/\/realtime\//, live.answer);
        await page.route(/\.supabase\.co\/rest\/v1\//, async (route) => {
          const req = route.request(), url = new URL(req.url()), method = req.method();
          if (method === 'OPTIONS') return route.fallback();
          const name = `${method} ${url.pathname.split('/rest/v1/')[1]}`, body = JSON.parse(req.postData() || 'null');
          (method === 'GET' || name.includes('rpc/') ? asked : sent).push({ name, query: url.searchParams, body });
          const own = answers[name] && await answers[name](url.searchParams, body);
          if (own === undefined) return route.fallback();
          const single = /pgrst\.object/.test(req.headers().accept || '') && Array.isArray(own);
          return route.fulfill({ status: own.status || 200, headers: { 'access-control-allow-origin': '*' }, json: own.json || (single ? own[0] : own) }).catch(() => {}); // the page may be closed by now
        });
        return page;
      };
      return context;
    },
  };
  const v = await visit(early, { path, ...options });
  return { ...v, asked, sent, count: (name) => asked.filter((q) => q.name === name).length };
}
// Answers like Supabase Realtime: a page asks for the new rows of a table, tell(table, row) sends one to everybody who asked for it.
function liveRows() {
  const asked = [];
  const answer = (ws) => ws.onMessage((text) => {
    const raw = JSON.parse(text), list = Array.isArray(raw);
    const [join, ref, topic, event, payload] = list ? raw : [raw.join_ref, raw.ref, raw.topic, raw.event, raw.payload];
    const send = (e, p, r = null) => ws.send(JSON.stringify(list ? [join, r, topic, e, p] : { topic, event: e, payload: p, ref: r, join_ref: join }));
    if (event !== 'phx_join') return send('phx_reply', { status: 'ok', response: {} }, ref);
    const wanted = (payload.config?.postgres_changes || []).map((c) => ({ ...c, id: asked.length + 1 }));
    send('phx_reply', { status: 'ok', response: { postgres_changes: wanted } }, ref);
    for (const c of wanted) asked.push({ ...c, send });
  });
  const tell = (table, record) => asked.filter((c) => c.table === table).forEach((c) => c.send('postgres_changes', { ids: [c.id], data: {
    schema: 'public', table, type: 'INSERT', commit_timestamp: new Date().toISOString(), errors: null, columns: Object.keys(record).map((name) => ({ name, type: 'text' })), record,
  } }));
  return { answer, tell, tables: () => asked.map((c) => c.table).sort() };
}
// The member comes back to the page after some time: the browser reports that with several events at once
const comeBack = (page, seconds) => page.evaluate((s) => {
  const now = Date.now;
  Date.now = () => now() + s * 1000;
  document.dispatchEvent(new Event('visibilitychange'));
  window.dispatchEvent(new Event('focus'));
  window.dispatchEvent(new PageTransitionEvent('pageshow'));
}, seconds);

// Another tab comes to the front (true), or this one comes back (false)
const tab = (page, hidden) => page.evaluate((h) => {
  const now = Date.now;
  Date.now = () => now() - 6e4; // the menu asked a moment ago and does not ask again; the minute is for slow computers
  Object.defineProperties(document, { hidden: { configurable: true, get: () => h }, visibilityState: { configurable: true, get: () => (h ? 'hidden' : 'visible') } });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);

const PEOPLE = [[1, 'Ayşe', 'Yılmaz'], [2, 'Mehmet', 'Öztürk'], [5, 'Zeynep', 'Demir']].map(([n, first_name, last_name]) => ({ id: uid(n), first_name, last_name, city: 'Köln' }));
const people = (query) => PEOPLE.filter((p) => query.get('id').includes(p.id)); // everybody else has left
const talk = (n, more) => ({ id: uid(n + 5), participant_1: n % 2 ? ME : uid(n), participant_2: n % 2 ? uid(n) : ME, listing_id: null, last_message: `Son mesaj ${n}`, last_message_at: ago(n), created_at: ago(n), ...more });
const message = (n, more) => ({ id: `66666666-6666-4666-8666-${String(n).padStart(12, '0')}`, sender_id: uid(1), content: `Mesaj ${n}`, is_read: true, created_at: ago(1000 - n), ...more });
const TALKS = {
  'GET conversations': () => [talk(1), talk(2), talk(3)],
  'GET profiles_public': people,
  'GET messages': (query) => (query.get('select') === 'conversation_id' ? [] : [message(1), message(2, { sender_id: ME })]),
};

// ── nav-msg-badge.js ──
test('okunmamış mesaj sayısı bir kez soruluyor ve düğmenin adında yazıyor; sayfaya dönünce bir kez daha', async ({ browser }) => {
  const { page, count, close } = await open(browser, 'gruppen.html');
  await expect(page.locator('.nav-msg-badge')).toHaveText('2');
  await expect(page.locator('.nav-msg')).toHaveAttribute('aria-label', 'Mesajlar, 2 okunmamış');
  expect(count('POST rpc/unread_message_count')).toBe(1);
  await comeBack(page, -60); // it was asked a moment ago; the minute is for slow computers
  await page.waitForTimeout(300);
  expect(count('POST rpc/unread_message_count')).toBe(1);
  await comeBack(page, 66);
  await expect.poll(() => count('POST rpc/unread_message_count')).toBe(2);
  await close();
});

test('yeni mesaj, sayfa yenilenmeden sayıda ve listede görünüyor; kendi mesajım yeniden sordurmuyor', async ({ browser }) => {
  let unread = 0, last = 'Son mesaj 1';
  const live = liveRows();
  const { page, count, close } = await open(browser, 'messages.html', {
    ...TALKS,
    'GET conversations': () => [talk(1, { last_message: last })],
    'POST rpc/unread_message_count': () => unread,
  }, { live });
  await expect(page.locator('.conv-item .ci-preview')).toHaveText('Son mesaj 1');
  await expect.poll(live.tables).toEqual(['messages', 'notifications']);
  const before = count('POST rpc/unread_message_count');

  live.tell('messages', message(7, { sender_id: ME, conversation_id: talk(1).id }));
  await page.waitForTimeout(1500);
  expect(count('POST rpc/unread_message_count')).toBe(before);

  unread = 1;
  last = 'Selam!';
  live.tell('messages', message(8, { conversation_id: talk(1).id, is_read: false }));
  live.tell('messages', message(9, { conversation_id: talk(1).id, is_read: false })); // two at once: asked once
  await expect(page.locator('.nav-msg-badge')).toHaveText('1');
  await expect(page.locator('.conv-item .ci-preview')).toHaveText('Selam!');
  expect(count('POST rpc/unread_message_count')).toBe(before + 1);
  await close();
});

test('yönetici ve uzman bağlantısı menüde; rol her sayfada yeniden sorulmuyor', async ({ browser }) => {
  const roles = (asked) => asked.filter((q) => q.name === 'GET experts' || (q.name === 'GET profiles' && q.query.get('select').includes('is_admin')));
  const links = async (page) => {
    await expect(page.locator('#avatar-admin-link')).toHaveAttribute('href', 'admin.html');
    await expect(page.locator('#avatar-expert-link')).toHaveAttribute('href', 'expert-panel.html');
  };
  const first = await open(browser, 'gruppen.html');
  await links(first.page);
  expect(roles(first.asked).length).toBe(2);
  const bb_role = await first.page.evaluate(() => sessionStorage.getItem('bb_role'));
  await first.close();

  const next = await open(browser, 'gundem.html', {}, { keep: { bb_role } });
  await links(next.page);
  expect(roles(next.asked)).toEqual([]);
  await next.close();
  const other = await open(browser, 'gundem.html', {}, { keep: { bb_role: bb_role.replace(ME, OTHER) } }); // another member logged in in this tab
  await links(other.page);
  expect(roles(other.asked).length).toBe(2);
  await other.close();
});

test('menüdeki betik ziyaretçide soru sormuyor, eski girişi yeniliyor', async ({ browser }) => {
  const visitor = await open(browser, 'blog.html', {}, { loggedIn: false });
  await expect(visitor.page.locator('#bb-feedback-btn')).toBeVisible();
  expect(visitor.count('POST rpc/unread_message_count')).toBe(0);
  expect(visitor.log.problems).toEqual([]);
  await visitor.close();
  for (const path of ['messages.html', 'gruppe.html?id=2', 'gruppen.html', 'kampanyalar.html', 'gundem.html']) {
    const { page, log, close } = await open(browser, path, {}, { expired: true }); // the login is older than an hour
    await expect(page.locator('.nav-msg-badge')).toHaveText('2');
    await expect(page.locator('body')).not.toContainText('Yüklenemedi');
    expect(log.refused, path).toEqual([]);
    expect(log.problems, path).toEqual([]);
    await close();
  }
});

// ── translate-widget.js ──
test('çeviri: ilk seferinde yazının nereye gittiği soruluyor; aynı yazı ikinci kez gönderilmiyor', async ({ browser }) => {
  const { page, log, close } = await open(browser, 'messages.html', TALKS);
  await page.locator('.conv-item').first().click();
  await expect(page.locator('.bubble')).toHaveCount(2);
  const translate = async (n) => {
    await page.locator('.msg-translate-btn').nth(n).click();
    await page.locator('.msg-translate-dropdown.open .msg-translate-opt').first().click();
  };
  const gone = () => log.writes.filter((w) => w.includes('/abibot-chat')).length;

  await page.evaluate(() => { window.yes = window.confirm; window.confirm = (text) => { window.question = text; return false; }; });
  await translate(0);
  expect(await page.evaluate(() => window.question)).toContain('yapay zeka servisine gönderilir');
  await expect(page.locator('.msg-translation-box')).toHaveCount(0);
  expect(gone()).toBe(0);

  await page.evaluate(() => { window.confirm = window.yes; });
  await translate(0);
  await expect(page.locator('.msg-translation-text')).toHaveText('Örnek answer');
  await translate(0);
  await expect(page.locator('.msg-translation-text')).toHaveText('Örnek answer');
  expect(gone()).toBe(1);
  await translate(1);
  await expect(page.locator('.msg-translation-text')).toHaveCount(2);
  await expect.poll(gone).toBe(2);
  expect(log.dialogs.length).toBe(1); // asked once in this browser
  await close();
});

// ── messages.html ──
test('mesajlar: yüklenemeyen liste ve sohbet boş gibi görünmüyor, düğmeyle yeniden geliyor', async ({ browser }) => {
  let works = false;
  const { page, asked, close } = await open(browser, 'messages.html', {
    ...TALKS,
    'GET conversations': () => (works ? TALKS['GET conversations']() : FAIL),
    'GET messages': (query) => (query.get('select') === 'conversation_id' || works ? TALKS['GET messages'](query) : FAIL),
  });
  const list = page.locator('#conv-items'), chat = page.locator('#active-messages');
  await expect(list).toContainText('Yüklenemedi');
  works = true;
  await list.locator('button').click();
  await expect(list.locator('.conv-item')).toHaveCount(3);
  await expect(list.locator('.ci-name')).toHaveText(['Ayşe Yılmaz', 'Mehmet Öztürk', 'Eski üye']);
  works = false;
  await list.locator('.conv-item').first().click();
  await expect(chat).toContainText('Yüklenemedi');
  works = true;
  await chat.locator('button').click();
  await expect(chat.locator('.bubble')).toHaveText(['Mesaj 1', 'Mesaj 2']);
  expect(asked.filter((q) => q.name === 'GET profiles').every((q) => q.query.get('id') === `eq.${ME}`)).toBe(true); // others only through profiles_public
  await close();
});

test('hızlıca başka sohbete geçince yalnız onun mesajları görünüyor', async ({ browser }) => {
  const { page, close } = await open(browser, 'messages.html', {
    ...TALKS,
    'GET messages': async (query) => {
      if (query.get('select') === 'conversation_id') return [];
      const first = query.get('conversation_id') === `eq.${talk(1).id}`;
      if (first) await wait(700); // this answer comes late
      return [message(1, { content: first ? 'Ayşe yazdı' : 'Mehmet yazdı' })];
    },
  });
  await page.locator('.conv-item').nth(0).click();
  await page.locator('.conv-item').nth(1).click();
  await page.waitForTimeout(1000);
  await expect(page.locator('#ch-name')).toHaveText('Mehmet Öztürk');
  await expect(page.locator('.bubble')).toHaveText(['Mehmet yazdı']);
  await close();
});

test('bağlantıyla açılan yeni sohbet ilk mesajla birlikte kaydediliyor, hazır yazı olduğu gibi geliyor', async ({ browser }) => {
  const ready = '"%100 pamuk" ilanın için yazıyorum:';
  const { page, sent, close } = await open(browser, `messages.html?with=${uid(5)}&ref=${encodeURIComponent(ready)}`, TALKS);
  const input = page.locator('#msg-input');
  await expect(page.locator('#ch-name')).toHaveText('Zeynep Demir');
  await expect(input).toHaveValue(`${ready}\n`);
  await expect(page.locator('.conv-item')).toHaveCount(3);
  expect(sent).toEqual([]);

  await page.locator('#send-btn').click();
  await expect(page.locator('.bubble')).toHaveText([ready]);
  await expect(page.locator('.conv-item')).toHaveCount(4);
  expect(sent.map((s) => [s.name, s.body])).toEqual([
    ['POST conversations', { participant_1: ME, participant_2: uid(5), listing_id: null }],
    ['POST messages', { conversation_id: expect.any(String), sender_id: ME, content: ready }],
  ]);
  await input.fill('Hâlâ duruyor mu?');
  await input.press('Enter');
  await expect.poll(() => sent.length).toBe(3);
  expect(sent[2].name).toBe('POST messages');
  expect(new URL(page.url()).search).toBe(`?with=${uid(5)}`); // a reload must not put the text back into the box
  await close();
});

test('gönderilemeyen mesaj kutuda duruyor ve sebebi yazıyor; gönderilince ve çıkışta taslak siliniyor', async ({ browser }) => {
  let answer = refuse('Bu üyeye mesaj gönderemezsin.');
  const { page, log, close } = await open(browser, 'messages.html', { ...TALKS, 'POST messages': () => answer });
  const input = page.locator('#msg-input'), drafts = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('bb_draft_msg')).length);
  await page.locator('.conv-item').first().click();
  await input.fill('Yarın uygun musun?');
  await page.locator('#send-btn').click();
  await expect.poll(() => log.dialogs).toEqual(['Bu üyeye mesaj gönderemezsin.']);
  answer = FAIL;
  await page.locator('#send-btn').click();
  await expect.poll(() => log.dialogs[1]).toMatch(/^Mesaj gönderilemedi\. Yazdığın duruyor/);
  await expect(input).toHaveValue('Yarın uygun musun?');

  await page.locator('.conv-item').nth(1).click(); // every conversation has its own draft
  await expect(input).toHaveValue('');
  await page.locator('.conv-item').first().click();
  await expect(input).toHaveValue('Yarın uygun musun?');
  answer = undefined;
  await page.locator('#send-btn').click();
  await expect(page.locator('.bubble').last()).toHaveText('Yarın uygun musun?');
  await expect(input).toHaveValue('');
  expect(await drafts()).toBe(0);

  await input.fill('Yarım kalan');
  expect(await drafts()).toBe(1);
  await page.evaluate(() => bbClear()); // what bbLogout() does
  expect(await drafts()).toBe(0);
  await close();
});

// The messages of a long conversation as the page asks for them: the newest ones, or those before a given moment
const newest = (all, query) => all.filter((m) => !query.get('created_at') || m.created_at < query.get('created_at').slice(3)).reverse().slice(0, Number(query.get('limit')));

test('uzun aradan sonra dönünce gelen mesajların hepsine ulaşılıyor', async ({ browser }) => {
  let all = Array.from({ length: 10 }, (_, i) => message(i + 1));
  const { page, close } = await open(browser, 'messages.html', { ...TALKS, 'GET messages': (query) => (query.get('select') === 'conversation_id' ? [] : newest(all, query)) });
  const bubbles = page.locator('.bubble');
  await page.locator('.conv-item').first().click();
  await expect(bubbles).toHaveCount(10);
  all = Array.from({ length: 90 }, (_, i) => message(i + 1)); // 80 new ones: more than one answer holds
  await comeBack(page, 6);
  await expect(bubbles.last()).toHaveText('Mesaj 90');
  await page.locator('.older-btn').click();
  await expect(bubbles).toHaveText(all.map((m) => m.content));
  await close();
});

test('ilk mesaj giderken liste yenilense de mesaj bir kez gidiyor ve kutu boşalıyor', async ({ browser }) => {
  let created = [];
  const { page, sent, count, close } = await open(browser, `messages.html?with=${uid(5)}`, {
    ...TALKS,
    'GET conversations': () => [...created, ...TALKS['GET conversations']()],
    'GET messages': () => [],
    'POST conversations': async (query, body) => {
      created = [talk(5, { ...body, id: uid(9), last_message: null })];
      await wait(900); // stored, but the page does not know it yet
      return created;
    },
  });
  await page.fill('#msg-input', 'Merhaba');
  await page.locator('#send-btn').click();
  await expect.poll(() => created.length).toBe(1);
  await comeBack(page, 6);
  await expect.poll(() => count('GET conversations')).toBe(2);
  await expect(page.locator('.bubble')).toHaveText(['Merhaba']);
  await expect(page.locator('#msg-input')).toHaveValue('');
  await expect(page.locator('.conv-item')).toHaveCount(4);
  await expect(page.locator('.conv-item.active .ci-preview')).toHaveText('Merhaba');
  expect(sent.map((s) => s.name)).toEqual(['POST conversations', 'POST messages']);
  await close();
});

test('sohbet son 50 mesajla açılıyor, eskiler düğmeyle geliyor', async ({ browser }) => {
  const all = Array.from({ length: 120 }, (_, i) => message(i + 1));
  const { page, asked, close } = await open(browser, 'messages.html', { ...TALKS, 'GET messages': (query) => (query.get('select') === 'conversation_id' ? [] : newest(all, query)) });
  const bubbles = page.locator('.bubble'), older = page.locator('.older-btn');
  await page.locator('.conv-item').first().click();
  await expect(bubbles).toHaveCount(50);
  await expect(bubbles.first()).toHaveText('Mesaj 71');
  await expect(bubbles.last()).toBeInViewport();
  await older.click();
  await expect(bubbles).toHaveCount(100);
  await older.click();
  await expect(bubbles).toHaveCount(120);
  await expect(older).toHaveCount(0);
  expect(await bubbles.allTextContents()).toEqual(all.map((m) => m.content));
  expect(asked.filter((q) => q.name === 'GET messages' && q.query.get('limit')).map((q) => q.query.get('limit'))).toEqual(['50', '50', '50']);
  await close();
});

test('eski mesajları okurken sayfaya dönünce yer değişmiyor', async ({ browser }) => {
  let read = false;
  const all = () => Array.from({ length: 40 }, (_, i) => message(i + 1, i % 2 ? { sender_id: ME, is_read: read } : {}));
  const { page, close } = await open(browser, 'messages.html', { ...TALKS, 'GET messages': (query) => (query.get('select') === 'conversation_id' ? [] : newest(all(), query)) });
  await page.locator('.conv-item').first().click();
  await expect(page.locator('.bubble')).toHaveCount(40);
  const early = page.locator('.bubble').nth(5);
  await early.scrollIntoViewIfNeeded();
  await expect(early).toBeInViewport();
  read = true; // the other side has read the messages: the ticks change
  await comeBack(page, 6);
  await expect(page.locator('.msg-row.mine .msg-time').first()).toContainText('✓✓');
  await expect(early).toBeInViewport();
  await close();
});

test('sayfaya dönünce liste ve açık sohbet yenileniyor, okunan mesaj sayıdan düşüyor', async ({ browser }) => {
  const all = [message(1)];
  let unread = 0;
  const { page, asked, close } = await open(browser, 'messages.html', {
    ...TALKS,
    'GET conversations': () => [talk(1, { last_message: all.at(-1).content }), talk(2)],
    'GET messages': (query) => (query.get('select') === 'conversation_id' ? Array.from({ length: unread }, () => ({ conversation_id: talk(1).id })) : [...all].reverse()),
    'POST rpc/unread_message_count': () => unread,
    'POST rpc/mark_conversation_read': () => { unread = 0; return []; },
  });
  await page.locator('.conv-item').first().click();
  await expect(page.locator('.bubble')).toHaveCount(1);
  all.push(message(2, { is_read: false }));
  unread = 1;
  await comeBack(page, 6);
  await expect(page.locator('.bubble')).toHaveText(['Mesaj 1', 'Mesaj 2']);
  await expect(page.locator('.conv-item .ci-preview').first()).toHaveText('Mesaj 2');
  await expect(page.locator('.nav-msg')).toHaveAttribute('aria-label', 'Mesajlar'); // read: nothing is left
  expect(asked.filter((q) => q.name === 'POST rpc/mark_conversation_read').map((q) => q.body)).toEqual([{ p_conversation_id: talk(1).id }]);
  await close();
});

test('açık sohbete gelen mesaj, sekme arkadayken okunmuş sayılmıyor; sekmeye dönünce hemen sayılıyor', async ({ browser }) => {
  const all = [message(1)], live = liveRows();
  const { page, asked, close } = await open(browser, 'messages.html', {
    ...TALKS,
    'GET messages': (query) => (query.get('select') === 'conversation_id' ? all.filter((m) => !m.is_read).map(() => ({ conversation_id: talk(1).id })) : [...all].reverse()),
    'POST rpc/unread_message_count': () => all.filter((m) => !m.is_read).length,
    'POST rpc/mark_conversation_read': () => { all.forEach((m) => { m.is_read = true; }); return []; },
  }, { live });
  const read = () => asked.filter((q) => q.name === 'POST rpc/mark_conversation_read').map((q) => q.body.p_conversation_id);
  const loaded = () => asked.filter((q) => q.name === 'GET messages' && q.query.get('limit')).length;
  const arrives = (n) => { all.push(message(n, { is_read: false })); live.tell('messages', message(n, { conversation_id: talk(1).id, is_read: false })); };
  const first = page.locator('.conv-item').first(), badge = page.locator('.nav-msg-badge');
  await first.click();
  await expect(page.locator('.bubble')).toHaveCount(1);
  await expect.poll(live.tables).toEqual(['messages', 'messages', 'notifications']);

  await tab(page, true);
  arrives(2);
  arrives(3);
  await expect(page.locator('.bubble')).toHaveText(['Mesaj 1', 'Mesaj 2', 'Mesaj 3']);
  await expect(badge).toHaveText('2');
  await expect(first).toHaveClass(/unread/);
  await expect.poll(loaded).toBeGreaterThan(1); // the open conversation has been loaded again as well
  await page.waitForTimeout(300);
  expect(read()).toEqual([]);

  await tab(page, false);
  await expect(badge).toBeHidden();
  await expect(first).not.toHaveClass(/unread/);
  expect(read()).toEqual([talk(1).id]);
  await tab(page, true);
  await tab(page, false); // nothing new: nothing to mark
  arrives(4); // this one is seen at once
  await expect.poll(read).toEqual([talk(1).id, talk(1).id]);
  await close();
});

test('"okundu" gidemezse kaybolmuyor: bağlantı gelince ya da sekmeye dönünce yeniden gidiyor, aynı anda iki kez gitmiyor', async ({ browser }) => {
  const all = [message(1)], live = liveRows(), here = (query) => query.get('conversation_id') === `eq.${talk(1).id}`;
  const done = () => { all.forEach((m) => { m.is_read = true; }); return []; };
  let mark = () => FAIL, release;
  const slow = (answer) => () => new Promise((r) => { release = () => r(answer()); });
  const { page, asked, close } = await open(browser, 'messages.html', {
    ...TALKS,
    'GET messages': (query) => (query.get('select') === 'conversation_id' ? all.filter((m) => !m.is_read).map(() => ({ conversation_id: talk(1).id })) : here(query) ? [...all].reverse() : [message(50)]),
    'POST rpc/unread_message_count': () => all.filter((m) => !m.is_read).length,
    'POST rpc/mark_conversation_read': () => mark(),
  }, { live });
  const online = () => page.evaluate(() => window.dispatchEvent(new Event('online')));
  const read = () => asked.filter((q) => q.name === 'POST rpc/mark_conversation_read').map((q) => q.body.p_conversation_id);
  const marks = async (n) => { // so many requests until now, and no further one
    await expect.poll(() => read().length).toBe(n);
    await page.waitForTimeout(300);
    expect(read()).toEqual(Array(n).fill(talk(1).id));
  };
  const arrives = async (n) => {
    all.push(message(n, { is_read: false }));
    live.tell('messages', message(n, { conversation_id: talk(1).id, is_read: false }));
    await expect(page.locator('.bubble').last()).toHaveText(`Mesaj ${n}`);
  };
  const loaded = () => asked.filter((q) => q.name === 'GET messages' && q.query.get('limit')).length;
  const conv = page.locator('.conv-item'), badge = page.locator('.nav-msg-badge');
  await conv.first().click();
  await expect(page.locator('.bubble')).toHaveCount(1);
  await expect.poll(live.tables).toEqual(['messages', 'messages', 'notifications']);

  await tab(page, true);
  await arrives(2);
  await expect(conv.first()).toHaveClass(/unread/);
  await expect.poll(loaded).toBe(2);
  await marks(0);
  await page.evaluate(() => { delete window.loadConversations; }); // the menu loads everything again a second after a message, which would also mark it
  await tab(page, false); // no connection yet
  await marks(1);
  await expect(conv.first()).toHaveClass(/unread/);
  await tab(page, true);
  await online(); // the connection is back, but nobody looks
  await marks(1);
  await tab(page, false);
  await marks(2);

  mark = slow(done);
  await online();
  await tab(page, false); // both at once
  await marks(3);
  release();
  await expect(conv.first()).not.toHaveClass(/unread/);
  await expect(badge).toBeHidden();
  await online();
  await tab(page, false); // it is there: nothing to make up for
  await marks(3);

  await arrives(3);
  await marks(4);
  await arrives(4); // while the request for the one before is on its way
  await marks(4);
  release();
  await marks(5);
  mark = () => FAIL;
  await online();
  release(); // the second one is through as well
  await marks(5);

  mark = slow(() => FAIL);
  await arrives(5);
  await marks(6);
  mark = () => FAIL;
  await online(); // the connection changes while the request is on its way, which breaks it off
  release();
  await marks(7);

  await conv.nth(1).click(); // another conversation is open now: the first one is not marked behind its back
  await expect(page.locator('.bubble')).toHaveText(['Mesaj 50']);
  await online();
  await tab(page, false);
  await marks(7);
  mark = done;
  await conv.first().click();
  await marks(8);
  await close();
});

test('bağlantı yokken gelen mesajlar ekrana gelmeden okunmuş sayılmıyor', async ({ browser }) => {
  const all = [message(1)], live = liveRows(), marked = []; // marked: what stood on the screen when the request for "read" came
  let off = false;
  const net = (answer) => (query) => (off ? FAIL : answer(query));
  const { page, close } = await open(browser, 'messages.html', {
    'GET conversations': net(TALKS['GET conversations']), 'GET profiles_public': net(people),
    'GET messages': net((query) => (query.get('select') === 'conversation_id' ? all.filter((m) => !m.is_read).map(() => ({ conversation_id: talk(1).id })) : [...all].reverse())),
    'POST rpc/unread_message_count': net(() => all.filter((m) => !m.is_read).length),
    'POST rpc/mark_conversation_read': net(async () => { marked.push(await page.locator('.bubble').allTextContents()); all.forEach((m) => { m.is_read = true; }); return []; }),
  }, { live });
  const conv = page.locator('.conv-item').first();
  await conv.click();
  await expect(page.locator('.bubble')).toHaveCount(1);
  await expect.poll(live.tables).toEqual(['messages', 'messages', 'notifications']);

  await tab(page, true);
  all.push(message(2, { is_read: false }));
  live.tell('messages', message(2, { conversation_id: talk(1).id, is_read: false }));
  await expect(page.locator('.bubble')).toHaveCount(2);
  await expect(conv).toHaveClass(/unread/);
  off = true;
  all.push(message(3, { is_read: false }), message(4, { is_read: false })); // nobody tells the page
  await tab(page, false);
  await page.waitForTimeout(500);
  off = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.locator('.bubble')).toHaveText(['Mesaj 1', 'Mesaj 2', 'Mesaj 3', 'Mesaj 4']);
  await expect(conv).not.toHaveClass(/unread/);
  expect(marked).toEqual([['Mesaj 1', 'Mesaj 2', 'Mesaj 3', 'Mesaj 4']]);
  await close();
});

test('"İlanlar" ilana göre topluyor, resim sitenin kendi deposundan geliyor', async ({ browser }) => {
  const { page, close } = await open(browser, 'messages.html', {
    ...TALKS,
    'GET conversations': () => [talk(1, { listing_id: uid(8) }), talk(2, { listing_id: uid(9) }), talk(3, { listing_id: uid(8) }), talk(4)],
    'GET classified_listings': () => [{ id: uid(8), title: 'Bisiklet', photos: [`${STORAGE}listing-photos/a/b.jpg`] }, { id: uid(9), title: 'Masa', photos: ['https://example.org/a.jpg'] }],
    'GET emlak_listings': () => [],
  });
  await page.locator('.filter-tab', { hasText: 'İlanlar' }).click();
  const groups = page.locator('.conv-group'), thumb = (n) => groups.nth(n).locator('.cg-thumb');
  await expect(groups.locator('.cg-title')).toHaveText(['Bisiklet', 'Masa']);
  await expect(groups.first().locator('.conv-item')).toHaveCount(2);
  await expect(thumb(0)).toHaveCSS('background-image', `url("${STORAGE}listing-photos/a/b.jpg")`);
  await expect(thumb(1)).toHaveCSS('background-image', 'none');
  await expect(groups.first().locator('.cb-link')).toHaveAttribute('href', `listing-detail.html?id=${uid(8)}`);
  await close();
});

test('kaydedilemeyen engel ve kaldırma söyleniyor, düğme eski hâlinde kalıyor', async ({ browser }) => {
  let answer = FAIL;
  const { page, log, close } = await open(browser, 'messages.html', { ...TALKS, 'POST blocked_users': () => answer, 'DELETE blocked_users': () => [] });
  const button = page.locator('#chat-block-btn'), press = async () => { await page.locator('#chat-more-btn').click(); await button.click(); };
  await page.locator('.conv-item').first().click();
  await press();
  await expect.poll(() => log.dialogs.at(-1)).toMatch(/^Üye engellenemedi/);
  await expect(button).toHaveText('🚫 Kullanıcıyı Engelle');
  answer = undefined;
  await press();
  await expect(button).toHaveText('✓ Engeli Kaldır');
  await press(); // the database left the row as it was
  await expect.poll(() => log.dialogs.at(-1)).toMatch(/^Engel kaldırılamadı/);
  await expect(button).toHaveText('✓ Engeli Kaldır');
  await close();
});

test('kişi arama: geç gelen cevap yenisinin yerine geçmiyor, seçilen kişiyle sohbet açılıyor', async ({ browser }) => {
  const { page, asked, sent, close } = await open(browser, 'messages.html', {
    ...TALKS,
    'POST rpc/bb_search_members': async (query, { p_text }) => {
      if (p_text === 'ze') { await wait(800); return [PEOPLE[1]]; }
      return [PEOPLE[2]];
    },
  });
  await page.locator('.new-msg-btn').click();
  await page.fill('#user-search-input', 'ze');
  await expect.poll(() => asked.filter((q) => q.name === 'POST rpc/bb_search_members').length).toBe(1);
  await page.fill('#user-search-input', 'zey');
  await page.waitForTimeout(1200);
  await expect(page.locator('.ur-name')).toHaveText(['Zeynep Demir']);
  expect(asked.filter((q) => q.name === 'POST rpc/bb_search_members').map((q) => q.body.p_text)).toEqual(['ze', 'zey']);
  await page.locator('.user-result').click();
  await expect(page.locator('#ch-name')).toHaveText('Zeynep Demir');
  await expect(page.locator('#new-msg-modal')).toBeHidden();
  expect(sent).toEqual([]);
  await close();
});

test('mesajlardaki bildirim yalnız bu sitenin sayfalarını açıyor', async ({ browser }) => {
  const links = ['https://example.org/giris', '//example.org', 'gruppe.html?id=2'];
  const { page, log, sent, close } = await open(browser, 'messages.html', {
    ...TALKS, 'GET notifications': () => links.map((link, i) => ({ id: uid(i), title: `Bildirim ${i}`, body: 'Metin', link, is_read: false, created_at: ago(5) })),
  });
  await page.locator('#notif-bell-btn').click();
  for (let i = 0; i < links.length; i++) { await page.locator('#notif-list .notif-item').nth(i).click(); await page.waitForTimeout(200); }
  await expect.poll(() => log.left).toEqual(['/gruppe.html?id=2']);
  await expect.poll(() => sent.map((s) => s.name)).toEqual(links.map(() => 'PATCH notifications')); // read
  await close();
});

// ── Groups ──
const POSTS = Array.from({ length: 45 }, (_, i) => ({ id: i + 1, author_id: [ME, uid(1), uid(3)][i % 3], parent_id: null, body: `Paylaşım ${i + 1}`, created_at: ago(500 - i) }));
const ANSWERS = [{ id: 90, author_id: uid(2), parent_id: 45, body: 'Biz geliyoruz', created_at: ago(3) }];
const named = (filter) => filter.match(/\d+/g).map(Number); // 'in.(44,43)' → [44, 43]
const GROUP = {
  'GET community_groups': () => [{ name_tr: 'Köln Anne-Baba', name_de: 'Eltern Köln', city: 'Köln', description_tr: 'Buluşmalar', description_de: null, rules_tr: 'Saygılı ol.', rules_de: null, image_url: null }],
  'GET group_members': (query) => (query.has('user_id') ? [{ status: 'active' }] : [{ id: 7, user_id: ME, status: 'active' }, { id: 8, user_id: uid(1), status: 'active' }, { id: 9, user_id: uid(2), status: 'removed' }]),
  'GET profiles_public': (query) => [...people(query), ...(query.get('id').includes(ME) ? [{ id: ME, first_name: 'Deniz', last_name: 'Kaya' }] : [])],
  'GET group_posts': (query) => (query.get('parent_id')?.startsWith('in') ? ANSWERS.filter((a) => named(query.get('parent_id')).includes(a.parent_id))
    : query.get('id')?.startsWith('in') ? POSTS.filter((p) => named(query.get('id')).includes(p.id))
      : POSTS.filter((p) => !query.has('id') || p.id < named(query.get('id'))[0]).reverse().slice(0, Number(query.get('limit')))),
  'POST group_posts': (query, body) => [{ id: 100, author_id: ME, created_at: ago(0), parent_id: null, ...body }],
};
const posts = (page) => page.locator('#gp-posts > .gp-post');

test('grup: yüklenemeyince söylüyor ve düğmeyle geliyor, olmayan grup ayrı yazıyor', async ({ browser }) => {
  let works = false;
  const { page, close } = await open(browser, 'gruppe.html?id=2', {
    ...GROUP, 'GET community_groups': () => (works ? GROUP['GET community_groups']() : FAIL), 'GET group_posts': (query) => (works === 'all' ? GROUP['GET group_posts'](query) : FAIL),
  });
  const root = page.locator('#gp-root');
  await expect(root).toContainText('Yüklenemedi');
  works = true;
  await root.locator('button').click();
  await expect(page.locator('.gp-name')).toHaveText('Köln Anne-Baba');
  await expect(page.locator('#gp-older')).toContainText('Yüklenemedi'); // the group is there, its posts are not
  works = 'all';
  await page.locator('#gp-older button').click();
  await expect(posts(page)).toHaveCount(20);
  await close();
  const none = await open(browser, 'gruppe.html?id=2', { ...GROUP, 'GET community_groups': () => [] });
  await expect(none.page.locator('#gp-root')).toHaveText('Bu grup bulunamadı.');
  await none.close();
});

test('grup: eski paylaşımlar düğmeyle geliyor, yeni yazı ve silme yalnız kendi yerini değiştiriyor', async ({ browser }) => {
  let works = true;
  const { page, sent, log, count, close } = await open(browser, 'gruppe.html?id=2', {
    ...GROUP, 'POST group_posts': (query, body) => (works ? GROUP['POST group_posts'](query, body) : FAIL), 'DELETE group_posts': () => (works ? [{ id: 1 }] : []),
  });
  const older = page.locator('#gp-older button'), first = posts(page).first();
  await expect(posts(page)).toHaveCount(20);
  await expect(first.locator('.gp-replies .gp-bd')).toHaveText(['Biz geliyoruz']);
  await expect(posts(page).locator('.gp-au').first()).toHaveText('Eski üye'); // 45 % 3 = 0: a member who has left
  await older.click();
  await older.click();
  await expect(posts(page)).toHaveCount(45);
  await expect(older).toHaveCount(0);
  const loaded = count('GET group_posts');

  works = false;
  await page.fill('#gp-new', 'Cumartesi buluşalım mı?');
  await page.click('#gp-post');
  await expect(page.locator('#gp-perr')).toContainText('Yazdığın duruyor');
  await expect(page.locator('#gp-new')).toHaveValue('Cumartesi buluşalım mı?');
  works = true;
  await expect(page.locator('#gp-new')).toBeEditable();
  await page.click('#gp-post');
  await expect(posts(page)).toHaveCount(46);
  await expect(first.locator('.gp-bd').first()).toHaveText('Cumartesi buluşalım mı?');
  await expect(page.locator('#gp-new')).toHaveValue('');

  await page.fill('#gp-new', 'Yarım kalan'); // stays while an answer is written
  await first.locator('[data-do=reply]').click();
  await first.locator('textarea').fill('Ben gelirim');
  await first.locator('[data-do=send]').click();
  await expect(first.locator('.gp-replies .gp-bd')).toHaveText(['Ben gelirim']);
  expect(sent.at(-1).body).toEqual({ group_id: 2, parent_id: 100, body: 'Ben gelirim' });
  await expect(page.locator('#gp-new')).toHaveValue('Yarım kalan');

  works = false;
  await first.locator('[data-do=delete]').first().click();
  await expect.poll(() => log.dialogs.at(-1)).toMatch(/^Silinemedi/);
  await expect(posts(page)).toHaveCount(46);
  works = true;
  await first.locator('[data-do=delete]').first().click();
  await expect(posts(page)).toHaveCount(45);
  expect(count('GET group_posts')).toBe(loaded); // nothing was loaded again
  await close();
});

test('grup: engellenen üyenin yazıları sorulmuyor; bildirme penceresi ve katılma', async ({ browser }) => {
  let member = [{ status: 'active' }];
  const { page, asked, sent, close } = await open(browser, 'gruppe.html?id=2', {
    ...GROUP, 'GET blocked_users': () => [{ blocked_id: uid(1) }, { blocked_id: uid(2) }], 'GET group_members': () => member, 'DELETE group_members': () => { member = []; return [{ status: 'active' }]; },
  });
  await expect(posts(page)).toHaveCount(20);
  const list = asked.filter((q) => q.name === 'GET group_posts');
  expect(list.length).toBe(2); // the posts, the answers
  expect(list.every((q) => q.query.get('or') === `(author_id.is.null,and(author_id.neq.${uid(1)},author_id.neq.${uid(2)}))`)).toBe(true); // without an author: a member who has left
  await page.locator('[data-do=report]').first().click();
  await page.locator('dialog select').selectOption({ index: 1 });
  await page.locator('dialog button[type=submit]').click();
  await expect.poll(() => asked.find((q) => q.name === 'POST rpc/bb_report')?.body).toMatchObject({ p_type: 'group_post', p_id: '45' });
  await expect(page.locator('dialog button')).toHaveCount(1); // sent: only "close" is left
  await page.locator('dialog button').click();
  await page.click('#gp-leave');
  await expect(page.locator('#gp-join')).toBeDisabled(); // first the rules
  await expect(posts(page)).toHaveCount(0);
  await page.check('#gp-acc');
  member = [{ status: 'active' }];
  await page.click('#gp-join');
  await expect(posts(page)).toHaveCount(20);
  expect(sent.map((s) => [s.name, s.body])).toEqual([['DELETE group_members', null], ['POST group_members', { group_id: 2 }]]);
  await close();
});

test('grup: editör eski bildirimleri kapatıyor, üyeyi çıkarıyor ve geri alıyor', async ({ browser }) => {
  let reports = [{ post_id: 44, reason: 'Reklam' }, { post_id: 44, reason: null }, { post_id: 43, reason: null }];
  const { page, sent, close } = await open(browser, 'gruppe.html?id=2', {
    ...GROUP,
    'POST rpc/bb_is_news_editor': () => true,
    'GET group_reports': () => reports,
    'DELETE group_posts': () => { reports = reports.slice(2); return [{ id: 44 }]; },
    'DELETE group_reports': () => { reports = []; return [{ post_id: 43 }]; },
  });
  const reported = page.locator('.gp-rp'), members = page.locator('.gp-mem');
  await expect(reported).toHaveCount(2);
  await expect(page.locator('.gp-rp[data-pid="44"]')).toContainText('2 bildirim');
  await page.locator('.gp-rp[data-pid="44"] [data-do=delete]').click();
  await expect(reported).toHaveCount(1);
  await expect(page.locator('#gp-posts [data-pid="44"]')).toHaveCount(0);
  await reported.locator('[data-do=keep]').click();
  await expect(reported).toHaveCount(0);

  await expect(members).toHaveText([/^Deniz Kaya\s*$/, /^Ayşe Yılmaz\s*Çıkar$/, /^Mehmet Öztürk\(çıkarıldı\)\s*Engeli kaldır$/]);
  await members.nth(1).locator('button').click();
  await expect.poll(() => sent.at(-1).body).toMatchObject({ status: 'removed', removed_by: ME });
  await members.nth(2).locator('button').click();
  await expect.poll(() => sent.at(-1).name).toBe('DELETE group_members');
  await close();
});

test('grup Almanca modda Almanca, üyelerin yazdıkları olduğu gibi', async ({ browser }) => {
  const { page, close } = await open(browser, 'gruppe.html?id=2', { ...GROUP, 'GET group_posts': (query) => (query.get('parent_id') === 'is.null' ? [{ ...POSTS[0], body: 'Mesajlar' }] : []) }, { lang: 'de' });
  await expect(page.locator('.gp-name')).toHaveText('Eltern Köln');
  await expect(page.locator('#gp-leave')).toHaveText('Gruppe verlassen');
  await expect(page.locator('#gp-new')).toHaveAttribute('placeholder', 'Schreibe etwas in die Gruppe …');
  await expect(page.locator('.gp-bd')).toHaveText('Mesajlar');
  await close();
});

// ── Lists: groups, campaigns, news ──
const news = (kind, more) => ({ kind, title_tr: `Başlık ${kind}`, title_de: null, summary_tr: null, summary_de: null, url: 'https://example.org/a', pinned: false, sponsored: false, created_at: ago(60), expires_at: ago(-9000), ...more });

test('gruplar, kampanyalar, gündem: yüklenemeyen liste boş gibi görünmüyor, düğmeyle geliyor', async ({ browser }) => {
  const LISTS = [
    ['gruppen.html', 'GET community_groups', '#kp-list', '.bbp-card', [{ id: 1, name_tr: 'Futbol', name_de: null, city: 'Köln', image_url: null }], 'Henüz grup yok.'],
    ['kampanyalar.html', 'GET campaigns', '#kp-list', '.bbc-tile', [{ id: 1, business_id: uid(1), title_tr: 'İndirim', expires_at: ago(-9000) }], 'Şu an yayında kampanya yok.'],
    ['gundem.html', 'GET community_news', '#gd-list', '.gd-item', [news('news')], 'Şu an yayında gündem maddesi yok.'],
  ];
  for (const [path, question, where, item, rows, empty] of LISTS) {
    let answer = FAIL;
    const { page, close } = await open(browser, path, { [question]: () => answer, 'GET businesses': () => [{ id: uid(1), name: 'Lokanta', logo_url: null, image_url: null }] });
    const list = page.locator(where);
    await expect(list).toContainText('Yüklenemedi');
    answer = rows;
    await list.locator('button').click();
    await expect(list.locator(item)).toHaveCount(1);
    await close();
    const none = await open(browser, path, { [question]: () => [] });
    await expect(none.page.locator(where)).toHaveText(empty);
    await none.close();
  }
});

test('gündem: tanıtımlar haber listesinde değil, ücretli kayıt işaretli, sekmeler süzüyor', async ({ browser }) => {
  const rows = [news('petition', { pinned: true }), news('news', { sponsored: true }), news('announcement', { url: null })];
  const { page, asked, close } = await open(browser, 'gundem.html', { 'GET community_news': () => rows });
  const { query } = asked.find((q) => q.name === 'GET community_news'), items = page.locator('.gd-item');
  expect(query.get('kind')).toBe('in.(news,petition,announcement,development)'); // without the introductions (expert, business)
  expect([query.get('starts_at'), query.get('expires_at')]).toEqual(['lte.now', 'gt.now']); // the clock of the database, not that of the device
  expect(query.get('select')).not.toContain('*');
  await expect(items).toHaveCount(3);
  await expect(page.locator('.gd-ad')).toHaveText(['Anzeige / Reklam']);
  await expect(items.nth(1)).toContainText('Anzeige / Reklam');
  await expect(page.locator('.gd-note')).toHaveCount(1); // the petition leads to another site
  await page.locator('.filter-tab', { hasText: 'Haber' }).click();
  await expect(page.locator('.gd-ttl')).toHaveText(['Başlık news']);
  await expect(page.locator('.filter-tab.active')).toHaveText('Haber');
  await expect(page.locator('#gd-count')).toHaveText('1 madde yayında');
  await close();
});

test('üyelerin yazdıkları, sonradan açılan yerlerde de yalnız yazı olarak duruyor', async ({ browser }) => {
  const nothing = (page) => expect.poll(() => page.evaluate(() => [...window.__ran, ...[...document.querySelectorAll('[data-xq]')].map((e) => e.outerHTML.slice(0, 80))])).toEqual([]);
  const talks = await open(browser, 'messages.html', {}, { mode: 'attack' });
  await talks.page.locator('.conv-item').first().click();
  await expect(talks.page.locator('.bubble')).toHaveCount(3);
  await talks.page.locator('.filter-tab', { hasText: 'İlanlar' }).click();
  await expect(talks.page.locator('.conv-group').first()).toBeVisible();
  await talks.page.locator('#notif-bell-btn').click();
  await expect(talks.page.locator('#notif-list .notif-item')).toHaveCount(3);
  await talks.page.locator('.new-msg-btn').click();
  await talks.page.fill('#user-search-input', 'ay');
  await expect(talks.page.locator('.user-result')).toHaveCount(3);
  await nothing(talks.page);
  await talks.close();

  const group = await open(browser, 'gruppe.html?id=2', { 'POST rpc/bb_is_news_editor': () => true }, { mode: 'attack' });
  await expect(posts(group.page)).toHaveCount(3);
  await expect(group.page.locator('.gp-mem')).toHaveCount(3);
  await expect(group.page.locator('.gp-rp')).toHaveCount(2);
  await nothing(group.page);
  await group.close();
});
