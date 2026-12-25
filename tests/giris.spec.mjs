// Tests for the way in: login, sign-up, password, the first steps, and the documents of businesses and experts.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { BASE, SESSION_KEY, safari, visit } from './lib/visit.mjs';
import { ME, OTHER, session } from './lib/fake-supabase.mjs';

const refuse = (status, body) => ({ status, body }); // an answer of the server that is no success
const wrong = (code, message) => refuse(400, { code, error_code: code, msg: message });
const EXPIRED = '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';
const link = (type) => `#access_token=${session.access_token}&expires_at=${session.expires_at}&expires_in=3600&refresh_token=r&token_type=bearer&type=${type}`; // what a link from an e-mail brings along
const member = (more) => [{ id: ME, status: 'approved', onboarding_completed: true, city: 'Köln', country: 'Almanya', first_name: 'Ayşe', last_name: 'Demir', avatar_url: null, bio: null, languages: ['tr'], interests: [],
  verification_status: 'not_required', verification_deadline: null, ...more }];

// Opens a page. `answers` replaces what the server says: { profiles: [row], 'PATCH profiles': refuse(…), 'auth/token': (body, address) => … }
// `sent(name)`: the bodies of everything that was written there, `asked(name)`: the addresses that were read.
// `files` replaces files of the site, `meta` is what the login knows from the sign-up form.
async function open(browser, path, answers = {}, { files = {}, meta, ...options } = {}) {
  const all = [];
  const wrapped = {
    newContext: async (o) => {
      const context = await browser.newContext(o);
      const newPage = context.newPage.bind(context);
      context.newPage = async () => {
        const page = await newPage();
        for (const [name, change] of Object.entries(files)) await page.route(new RegExp(`/${name}(\\?|$)`), change);
        if (meta) {
          await page.addInitScript((names) => {
            const key = Object.keys(localStorage).find((k) => /auth-token$/.test(k));
            const saved = JSON.parse(localStorage.getItem(key));
            localStorage.setItem(key, JSON.stringify({ ...saved, user: { ...saved.user, user_metadata: names } }));
          }, meta);
        }
        await page.route(/\.supabase\.co\/(rest|auth|functions|storage)\/v1\//, async (route) => {
          const req = route.request();
          const method = req.method();
          if (method === 'OPTIONS') return route.fallback();
          const address = decodeURIComponent(req.url().split('.supabase.co/')[1]).replace('/v1/', '/').replace(/^rest\//, '');
          const name = address.split('?')[0];
          const body = /json/.test(req.headers()['content-type'] || '') ? req.postDataJSON() : null;
          all.push({ method, name, address, body, headers: req.headers() });
          let own = answers[`${method} ${name}`] ?? (method === 'GET' || /^(auth|rpc|functions)\//.test(name) ? answers[name] : undefined);
          if (typeof own === 'function') own = await own(body, address, req);
          if (own === undefined) return route.fallback();
          const { status, body: data } = own?.status ? own : { status: 200, body: own };
          const single = /pgrst\.object/.test(req.headers().accept || '');
          if (single && Array.isArray(data) && !data.length) return route.fallback();
          const n = Array.isArray(data) ? data.length : 1;
          return route.fulfill({
            status, headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', 'content-type': 'application/json', 'content-range': n ? `0-${n - 1}/${n}` : '*/0' },
            body: JSON.stringify(single && Array.isArray(data) ? data[0] : data),
          });
        });
        return page;
      };
      return context;
    },
  };
  const v = await visit(wrapped, { path, ...options });
  return {
    ...v,
    sent: (name) => all.filter((r) => r.method !== 'GET' && r.method !== 'HEAD' && r.name === name).map((r) => r.body),
    asked: (name) => all.filter((r) => r.method === 'GET' && r.name === name).map((r) => r.address),
    all,
  };
}
const visitor = { loggedIn: false };
const loggedIn = (page) => page.evaluate(() => Object.keys(localStorage).some((k) => /auth-token$/.test(k)));

async function login(page, { email = 'ayse@example.com', password = 'gizli' } = {}) {
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.keyboard.press('Enter');
}

// ── Login ──
test('giriş: Enter ile giriliyor, ardından istenen sayfa açılıyor', async ({ browser }) => {
  const wanted = {
    'login.html': '/mahallem.html',
    'login.html?redirect=webinar.html%3Fid%3D3': '/webinar.html?id=3',
    'login.html?next=gorus-gonder.html': '/gorus-gonder.html',
    'login.html?redirect=%2Fgorus%2Fbir-yazi': '/gorus/bir-yazi',
    'login.html?redirect=profile': '/profile',
    'login.html?redirect=&next=sss.html': '/sss.html',
  };
  await Promise.all(Object.entries(wanted).map(async ([path, page]) => {
    const v = await open(browser, path, {}, visitor);
    await login(v.page);
    await expect.poll(() => v.log.left, path).toEqual([page]);
    expect(v.sent('auth/token')[0]).toMatchObject({ email: 'ayse@example.com', password: 'gizli' });
    await v.close();
  }));
});

test('giriş: eski ve kısa şifre geçmeye devam ediyor', async ({ browser }) => {
  // When the shortest password is raised, the server still lets an older, shorter one in and only adds a note to its answer
  const weak_password = { reasons: ['length'], message: 'Password should be at least 8 characters.' };
  const { page, log, close } = await open(browser, 'login.html', { 'auth/token': { ...session, weak_password } }, visitor);
  await login(page, { password: 'abc123' });
  await expect.poll(() => log.left).toEqual(['/mahallem.html']);
  await close();
});

test('giriş: yalnız bu sitenin sayfaları açılıyor, başka her adres akışa götürüyor', async ({ browser }) => {
  const others = ['https://example.com/', '//example.com', '/\\example.com', '\\\\example.com', '/%5Cexample.com', '%2F%2Fexample.com', '/\t/example.com', 'https:example.com', 'https:/\\example.com',
    'javascript:alert(1)', 'data:text/html,x', 'https://bizdenbize.com.example.com/a.html', 'https://bizdenbize.com@example.com', 'mahallem.html#access_token=x&type=signup', 'gorus/../../login.html', '/login', 'login.html?next=sss.html'];
  const { page, log, close } = await open(browser, 'login.html', {}, visitor);
  for (const name of ['redirect', 'next']) {
    for (const other of others) {
      log.left.length = 0;
      await page.evaluate(([n, value]) => {
        history.replaceState(null, '', `/login.html?${n}=${encodeURIComponent(value)}`);
        document.querySelectorAll('.loading').forEach((b) => { b.classList.remove('loading'); b.disabled = false; });
      }, [name, other]);
      await login(page);
      await expect.poll(() => log.left, `${name}=${other}`).toEqual(['/mahallem.html']);
    }
  }
  await close();
});

test('giriş: yanlış şifre, boş alan ve kesilen bağlantı açıklanıyor, yazılanlar duruyor', async ({ browser }) => {
  let answer = wrong('invalid_credentials', 'Invalid login credentials');
  const { page, sent, close } = await open(browser, 'login.html', { 'auth/token': () => answer }, visitor);
  const button = page.locator('#login-btn');
  await login(page, { email: 'ayse@', password: '' });
  await expect(page.getByText('Geçerli bir e-posta adresi yaz.').first()).toBeVisible();
  await expect(page.getByText('Şifreni yaz.')).toBeVisible();
  await expect(page.locator('#login-email')).toBeFocused();
  expect(sent('auth/token')).toEqual([]);

  await login(page);
  await expect(page.getByText('E-posta veya şifre hatalı.')).toBeVisible();
  await expect(page.getByText('Şifreni yaz.')).toBeHidden();
  await expect(page.locator('#login-password')).toHaveValue('gizli');
  await expect(button).toBeEnabled();
  await expect(button).toHaveText('Giriş Yap');

  answer = refuse(429, { code: 'over_request_rate_limit', msg: 'Request rate limit reached' });
  await button.click();
  await expect(page.getByText('Çok fazla deneme yapıldı.')).toBeVisible();
  await expect(page.getByText('E-posta veya şifre hatalı.')).toBeHidden();
  await close();
});

test('giriş: e-postası onaylanmamış üye yeni bağlantı isteyebiliyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, 'login.html', { 'auth/token': wrong('email_not_confirmed', 'Email not confirmed') }, visitor);
  await login(page);
  await expect(page.getByText('Önce e-postanı doğrula')).toBeVisible();
  await page.getByRole('button', { name: 'Doğrulama bağlantısını yeniden gönder' }).click();
  await expect(page.getByRole('heading', { name: 'E-posta gönderildi!' })).toBeVisible();
  await expect(page.getByText('ayse@example.com')).toBeVisible();
  expect(sent('auth/resend')).toEqual([expect.objectContaining({ type: 'signup', email: 'ayse@example.com' })]);
  await close();
});

