// Quick checks on the files themselves, without a browser. Usage: node --test files.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const known = JSON.parse(fs.readFileSync(new URL('./known-failures.json', import.meta.url), 'utf8')).dosyalar || [];
const isKnown = (text) => known.some((k) => text.includes(k.text));
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const inRoot = fs.readdirSync(root).filter((f) => fs.statSync(path.join(root, f)).isFile());
const pages = inRoot.filter((f) => f.endsWith('.html'));

test('hiçbir sayfa başka bir sayfanın kopyası değil (yanlış adla yükleme)', () => {
  const info = pages.map((f) => {
    const html = read(f);
    return { f, title: (/<title>([^<]+)/i.exec(html) || [])[1], lines: new Set(html.split('\n').map((l) => l.trim()).filter((l) => l.length > 15)) };
  }).filter((x) => x.title && x.lines.size > 60);
  const twins = [];
  for (const a of info) {
    for (const b of info) {
      if (a.f >= b.f || a.title !== b.title) continue;
      const share = [...a.lines].filter((l) => b.lines.has(l)).length / Math.min(a.lines.size, b.lines.size);
      if (share > 0.7) twins.push(`${a.f} ve ${b.f}: başlık aynı ("${a.title.trim()}"), içerik yüzde ${Math.round(share * 100)} aynı`);
    }
  }
  assert.deepEqual(twins.filter((t) => !isKnown(t)), []);
});

test('kullanılan her renk değişkeni sayfada tanımlı (yoksa yazı görünmez)', () => {
  const missing = pages.flatMap((f) => {
    const html = read(f);
    const defined = new Set([...html.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
    return [...new Set([...html.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1]))].filter((v) => !defined.has(v)).map((v) => `${f}: ${v}`);
  });
  assert.deepEqual(missing.filter((t) => !isKnown(t)), []);
});

test('her pencere, telefondaki alt menünün (300) ve "Geri bildirim" düğmesinin (340) üstünde açılır', () => {
  const low = pages.flatMap((f) => [...read(f).matchAll(/(\.modal-overlay)\s*\{([^}]*)\}|\bid="([\w-]+-modal)"[^>]*style="([^"]*position:\s*fixed[^"]*)"/g)]
    .map((m) => ({ name: m[1] || m[3], layer: /z-index:\s*(\d+)/.exec(m[2] || m[4]) })).filter((w) => w.layer && w.layer[1] <= 340).map((w) => `${f}: ${w.name} ${w.layer[1]}`));
  assert.deepEqual(low.filter((t) => !isKnown(t)), []);
});

test('Almanca sözlük: hiçbir çeviri dönüp aynı metne gelmiyor, {n} yerleri iki dilde de aynı sayıda', () => {
  const file = read('lang-de.js'), from = file.indexOf('DICT = {') + 7;
  const words = Function(`return ${file.slice(from, file.indexOf('\n};', from) + 2)}`)();
  const problems = [];
  for (const [tr, de] of Object.entries(words)) {
    const seen = [tr]; // the German text may stand in the list too: then the page translates it once more
    for (let now = de; now !== seen.at(-1) && now !== undefined; now = words[now]) {
      if (seen.includes(now)) { problems.push(`döngü: ${[...seen, now].join(' → ')}`); break; }
      seen.push(now);
    }
    const holes = (text) => text.split('{n}').length;
    if (holes(tr) !== holes(de)) problems.push(`{n} sayısı farklı: ${tr}`);
  }
  assert.deepEqual(problems.filter((t) => !isKnown(t)), []);
});

test('üst menünün kodu tek yerde: sayfalarda kopyası yok', () => {
  const copies = pages.filter((f) => /function (toggleAvatarMenu|toggleKesfet|initNavAvatar)\b|\b(toggleAvatarMenu|toggleKesfet|initNavAvatar)\s*=/.test(read(f)));
  assert.deepEqual(copies, [], 'menü bb-ortak.js ve site-kesfet.js içinde');
});

test('dosyalarda gizli anahtar yok', () => {
  const SECRETS = [
    ['Supabase gizli anahtarı', /sb_secret_[A-Za-z0-9_-]{20,}/],
    ['Supabase erişim anahtarı', /sbp_[a-f0-9]{40}/],
    ['Anthropic anahtarı', /sk-ant-[A-Za-z0-9_-]{20,}/],
    ['Stripe anahtarı', /\b(sk|rk)_live_[A-Za-z0-9]{20,}|whsec_[A-Za-z0-9]{24,}/],
    ['Resend anahtarı', /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}/],
    ['Brevo anahtarı', /xkeysib-[a-f0-9]{40,}/],
    ['GitHub anahtarı', /\b(ghp|gho|ghs)_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{60,}/],
    ['özel anahtar', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ];
  const found = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (!/^(node_modules|\.git|_out|playwright-report|test-results)$/.test(e.name)) walk(p); continue; }
      if (!/\.(html|js|mjs|ts|sql|txt|json|md|yml|env)$/.test(e.name) && !e.name.startsWith('.env')) continue;
      const text = fs.readFileSync(p, 'utf8');
      const name = path.relative(root, p);
      for (const [label, re] of SECRETS) if (re.test(text)) found.push(`${name}: ${label}`);
      for (const [jwt] of text.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/g)) { // old Supabase keys: only the public one is allowed
        let role = '';
        try { role = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url')).role; } catch { /* not a key */ }
        if (role === 'service_role') found.push(`${name}: Supabase yönetici anahtarı (service_role)`);
      }
    }
  };
  walk(root);
  assert.deepEqual(found, []); // the value itself is never printed
});

