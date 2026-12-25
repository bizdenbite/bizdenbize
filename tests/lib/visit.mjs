// Opens one page of the site with the fake backend and writes down everything that goes wrong.
import fs from 'node:fs';
import { answer, session, expiredSession } from './fake-supabase.mjs';

export const PORT = Number(process.env.BB_PORT) || 8124; // two test runs at the same time need two ports
export const BASE = `http://127.0.0.1:${PORT}`;
const { live } = JSON.parse(fs.readFileSync(new URL('../../sandbox/config.json', import.meta.url), 'utf8')); // never write the live id into this folder: make-sandbox.mjs would stop
export const SESSION_KEY = `sb-${live.ref}-auth-token`; // name of the login entry in localStorage

// "npx playwright test --browser=webkit" runs the suite with Safari's engine. Safari gives no focus to a button that was clicked,
// and a test cannot see the content of a photo that is sent.
export const safari = (browser) => browser.browserType().name() === 'webkit';

export const root = new URL('../../', import.meta.url); // the repo
const stub = (html) => html.split('\n').length < 40; // short pages that only forward to another page
export const pages = fs.readdirSync(root).filter((f) => f.endsWith('.html')
  && !stub(fs.readFileSync(new URL(f, root), 'utf8'))).sort();

// Detail pages show nothing without the id in the address
const ID = '33333331-3333-4333-8333-333333333331';
const QUERY = {
  'blog-post.html': '?slug=ornek-1', 'gruppe.html': '?id=2',
  ...Object.fromEntries(['business-detail', 'emlak-detail', 'event-detail', 'expert-profile', 'listing-detail', 'profil'].map((p) => [`${p}.html`, `?id=${ID}`])),
};
export const address = (file) => file + (QUERY[file] || '');

// known-failures.private.json holds open security problems. The repo is public, so that file is never committed.
const load = (name) => { const file = new URL(`../${name}`, import.meta.url); return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}; };
const known = { ...load('known-failures.json'), ...load('known-failures.private.json') };

// Compares what went wrong with the list of known problems.
// A new problem fails the test. A known problem that is gone fails it too: then delete its line from the list.
// The group "*" holds problems that every page may have; they are never reported as gone.
export function verdict(group, name, problems) {
  const list = (known[group] || {})[name] || [];
  const fresh = problems.filter((p) => ![...list, ...(known['*'] || [])].some((k) => p.includes(k.text)));
  const fixed = list.filter((k) => !problems.some((p) => p.includes(k.text)));
  return [
    ...fresh.map((p) => `YENİ HATA: ${p}`),
    ...fixed.map((k) => `DÜZELMİŞ: "${k.text}" (${k.note}). Listeden (known-failures) bu satırı sil.`),
  ];
}