test('giriş: hesabı açık olmayan üye sebebini ve ne yapabileceğini görüyor', async ({ browser }) => {
  const reason = [{ reason_code: 'spam', reason_text: 'Aynı ilanı <b>40</b> üyeye gönderdin.', legal_basis: 'terms', automated: false, created_at: '2026-12-20T10:00:00Z' }];
  const states = {
    pending: 'Hesabın onay bekliyor', rejected: 'Hesabın onaylanmadı', banned: 'Hesabınız askıya alındı', deactivated: 'Hesabınız deaktive edilmiş',
  };
  await Promise.all(Object.entries(states).map(async ([status, title]) => {
    // once with the login that is still there, once after the password
    for (const options of [{}, visitor]) {
      const { page, log, all, close } = await open(browser, 'login.html', { profiles: member({ status }), my_moderation_actions: reason }, options);
      if (options === visitor) await login(page);
      await expect(page.getByText(title)).toBeVisible();
      await expect(page.locator('[data-note]:visible')).toHaveCount(1);
      if (status === 'banned') {
        await expect(page.locator('#ban-reason')).toContainText('Spam veya toplu mesaj');
        await expect(page.locator('#ban-reason')).toContainText('Aynı ilanı <b>40</b> üyeye gönderdin.');
        await expect(page.locator('#ban-reason')).toContainText('20 Aralık 2026');
        await expect(page.getByRole('link', { name: 'bizimle iletişime geç' })).toBeVisible();
        expect(all.findIndex((r) => r.name === 'my_moderation_actions')).toBeLessThan(all.findIndex((r) => r.name === 'auth/logout'));
        await expect.poll(() => loggedIn(page)).toBe(false);
      }
      expect(log.left).toEqual([]);
      expect(log.problems).toEqual([]);
      await close();
    }
  }));
});

test('giriş: bekleyen üye çıkış yapabiliyor, ara veren üye geri dönebiliyor', async ({ browser }) => {
  const waiting = await open(browser, 'login.html', { profiles: member({ status: 'pending' }) });
  await waiting.page.getByRole('button', { name: 'Çıkış Yap' }).click();
  await expect.poll(() => waiting.log.left).toEqual(['/login.html']);
  expect(await loggedIn(waiting.page)).toBe(false);
  await waiting.close();

  let status = 'deactivated';
  let refused = true;
  const back = await open(browser, 'login.html?redirect=sss.html', {
    profiles: () => member({ status }),
    'PATCH profiles': (body) => { if (refused) return []; status = body.status; return [{ id: ME }]; },
  });
  const button = back.page.getByRole('button', { name: 'Hesabımı Yeniden Aktive Et' });
  await button.click();
  await expect(back.page.getByText('Bir şeyler ters gitti.')).toBeVisible(); // nothing was changed: no way in
  expect(back.log.left).toEqual([]);
  refused = false;
  await button.click();
  await expect.poll(() => back.log.left).toEqual(['/sss.html']);
  expect(back.sent('profiles').at(-1)).toEqual({ status: 'approved' });
  await back.close();
});

test('giriş: hesap yüklenemezse bunu söylüyor ve yeniden deniyor, kurulumu bitmemiş üye kuruluma gidiyor', async ({ browser }) => {
  let answer = refuse(500, { message: 'x' });
  const { page, log, close } = await open(browser, 'login.html', { profiles: () => answer });
  await expect(page.getByText('Hesabın yüklenemedi')).toBeVisible();
  await expect(page.getByText('onay bekliyor')).toBeHidden();
  answer = member({ onboarding_completed: false });
  await page.getByRole('button', { name: 'Tekrar dene' }).click();
  await expect.poll(() => log.left).toEqual(['/onboarding.html']);
  await close();

  const noProfile = await open(browser, 'login.html', { profiles: [] }, visitor);
  await login(noProfile.page);
  await expect(noProfile.page.getByText('Hesabın kurulumu tamamlanamamış')).toBeVisible();
  expect(await loggedIn(noProfile.page)).toBe(false);
  await noProfile.close();
});

test('giriş: eski oturum yenileniyor, artık geçmeyen oturum giriş formunu gösteriyor', async ({ browser }) => {
  const asked = [];
  const renewed = await open(browser, 'login.html', { 'auth/token': (body, address) => { asked.push(address); return undefined; }, profiles: member({ status: 'pending' }) }, { expired: true });
  await expect(renewed.page.getByText('Hesabın onay bekliyor')).toBeVisible();
  expect(asked[0]).toContain('grant_type=refresh_token');
  await renewed.close();

  const over = await open(browser, 'login.html', { 'auth/token': wrong('refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found') }, { expired: true });
  await expect(over.page.locator('#login-email')).toBeVisible();
  await expect(over.page.locator('[data-note]:visible, .form-error:visible')).toHaveCount(0);
  expect(over.log.left).toEqual([]);
  await over.close();
});

