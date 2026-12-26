// Tests for the shared file bb-ortak.js and for what every page gets from it.
import { test, expect } from '@playwright/test';
import { visit, pages, lines, safari, SESSION_KEY } from './lib/visit.mjs';
import fs from 'node:fs';

const open = (browser, options = {}) => visit(browser, { path: 'sss.html', loggedIn: false, ...options });

test('her sayfa bb-ortak.js dosyasını ilk sırada yüklüyor', () => {
  for (const file of pages) {
    if (file === 'offline.html') continue; // has to work without any other file
    const scripts = [...fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]);
    expect(scripts.filter((s) => s !== 'auth-gate.js')[0], file).toBe('bb-ortak.js');
  }
});

test('yazı, adres ve sayı yardımcıları doğru çalışıyor', async ({ browser }) => {
  const { page, close } = await open(browser);
  const got = await page.evaluate(() => ({
    esc: escBB(`<img src=x onerror="f('1')">`), nothing: escBB(null) + escBB(undefined), zero: escBB(0),
    url: ['https://a.de/x.png?b=1&c=2', ' https://a.de/ü ', 'javascript:alert(1)', 'http://a.de', 'data:text/html,x', '//a.de', '', null, `https://a.de/');f('"><b>`].map(bbUrl),
    link: ['messages.html?conv=1-2', '/gorus/bir-yazi', '/profil.html?id=ab', 'listing-detail.html#x', 'https://a.de/', 'javascript:alert(1)', '//evil.de/x', '/\\evil.de', 'http://a.de', 'a.html"onclick="x', 'JaVaScRiPt:alert(1)'].map(bbLink),
    id: bbId(`3-a');alert('`),
    num: ['45.000', '45.000,50', '1,200.50', '1.234.567', '12,5', '12.5', '1200', ' 1 200 € ', '0', '-5', 'yok', '1.2.3', '100.0000'].map(bbNum).map(String), empty: [bbNum(''), bbNum(null), bbNum(undefined)],
    fold: ['İSTANBUL', 'ışık', 'Şule', 'Straße', 'Müller'].map(bbFold), date: [bbDate('2026-12-28T10:00:00Z', { month: 'short', day: 'numeric' }), bbDate('x')],
    robot: typeof bbRobot(document.body).token, year: document.querySelector('footer').innerText.includes(String(new Date().getFullYear())),
  }));
  expect(got.esc).toBe('&lt;img src=x onerror=&quot;f(&#39;1&#39;)&quot;&gt;');
  expect([got.nothing, got.zero]).toEqual(['', '0']);
  expect(got.url.slice(0, 8)).toEqual(['https://a.de/x.png?b=1&c=2', 'https://a.de/%C3%BC', '', '', '', '', '', '']);
  expect(got.url[8]).not.toMatch(/['"()<>]/);
  expect(got.link).toEqual(['messages.html?conv=1-2', '/gorus/bir-yazi', '/profil.html?id=ab', 'listing-detail.html#x', 'https://a.de/', '', '', '', '', '', '']);
  expect(got.id).toBe('3-aalert');
  expect(got.num).toEqual(['45000', '45000.5', '1200.5', '1234567', '12.5', '12.5', '1200', '1200', '0', '-5', 'NaN', 'NaN', '100']);
  expect(got.empty).toEqual([null, null, null]);
  expect(got.fold).toEqual(['istanbul', 'isik', 'sule', 'strasse', 'muller']);
  expect(got.date).toEqual(['28 Ara', '']);
  expect(got.year).toBe(true);
  expect(await page.evaluate(() => bbRobot(document.body).token())).toBe(''); // no key: no check, and the forms still work
  await close();
});

test('fotoğraf küçülüyor, konum bilgisi siliniyor, resim olmayan dosya açıklanıyor', async ({ browser }) => {
  const { page, close } = await open(browser);
  const got = await page.evaluate(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 3000; canvas.height = 1500;
    canvas.getContext('2d').fillRect(0, 0, 3000, 1500);
    const jpeg = new Uint8Array(await (await new Promise((r) => canvas.toBlob(r, 'image/jpeg'))).arrayBuffer());
    const place = new TextEncoder().encode('Exif\0\0GPS 52.5200 13.4050'); // a block like the one phones write into a photo
    const withPlace = new Uint8Array([...jpeg.slice(0, 2), 0xff, 0xe1, 0, place.length + 2, ...place, ...jpeg.slice(2)]);
    const small = await bbImage(new File([withPlace], 'Ev resmi.HEIC.jpeg', { type: 'image/jpeg' }));
    const bytes = new TextDecoder('latin1').decode(await small.arrayBuffer());
    const size = await createImageBitmap(small);
    const error = await bbImage(new File(['%PDF-1.4'], 'a.pdf', { type: 'application/pdf' })).then(() => '', (e) => e.message);
    return { before: new TextDecoder('latin1').decode(withPlace).includes('GPS 52.52'), after: /GPS|Exif/.test(bytes), w: size.width, h: size.height, name: small.name, type: small.type, error };
  });
  expect(got).toEqual({ before: true, after: false, w: 1600, h: 800, name: 'Ev resmi.HEIC.jpg', type: 'image/jpeg', error: 'Bu fotoğraf açılamadı. Lütfen JPG veya PNG seç.' });
  await close();
});

test('bir saatten eski oturum kendiliğinden yenileniyor', async ({ browser }) => {
  const { page, log, close } = await visit(browser, { path: 'sss.html', expired: true });
  const got = await page.evaluate(async () => {
    const old = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('sb-')))).access_token;
    const address = `https://${Object.keys(localStorage).find((k) => k.startsWith('sb-')).split('-')[1]}.supabase.co/rest/v1/posts?select=id`;
    const answer = await fetch(address, { headers: { apikey: 'x', Authorization: 'Bearer ' + old } });
    const kept = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('sb-')))).access_token;
    return { status: answer.status, renewed: kept !== old, banner: !!document.getElementById('bb-session-ended') };
  });
  expect(got).toEqual({ status: 200, renewed: true, banner: false });
  expect(log.refused).toEqual([]);
  await close();
});

