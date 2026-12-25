// Every page opens without errors: logged in, with an empty database, and as a visitor.
import { test, expect } from '@playwright/test';
import { address, pages, verdict, visit } from './lib/visit.mjs';

const CASES = [
  { group: 'dolu', title: 'üye, veri var', options: { loggedIn: true, mode: 'normal' } },
  { group: 'bos', title: 'üye, veri yok', options: { loggedIn: true, mode: 'empty' } },
  { group: 'ziyaretci', title: 'giriş yapmamış', options: { loggedIn: false, mode: 'normal' } },
];

// Text that must never be visible to a member
const BROKEN_TEXT = /\bundefined\b|\[object |Invalid Date|(^|\s)NaN(\s|$)/;

for (const { group, title, options } of CASES) {
  for (const file of pages) {
    test(`${file} açılıyor (${title})`, async ({ browser }) => {
      const { page, log, note, close } = await visit(browser, { path: address(file), ...options });
      const text = await page.evaluate(() => document.body.innerText).catch(() => '');
      const broken = text.split('\n').find((line) => BROKEN_TEXT.test(line));
      if (broken) note(`ekranda bozuk yazı: ${broken.trim().slice(0, 80)}`);
      if (!text.trim()) note('sayfa boş');
      if (!(await page.title())) note('sayfa başlığı yok');
      await close();
      expect(verdict(group, file, log.problems)).toEqual([]);
    });
  }
}