// ── Links from an e-mail ──
test('şifre sıfırlama: bağlantı yeni şifre formunu açıyor, dil değişince form kalıyor', async ({ browser }) => {
  const { page, log, sent, close } = await open(browser, 'login.html', {}, visitor);
  await page.locator('#login-email').fill('ayse@example.com');
  await page.getByRole('button', { name: 'Şifremi unuttum' }).click();
  await expect(page.locator('#forgot-email')).toHaveValue('ayse@example.com');
  await page.locator('#forgot-email').fill('');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Geçerli bir e-posta adresi yaz.').last()).toBeVisible();
  await page.locator('#forgot-email').fill('ayse@example.com');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Bu adres kayıtlıysa şifre sıfırlama bağlantısı gönderdik.')).toBeVisible();
  expect(sent('auth/recover')).toEqual([expect.objectContaining({ email: 'ayse@example.com' })]);
  await page.getByRole('button', { name: 'Giriş sayfasına dön' }).click();
  await expect.poll(() => log.left).toEqual(['/login.html']);
  await close();

  let answer = refuse(422, { code: 'same_password', msg: 'New password should be different from the old password.' });
  const v = await open(browser, `login.html${link('recovery')}`, { 'PUT auth/user': () => answer }, visitor);
  await expect(v.page.locator('#reset-password-form').getByText('test@example.com')).toBeVisible(); // for which account
  const first = v.page.locator('#reset-password');
  await expect(first).toBeVisible();
  await v.page.route(/\/login\.html/, (route) => route.continue());
  await v.page.reload(); // as the language switch does
  await expect(first).toBeVisible();
  await expect(v.page.locator('#login-form')).toBeHidden();
  await expect(v.page.locator('#reset-password-rule')).toHaveText('En az 8 karakter'); // the rule stands there before anything is typed
  await first.fill('kisa');
  await v.page.locator('#reset-password-confirm').fill('baska');
  await v.page.keyboard.press('Enter');
  await expect(v.page.getByText('Şifre en az 8 karakter olmalı.').last()).toBeVisible();
  await expect(v.page.getByText('Şifreler eşleşmiyor.')).toBeVisible();
  await first.fill('Yeni-Sifre-9');
  await v.page.locator('#reset-password-confirm').fill('Yeni-Sifre-9');
  await v.page.keyboard.press('Enter');
  await expect(v.page.getByText('Yeni şifre eskisinden farklı olmalı.')).toBeVisible();
  answer = undefined;
  await v.page.keyboard.press('Enter');
  await expect(v.page.getByRole('heading', { name: 'Şifren güncellendi!' })).toBeVisible();
  expect(v.sent('auth/user').at(-1)).toMatchObject({ password: 'Yeni-Sifre-9' });
  expect(v.all.filter((r) => r.name === 'auth/logout').map((r) => r.address)).toEqual(['auth/logout?scope=global']); // the other devices too
  expect(v.log.left).toEqual([]);
  await v.close();
});

test('eski bağlantı: açıklanıyor, yenisi istenebiliyor, bu tarayıcıdaki oturum kapanmıyor', async ({ browser }) => {
  const out = await open(browser, `login.html${EXPIRED}`, {}, visitor);
  await expect(out.page.getByText('Bu bağlantı artık geçerli değil')).toBeVisible();
  await expect(out.page.getByRole('button', { name: 'devam et' })).toBeHidden();
  const resend = out.page.locator('[data-note=expired]').getByRole('button', { name: 'Doğrulama bağlantısını yeniden gönder' });
  await resend.click(); // no address yet
  await expect(out.page.locator('#login-email')).toBeFocused();
  await out.page.locator('#login-email').fill('ayse@example.com');
  await resend.click();
  await expect(out.page.getByRole('heading', { name: 'E-posta gönderildi!' })).toBeVisible();
  expect(out.sent('auth/resend')).toHaveLength(1);
  await out.close();

  const inside = await open(browser, `login.html${EXPIRED}`);
  await expect(inside.page.getByText('Bu bağlantı artık geçerli değil')).toBeVisible();
  expect(await loggedIn(inside.page)).toBe(true);
  await inside.page.getByRole('button', { name: 'devam et' }).click();
  await expect.poll(() => inside.log.left).toEqual(['/mahallem.html']);
  await inside.close();
});

test('yeni e-posta adresi: iki onay da anlatılıyor; kayıt onayı kuruluma götürüyor', async ({ browser }) => {
  const first = await open(browser, 'login.html#message=Confirmation+link+accepted.+Please+proceed+to+confirm+link+sent+to+the+other+email', {}, visitor);
  await expect(first.page.getByRole('heading', { name: 'Bir adım kaldı' })).toBeVisible();
  await expect(first.page.getByText('öbür adresine gönderdiğimiz bağlantıya da tıkla')).toBeVisible();
  await first.close();

  const second = await open(browser, `login.html${link('email_change')}`, {}, visitor);
  await expect(second.page.getByRole('heading', { name: 'E-posta adresin değişti' })).toBeVisible();
  await expect(second.page.getByText('test@example.com')).toBeVisible();
  expect(second.log.left).toEqual([]);
  await second.page.getByRole('button', { name: 'Devam et' }).click();
  await expect.poll(() => second.log.left).toEqual(['/mahallem.html']);
  await second.close();

  const third = await open(browser, `login.html${link('signup')}`, { profiles: member({ onboarding_completed: false, city: null }) }, visitor);
  await expect(third.page.getByRole('heading', { name: 'E-posta adresin doğrulandı' })).toBeVisible();
  await expect(third.page.getByText('test@example.com')).toBeVisible(); // for which account
  await third.page.getByRole('button', { name: 'Devam et' }).click();
  await expect.poll(() => third.log.left).toEqual(['/onboarding.html']);
  await third.close();
});

test('e-postadaki bağlantı hangi sayfaya gelirse gelsin giriş sayfası açılıyor ve hesabı gösteriyor', async ({ browser }) => {
  await Promise.all(['index.html', 'sss.html', 'mahallem.html', 'messages.html'].map(async (path) => {
    const v = await open(browser, `${path}${link('signup')}`, {}, visitor);
    await expect(v.page.getByRole('heading', { name: 'E-posta adresin doğrulandı' }), path).toBeVisible();
    await expect(v.page.getByText('test@example.com')).toBeVisible();
    expect(new URL(v.page.url()).pathname, path).toBe('/login.html');
    expect(await loggedIn(v.page)).toBe(false); // not before the member agrees
    await v.page.getByRole('button', { name: 'Bu hesap benim değil' }).click();
    await expect(v.page.locator('#login-form')).toBeVisible();
    expect(await loggedIn(v.page)).toBe(false);
    expect(v.log.left).toEqual([]);
    await v.close();
  }));
  const old = await open(browser, `index.html${EXPIRED}`, {}, visitor);
  await expect(old.page.getByText('Bu bağlantı artık geçerli değil')).toBeVisible();
  await old.close();
});

// A browser with (or without) a login, and then a link is opened in it. visit() would put the login back with every page, so here it is set once.
const second = { ...session.user, id: OTHER, email: 'ikinci@example.com' };
const secondToken = `${[{ alg: 'HS256', typ: 'JWT' }, { sub: OTHER, role: 'authenticated', aud: 'authenticated', email: second.email, exp: session.expires_at }].map((o) => Buffer.from(JSON.stringify(o)).toString('base64url')).join('.')}.sig`;
async function follow(browser, address, { loggedIn: own = true } = {}) {
  const v = await open(browser, 'sss.html', { 'GET auth/user': (b, a, req) => (req.headers().authorization.endsWith(secondToken) ? second : undefined), profiles: member() }, visitor);
  if (own) await v.page.evaluate(([key, value]) => localStorage.setItem(key, value), [SESSION_KEY, JSON.stringify(session)]);
  await v.page.route((url) => url.href.startsWith(BASE), (route) => (route.request().isNavigationRequest() ? route.continue() : route.fallback()));
  await v.page.goto(`${BASE}/${address}`);
  return { ...v, member: () => v.page.evaluate((key) => JSON.parse(localStorage.getItem(key))?.user.id, SESSION_KEY) };
}