test('çıkış yapınca kişisel bilgi silinir, dil seçimi kalır', async ({ browser }) => {
  const { page, log, close } = await visit(browser, { path: 'sss.html', lang: 'de' });
  await page.evaluate(() => { localStorage.setItem('bb_draft_1', 'gizli'); bbLogout('/index.html'); });
  await expect.poll(() => log.left).toEqual(['/index.html']);
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['bb_lang']);
  expect(await page.evaluate(() => localStorage.getItem('bb_lang'))).toBe('de');
  await close();
});

test('menü: resim ya da okunan baş harfler, profil menüsü ve Keşfet açılıp kapanıyor', async ({ browser }) => {
  const { page, log, close } = await visit(browser, { path: 'gruppen.html' });
  const picture = page.locator('#nav-avatar'); const menu = page.locator('#avatar-menu');
  const more = page.locator('#np-kesfet'); const panel = page.locator('#kesfet-panel');
  await expect(picture).toHaveText(/^\p{Lu}{1,2}$/u); // the picture of the sample member cannot be loaded
  await picture.click();
  await expect(menu).toBeVisible();
  await expect(picture).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await picture.press('Enter');
  await expect(menu).toBeVisible();
  await more.click(); // the other menu closes this one
  await expect(menu).toBeHidden();
  await expect(panel).toBeVisible();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await expect(panel.locator('a[href="messages.html"]')).toHaveCount(1);
  await page.mouse.click(5, 800);
  await expect(panel).toBeHidden();

  let member = { first_name: 'ışıl', last_name: 'çam', avatar_url: 'javascript:alert(1)' };
  await page.route(/\/rest\/v1\/profiles\?select=first_name,last_name,avatar_url/, (r) => r.fulfill({ json: [member] }));
  await page.route(/\/avatars\/yeni\.png/, (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>' }));
  await page.evaluate(() => bbMenuPicture());
  await expect(picture).toHaveText('IÇ');
  const contrast = [];
  for (const first_name of ['Ali', 'Banu', 'Can', 'Deniz', 'Efe']) { // the five colours
    member = { first_name, last_name: null, avatar_url: null };
    await page.evaluate(() => bbMenuPicture());
    await expect(picture).toHaveText(first_name[0]);
    contrast.push(await picture.evaluate((e) => {
      const light = getComputedStyle(e).backgroundColor.match(/\d+/g).slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 1.05 / (0.2126 * light[0] + 0.7152 * light[1] + 0.0722 * light[2] + 0.05);
    }));
  }
  expect(Math.min(...contrast)).toBeGreaterThan(4.5);
  member = { first_name: 'Ali', avatar_url: 'https://ornek.supabase.co/storage/v1/object/public/avatars/yeni.png' };
  await page.evaluate(() => bbMenuPicture());
  await expect(picture.locator('img')).toHaveCount(1);
  expect(log.problems).toEqual([]);
  await close();
});

test('telefonda Keşfet: açılıyor, Esc ile kapanıyor; betiği geç yüklenirse basış kaybolmuyor', async ({ browser }) => {
  const { page, log, close } = await visit(browser, { path: 'gundem.html', width: 375, without: 'site-kesfet.js' });
  await expect(page.locator('#bt-mahallem')).toHaveClass(/active/); // the entry this page belongs to
  await page.locator('#bt-kesfet').click(); // the script is not there yet
  await page.addScriptTag({ content: fs.readFileSync(new URL('../site-kesfet.js', import.meta.url), 'utf8') });
  const sheet = page.locator('#kesfet-sheet');
  await expect(sheet).toBeVisible();
  expect(await sheet.evaluate((e) => e.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  if (!safari(browser)) await expect(page.locator('#bt-kesfet')).toBeFocused();
  await page.locator('#bt-kesfet').click();
  await page.locator('#kesfet-sheet-overlay').click({ position: { x: 20, y: 60 } });
  await expect(sheet).toBeHidden();
  expect(log.problems).toEqual([]);
  await close();
});

test('menüdeki "Çıkış" taslakları da siliyor; eski giriş sayfasının bıraktığı bilgiler kendiliğinden gidiyor', async ({ browser }) => {
  const { page, log, close } = await visit(browser, { path: 'abibot-vergi.html' });
  await page.evaluate(() => { localStorage.setItem('bb_draft_1', 'gizli'); localStorage.setItem('bb_user', '{"email":"a@b.de"}'); localStorage.setItem('bb_auth_token', 'x'); });
  const next = await page.context().newPage();
  await next.goto(page.url());
  expect(await next.evaluate(() => [localStorage.getItem('bb_user'), localStorage.getItem('bb_auth_token')])).toEqual([null, null]);
  await next.close();
  await page.locator('#nav-avatar').click();
  await page.locator('#avatar-menu button').click();
  await expect.poll(() => log.left).toEqual(['/login.html']);
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['bb_lang']);
  await close();
});

test('Almanca: seçim kutusu Türkçe değeri kaydeder, üye adı değişmez, dil düğmesi adresten güçlüdür', async ({ browser }) => {
  const { page, log, close } = await visit(browser, { path: 'sss.html?lang=de', loggedIn: false });
  const got = await page.evaluate(async () => {
    const box = document.createElement('div');
    box.innerHTML = '<select id="t-s"><option>Yüz yüze</option><option>Her ikisi</option></select><b id="t-n">Ayşe Yılmaz</b><i data-no-translate id="t-m">Satıldı</i>';
    document.body.appendChild(box);
    await new Promise((r) => setTimeout(r, 200));
    const s = document.getElementById('t-s'); s.selectedIndex = 1;
    const shown = s.selectedOptions[0].text; const saved = s.value;
    s.value = 'Yüz yüze';
    return { shown, saved, again: s.selectedIndex, name: document.getElementById('t-n').textContent, own: document.getElementById('t-m').textContent };
  });
  expect(got).toEqual({ shown: 'Beides', saved: 'Her ikisi', again: 0, name: 'Ayşe Yılmaz', own: 'Satıldı' });
  await page.click('.bb-lang-sw button[data-l="tr"]');
  await expect.poll(() => log.left).toEqual(['/sss.html']);
  await close();
});

test('tıklanan her yer klavyeyle de çalışıyor', async ({ browser }) => {
  const { page, close } = await visit(browser, { path: 'sss.html', loggedIn: false });
  const got = await page.evaluate(async () => {
    window.pressed = [];
    document.body.insertAdjacentHTML('beforeend', `<div id="k1" onclick="pressed.push(1)">Kart</div><div id="k2" onclick="pressed.push(2)">Kart <a href="#">bağlantı</a></div>
      <div id="k3" class="modal-overlay" style="display:none" onclick="pressed.push(3)"></div><button id="k4" onclick="pressed.push(4)">Düğme</button>`);
    await new Promise((r) => setTimeout(r, 50));
    return ['k1', 'k2', 'k3', 'k4'].map((id) => { const e = document.getElementById(id); return [e.tabIndex, e.getAttribute('role')]; });
  });
  expect(got).toEqual([[0, 'button'], [0, null], [-1, null], [0, null]]);
  await page.focus('#k1'); await page.keyboard.press('Enter'); await page.keyboard.press('Space');
  await page.focus('#k4'); await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.pressed)).toEqual([1, 1, 4]);
  await close();
});

test('pencere Esc ile kapanıyor, odak içeride kalıyor ve geri dönüyor', async ({ browser }) => {
  const { page, close } = await visit(browser, { path: 'sss.html', loggedIn: false });
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', `<button id="ac">Aç</button><div class="modal-overlay" id="pencere" style="display:none;position:fixed;inset:0">
      <div><h3>İlan ver</h3><button class="modal-close">✕</button><input id="ilk" aria-label="Başlık"><button id="son">Gönder</button></div></div>`);
    document.getElementById('ac').onclick = () => { document.getElementById('pencere').style.display = 'flex'; };
    document.querySelector('#pencere .modal-close').onclick = () => { document.getElementById('pencere').style.display = 'none'; };
  });
  await page.focus('#ac'); await page.keyboard.press('Enter');
  const box = page.locator('#pencere');
  await expect(box).toHaveAttribute('role', 'dialog');
  await expect(box).toHaveAttribute('aria-label', 'İlan ver');
  await expect(box.locator('.modal-close')).toHaveAttribute('aria-label', 'Kapat');
  await expect(box).toBeFocused();
  await page.focus('#son'); await page.keyboard.press('Tab');
  await expect(box.locator('.modal-close')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('#son')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();
  await expect(page.locator('#ac')).toBeFocused();
  await close();
});

test('bildirme penceresi gönderiyor, hatada yazılanı saklıyor', async ({ browser }) => {
  for (const rejectWrites of [false, true]) {
    const { page, log, close } = await visit(browser, { path: 'profil.html?id=33333331-3333-4333-8333-333333333331', rejectWrites });
    await page.evaluate(() => { window.bbReport('user', 'u-1'); });
    const box = page.getByRole('dialog', { name: 'Bildir' });
    await box.getByLabel('Sebep').selectOption('spam');
    await box.getByLabel(/Ne oldu/).fill('Aynı mesajı üç kez yazdı');
    await box.getByRole('button', { name: 'Gönder' }).click();
    await expect.poll(() => log.writes.join()).toContain('"p_type":"user","p_id":"u-1","p_reason":"spam","p_details":"Aynı mesajı üç kez yazdı"');
    if (rejectWrites) {
      await expect(box.getByRole('alert')).toContainText('Şu an olmadı');
      await expect(box.getByLabel(/Ne oldu/)).toHaveValue('Aynı mesajı üç kez yazdı');
      await expect(box.getByRole('button', { name: 'Gönder' })).toBeEnabled();
    } else {
      await expect(box.getByRole('status')).toContainText('Teşekkürler');
      await box.getByRole('button', { name: 'Tamam' }).click();
      await expect(page.locator('dialog')).toHaveCount(0);
    }
    await close();
  }
});

test('bildirme penceresi: "Tamam" ve Esc yalnız kapatıyor, bildirim bir kez gidiyor', async ({ browser }) => {
  const { page, log, close } = await visit(browser, { path: 'profil.html?id=33333331-3333-4333-8333-333333333331' });
  const box = page.getByRole('dialog', { name: 'Bildir' });
  for (const [i, shut] of [() => box.getByRole('button', { name: 'Tamam' }).click(), () => page.keyboard.press('Escape')].entries()) {
    await page.evaluate((id) => { window.bbReport('user', id); }, `u-${i}`);
    await box.getByLabel('Sebep').selectOption('spam');
    await box.getByRole('button', { name: 'Gönder' }).click();
    await expect(box.getByRole('status')).toContainText('Teşekkürler');
    await shut();
    await expect(page.locator('dialog')).toHaveCount(0);
  }
  await page.waitForTimeout(300);
  expect(log.writes.filter((w) => /bb_report|bb_log_error/.test(w)).map((w) => /"p_id":"([^"]*)"/.exec(w)?.[1])).toEqual(['u-0', 'u-1']);
  expect(log.problems).toEqual([]);
  await close();
});

test('fotoğraf küçülüp kendi klasörüne gidiyor, silme sonucu kontrol ediliyor', async ({ browser }) => {
  const { page, log, close } = await visit(browser, { path: 'sss.html' });
  const got = await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 3000, height: 1000 });
    const photo = await new Promise((ok) => canvas.toBlob((b) => ok(new File([b], 'tatil.png', { type: 'image/png' })), 'image/png'));
    const small = await bbImage(photo, 400);
    const size = await createImageBitmap(small);
    const first = await bbUpload('avatars', photo, 400), second = await bbUpload('avatars', photo, 400);
    const broken = await bbUpload('avatars', new File(['x'], 'a.png', { type: 'image/png' })).catch((e) => e.message);
    return { size: [size.width, size.height, small.type], first, other: first.path !== second.path, broken, gone: await bbDelete('posts', 'x').then(() => 'silindi', (e) => e.message) };
  });
  expect(got.size).toEqual([400, 133, 'image/jpeg']);
  expect(got.first.path).toMatch(/^11111111-1111-4111-8111-111111111111\/[0-9a-f-]{36}\.jpg$/);
  expect(got.first.url).toContain(`/object/public/avatars/${got.first.path}`);
  expect(got.other).toBe(true);
  expect(got.broken).toContain('fotoğraf açılamadı');
  expect(log.writes.some((w) => w.startsWith('DELETE /rest/v1/posts'))).toBe(true);
  expect(got.gone).toBe('silindi');
  await close();
});

test('silinecek dosyanın adresi bir kayıttan gelir: yalnız depodaki düz bir adres siliniyor, istenirse yalnız belli klasörden', async ({ browser }) => {
  const { page, log, close } = await visit(browser, { path: 'sss.html' });
  const store = await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 2, height: 2 });
    const photo = await new Promise((ok) => canvas.toBlob((b) => ok(new File([b], 'a.png', { type: 'image/png' })), 'image/png'));
    return (await bbUpload('avatars', photo)).url.split('avatars/')[0];
  });
  const gone = async (name, who) => {
    const before = log.writes.length;
    await page.evaluate(([url, w]) => bbRemoveUpload(url, w), [store + name, who]);
    return log.writes.slice(before).map((w) => w.split(' ').slice(0, 2).join(' '));
  };
  const FILE = 'DELETE /storage/v1/object/business-photos/';
  expect(await gone('business-photos/abc/1.jpg')).toEqual([FILE + 'abc/1.jpg']);
  expect(await gone('business-photos/abc/1.jpg?t=12', ['x', 'abc'])).toEqual([FILE + 'abc/1.jpg']);
  expect(await gone('business-photos/abc.jpg', ['abc'])).toEqual([FILE + 'abc.jpg']); // "<entry>.jpg" from the first version of the site
  expect(await gone('business-photos/abc/1.jpg', ['x', null])).toEqual([]);
  for (const name of ['../../../../rest/v1/posts?id=eq.1', 'business-photos/abc/../../../../../rest/v1/posts', 'business-photos/%2e%2e/%2e%2e/x/1.jpg', 'business-photos/abc/..%2f..%2f1.jpg', 'business-photos', '']) expect(await gone(name), name).toEqual([]);
  await close();
});

test('ana sayfa Almanca: alt bölüm de Almanca, sayfanın kendi çevirisi değişmiyor', async ({ browser }) => {
  const read = async (without) => {
    const { page, close } = await visit(browser, { path: 'index.html', loggedIn: false, lang: 'de', without });
    const got = await page.evaluate(() => {
      const foot = document.querySelector('footer'), text = foot.innerText;
      foot.remove();
      return { foot: text, rest: document.body.innerText.split('\n').map((x) => x.trim()).filter(Boolean) };
    });
    await close();
    return got;
  };
  const [own, all] = [await read('lang-de.js'), await read(null)];
  expect(all.rest.filter((x) => !own.rest.includes(x))).toEqual([]);
  expect(all.foot).not.toBe(own.foot);
  expect(all.foot).not.toMatch(/[ğış]/i);
});

test('sayfa daha başındayken başka sayfaya geçiliyorsa hata çıkmıyor', async ({ browser }) => {
  // Safari tells the scripts "the page is ready" in that case too, although it has no body.
  const { page, log, close } = await open(browser);
  const html = '<!DOCTYPE html><html><head><script src="bb-ortak.js"></script><script>document.dispatchEvent(new Event("DOMContentLoaded"))</script></head><body>Tamam</body></html>';
  await page.route('**/yarim.html', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
  await page.goto(new URL('yarim.html', page.url()).href);
  await expect(page.locator('body')).toHaveText('Tamam');
  expect(log.problems).toEqual([]);
  await close();
});

test('dil düğmesi başka bir bağlantının üstünü örtmüyor', async ({ browser }) => {
  for (const path of ['sss.html', 'blog.html', 'handout.html']) {
    for (const width of [375, 1280]) {
      const { page, close } = await visit(browser, { path, loggedIn: false, width });
      const covered = await page.evaluate(() => {
        const at = document.querySelector('.bb-lang-sw').getBoundingClientRect();
        return [...document.querySelectorAll('nav a, header a')].filter((a) => {
          const r = a.getBoundingClientRect();
          return r.width && r.left < at.right - 1 && r.right > at.left + 1 && r.top < at.bottom && r.bottom > at.top;
        }).map((a) => a.textContent.trim());
      });
      expect(covered, `${path} ${width}`).toEqual([]);
      await close();
    }
  }
});

// The database refuses "bb_deneme" as it does without a login
const refused = (page) => page.route(/rpc\/bb_deneme/, (route) => route.fulfill({ status: 401, headers: { 'access-control-allow-origin': '*' }, json: { code: '42501', message: 'permission denied' } }));
const ask = (page) => page.evaluate(() => {
  const login = Object.keys(localStorage).find((k) => k.endsWith('-auth-token'));
  if (!login) return bbRpc('bb_deneme').then(() => 'oldu', () => 'olmadı');
  return fetch(`https://${login.split('-')[1]}.supabase.co/rest/v1/rpc/bb_deneme`, { method: 'POST', headers: { apikey: 'x' } }).then((r) => (r.ok ? 'oldu' : 'olmadı')); // a question without the login
});
const forget = (page) => page.evaluate(() => localStorage.removeItem(Object.keys(localStorage).find((k) => k.endsWith('-auth-token'))));

test('sayfa açıkken oturum biterse sayfa bunu söylüyor; ziyaretçiye ve oturumu süren üyeye söylemiyor', async ({ browser }) => {
  for (const [who, ended] of [['bitti', true], ['sürüyor', false], ['ziyaretçi', false]]) {
    const { page, close } = await visit(browser, { path: 'sss.html', loggedIn: who !== 'ziyaretçi' });
    await refused(page);
    if (who === 'bitti') await forget(page);
    expect(await ask(page)).toBe('olmadı');
    await expect(page.locator('#bb-session-ended'), who).toHaveCount(ended ? 1 : 0);
    await close();
  }
});

test('bir sekmede çıkış yapılınca öteki sekme eski hâliyle kalmıyor', async ({ browser }) => {
  for (const loggedIn of [true, false]) {
    const { page, close } = await visit(browser, { path: 'sss.html', loggedIn });
    const other = await page.context().newPage();
    await other.goto(page.url());
    await other.evaluate(() => { window.__same = true; localStorage.setItem('bb_x', '1'); localStorage.removeItem('bb_x'); });
    await page.evaluate(() => { localStorage.removeItem('bb_y'); bbClear(); }); // what bbLogout() does
    const same = () => other.evaluate(() => window.__same === true).catch(() => null); // null: it is loading
    if (loggedIn) await expect.poll(same).toBe(false);
    else { await other.waitForTimeout(500); expect(await same()).toBe(true); } // a visitor's page has nothing to hide
    await close();
  }
});

test('başka sekmede başka üye giriş yapınca bu sekme yenileniyor; oturumun yenilenmesi sayfayı yenilemiyor', async ({ browser }) => {
  const { page, close } = await visit(browser, { path: 'sss.html' });
  const other = await page.context().newPage();
  await other.goto(page.url());
  await other.evaluate(() => { window.__same = true; });
  const same = () => other.evaluate(() => window.__same === true).catch(() => null);
  const login = (member) => page.evaluate(([key, sub]) => {
    const saved = JSON.parse(localStorage.getItem(key)), [head, body, end] = saved.access_token.split('.');
    const inside = { ...JSON.parse(atob(body)), ...(sub && { sub }), iat: 1 }; // iat: a new token
    localStorage.setItem(key, JSON.stringify({ ...saved, access_token: [head, btoa(JSON.stringify(inside)).replace(/=+$/, ''), end].join('.') }));
  }, [SESSION_KEY, member]);
  await login();
  await other.waitForTimeout(500);
  expect(await same()).toBe(true);
  await login('baska-uye');
  await expect.poll(same).not.toBe(true);
  await close();
});

test('gönderilmeyen yazı, aynı cihazda giriş yapan başka üyeye kalmıyor', async ({ browser }) => {
  const { page, close } = await visit(browser, { path: 'sss.html' });
  const drafts = async (owner) => {
    await page.evaluate((o) => { localStorage.setItem('bb_draft_x', 'yarım yazı'); localStorage.setItem('bb_draft_owner', o); }, owner);
    const next = await page.context().newPage();
    await next.goto(page.url());
    const kept = await next.evaluate(() => [localStorage.getItem('bb_draft_x'), localStorage.getItem('bb_draft_owner')]);
    await next.close();
    return kept;
  };
  const me = await page.evaluate(() => localStorage.getItem('bb_draft_owner'));
  expect(me).toMatch(/^[\da-f-]{36}$/);
  expect(await drafts(me)).toEqual(['yarım yazı', me]);
  expect(await drafts('baska-bir-uye')).toEqual([null, me]);
  await close();
});

test('Almancası Türkçesiyle aynı olan kelime sayfayı dondurmuyor', async ({ browser }) => {
  const { page, close } = await open(browser, { lang: 'de' });
  const alive = page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', '<img alt="Elektronik" title="Format"><button aria-label="Elektronik"></button>');
    document.title = 'Elektronik';
    return new Promise((r) => setTimeout(() => r(document.title), 100));
  });
  expect(await Promise.race([alive, new Promise((r) => setTimeout(r, 5000, 'dondu'))])).toBe('Elektronik');
  await close();
});

test('Almanca modunda: metin kutusunun ipucu Almanca, yalnız Türkçe olan sayfa bunu söylüyor', async ({ browser }) => {
  const form = await visit(browser, { path: 'iletisim.html', loggedIn: false, lang: 'de' });
  expect(await form.page.locator('#c-message').getAttribute('placeholder')).toBe('Schreib deine Nachricht hier …');
  await form.close();
  for (const lang of ['de', 'tr']) {
    const guide = await visit(browser, { path: 'form-rehberi.html', loggedIn: false, lang });
    expect((await lines(guide.page)).includes('Diese Seite gibt es zurzeit nur auf Türkisch.')).toBe(lang === 'de');
    await guide.close();
  }
});
