// After a release: is the live site up, and is it really the version in this folder?
// It only reads, one request after the other. Usage: node live-smoke.mjs   (on an up-to-date main)
import fs from 'node:fs';

const SITE = 'https://bizdenbize.com';
const FILES = ['index.html', 'login.html', 'mahallem.html', 'abibot.html', 'messages.html', 'profile.html', 'events.html',
  'classifieds.html', 'legal.html', 'admin.html', 'bb-ortak.js', 'supabase.js', 'lang-de.js', 'auth-gate.js', 'sw.js'];
const root = new URL('../', import.meta.url);
const same = (a, b) => a.replace(/\r\n/g, '\n') === b.replace(/\r\n/g, '\n');
let bad = 0;

for (const f of FILES) {
  const res = await fetch(`${SITE}/${f}`, { redirect: 'manual', signal: AbortSignal.timeout(15000) }).catch((e) => ({ status: e.message }));
  let text = 'tamam';
  if (res.status !== 200) text = `HATA: cevap ${res.status}`;
  else if (!same(await res.text(), fs.readFileSync(new URL(f, root), 'utf8'))) text = 'FARKLI: canlıdaki dosya bu klasördekiyle aynı değil (yayın bitmemiş veya geçmemiş olabilir)';
  if (text !== 'tamam') { bad++; console.log(`${f}: ${text}`); }
  if (res.status === 403) { console.log('Vercel koruması devreye girdi, duruyorum.'); break; }
  await new Promise((r) => setTimeout(r, 1200));
}

// Is the database up, and does it answer a visitor? One row of the public articles is enough.
const page = fs.readFileSync(new URL('bb-ortak.js', root), 'utf8');
const ref = /var REF = '(\w+)'/.exec(page)[1];
const key = /var KEY = '([\w-]+)'/.exec(page)[1];
const db = await fetch(`https://${ref}.supabase.co/rest/v1/blog_posts?select=id&limit=1`, { headers: { apikey: key }, signal: AbortSignal.timeout(15000) }).catch((e) => ({ status: e.message }));
if (db.status !== 200) { bad++; console.log(`veritabanı: HATA: cevap ${db.status}`); }
console.log(bad ? `${bad} sorun var.` : `TAMAM: ${FILES.length} dosya canlıda ve aynı.`);
process.exitCode = bad ? 1 : 0;