// options: path, loggedIn, mode (see fake-supabase.mjs), lang, width, rejectWrites
//          expired: the page was open for more than an hour; the database refuses the old token with 401
export async function visit(browser, { path, loggedIn = true, mode = 'normal', lang = 'tr', width = 1280, rejectWrites = false, expired = false, without = null }) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', locale: 'tr-TR' });
  await context.routeWebSocket(/.*/, () => {});
  await context.addInitScript(([key, value, language]) => {
    if (value) localStorage.setItem(key, value);
    localStorage.setItem('bb_lang', language);
    window.__ran = [];
    window.__x = (field) => window.__ran.push(field); // called by the attack texts
    window.open = () => null;
    window.print = () => {};
    addEventListener('unhandledrejection', (e) => console.error('yakalanmayan hata: ' + ((e.reason && e.reason.message) || e.reason)));
  }, [SESSION_KEY, loggedIn ? JSON.stringify(expired ? expiredSession : session) : '', lang]);

  const page = await context.newPage();
  const log = { problems: [], writes: [], dialogs: [], left: [], refused: [] };
  const note = (text) => { if (!log.problems.includes(text)) log.problems.push(text); };
  let ready = false, moving = false; // moving: the page is on its way to another page
  const isPage = (req) => req.isNavigationRequest() && req.frame() === page.mainFrame();
  page.on('request', (req) => { if (isPage(req)) moving = true; });
  page.on('requestfailed', (req) => { if (isPage(req)) moving = false; });
  page.on('load', () => { moving = false; });

  page.on('pageerror', (e) => note(`JavaScript hatası: ${e.message.slice(0, 200)}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/net::|ERR_|Failed to load resource/.test(m.text())) note(`konsol: ${m.text().slice(0, 200)}`); });
  page.on('dialog', async (d) => { log.dialogs.push(d.message().slice(0, 200)); await d.accept().catch(() => {}); });
  page.on('response', (r) => { if (r.status() === 404 && r.url().startsWith(BASE)) note(`dosya yok: ${r.url().replace(BASE, '')}`); });

  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = req.url();
    const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(req.method());
    if (ready && isPage(req)) { // the page wants to go elsewhere
      log.left.push(url.replace(BASE, ''));
      return route.abort('aborted');
    }
    if (without && url.includes(without)) return route.abort(); // the page has to live without this file
    if (/\.woff2$/.test(url)) return route.abort(); // fonts only cost time here
    if (url.startsWith(BASE) || url.startsWith('blob:')) return route.continue(); // Safari's engine asks here for a picture the page holds itself
    if (!/^https:\/\/[^/]+\.supabase\.co\//.test(url)) return route.abort(); // maps, fonts, videos …
    if (isWrite && ready) {
      log.writes.push(`${req.method()} ${new URL(url).pathname} ${(req.postData() || '').slice(0, 500)}`);
      if (rejectWrites && !/rpc\/(unread|mark_|bb_is)/.test(url)) {
        return route.fulfill({ status: 403, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify({ code: '42501', message: 'new row violates row-level security policy' }) });
      }
    }
    if (expired && /\/(rest|storage|functions)\/v1\//.test(url) && (req.headers().authorization || '').includes(expiredSession.access_token)) {
      log.refused.push(new URL(url).pathname);
      return route.fulfill({ status: 401, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify({ code: 'PGRST303', message: 'JWT expired' }) });
    }
    const res = answer(req, mode);
    return res ? route.fulfill(res) : route.abort();
  });

  await page.goto(`${BASE}/${path}`, { waitUntil: 'load', timeout: 20000 });
  let seconds = 0;
  do await page.waitForTimeout(1000); while (moving && ++seconds < 20); // some pages lead on to another one, and a slow computer needs time for that
  ready = true;
  const landedOn = () => page.url().replace(`${BASE}/`, '');
  const goesTo = () => log.left.at(-1)?.slice(1) || landedOn(); // a page that leads on late, on a slow computer, is held back above
  return { page, log, note, landedOn, goesTo, close: () => context.close() };
}

// Fills every visible field of the page with harmless values
export function fillForm(page) {
  return page.evaluate(() => {
    const day = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
    const set = (e, v) => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, v);
      e.dispatchEvent(new Event('input', { bubbles: true }));
      e.dispatchEvent(new Event('change', { bubbles: true }));
    };
    let dates = 0;
    for (const e of document.querySelectorAll('input,textarea,select')) {
      if (e.offsetParent === null || e.disabled || e.readOnly || /website/.test(e.id)) continue; // #f-website is a trap for robots
      const k = `${e.id} ${e.name} ${e.placeholder} ${e.type}`.toLowerCase();
      if (e.tagName === 'SELECT') { const o = [...e.options].find((x) => x.value && !x.disabled); if (o) set(e, o.value); }
      else if (e.type === 'checkbox') { if (!e.checked) e.click(); }
      else if (e.type === 'radio') { if (!document.querySelector(`input[name="${e.name}"]:checked`)) e.click(); }
      else if (e.type === 'file' || e.type === 'search' || /search|ara\b|filter/.test(k)) continue;
      else if (e.type === 'date') set(e, day(10 + 5 * dates++));
      else if (e.type === 'time') set(e, '19:30');
      else if (e.type === 'number' || e.inputMode === 'decimal') set(e, '12');
      else if (/mail/.test(k)) set(e, 'deneme@example.com');
      else if (e.type === 'password') set(e, 'Deneme-1234!');
      else if (/\btel\b|phone|telefon|whatsapp/.test(k)) set(e, '+49 30 1234567');
      else if (/https?:|url|link/.test(k)) set(e, 'https://example.com');
      else if (/plz|postal|posta kodu/.test(k)) set(e, '10115');
      else set(e, e.tagName === 'TEXTAREA' ? 'Bu bir deneme metnidir. '.repeat(20) : 'Deneme Metin');
    }
  });
}

// Everything readable on the screen, line by line
export const lines = (page) => page.evaluate(() => document.body.innerText.split('\n').map((x) => x.trim()).filter(Boolean));
