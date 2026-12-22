// Tests for sw.js: what a member sees when the connection is gone. Uses its own server, because it is switched off here.
import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';

const port = 8500 + Number(process.env.TEST_PARALLEL_INDEX || 0);
const base = `http://127.0.0.1:${port}`;

for (const [lang, text] of [['tr', 'İnternet bağlantın yok'], ['de', 'Keine Internetverbindung']]) {
  test(`internet kesilince: açılmış sayfa duruyor, açılmamış sayfa açıklama gösteriyor (${lang})`, async ({ browser }) => {
    const server = spawn(process.execPath, ['lib/server.mjs', '..', String(port)], { stdio: 'pipe' });
    await new Promise((ready) => server.stdout.once('data', ready));
    const context = await browser.newContext({ locale: 'tr-TR' });
    try {
      await context.addInitScript((l) => localStorage.setItem('bb_lang', l), lang);
      const page = await context.newPage();
      await page.goto(`${base}/sss.html?id=1`);
      await page.evaluate(() => navigator.serviceWorker.ready.then(() => navigator.serviceWorker.controller || new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r))));
      await page.goto(`${base}/iletisim.html?id=1`);
      await page.goto(`${base}/iletisim.html?id=2`);
      const copies = await page.evaluate(async () => (await (await caches.open((await caches.keys())[0])).keys()).map((r) => r.url).filter((u) => /iletisim/.test(u)));
      expect(copies).toEqual([`${base}/iletisim.html`]); // one copy, not one per address

      server.kill();
      await new Promise((gone) => server.once('exit', gone));
      await page.goto(`${base}/iletisim.html?id=3`);
      await expect(page.locator('h1').first()).toBeVisible();
      await page.goto(`${base}/library.html`);
      await expect(page.getByText(text)).toBeVisible();
      await expect(page.getByRole('button')).toBeVisible();
      expect((await page.locator('button').innerText()).trim().length).toBeGreaterThan(5);
    } finally {
      server.kill();
      await context.close();
    }
  });
}