test('sayfaların çağırdığı yerel dosyalar var', () => {
  const missing = [];
  for (const f of pages) {
    const html = read(f).replace(/<!--[\s\S]*?-->/g, '').replace(/<script(?![^>]*\bsrc=)[\s\S]*?<\/script>/g, '');
    for (const [, url] of html.matchAll(/\b(?:src|href)="([^"#?]+)[^"]*"/g)) {
      if (/^(https?:|\/\/|mailto:|tel:|data:|javascript:|sms:|\{)/.test(url) || url.includes('{')) continue;
      const p = url.replace(/^\//, '');
      if (!p || !/\.[a-z0-9]+$/i.test(p)) continue; // "/" or a short address such as /legal
      if (!fs.existsSync(path.join(root, p))) missing.push(`${f}: ${url} yok`);
    }
  }
  assert.deepEqual(missing.filter((m) => !isKnown(m)), []);
});

test('klasör dışında yeni yedek dosya yok ("(1)" gibi adlar)', () => {
  assert.deepEqual(inRoot.filter((f) => /\(\d+\)|\.(jpg|png)\.(jpg|png)$| copy|kopya/i.test(f)).filter((f) => !isKnown(f)), []);
});

// Splits at the commas that are not inside brackets or a text
function split(text) {
  const out = [''];
  let depth = 0, quoted = false;
  for (const c of text) {
    if (c === "'") quoted = !quoted;
    else if (!quoted && '([{'.includes(c)) depth += 1;
    else if (!quoted && ')]}'.includes(c)) depth -= 1;
    if (c === ',' && !depth && !quoted) out.push(''); else out[out.length - 1] += c;
  }
  return out.map((x) => x.trim()).filter(Boolean);
}

// These exist only in the live database so far. When their SQL comes into db/, delete the name here.
const LIVE_ONLY = ['admin_delete_user', 'admin_user_email', 'bb_academy_counts', 'bb_create_tax_order', 'bb_group_counts', 'bb_is_admin', 'bb_is_news_editor', 'bb_tax_advisors',
  'bb_tax_order_set_status', 'bb_tax_slots', 'get_admin_user_list', 'mark_conversation_read', 'record_user_deletion', 'register_webinar', 'start_business_verification', 'unread_message_count'];

test('sayfaların çağırdığı veritabanı fonksiyonları db/ içinde var, alan adları doğru', () => {
  const inside = (text) => { // what stands between the { at the start and its }
    let depth = 0;
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '{') depth += 1;
      if (text[i] === '}' && !(depth -= 1)) return text.slice(1, i);
    }
    return '';
  };
  const functions = {};
  for (const f of fs.readdirSync(path.join(root, 'db')).filter((x) => x.endsWith('.sql') && !x.includes('geri-al'))) {
    for (const [, name, args] of read(`db/${f}`).matchAll(/create or replace function public\.(\w+)\s*\(((?:[^()]|\([^()]*\))*)\)/g)) {
      const list = split(args).filter((a) => !/^out /i.test(a));
      functions[name] = { all: list.map((a) => a.split(/\s/)[0]), needed: list.filter((a) => !/ default /i.test(a)).map((a) => a.split(/\s/)[0]) };
    }
  }
  const wrong = [];
  for (const f of inRoot.filter((x) => /\.(html|js)$/.test(x) && x !== 'supabase.js')) {
    const text = read(f);
    // bbRpc('name', { field: … }), sb.rpc('name', { … }) or an address …/rpc/name
    for (const m of text.matchAll(/(?:rpc\(\s*['"](\w+)['"]\s*(,\s*(?=\{))?|\/rpc\/(\w+[a-z])\b)/gi)) {
      const name = m[1] || m[3], hasFields = m[2], fn = functions[name];
      if (!fn) { if (!LIVE_ONLY.includes(name)) wrong.push(`${f}: ${name} db/ içinde yok`); continue; }
      if (!hasFields) continue;
      const sent = split(inside(text.slice(m.index + m[0].length)).replace(/\/\/[^\n]*/g, ''));
      const names = sent.filter((x) => !x.startsWith('...')).map((x) => x.split(/[:\s]/)[0]);
      const missing = sent.length > names.length ? [] : fn.needed.filter((n) => !names.includes(n));
      for (const n of names.filter((x) => !fn.all.includes(x))) wrong.push(`${f}: ${name} fonksiyonunda "${n}" diye bir alan yok`);
      if (missing.length) wrong.push(`${f}: ${name} için eksik alan: ${missing.join(', ')}`);
    }
  }
  assert.deepEqual(wrong.filter((w) => !isKnown(w)), []);
});

test('veritabanının ve sunucunun üyeye gösterdiği her cümlenin Almancası var', () => {
  const german = new Set([...read('lang-de.js').matchAll(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*"/gm)].map((m) => JSON.parse(m[1])));
  const texts = new Map(); // sentence → where it stands
  const add = (text, where) => { const t = text.replace(/''/g, "'").replace(/%/g, '{n}').trim(); if (/\p{L}{2,} .*\p{L}/u.test(t) || /^\p{Lu}\p{L}+ .*[.!?]$/u.test(t)) texts.set(t, where); };
  for (const f of fs.readdirSync(path.join(root, 'db')).filter((x) => x.endsWith('.sql') && !x.includes('geri-al'))) {
    const sql = read(`db/${f}`);
    for (const [, t] of sql.matchAll(/raise exception '((?:[^']|'')*)'/g)) add(t, f);
    for (const [, args] of sql.matchAll(/perform public\.bb_notify(?:_admins)?\(((?:[^()']|'(?:[^']|'')*'|\((?:[^()']|'(?:[^']|'')*'|\([^()]*\))*\))*)\)/g)) {
      // a text put together from parts: what is not written here becomes {n}
      for (const p of split(args).filter((a) => /'[^']* [^']*'/.test(a) && !/to_char|\bcase\b/.test(a))) add(p.replace(/E'\\n/g, "' ").split(/\|\|/).map((x) => (/^\s*'/.test(x) ? x.trim().slice(1, -1) : '{n}')).join(''), f);
    }
  }
  for (const f of fs.readdirSync(path.join(root, 'supabase/functions'))) {
    const file = `supabase/functions/${f}/index.ts`;
    if (!fs.existsSync(path.join(root, file))) continue;
    for (const [, t] of read(file).matchAll(/(?:\bno\(\d+, |error: )(?:"|')([^"'\n]*[çğışöüÇĞİŞÖÜ][^"'\n]*)(?:"|')/g)) add(t, f);
  }
  const technical = /^(Saklanmış eski hali yok|Bu tür bilinmiyor|Önce şu kaynakların bağlantısını düzelt)/; // stops an SQL file, no member sees it
  assert.ok(texts.size > 90, `yalnız ${texts.size} cümle bulundu`);
  assert.deepEqual([...texts].filter(([t]) => !technical.test(t) && !german.has(t.replace(/\s+/g, ' '))).map(([t, f]) => `${f}: ${t}`), []);
});

test('testlerdeki uydurma cevaplar, veritabanı fonksiyonlarının gerçekten verdiği alanlar', async () => {
  const gives = {}; // function → the columns of its table, or the type of its single value
  for (const f of fs.readdirSync(path.join(root, 'db')).filter((x) => x.endsWith('.sql') && !x.includes('geri-al'))) {
    for (const [, name, , columns, type] of read(`db/${f}`).matchAll(/create or replace function public\.(\w+)\s*\(((?:[^()]|\([^()]*\))*)\)\s*returns\s+(?:table\s*\(((?:[^()]|\([^()]*\))*)\)|([\w.[\]]+))/g)) {
      gives[name] = columns ? split(columns).map((c) => c.split(/\s/)[0]).sort() : type;
    }
  }
  const kinds = { void: 'null', boolean: 'boolean', integer: 'number', text: 'string', uuid: 'string', timestamptz: 'string', jsonb: 'object', 'text[]': 'list' };
  const wrong = [];
  for (const file of fs.readdirSync(new URL('./lib/answers/', import.meta.url))) {
    const { rpc = {} } = await import(`./lib/answers/${file}`);
    for (const [name, make] of Object.entries(rpc)) {
      const want = gives[name];
      if (!want) { if (!LIVE_ONLY.includes(name)) wrong.push(`${file}: ${name} db/ içinde yok`); continue; }
      const got = make({ mode: 'normal', body: {}, text: (c) => c, url: (c) => c, row: () => ({}) });
      if (typeof want === 'string') {
        const kind = got === null ? 'null' : Array.isArray(got) ? 'list' : typeof got;
        if (kinds[want] !== kind) wrong.push(`${file}: ${name} ${want} verir, testte ${kind}`);
      } else {
        for (const r of got) {
          const extra = Object.keys(r).filter((c) => !want.includes(c)), missing = want.filter((c) => !(c in r));
          if (extra.length || missing.length) { wrong.push(`${file}: ${name} fazla: ${extra.join(', ') || '-'} · eksik: ${missing.join(', ') || '-'}`); break; }
        }
      }
    }
  }
  assert.deepEqual(wrong, []);
});
