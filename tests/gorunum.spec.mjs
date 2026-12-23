// How every page looks on a phone: nothing sticks out at the side, every text can be read (contrast),
// every field, list and picture has a name for a screen reader, everything clickable is reachable with the keyboard.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { address, pages, verdict, visit } from './lib/visit.mjs';

const AXE = fs.readFileSync(new URL('./node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');

// Does the page move sideways?
const sideways = (page) => page.evaluate(() => {
  const W = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth <= W + 1) return [];
  const inBox = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return true; return false; };
  const out = [...document.querySelectorAll('body *')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && b.right > W + 1 && getComputedStyle(e).position !== 'fixed' && !inBox(e); });
  return [`sayfa yana kayıyor (${document.documentElement.scrollWidth - W} px): ${out.slice(0, 3).map((e) => e.tagName.toLowerCase() + (e.id ? `#${e.id}` : '') + (typeof e.className === 'string' && e.className ? `.${e.className.split(' ')[0]}` : '')).join(', ')}`];
});
// A box with overflow:hidden hides the end of a row: nobody can reach a button there
const cutOff = (page) => page.evaluate(() => [...document.querySelectorAll('button,a[href],input,select,textarea')].filter((e) => {
  const b = e.getBoundingClientRect();
  const style = getComputedStyle(e);
  if (!b.width || !b.height || b.right <= innerWidth + 1 || style.visibility === 'hidden' || style.opacity === '0') return false;
  for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (/auto|scroll/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) return false; // can be scrolled
    if (s.position === 'fixed' && p.getBoundingClientRect().left >= innerWidth - 1) return false; // a closed side menu
  }
  return true;
}).slice(0, 5).map((e) => `ekranın kenarında kesiliyor: ${e.outerHTML.replace(/\s+/g, ' ').slice(0, 90)}`));

for (const file of pages) {
  test(`${file}: telefonda taşmıyor, okunuyor, klavyeyle kullanılıyor`, async ({ browser }) => {
    const { page, close } = await visit(browser, { path: address(file), loggedIn: !/^(index|login)\.html$/.test(file), width: 375 });
    const wide = await sideways(page), cut = await cutOff(page);
    await page.evaluate(AXE);
    const found = await page.evaluate(async () => {
      const r = await axe.run(document, { resultTypes: ['violations'], runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] });
      return r.violations.flatMap((v) => v.nodes.map((n) => {
        const c = v.id === 'color-contrast' ? n.any[0]?.data : null;
        return `${v.id}: ${n.html.replace(/\s+/g, ' ').slice(0, 110)}${c ? ` (${c.fgColor} / ${c.bgColor} = ${c.contrastRatio})` : ''}`;
      }));
    });
    const dead = await page.evaluate(() => [...document.querySelectorAll('[onclick]')]
      .filter((e) => !/^(A|BUTTON|INPUT|SELECT|TEXTAREA|LABEL|SUMMARY|OPTION|BODY)$/.test(e.tagName) && e.tabIndex < 0 && !/overlay|backdrop|modal/i.test(`${e.id} ${e.className}`) && !/^\s*event\.stopPropagation/.test(e.getAttribute('onclick')))
      .map((e) => `klavyeyle ulaşılamıyor: ${e.outerHTML.slice(0, 90)}`));
    await close();
    expect(verdict('gorunum', file, [...wide, ...cut, ...found, ...dead])).toEqual([]);
  });
}

// A text whose end or beginning lies outside the screen, in a box that cannot be scrolled and shows no "…"
const lostText = (page) => page.evaluate(() => {
  const found = new Set(), walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const text = walk.currentNode, range = document.createRange(), style = getComputedStyle(text.parentElement);
    range.selectNodeContents(text);
    const b = range.getBoundingClientRect();
    if (!text.data.trim() || !b.width || !b.height || style.visibility === 'hidden' || style.opacity === '0' || (b.right <= innerWidth + 1 && b.left >= -1)) continue;
    let e = text.parentElement;
    for (; e && e !== document.body; e = e.parentElement) {
      const s = getComputedStyle(e), box = e.getBoundingClientRect();
      if (/auto|scroll/.test(s.overflowX) || (s.textOverflow === 'ellipsis' && s.overflowX !== 'visible')) break;
      if (s.position === 'fixed' || box.right <= 0 || box.left >= innerWidth) break; // a closed menu or window
    }
    if (!e || e === document.body) found.add(`yazı ekranın dışında kalıyor: ${text.parentElement.tagName.toLowerCase()}.${text.parentElement.className} ${text.data.trim().slice(0, 40)}`);
  }
  return [...found].slice(0, 5);
});
// The pages as an iPhone shows them: bb-ortak.js gives every field letters of 16 px there
const likeAnIphone = async (page) => {
  const rule = await page.evaluate(() => [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]).find((r) => /-webkit-touch-callout/.test(r.conditionText))?.cssRules[0].cssText);
  expect(rule).toMatch(/^input, select, textarea \{ font-size: 16px !important; \}$/);
  await page.addStyleTag({ content: rule });
};
// A link in a text has no space where a line could break
for (const file of pages.filter((f) => !/^(index|login)\.html$/.test(f))) {
  test(`${file}: telefonda uzun bir bağlantı ya da kelime taşmıyor`, async ({ browser }) => {
    const { page, close } = await visit(browser, { path: address(file), loggedIn: true, mode: 'long', width: 375 });
    await likeAnIphone(page);
    const found = [...await sideways(page), ...await cutOff(page), ...await lostText(page)];
    await close();
    expect(verdict('gorunum', file, found)).toEqual([]);
  });
}

// German words are longer: the same page must fit in both languages
for (const file of pages.filter((f) => !/<body[^>]*data-yalniz-turkce/.test(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')))) {
  test(`${file}: telefonda Almanca da taşmıyor`, async ({ browser }) => {
    const { page, close } = await visit(browser, { path: address(file), loggedIn: !/^(index|login)\.html$/.test(file), width: 375, lang: 'de' });
    await likeAnIphone(page);
    const found = [...await sideways(page), ...await cutOff(page)];
    await close();
    expect(verdict('gorunum', file, found)).toEqual([]);
  });
}
