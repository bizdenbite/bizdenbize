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