test('bağlantının hesabı, adres nasıl yazılmış olursa olsun, ancak "Devam et" deyince açılıyor', async ({ browser }) => {
  const brought = `access_token=${secondToken}&refresh_token=r&expires_in=3600&token_type=bearer`;
  const coded = brought.replace('access_token', '%61ccess_token').replace('refresh_token', '%72efresh_token');
  const addresses = [`mahallem.html?${brought}`, `classifieds.html#${coded}`, `login.html?redirect=${encodeURIComponent(`mahallem.html?${brought}`)}`, `login.html?${brought}`, `login.html#${brought}&message=x`];
  for (const [i, address] of addresses.entries()) {
    const v = await follow(browser, address);
    await expect(v.page.getByRole('heading', { name: 'E-posta adresin doğrulandı' }), address).toBeVisible();
    await expect(v.page.getByText('ikinci@example.com')).toBeVisible();
    await expect(v.page.getByText('başka bir hesap açık')).toBeVisible();
    expect(new URL(v.page.url()).pathname).toBe('/login.html');
    expect(v.page.url()).not.toContain('access_token');
    expect(await v.member()).toBe(ME);
    if (i < 2) {
      await v.page.reload(); // as the language switch does
      await v.page.getByRole('button', { name: i ? 'Devam et' : 'Bu hesap benim değil' }).click();
      await v.page.waitForURL('**/mahallem.html');
      expect(await v.member()).toBe(i ? OTHER : ME);
      expect(await v.page.evaluate(() => Object.keys(sessionStorage).filter((k) => /^bb_link/.test(k)))).toEqual([]);
    }
    await v.close();
  }
});

test('yarım kopyalanmış bağlantı: açıklanıyor, kendi oturumu duruyor, giriş yapılabiliyor', async ({ browser }) => {
  for (const loggedIn of [true, false]) {
    const v = await follow(browser, `login.html#access_token=${secondToken}`, { loggedIn });
    await expect(v.page.getByText('Bu bağlantı artık geçerli değil')).toBeVisible();
    expect(await v.member()).toBe(loggedIn ? ME : undefined);
    if (loggedIn) await v.page.getByRole('button', { name: 'devam et' }).click();
    else await login(v.page);
    await v.page.waitForURL('**/mahallem.html');
    expect(await v.member()).toBe(ME);
    await v.close();
  }
});

// ── Sign-up ──
const signUp = async (page, { role } = {}) => {
  await page.locator('#reg-fname').fill('Ali Can');
  await page.locator('#reg-lname').fill('Öz');
  await page.locator('#reg-email').fill('ali@example.com');
  await page.locator('#reg-password').fill('Deneme-1234!');
  await page.locator('#reg-reason').fill('Komşularımı tanımak için');
  if (role) await page.check(`input[name="bbc-role"][value="${role}"]`);
  for (const box of await page.locator('#register-form input[type=checkbox]:visible').all()) await box.check();
  await page.locator('#register-btn').click();
};
const newUser = (more) => ({ id: ME, aud: 'authenticated', email: 'ali@example.com', confirmation_sent_at: '2026-12-23T10:00:00Z', identities: [{ id: '1', provider: 'email' }], ...more });

test('kayıt: iki ad ve soyad ayrı gidiyor, ekibe bir kez haber veriliyor', async ({ browser }) => {
  const { page, log, sent, close } = await open(browser, 'login.html?tab=register&redirect=webinar.html', { 'auth/signup': newUser() }, visitor);
  await expect(page.locator('#reg-password-rule')).toHaveText('En az 8 karakter');
  await signUp(page, { role: 'expert' });
  await expect(page.getByRole('heading', { name: 'Neredeyse tamam!' })).toBeVisible();
  await expect(page.getByText('ali@example.com')).toBeVisible();
  await expect(page.locator('#done-text')).toContainText('spam klasörüne bak');
  await expect(page.locator('#done-text')).toContainText('Belge Yükle'); // what an expert has to do next
  const { data, email } = sent('auth/signup')[0];
  expect({ email, ...data }).toMatchObject({ email: 'ali@example.com', first_name: 'Ali Can', last_name: 'Öz', full_name: 'Ali Can Öz', join_reason: 'Komşularımı tanımak için', account_role: 'expert', charta_ack: true, business_charta_ack: true });
  expect(sent('functions/notify-user')).toEqual([{ type: 'admin_new_signup', user_id: ME, data: { challenges: '', reason: 'Komşularımı tanımak için', source: '' } }]);
  await page.getByRole('button', { name: 'Giriş sayfasına dön' }).click();
  await expect.poll(() => log.left).toEqual(['/login.html?redirect=webinar.html']);
  await close();
});

test('kayıt: kayıtlı adres de aynı metni görüyor, ekibe haber gitmiyor; eksik alanlar açıklanıyor', async ({ browser }) => {
  const seen = [];
  for (const answer of [newUser(), newUser({ identities: [] }), wrong('user_already_exists', 'User already registered')]) {
    const { page, sent, close } = await open(browser, 'login.html?tab=register', { 'auth/signup': answer }, visitor);
    await signUp(page);
    await expect(page.getByRole('heading', { name: 'Neredeyse tamam!' })).toBeVisible();
    seen.push(await page.locator('#success-state').innerText());
    expect(sent('functions/notify-user')).toHaveLength(answer.identities?.length ? 1 : 0);
    await close();
  }
  expect(new Set(seen).size).toBe(1);
  expect(seen[0]).toContain('Zaten üyeysen');

  const { page, sent, close } = await open(browser, 'login.html?tab=register', { 'auth/signup': wrong('weak_password', 'Password should be at least 8 characters.') }, visitor);
  for (const box of await page.locator('#register-form input[type=checkbox]:visible').all()) await box.check();
  await page.locator('#register-btn').click();
  await expect(page.getByText('Adını yaz.', { exact: true })).toBeVisible();
  await expect(page.getByText('Şifre en az 8 karakter olmalı.').first()).toBeVisible();
  await expect(page.locator('#reg-fname')).toBeFocused();
  expect(sent('auth/signup')).toEqual([]);
  await signUp(page);
  await expect(page.getByText('Bu şifre çok zayıf.')).toBeVisible();
  await expect(page.locator('#reg-fname')).toHaveValue('Ali Can');
  await expect(page.locator('#register-btn')).toBeEnabled();
  for (const id of ['reg-fname', 'reg-lname', 'reg-challenges', 'reg-reason', 'reg-source']) expect(Number(await page.locator(`#${id}`).getAttribute('maxlength')), id).toBeLessThanOrEqual(500);
  await close();
});

