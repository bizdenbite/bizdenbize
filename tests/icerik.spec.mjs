// Library, learning page, questions and answers: search, suggestion form, answers that agree with the site.
import { test, expect } from '@playwright/test';
import { visit, fillForm, lines } from './lib/visit.mjs';
import { ME } from './lib/fake-supabase.mjs';

test('SSS: arama Türkçe harfe takılmıyor, konu düğmesi aramayı temizliyor', async ({ browser }) => {
  const { page, close } = await visit(browser, { path: 'sss.html', loggedIn: false });
  const seen = () => page.evaluate(() => [...document.querySelectorAll('.faq-item')].filter((e) => e.offsetParent).map((e) => e.querySelector('.faq-q-text').textContent));
  const all = await seen();
  await page.click('.faq-cat-btn >> text=Güvenlik');
  expect((await seen()).length).toBeLessThan(all.length);
  await page.fill('#faq-search', 'UYELIGIN BASLAR'); // typed on a German keyboard
  expect(await seen()).toEqual(['Nasıl üye olabilirim?']); // found although another topic was chosen
  await page.click('.faq-cat-btn >> text=Tümü');
  expect(await seen()).toEqual(all);
  expect(await page.inputValue('#faq-search')).toBe('');
  await close();
});

test('SSS: sorular klavyeyle açılıyor ve kapanıyor', async ({ browser }) => {
  const { page, close } = await visit(browser, { path: 'sss.html', loggedIn: false });
  const first = page.locator('.faq-q').first();
  await first.focus(); await page.keyboard.press('Enter');
  expect(await first.getAttribute('aria-expanded')).toBe('true');
  await page.keyboard.press('Enter');
  expect(await first.getAttribute('aria-expanded')).toBe('false');
  await close();
});

for (const path of ['library.html', 'ogrenim.html']) {
  test(`${path}: öneri üyenin kendi adıyla gidiyor, yalnız https adres kabul ediliyor`, async ({ browser }) => {
    const { page, log, close } = await visit(browser, { path });
    await page.evaluate(() => openSuggestModal());
    await page.waitForSelector('#sug-title');
    await fillForm(page);
    await page.fill('#sug-desc', 'Kısa açıklama');
    await page.fill('#sug-url', 'javascript:alert(1)');
    await page.evaluate(() => submitSuggestion());
    expect(log.writes).toEqual([]);
    expect(await lines(page)).toContain('Link https:// ile başlamalı.');
    await page.fill('#sug-url', 'https://example.com/a');
    await page.evaluate(() => submitSuggestion());
    expect(await lines(page)).toContain('Teşekkürler!');
    expect(log.writes.length).toBe(1);
    expect(log.writes[0]).toContain(`"submitted_by":"${ME}"`);
    expect(log.problems).toEqual([]);
    await close();
  });
}
