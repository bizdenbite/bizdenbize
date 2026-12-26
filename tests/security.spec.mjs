// Text written by one member must never run as code in the browser of another member.
// The fake backend puts a script into every free text and every address; this test looks whether it got through.
import { test, expect } from '@playwright/test';
import { address, pages, verdict, visit } from './lib/visit.mjs';

// Runs in the page. Returns the database fields whose text left its place.
function escaped() {
  const found = new Set((window.__ran || []).map((field) => `kod çalıştı: ${field}`));
  for (const e of document.querySelectorAll('[data-xq]')) found.add(`metin etiketin dışına çıktı: ${e.getAttribute('data-xq')}`);
  for (const e of document.querySelectorAll('*')) {
    for (const a of e.attributes) {
      const field = (/__x\(\\?'(\w+)/.exec(a.value) || [])[1];
      if (!field) continue;
      const code = a.value.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, ''); // what is left outside of the quotes
      if (/^on/.test(a.name) && /__x/.test(code)) found.add(`düğme kodunun içine girdi: ${field}`);
      if (a.name === 'href' && /^\s*javascript:/i.test(a.value)) found.add(`bağlantı kod çalıştırıyor: ${field}`);
    }
  }
  return [...found];
}

for (const file of pages) {
  test(`${file}: üyenin yazdığı metin kod olarak çalışmıyor`, async ({ browser }) => {
    const { page, close, landedOn } = await visit(browser, { path: address(file), mode: 'attack' });
    test.skip(!landedOn().startsWith(file), 'forwards to another page, which has its own test');
    const found = new Set(await page.evaluate(escaped));
    // Open the windows and tabs of the page: many texts are only drawn after a click
    const buttons = await page.evaluate(() => [...document.querySelectorAll('button,[onclick],[role=tab]')]
      .filter((e) => e.offsetParent !== null).slice(0, 60).map((e, i) => { e.setAttribute('data-n', i); return i; }));
    for (const n of buttons) {
      await page.evaluate((i) => { const e = document.querySelector(`[data-n="${i}"]`); if (e && e.isConnected) e.click(); }, n).catch(() => {});
      if (n % 6 === 5) { await page.waitForTimeout(120); (await page.evaluate(escaped).catch(() => [])).forEach((x) => found.add(x)); }
    }
    await page.waitForTimeout(200);
    (await page.evaluate(escaped).catch(() => [])).forEach((x) => found.add(x));
    await close();
    expect(verdict('guvenlik', file, [...found])).toEqual([]);
  });
}