test('robot kontrolü: anahtar varsa her istek kendi biletiyle gidiyor, anahtar yoksa hiçbir şey sorulmuyor', async ({ browser }) => {
  const shared = fs.readFileSync(new URL('../bb-ortak.js', import.meta.url), 'utf8');
  expect(shared).toContain("var ROBOT_KEY = ''");
  const files = {
    'bb-ortak\\.js': (route) => route.fulfill({ contentType: 'text/javascript', body: shared.replace("var ROBOT_KEY = ''", "var ROBOT_KEY = 'test'") }),
    'turnstile/v0/api\\.js': (route) => route.fulfill({ contentType: 'text/javascript', body: `let n = 0; const boxes = []; const next = (i) => setTimeout(() => boxes[i].callback('bilet-' + ++n), 50);
      window.turnstile = { render(box, options) { box.textContent = 'Robot değilim'; const i = boxes.push(options) - 1; next(i); return i; }, reset: next };` }),
  };
  const tickets = (v, name) => v.sent(name).map((b) => b.gotrue_meta_security?.captcha_token);
  const v = await open(browser, 'login.html', { 'auth/token': wrong('email_not_confirmed', 'Email not confirmed') }, { ...visitor, files });
  expect(v.all).toEqual([]);
  await expect(v.page.getByText('Robot değilim')).toHaveCount(0); // nothing is loaded from outside before somebody uses the form
  await login(v.page);
  await expect(v.page.getByText('Önce e-postanı doğrula')).toBeVisible();
  await v.page.waitForTimeout(150);
  await v.page.getByRole('button', { name: 'Doğrulama bağlantısını yeniden gönder' }).click();
  await expect(v.page.getByRole('heading', { name: 'E-posta gönderildi!' })).toBeVisible();
  expect([...tickets(v, 'auth/token'), ...tickets(v, 'auth/resend')]).toEqual(['bilet-1', 'bilet-2']);
  await v.close();

  for (const [path, name] of [['login.html?tab=register', 'auth/signup'], ['login.html', 'auth/recover']]) {
    for (const withKey of [true, false]) {
      const w = await open(browser, path, { 'auth/signup': newUser() }, withKey ? { ...visitor, files } : visitor);
      if (name === 'auth/signup') await signUp(w.page);
      else { await w.page.locator('#login-email').fill('ayse@example.com'); await w.page.getByText('Şifremi unuttum').click(); await w.page.keyboard.press('Enter'); }
      await expect(w.page.locator('#success-state')).toBeVisible();
      expect(tickets(w, name), `${name} ${withKey}`).toEqual([withKey ? expect.stringMatching(/^bilet-\d$/) : undefined]);
      await w.close();
    }
  }
});

// ── First steps ──
const beginner = (more) => member({ onboarding_completed: false, city: null, country: null, first_name: 'Ali', last_name: 'Can', languages: [], ...more });
const PHOTO = { name: 'ben.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') };
const pressed = (page, box) => page.locator(`${box} [aria-pressed="true"]`).allInnerTexts();

test('kurulum: adlar kayıttan geliyor, seçilen her şey bir kez kaydediliyor', async ({ browser }) => {
  const { page, log, sent, close } = await open(browser, 'onboarding.html', { profiles: beginner(), 'PATCH profiles': async () => { await new Promise((ok) => setTimeout(ok, 300)); return [{ id: ME }]; } }, { meta: { full_name: 'Ali Can Öz' } });
  await expect(page.getByRole('heading', { name: 'Hoş geldin, Ali Can!' })).toBeVisible();
  await page.getByRole('button', { name: 'Devam et' }).click();
  await expect(page.getByLabel('Ad', { exact: true })).toHaveValue('Ali Can');
  await expect(page.getByLabel('Soyad')).toHaveValue('Öz');
  await expect(page.locator('#avatar-preview')).toHaveText('AÖ');
  expect(await pressed(page, '#interest-tags')).toEqual([]); // nothing is chosen in the name of the member

  await page.getByLabel('Konum').fill('Münih, Almanya'); // the search for places cannot be reached here: what is typed counts
  await page.getByLabel('Hakkında').fill('İki çocuk annesiyim.');
  for (const name of ['English', 'Deutsch']) await page.locator('#lang-toggles').getByRole('button', { name }).click();
  await page.getByRole('button', { name: 'Konut' }).click();
  await page.getByRole('button', { name: 'Kaydet & devam et' }).dblclick();
  await expect(page.getByRole('heading', { name: 'Mahalleye hoş geldin!' })).toBeVisible();
  const writes = sent('profiles');
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ first_name: 'Ali Can', last_name: 'Öz', city: 'München', country: 'Almanya', bio: 'İki çocuk annesiyim.', languages: ['tr', 'en'], interests: ['housing'], onboarding_completed: true });
  await page.getByRole('link', { name: 'Platforma gir' }).click();
  await expect.poll(() => log.left).toEqual(['/mahallem.html']);
  expect(log.dialogs).toEqual([]);
  await close();
});

test('kurulum: eksik alan ve kaydedilemeyen profil açıklanıyor, adım ve yazılanlar duruyor', async ({ browser }) => {
  let answer = refuse(500, { message: 'x' });
  const { page, sent, close } = await open(browser, 'onboarding.html', { profiles: beginner({ first_name: '', last_name: '' }), 'PATCH profiles': () => answer }, { meta: {} });
  const save = page.getByRole('button', { name: 'Kaydet & devam et' });
  await expect(page.getByRole('heading', { name: 'Hoş geldin, komşu!' })).toBeVisible(); // no name yet
  await page.getByRole('button', { name: 'Devam et' }).click();
  await save.click();
  await expect(page.getByText('Adını yaz.', { exact: true })).toBeVisible();
  await expect(page.getByText('Soyadını yaz.')).toBeVisible();
  await page.getByLabel('Ad', { exact: true }).fill('Ayşe');
  await page.getByLabel('Soyad').fill('Demir');
  await save.click();
  await expect(page.locator('#p-location-status')).toContainText('şehir');
  expect(sent('profiles')).toEqual([]);

  await page.getByLabel('Konum').fill('Köln');
  for (const [status, body, text] of [[500, { message: 'x' }, 'Kaydedilemedi. İnternetini kontrol edip tekrar dene.'], [200, [], 'Kaydedilemedi.'], [400, { code: 'P0001', message: 'Bu ad kullanılamıyor.' }, 'Bu ad kullanılamıyor.']]) {
    answer = refuse(status, body);
    await save.click();
    await expect(page.locator('#save-error')).toContainText(text);
    await expect(save).toBeEnabled();
    await expect(page.getByLabel('Soyad')).toHaveValue('Demir');
  }
  answer = [{ id: ME }];
  await save.click();
  await expect(page.getByRole('heading', { name: 'Mahalleye hoş geldin!' })).toBeVisible();
  expect(sent('profiles').at(-1)).toMatchObject({ city: 'Köln', country: '' });
  await close();
});

const GOOGLE = `const place = { displayName: 'Köln', addressComponents: [{ longText: 'Köln', shortText: 'Köln', types: ['locality'] }, { longText: 'Deutschland', shortText: 'DE', types: ['country'] }], fetchFields: async () => {} };
window.google = { maps: { importLibrary: async () => ({ AutocompleteSessionToken: class {}, AutocompleteSuggestion: { fetchAutocompleteSuggestions: async () => ({ suggestions: [{ placePrediction: { mainText: 'Köln', secondaryText: 'Deutschland', toPlace: () => place } }] }) } }) } };
initGooglePlaces();`;
test('kurulum: şehir, arama yüklenirken yazılsa da liste geliyor ve hiçbir harf kaybolmuyor', async ({ browser }) => {
  let arrive;
  const arrived = new Promise((ok) => { arrive = ok; });
  const { page, close } = await open(browser, 'onboarding.html', { profiles: beginner() });
  await page.route(/maps\.googleapis\.com/, async (route) => { await arrived; return route.fulfill({ contentType: 'text/javascript', body: GOOGLE }); });
  await page.getByRole('button', { name: 'Devam et' }).click();
  const city = page.getByLabel('Konum');
  await city.click();
  await city.pressSequentially('Kö');
  arrive();
  await page.waitForFunction(() => window.google);
  await city.pressSequentially('l');
  await expect(city).toHaveValue('Köl');
  await page.getByRole('option', { name: 'Köln' }).click();
  await expect(page.locator('#p-city')).toHaveValue('Köln');
  await expect(page.locator('#p-country')).toHaveValue('Almanya');
  await city.fill('');
  await close();
});

test('kurulum: yalnız kurulumu bitmemiş, açık hesap burada kalıyor; yüklenemezse yeniden deneniyor', async ({ browser }) => {
  const goes = [[member(), {}, 'mahallem.html'], [member({ status: 'pending', onboarding_completed: false }), {}, 'login.html'], [[], {}, 'login.html'], [beginner(), visitor, 'login.html'], [member({ city: null }), {}, 'onboarding.html'], [beginner({ city: 'Köln' }), {}, 'onboarding.html']];
  await Promise.all(goes.map(async ([profiles, options, page]) => {
    const v = await open(browser, 'onboarding.html', { profiles }, options);
    await expect.poll(v.goesTo, JSON.stringify(profiles)).toBe(page);
    await v.close();
  }));

  let answer = refuse(500, { message: 'x' });
  const { page, sent, close } = await open(browser, 'onboarding.html', { profiles: () => answer });
  await expect(page.getByRole('heading', { name: 'Yüklenemedi' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Devam et' })).toBeHidden();
  answer = beginner({ first_name: 'Ayşe', last_name: 'Demir', city: 'Köln', country: 'Almanya', languages: ['de', 'fr'], interests: ['tax'] });
  await page.getByRole('button', { name: 'Tekrar dene' }).click();
  await page.getByRole('button', { name: 'Devam et' }).click();
  await expect(page.getByLabel('Konum')).toHaveValue('Köln, Almanya'); // what is already known is filled in
  expect(await pressed(page, '#lang-toggles')).toEqual(['🇩🇪 Deutsch', '🇫🇷 Français']);
  expect(await pressed(page, '#interest-tags')).toEqual(['💶 Vergi']);
  expect(sent('profiles')).toEqual([]);
  await close();
});

test('kurulum: fotoğraf kendi klasörüne gidiyor, olmazsa üye bunu görüyor', async ({ browser }) => {
  let answer = [{ id: ME }];
  const { page, all, sent, close } = await open(browser, 'onboarding.html', { profiles: beginner(), 'PATCH profiles': () => answer });
  const files = (method) => all.filter((r) => r.method === method && r.name.startsWith('storage/object/')).map((r) => r.name);
  await page.getByRole('button', { name: 'Devam et' }).click();
  await page.locator('#avatar-file-input').setInputFiles(PHOTO);
  await expect(page.locator('#avatar-preview img')).toHaveAttribute('src', /\/avatars\//);
  expect(files('POST')).toEqual([expect.stringMatching(new RegExp(`^storage/object/avatars/${ME}/[\\w-]+\\.jpg$`))]);
  expect(sent('profiles')).toEqual([{ avatar_url: expect.stringContaining(files('POST')[0].replace('storage/object/', '')) }]);
  expect(all.find((r) => r.name.startsWith('storage/')).headers['cache-control']).toBe('max-age=31536000'); // every photo has its own name
  await page.getByLabel('Ad', { exact: true }).fill('Veli'); // the photo stays when the name changes
  await expect(page.locator('#avatar-preview img')).toBeVisible();

  answer = refuse(500, { message: 'x' });
  await page.locator('#avatar-file-input').setInputFiles(PHOTO);
  await expect(page.getByText('Fotoğraf kaydedilemedi. Lütfen tekrar dene.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Fotoğraf yükle' })).toBeEnabled();
  await expect.poll(() => files('DELETE')).toEqual([files('POST')[1]]); // the photo nobody uses is removed again
  await page.locator('#avatar-file-input').setInputFiles({ ...PHOTO, buffer: Buffer.from('x') });
  await expect(page.locator('#avatar-error')).toContainText('JPG veya PNG seç');
  await close();
});

// ── Documents of businesses and experts ──
const days = (n) => new Date(Date.now() + n * 864e5).toISOString();
const applicant = (more) => member({ verification_status: 'pending_verification', verification_deadline: days(4.4), ...more });
const paper = (more) => ({ doc_type: 'gewerbe', original_name: 'gewerbe.pdf', status: 'submitted', submitted_at: days(-1), review_note: null, ...more });
const agreed = (source) => [{ source }];

test('belge: her durum kendi metnini gösteriyor, yüklenemezse bunu söylüyor', async ({ browser }) => {
  const DEADLINE = /Sürenin dolmasına 4 gün/;
  const states = [ // profile, documents, charta, what stands there, what does not
    [applicant(), [], agreed('signup'), [DEADLINE, 'hesabın silinebilir', 'hesabın silinince silinir'], ['yalnız başvurun']],
    [applicant(), [], agreed('upgrade'), [DEADLINE, 'yalnız başvurun geri alınır. Hesabın kalır.'], ['silinebilir']],
    [applicant({ verification_deadline: days(-1) }), [], agreed('signup'), ['Süre doldu'], [DEADLINE]],
    [applicant(), [paper()], agreed('signup'), ['Belgen incelemede', 'gewerbe.pdf'], [DEADLINE, 'silinebilir']],
    [applicant(), [paper({ status: 'rejected', review_note: 'Ad <b>okunmuyor</b>' }), paper({ status: 'rejected' })], agreed('signup'), ['Belgen kabul edilmedi', 'Sebep: Ad <b>okunmuyor</b>', DEADLINE], ['incelemede']],
    [applicant(), [paper(), paper({ status: 'rejected', review_note: 'Eski' })], agreed('signup'), ['Belgen incelemede'], ['Belgen kabul edilmedi', DEADLINE]],
    [applicant({ verification_status: 'verified' }), [paper({ status: 'accepted' })], agreed('signup'), ['Belgen onaylandı'], [DEADLINE, 'Belge türü']],
    [member(), [], [], ['Hesabın için belge gerekmiyor.'], ['Belge türü']],
  ];
  await Promise.all(states.map(async ([profiles, verification_documents, charta_acceptances, there, missing]) => {
    const v = await open(browser, 'nachweis.html', { profiles, verification_documents, charta_acceptances });
    for (const text of there) await expect(v.page.locator('#page')).toContainText(text);
    for (const text of missing) await expect(v.page.locator('#page')).not.toContainText(text);
    expect(v.log.problems).toEqual([]);
    await v.close();
  }));

  for (const name of ['profiles', 'verification_documents', 'charta_acceptances']) {
    const answers = { profiles: applicant(), verification_documents: [], charta_acceptances: agreed('signup') };
    const { page, close } = await open(browser, 'nachweis.html', { ...answers, [name]: () => (answers.ok ? answers[name] : refuse(500, { message: 'x' })) });
    await expect(page.getByText('Yüklenemedi'), name).toBeVisible();
    await expect(page.locator('#page')).not.toContainText('gerekmiyor');
    answers.ok = true;
    await page.getByRole('button', { name: 'Tekrar dene' }).click();
    await expect(page.getByText(DEADLINE)).toBeVisible();
    await close();
  }
});

test('belge: dosya bir kez gidiyor, yarım kalan yükleme aynı dosyayla tamamlanıyor', async ({ browser }) => {
  let answer = refuse(500, { message: 'x' }), docs = [];
  const { page, all, sent, close } = await open(browser, 'nachweis.html', { profiles: applicant(), verification_documents: () => docs, charta_acceptances: agreed('signup'), 'POST verification_documents': () => answer });
  const files = () => all.filter((r) => r.method === 'POST' && r.name.startsWith('storage/')).map((r) => r.name.replace('storage/object/', ''));
  const button = page.locator('#doc-btn'), message = page.locator('#doc-msg');
  await button.click();
  await expect(message).toHaveText('Lütfen bir dosya seç.');
  await page.locator('#doc-file').setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
  await button.click();
  await expect(message).toHaveText('Yalnızca PDF, JPG ve PNG kabul edilir.');
  expect(files()).toEqual([]);

  await page.getByLabel('Belge türü').selectOption('diplom');
  await page.locator('#doc-file').setInputFiles({ name: 'Diplomam ğ.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await button.click();
  await expect(message).toHaveText('Yükleme başarısız oldu. Lütfen tekrar dene.');
  answer = refuse(400, { code: 'P0001', message: 'Önce yüklediğin belgelerin incelenmesini bekle.' });
  await button.click();
  await expect(message).toHaveText('Önce yüklediğin belgelerin incelenmesini bekle.');
  await expect(button).toBeEnabled();
  answer = refuse(201, null);
  docs = [paper({ original_name: 'Diplomam ğ.pdf' })];
  await button.dblclick();
  await expect(message).toContainText('Yüklendi.');
  await expect(page.getByText('Belgen incelemede')).toBeVisible();
  expect(files()).toEqual([expect.stringMatching(new RegExp(`^verification-docs/${ME}/[\\w-]+\\.pdf$`))]); // sent only once
  expect(all.find((r) => r.name.startsWith('storage/') && r.method === 'POST').headers['cache-control']).toBe('no-store'); // no copy stays in a browser
  const row = { profile_id: ME, doc_type: 'diplom', storage_path: files()[0].replace('verification-docs/', ''), original_name: 'Diplomam ğ.pdf' };
  expect(sent('verification_documents')).toEqual([row, row, row]); // two refused tries and the last one

  await page.locator('#doc-file').setInputFiles(PHOTO); // a photo leaves as a smaller JPEG
  await button.click();
  await expect.poll(files).toHaveLength(2);
  expect(files()[1]).toMatch(/\.jpg$/);
  await close();
});

test('belge hatırlatması: yalnız belgesi eksik üyede, menünün üstünde; ötekiler bir kez soruluyor', async ({ browser }) => {
  const again = { files: { 'mahallem\\.html': (route) => route.continue() } }; // lets the test load the page a second time
  const strip = (v) => v.page.locator('a[href="nachweis.html"]');
  const questions = (v) => v.asked('profiles').filter((a) => a.includes('verification_status')).length;

  const missing = await open(browser, 'mahallem.html', { profiles: applicant(), verification_documents: [paper({ status: 'rejected' })] }, { ...again, width: 375 });
  await expect(strip(missing)).toHaveText('⏳ 5 gün kaldı: Belgeni yükle →');
  const [box, menu] = await Promise.all([strip(missing).boundingBox(), missing.page.locator('#bottom-tabbar').boundingBox()]);
  expect(box.y + box.height).toBeLessThanOrEqual(menu.y + 1);
  await missing.close();

  const waiting = await open(browser, 'mahallem.html', { profiles: applicant(), verification_documents: [paper(), paper({ status: 'rejected' })] });
  expect(waiting.asked('verification_documents')).toHaveLength(1);
  await expect(strip(waiting)).toHaveCount(0);
  await waiting.close();

  const other = await open(browser, 'mahallem.html', { profiles: member() }, again);
  await other.page.reload();
  await other.page.waitForTimeout(800);
  await expect(strip(other)).toHaveCount(0);
  expect(questions(other)).toBe(1);
  expect(other.asked('verification_documents')).toEqual([]);
  expect(other.log.problems).toEqual([]);
  await other.close();
});

// ── Scripts of several pages ──
test('sözleşme penceresi: Escape yalnız onu kapatıyor, odak geri dönüyor; başvurudan sonra belge yeniden soruluyor', async ({ browser }) => {
  const signUpPage = await open(browser, 'login.html?tab=register', {}, visitor);
  await expect(signUpPage.page.getByRole('radiogroup', { name: 'Şu sıfatla kaydoluyorum' })).toBeVisible();
  const full = signUpPage.page.getByRole('button', { name: 'Mahalle Kültür Sözleşmesinin tamamını oku' });
  await full.click();
  await expect(signUpPage.page.getByRole('dialog', { name: 'Kültür Sözleşmesi' })).toBeVisible();
  await signUpPage.page.keyboard.press('Escape');
  await expect(signUpPage.page.getByRole('dialog')).toHaveCount(0);
  if (!safari(browser)) await expect(full).toBeFocused();
  await signUpPage.close();

  const { page, close } = await open(browser, 'business.html', { profiles: member() });
  await page.evaluate(() => openAddBiz());
  await page.getByLabel('Evet, bu işletme benim').check(); // only the owner sees it
  await page.getByRole('button', { name: 'İş Ahlakı Sözleşmesinin tamamını oku' }).click();
  await expect(page.locator('#bbc-ov-b')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#bbc-ov-b')).toBeHidden();
  await expect(page.locator('#abz-overlay')).toBeVisible(); // the form below stays open
  const notes = await page.evaluate(async () => {
    sessionStorage.setItem('bb_verification', '{}');
    const seen = [];
    for (const error of [{ message: 'x' }, null]) {
      await BBCharta.start({ rpc: async () => ({ error }) }, 'business');
      seen.push(sessionStorage.getItem('bb_verification'));
    }
    return seen;
  });
  expect(notes).toEqual(['{}', null]);
  await close();
});

test('e-posta bağlantısı: pencere adresi kopyalıyor ya da postayı konusuyla açıyor, öteki bağlantılara karışmıyor', async ({ browser }) => {
  const { page, log, close } = await open(browser, 'classifieds.html');
  await page.evaluate(() => {
    window.__copied = [];
    navigator.clipboard.writeText = async (text) => { if (window.__refuse) throw new Error('x'); window.__copied.push(text); };
    document.body.insertAdjacentHTML('beforeend', '<a id="t-mail" href="mailto:ayse@example.com?subject=Oda">Yaz</a><a id="t-web" href="https://example.com/@ayse@example.com">Site</a>');
  });
  const dialog = page.getByRole('dialog', { name: 'E-posta İletişim Seçeneği' });
  await page.locator('#t-mail').click();
  await expect(dialog).toContainText('ayse@example.com');
  await dialog.getByRole('button', { name: 'Kopyala' }).click();
  await expect(page.getByText('E-posta kopyalandı!')).toBeVisible();
  await expect(dialog).toHaveCount(0);

  await page.evaluate(() => { window.__refuse = true; });
  await page.locator('#t-mail').click();
  await dialog.getByRole('button', { name: 'Kopyala' }).click();
  await expect(dialog).toContainText('Kopyalanamadı. Adresi seçip kendin kopyala.');
  await expect(dialog).toContainText('ayse@example.com');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  if (!safari(browser)) await expect(page.locator('#t-mail')).toBeFocused();
  expect(await page.evaluate(() => window.__copied)).toEqual(['ayse@example.com']);

  await page.getByText('Geri bildirim').click(); // its text names the page; the window must not lose it
  await expect(dialog).toContainText('support@bizdenbize.com');
  await expect(page.locator('#bb-feedback-btn')).toHaveAttribute('href', /subject=.+&body=.+classifieds/);
  await page.keyboard.press('Escape');
  await page.locator('#t-web').click();
  await expect.poll(() => log.left).toEqual(['https://example.com/@ayse@example.com']);
  await expect(dialog).toHaveCount(0);
  await close();
});

test('kapı: girişsiz üye girişten sonra aynı sayfaya dönüyor; eski oturum yenileniyor, geçmeyen oturum girişe götürüyor', async ({ browser }) => {
  const guest = await open(browser, 'nachweis.html?x=1', {}, { ...visitor, files: { 'nachweis\\.html': (route) => route.continue() } });
  await expect.poll(guest.landedOn).toBe('login.html');
  expect(guest.all).toEqual([]); // the gate and the login page ask nothing before somebody logs in
  await login(guest.page);
  await expect.poll(guest.landedOn).toBe('nachweis.html?x=1');
  await guest.close();

  const answers = { profiles: member(), verification_documents: [], charta_acceptances: [] };
  const old = await open(browser, 'nachweis.html', answers, { expired: true });
  await expect(old.page.getByText('Hesabın için belge gerekmiyor.')).toBeVisible();
  expect(old.sent('auth/token')).toHaveLength(1);
  expect(old.log.refused).toEqual([]);
  await old.close();

  const gone = await open(browser, 'nachweis.html', { ...answers, 'auth/token': wrong('refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found') }, { expired: true });
  await expect.poll(async () => gone.log.left[0] || `/${gone.landedOn()}`).toBe('/login.html?redirect=nachweis.html');
  await gone.close();
});

// ── What tests/gorunum.spec.mjs does not see, because it is hidden when the page opens ──
const AXE = fs.readFileSync(new URL('./node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
async function faults(page, part = 'body') {
  if (!await page.evaluate(() => !!window.axe)) await page.evaluate(AXE);
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect.getComputedTiming().endTime < 5000).map((a) => a.finished.catch(() => {})))); // a fade-in lowers the contrast
  return page.evaluate(async (selector) => {
    const { violations } = await axe.run(document.querySelector(selector), { resultTypes: ['violations'], runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] });
    const wide = document.documentElement.scrollWidth - innerWidth;
    return [...(wide > 0 ? [`${wide} px too wide`] : []), ...violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html.replace(/\s+/g, ' ').slice(0, 110)} ${n.any[0]?.data?.contrastRatio || ''}`))];
  }, part);
}

test('gizli bölümler: giriş, kurulum ve belge sayfasının her hâli okunuyor, alanların adı var', async ({ browser }) => {
  test.slow();
  const phone = { width: 375 };
  const found = {};
  const signIn = await open(browser, 'login.html', {}, { ...visitor, ...phone });
  for (const part of ['login-form', 'register-form', 'forgot-form', 'reset-form', 'success-state']) {
    await signIn.page.evaluate((id) => {
      showPart(id);
      document.querySelectorAll(`#${id} [hidden]`).forEach((e) => { e.hidden = false; if (!e.textContent.trim()) e.textContent = 'Metin'; });
      document.querySelectorAll(`#${id} [id]:is(h1,h2,p,div,span,button):empty`).forEach((e) => { e.textContent = 'Metin'; });
    }, part);
    found[part] = await faults(signIn.page);
  }
  await signIn.close();

  const setup = await open(browser, 'onboarding.html', { profiles: beginner() }, phone);
  for (const step of [0, 1, 2, 3]) {
    await setup.page.evaluate((i) => {
      showPanel(i);
      document.querySelectorAll('.panel.active .field-error').forEach((e) => { e.hidden = false; e.textContent = 'Metin'; });
      if (i === 1) { document.querySelectorAll('.int-tag').forEach((b) => press(b, true)); setLocation('Köln', 'Deutschland', 'gps'); }
    }, step);
    found[`step ${step}`] = await faults(setup.page);
  }
  await setup.page.setViewportSize({ width: 1280, height: 900 }); // the column at the side with the steps
  await setup.page.evaluate(() => { goTo(0); next(); });
  found.steps = await faults(setup.page, '.sidebar');
  await setup.close();

  for (const status of ['submitted', 'accepted', 'rejected']) {
    const answers = { profiles: applicant({ verification_deadline: days(1), ...(status === 'accepted' && { verification_status: 'verified' }) }), verification_documents: [paper({ status, review_note: 'Okunmuyor' })], charta_acceptances: agreed('signup') };
    const v = await open(browser, 'nachweis.html', answers, phone);
    for (const kind of status === 'accepted' ? [] : ['err', 'ok']) {
      await v.page.evaluate((k) => { const m = document.getElementById('doc-msg'); m.className = `msg ${k}`; m.textContent = 'Metin'; }, kind);
      found[`${status} ${kind}`] = await faults(v.page);
    }
    found[status] = await faults(v.page);
    await v.close();
  }

  const mail = await open(browser, 'classifieds.html', {}, phone);
  await mail.page.evaluate(() => showEmailModal('ayse@example.com'));
  found.mail = await faults(mail.page, '#ec-modal');
  await mail.close();
  expect(Object.fromEntries(Object.entries(found).filter(([, list]) => list.length))).toEqual({});
});
