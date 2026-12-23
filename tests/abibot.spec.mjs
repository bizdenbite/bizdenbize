// Tests for AbiBOT (chat, questions to experts, tax calculator) and for the tax start page.
import { test, expect } from '@playwright/test';
import { visit } from './lib/visit.mjs';
import { ME, OTHER } from './lib/fake-supabase.mjs';

const uid = (n) => `4444444${n}-4444-4444-8444-44444444444${n}`;
const code = (field) => `<img src=x onerror="__x('${field}')">`; // stays text, or window.__ran knows it
const fail = (status, data = {}) => ({ status, data }); // an answer that is an error
const refuse = (message) => fail(400, { code: 'P0001', message }); // a sentence of the database for people
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const chat = (data) => ({ answer: 'Örnek yanıt', taxData: null, taxEstimate: null, used: 1, limit: 2, isPremium: false, ...data }); // what the server function sends

// Opens a page. `answers` replaces the invented answers of single tables or functions: a value, fail(…), refuse(…) or (body, address) => value
// `asked`: the addresses of everything that was read. `sent`: everything that was written: { name, body }
async function open(browser, path = 'abibot.html', answers = {}, options = {}) {
  const asked = [], sent = [];
  const given = { 'abibot-chat': chat(), expert_reviews: [], ...answers };
  const wrapped = {
    newContext: async (o) => {
      const context = await browser.newContext(o), newPage = context.newPage.bind(context);
      context.newPage = async () => {
        const page = await newPage();
        await page.route(/\/(rest|functions)\/v1\//, async (route) => {
          const req = route.request(), method = req.method();
          if (method === 'OPTIONS') return route.fallback();
          const address = decodeURIComponent(req.url().split(/\/(?:rest|functions)\/v1\//)[1]), name = address.split('?')[0], body = req.postDataJSON();
          if (method === 'GET') asked.push(address); else sent.push({ name, body });
          let own = given[name];
          if (typeof own === 'function') own = await own(body, address);
          if (own === undefined) return route.fallback();
          const error = own && own.status > 299 && own.data;
          return route.fulfill({ status: error ? own.status : 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify(error || own) });
        });
        return page;
      };
      return context;
    },
  };
  const v = await visit(wrapped, { path, ...options });
  return { ...v, asked, sent, of: (name) => sent.filter((s) => s.name === name).map((s) => s.body) };
}
// Sends a question and waits until the page has answered it
async function ask(page, text) {
  const before = await page.locator('.msg').count();
  if (text) await page.fill('#chat-input', text);
  await page.click('#send-btn');
  await expect(page.locator('.msg')).toHaveCount(before + 2);
  await expect(page.locator('#typing-indicator')).toHaveCount(0);
  return page.locator('.msg').last();
}
const attach = (page, name = 'mektup.png', mimeType = 'image/png', buffer = PNG) => page.setInputFiles('#photo-input', { name, mimeType, buffer });
const ran = (page) => page.evaluate(() => window.__ran);
const est = (more) => ({ status: 'ok', tax_year: 2025, refund: 934, low: 610, high: 1240, warnings: [], steps: [{ key: 'gross', tr: 'Brüt ücret', amount: 42000 }], ...more });

test('soru, dosya adı, yanıt, çeviri, ikinci görüş ve PDF: yazılan ne ise metin olarak görünüyor', async ({ browser }) => {
  const { page, close } = await open(browser, 'abibot.html?cat=tax', {
    'abibot-chat': (body) => chat({ answer: `Bak: ${code(body.mode)} **kalın**`, taxEstimate: est({ steps: [{ key: 'gross', tr: code('step'), amount: 1 }], tax_year: code('year') }) }),
    'abibot-verify': { verdict: 'partial', reason: code('reason') },
  });
  await attach(page, `${code('file').replace(/[<>"]/g, '')}<b>.pdf`, 'application/pdf');
  const answer = await ask(page, code('question'));
  await expect(page.locator('.msg.user .bubble')).toContainText(code('question'));
  await expect(answer.locator('.bubble')).toContainText(`Bak: ${code('chat')} kalın`);
  await expect(answer.locator('.bubble strong')).toHaveText('kalın');
  await expect(answer.locator('.tax-card')).toContainText(code('year'));
  await answer.getByRole('button', { name: /Çevir/ }).click();
  await answer.getByRole('button', { name: /Almanca/ }).click();
  await expect(answer.locator('.translation-text')).toContainText(code('translate'));
  await answer.getByRole('button', { name: /2. Kontrol/ }).click();
  await expect(answer.locator('.verify-box')).toContainText(code('reason'));
  expect(await page.locator('.msg img, .msg b').count()).toBe(0);
  // the print window
  await page.evaluate(() => { window.open = () => { const f = document.createElement('iframe'); f.id = 'print'; document.body.append(f); f.contentWindow.print = () => {}; return f.contentWindow; }; });
  await answer.getByRole('button', { name: /PDF indir/ }).first().click();
  const print = page.frameLocator('#print');
  await expect(print.locator('body')).toContainText(`Bak: ${code('chat')} kalın`);
  expect(await print.locator('img').count()).toBe(0);
  expect(await ran(page)).toEqual([]);
  await close();
});

test('yanıtta başlık, liste, kalın yazı ve bağlantılar düzgün; yalnız güvenli adresler bağlantı oluyor', async ({ browser }) => {
  const { page, close } = await open(browser, 'abibot.html', { 'abibot-chat': chat({ answer: '## Ne yapmalı?\nÖnce *sakin* ol.\nSonra yaz.\n\n- **Mektup**\n- Kayıt\n\n1. Bir\n2. İki\n\nBak: https://www.elster.de/eportal/start. Ya da [form](https://example.com/a_b*c) ve [bu](javascript:alert(1)), 3 * 4 * 5\n\n```\nSayın yetkili,\n```' }) });
  const bubble = (await ask(page, 'Ne yapmalıyım?')).locator('.bubble');
  await expect(bubble.locator('h4')).toHaveText('Ne yapmalı?');
  await expect(bubble.locator('ul li')).toHaveText(['Mektup', 'Kayıt']);
  await expect(bubble.locator('ol li')).toHaveText(['Bir', 'İki']);
  await expect(bubble.locator('em')).toHaveText(['sakin']);
  expect(await bubble.locator('a').evaluateAll((all) => all.map((a) => [a.textContent, a.getAttribute('href')]))).toEqual([
    ['https://www.elster.de/eportal/start', 'https://www.elster.de/eportal/start'], ['form', 'https://example.com/a_b*c']]);
  await expect(bubble).toContainText('3 * 4 * 5');
  await expect(bubble.locator('p').last()).toHaveText('Sayın yetkili,');
  await expect(bubble).not.toContainText('`');
  await close();
});

test('uzmana gönder: düğmenin altındaki yanıtın sorusu ve konusu gidiyor, uzmanların yalnız görünen bilgileri isteniyor', async ({ browser }) => {
  const { page, asked, of, close } = await open(browser, 'abibot.html', {
    'abibot-chat': (body) => chat({ answer: `Yanıt ${body.messages.length}` }),
    experts_public: [
      { id: uid(1), profile_id: OTHER, first_name: code('name'), last_name: 'Işık', title: code('title'), avatar_url: null, categories: ['legal'], rating: 4.5 },
      { id: uid(2), profile_id: OTHER, first_name: 'Vergi', last_name: 'Uzmanı', title: '', avatar_url: null, categories: ['tax'], rating: null },
      { id: uid(3), profile_id: ME, first_name: 'Ben', last_name: 'Kendim', title: '', avatar_url: null, categories: ['legal'], rating: null }],
  });
  const first = await ask(page, 'Depozitomu geri alamıyorum, ne yapabilirim?');
  await page.locator('#cat-list [data-cat="visa"]').click();
  await ask(page, 'Oturum iznim bitiyor, nereye gitmeliyim?');
  await page.locator('.msg', { hasText: 'Yanıt 1' }).getByRole('button', { name: /Uzmana gönder/ }).click();
  await expect(page.locator('#esc-question')).toHaveValue('Depozitomu geri alamıyorum, ne yapabilirim?');
  const experts = page.locator('#esc-expert-list .expert-option');
  await expect(experts).toHaveCount(1); // neither the tax expert nor the member
  await expect(experts).toContainText(`${code('name')} Işık`);
  await expect(experts).toContainText(code('title'));
  expect(asked.filter((a) => /^experts/.test(a)).join()).not.toMatch(/^experts\?|\*|phone|address|whatsapp|stripe/m);
  await page.click('#esc-main-btn');
  await expect(page.locator('.msg').last()).toContainText('Sorun uzmana iletildi');
  expect(of('rpc/bb_ask_expert')).toEqual([{ p_category: 'legal', p_question: 'Depozitomu geri alamıyorum, ne yapabilirim?', p_expert: null, p_abibot_answer: 'Yanıt 1', p_language: 'tr' }]);
  expect(of('notify-user')).toEqual([]); // the experts of the topic get their notice from the database
  // a chosen expert also gets an e-mail
  await first.page().locator('.msg', { hasText: 'Yanıt 1' }).getByRole('button', { name: /Uzmana gönder/ }).click();
  await experts.click();
  await page.click('#esc-main-btn');
  await expect.poll(() => of('notify-user')).toEqual([{ type: 'direct_question', review_id: uid(1) }]);
  expect(of('rpc/bb_ask_expert')[1].p_expert).toBe(uid(1));
  expect(await ran(page)).toEqual([]);
  await close();
});

test('yalnız fotoğrafla sorulan soru: uzmana boş soru gitmiyor, fotoğrafın gitmeyeceği yazıyor', async ({ browser }) => {
  const { page, of, close } = await open(browser, 'abibot.html', { experts_public: [] });
  await attach(page);
  await expect(page.locator('#photo-preview-name')).toHaveText('mektup.png');
  const answer = await ask(page);
  await answer.getByRole('button', { name: /Uzmana gönder/ }).click();
  await expect(page.locator('#esc-file-note')).toBeVisible();
  await expect(page.locator('#esc-expert-list')).toContainText('henüz yok'); // the team still can be asked
  await expect(page.locator('#esc-question')).toHaveValue('');
  await page.click('#esc-main-btn');
  await expect(page.locator('#esc-error')).toContainText('en az 20 harf');
  expect(of('rpc/bb_ask_expert')).toEqual([]);
  await page.fill('#esc-question', 'Ausländerbehörde ek belge istiyor, hangisini vermeliyim?');
  await page.click('#esc-main-btn');
  await expect.poll(() => of('rpc/bb_ask_expert').map((b) => b.p_question)).toEqual(['Ausländerbehörde ek belge istiyor, hangisini vermeliyim?']);
  await close();
});

test('uzman listesi yüklenemezse soru ekibe gidiyor; kabul edilmezse sebebi yazıyor ve soru duruyor', async ({ browser }) => {
  const { page, of, close } = await open(browser, 'abibot.html', { experts_public: fail(500), 'rpc/bb_ask_expert': refuse('Şu an cevap bekleyen 3 sorun var. Önce onların cevabını bekle.') });
  await (await ask(page, 'İş sözleşmemdeki bu madde geçerli mi?')).getByRole('button', { name: /Uzmana gönder/ }).click();
  await expect(page.locator('#esc-expert-list')).toContainText('Uzman listesi yüklenemedi');
  await page.click('#esc-main-btn');
  await expect(page.locator('#esc-error')).toHaveText('Şu an cevap bekleyen 3 sorun var. Önce onların cevabını bekle.');
  await expect(page.locator('#esc-question')).toHaveValue('İş sözleşmemdeki bu madde geçerli mi?');
  await expect(page.locator('#esc-main-btn')).toBeEnabled();
  expect(of('notify-user')).toEqual([]);
  await close();
});

const mine = (n, more) => ({ id: uid(n), category: 'housing', question: `Örnek soru ${n}`, expert_response: null, status: 'pending', rating: null, rating_comment: null, created_at: `2026-12-0${n}T10:00:00Z`, ...more });

test('uzman sorularım: bağlantıdaki soru açılıyor, bekleyen ve cevaplanan ayrı, puan kaydedilince yazıyor', async ({ browser }) => {
  let refused = true;
  const { page, asked, of, close } = await open(browser, `abibot.html?review=${uid(1)}`, {
    expert_reviews: [mine(1, { status: 'answered', question: code('question'), expert_response: `${code('response')}\n\n- **Önce** yaz` }), mine(2), mine(3, { status: 'answered', expert_response: 'Tamam', rating: 4, rating_comment: code('comment') })],
    'rpc/bb_rate_answer': () => (refused ? refuse('Bu cevabı zaten değerlendirdin.') : null),
  });
  expect(asked.filter((a) => /^expert_reviews/.test(a)).join()).toContain(`user_id=eq.${ME}`);
  const items = page.locator('.q-item');
  await expect(items).toHaveCount(3); // the window is open
  await expect(items.first()).toHaveClass(/wanted/);
  await expect(items.first()).toContainText(code('question'));
  await expect(items.first().locator('.q-answer')).toContainText(code('response'));
  await expect(items.first().locator('.q-answer strong')).toHaveText('Önce');
  await expect(items.locator('.q-state')).toHaveText(['Cevaplandı', 'Cevap bekliyor', 'Cevaplandı']);
  await expect(items.nth(2)).toContainText(code('comment'));
  expect(await ran(page)).toEqual([]);
  const send = items.first().getByRole('button', { name: /Değerlendir/ });
  await expect(send).toBeDisabled();
  await items.first().getByRole('button', { name: '5 yıldız' }).click();
  await items.first().locator('textarea').fill('Çok yardımcı oldu');
  await send.click();
  await expect(items.first().locator('.tc-error')).toHaveText('Bu cevabı zaten değerlendirdin.');
  await expect(items.first()).not.toContainText('Değerlendirdin');
  refused = false;
  await send.click();
  await expect(items.first()).toContainText('✅ Değerlendirdin');
  expect(of('rpc/bb_rate_answer').at(-1)).toEqual({ p_review: uid(1), p_rating: 5, p_comment: 'Çok yardımcı oldu' });
  await expect.poll(() => of('notify-user')).toEqual([{ type: 'question_rated', review_id: uid(1) }]);
  await page.keyboard.press('Escape');
  await expect(page.locator('#own-btn')).toContainText('(3)');
  await expect(page.locator('#own-hint')).toBeVisible(); // easy to find also in the empty chat
  await close();
});

test('uzman sorularım yüklenemezse bunu söylüyor ve tekrar deniyor', async ({ browser }) => {
  let broken = true;
  const { page, close } = await open(browser, 'abibot.html', { expert_reviews: () => (broken ? fail(500) : []) });
  await page.click('#own-btn');
  const list = page.locator('#expert-answers-list');
  await expect(list).toContainText('Yüklenemedi');
  await expect(list).not.toContainText('Henüz bir uzmana');
  broken = false;
  await list.getByRole('button', { name: 'Tekrar dene' }).click();
  await expect(list).toContainText('Henüz bir uzmana soru göndermedin');
  await close();
});

test('yanıt gelmezse sebebi yazıyor, yazı kaybolmuyor, sonraki soru eski dosyayı yeniden göndermiyor', async ({ browser }) => {
  let next = fail(422, { error: 'attachment_unreadable' });
  const { page, of, close } = await open(browser, 'abibot.html', { 'abibot-chat': () => next });
  const last = page.locator('.msg').last(), input = page.locator('#chat-input');
  await attach(page);
  await ask(page, 'Bu mektup ne diyor?');
  await expect(last).toContainText('Bu dosya okunamadı. Günlük hakkın gitmedi.');
  await expect(input).toHaveValue('Bu mektup ne diyor?');
  await expect(page.locator('#photo-preview-bar')).toBeHidden();
  for (const [answer, words] of [
    [fail(502, { error: 'ai_unavailable' }), 'Günlük hakkın gitmedi, biraz sonra tekrar dene.'],
    [fail(429, { error: 'daily_limit', limit: 2 }), 'Bugünkü 2 soru hakkını kullandın.'],
    [fail(403, { error: 'not_approved' }), 'Hesabın henüz aktif değil.'],
    [{ offTopic: true }, 'konularının dışında. Günlük hakkın gitmedi.'],
  ]) {
    next = answer;
    await ask(page);
    await expect(last).toContainText(words);
    await expect(input).toHaveValue('Bu mektup ne diyor?');
  }
  next = chat();
  await ask(page);
  await expect(last).toContainText('Örnek yanıt');
  await expect(input).toHaveValue('');
  expect(of('abibot-chat').at(-1).messages).toEqual([{ role: 'user', content: 'Bu mektup ne diyor?' }]);
  await close();
});

test('her fotoğraf JPEG olarak gidiyor; açılamayan dosyada ne yapılacağı yazıyor', async ({ browser }) => {
  const { page, of, close } = await open(browser);
  await attach(page, 'foto.heic', 'image/heic', Buffer.from('bu bir resim değil'));
  await expect(page.locator('#file-error')).not.toBeEmpty();
  await expect(page.locator('#photo-preview-bar')).toBeHidden();
  await attach(page, 'not.txt', 'text/plain', Buffer.from('yazı'));
  await expect(page.locator('#file-error')).toHaveText('Lütfen bir fotoğraf veya PDF seç.');
  await attach(page);
  await expect(page.locator('#photo-preview-bar')).toBeVisible();
  await expect(page.locator('#file-error')).toBeEmpty();
  await ask(page);
  const [file, text] = of('abibot-chat')[0].messages[0].content;
  expect([file.type, file.source.media_type, Buffer.from(file.source.data, 'base64').subarray(0, 2).toString('hex')]).toEqual(['image', 'image/jpeg', 'ffd8']);
  expect(text.text).toBe('Bu belgeyi açıklar mısın?');
  await close();
});

test('yeni sohbet: eski mesajlar bir daha gitmiyor, geç gelen yanıt görünmüyor', async ({ browser }) => {
  let arrive;
  const { page, log, of, close } = await open(browser, 'abibot.html', { 'abibot-chat': (body) => (/geç/.test(JSON.stringify(body)) ? new Promise((go) => { arrive = go; }) : chat()) });
  await ask(page, 'İlk soru');
  await page.fill('#chat-input', 'geç cevap');
  await page.click('#send-btn');
  await expect.poll(() => Boolean(arrive)).toBe(true);
  await page.click('#new-chat-btn');
  expect(log.dialogs).toHaveLength(1);
  await expect(page.locator('.msg')).toHaveCount(0);
  await expect(page.locator('#welcome-state')).toBeVisible();
  arrive(chat({ answer: 'Eski sohbetin yanıtı' }));
  const answer = await ask(page, 'Yeni soru');
  await expect(answer).toContainText('Örnek yanıt');
  await expect(page.locator('#messages')).not.toContainText('Eski sohbetin');
  expect(of('abibot-chat').at(-1).messages).toEqual([{ role: 'user', content: 'Yeni soru' }]);
  await close();
});

test('sohbet çok uzadıysa "Yeni sohbet" düğmesi yanında duruyor ve yazılan soru kalıyor', async ({ browser }) => {
  const { page, close } = await open(browser, 'abibot.html', { 'abibot-chat': fail(413, { error: 'too_many_messages', max: 30 }) });
  const note = await ask(page, 'Bir soru daha');
  await expect(note).toContainText('Bu sohbet çok uzadı.');
  await note.getByRole('button', { name: /Yeni sohbet/ }).click();
  await expect(page.locator('.msg')).toHaveCount(0);
  await expect(page.locator('#chat-input')).toHaveValue('Bir soru daha');
  await close();
});

test('yarım kalan yanıt: bunu söylüyor, veri bloğu görünmüyor', async ({ browser }) => {
  const { page, close } = await open(browser, 'abibot.html?cat=tax', { 'abibot-chat': chat({ answer: 'Brüt ücretini not ettim.\n\n```json\n{"extracted_data": {"gross_income_brutto": 42' }) });
  const answer = await ask(page, 'Brüt ücretim 42.000 euro');
  await expect(answer.locator('.bubble')).toHaveText('Brüt ücretini not ettim.');
  await expect(answer.locator('.msg-hint')).toContainText('Yanıt yarım kaldı');
  await close();
});

test('her konunun kendi örnek soruları var; telefonda da seçilebiliyor', async ({ browser }) => {
  const { page, of, close } = await open(browser, 'abibot.html', {}, { width: 375 });
  const starters = page.locator('.welcome-state .starter'), seen = new Set();
  for (const value of await page.locator('#cat-select option').evaluateAll((all) => all.map((o) => o.value))) {
    await page.selectOption('#cat-select', value);
    expect(await starters.count()).toBeGreaterThan(3);
    seen.add(await starters.first().textContent());
    if (value === 'insurance') await expect(starters.first()).toContainText('ehliyet');
  }
  expect(seen.size).toBe(9);
  await starters.first().click();
  await expect.poll(() => of('abibot-chat').length).toBe(1);
  await close();
});

test('telefonda yasal sayfalar, kendi sorular ve yeni sohbet ulaşılabilir', async ({ browser }) => {
  const { page, close } = await open(browser, 'abibot.html', {}, { width: 375 });
  await page.getByRole('button', { name: 'Bilgi' }).click();
  await expect(page.locator('#info-modal').getByRole('link', { name: 'Impressum' })).toBeVisible();
  await expect(page.locator('#info-modal').getByRole('link', { name: 'Gizlilik' })).toHaveAttribute('href', 'legal.html#privacy');
  await page.getByRole('button', { name: /Anladım/ }).click();
  await expect(page.getByRole('button', { name: 'Uzman sorularım' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Yeni sohbet' })).toBeVisible();
  await close();
});

test('sayfa yalnız sunucunun söylediği sayıyı yazıyor, olmayan bir şeye söz vermiyor', async ({ browser }) => {
  const { page, sent, close } = await open(browser, 'abibot.html?sso=ornek', { 'abibot-chat': chat({ used: 2, limit: 7 }) });
  expect(sent.filter((s) => /sso/.test(s.name))).toEqual([]);
  await ask(page, 'Bir soru');
  await expect(page.locator('#quota')).toHaveText('Bugün 2 / 7 soru hakkını kullandın.');
  await page.click('#info-btn');
  const words = await page.locator('body').innerText();
  expect(words).toContain('Anthropic');
  expect(words).not.toMatch(/Premium|sınırsız|kredi|kayıt altına|24.?48 saat|paylaşılmaz|Cevap dili|Günde \d/i);
  await close();
});

test('2. Kontrol: Google\'a gideceği önceden yazıyor, basmadan hiçbir şey gitmiyor', async ({ browser }) => {
  const { page, of, close } = await open(browser, 'abibot.html', { 'abibot-verify': { verdict: 'reliable', reason: 'Doğru görünüyor.' } });
  const answer = await ask(page, 'Kira artışı ne kadar olabilir?');
  await expect(answer.locator('.verify-note')).toContainText('Google');
  expect(of('abibot-verify')).toEqual([]);
  await answer.getByRole('button', { name: /2. Kontrol/ }).click();
  await expect(answer.locator('.verify-box')).toContainText('Güvenilir görünüyor');
  expect(of('abibot-verify')).toEqual([{ question: 'Kira artışı ne kadar olabilir?', answer: 'Örnek yanıt' }]);
  await close();
});

test('2. Kontrol olmazsa: günlük sınır dolduysa "yarın", başka hatada "biraz sonra" yazıyor', async ({ browser }) => {
  let error = { status: 429, data: { error: 'request_limit', limit: 15 } };
  const { page, close } = await open(browser, 'abibot.html', { 'abibot-verify': () => error });
  const answer = await ask(page, 'Bir soru'), button = answer.getByRole('button', { name: /2. Kontrol/ }), box = answer.locator('.verify-box');
  await button.click();
  await expect(box).toHaveText('Bugün en fazla 15 istek gönderebilirsin ve bu sayıya ulaştın. Yarın yeniden sorabilirsin.');
  error = { status: 502, data: { error: 'check_failed' } };
  await button.click();
  await expect(box).toHaveText('Kontrol şu an yapılamadı. Biraz sonra tekrar dene.');
  await close();
});

test('tarayıcı yazdırma penceresini engellerse ne yapılacağı yazıyor', async ({ browser }) => {
  const { page, close } = await open(browser);
  const answer = await ask(page, 'Bir soru');
  await answer.getByRole('button', { name: /PDF indir/ }).click();
  await expect(answer.locator('.msg-hint')).toContainText('pencerelere izin ver');
  await close();
});

// ── Tax calculator ──
const CALC = 'abibot.html?cat=tax&calc=1';
const FACTS = [{ tax_year: 2026 }, { tax_year: 2025 }];
const row = (tax_year, data) => ({ tax_year, data });
const calculator = (browser, rows, answers = {}, options) => open(browser, CALC, { tax_returns: rows, tax_facts: FACTS, 'abibot-chat': chat({ taxEstimate: est() }), ...answers }, options);
const press = (page) => page.click('#tc-submit');

test('vergi hesabı: yıl değişince o yılın bilgileri geliyor, yalnız değişen alanlar kaydediliyor', async ({ browser }) => {
  const { page, asked, of, close } = await calculator(browser, [
    row(2026, { marital_status: 'single', gross_income_brutto: 42000, wage_tax_paid_lohnsteuer: 5600.5, moving_costs: 300 }),
    row(2025, { marital_status: 'married', spouse_lives_in_germany: true, joint_assessment: false, gross_income_brutto: 39000, wage_tax_paid_lohnsteuer: 5000, arrival_date: '2025-02-01' })]);
  await expect(page.locator('#tc-gross')).toHaveValue('42000');
  await expect(page.locator('#tc-lst')).toHaveValue('5600,5');
  expect(await page.locator('#tc-year option').allTextContents()).toEqual(['2026', '2025']); // only years the server can calculate
  expect(asked.find((a) => a.startsWith('tax_facts?'))).toContain('active=eq.true&verified_at=not.is.null'); // an administrator could also read the others
  await page.selectOption('#tc-year', '2025');
  await expect(page.locator('#tc-gross')).toHaveValue('39000');
  await expect(page.locator('#tc-ms')).toHaveValue('married_sep');
  await expect(page.locator('#tc-sgross')).toBeHidden();
  await page.fill('#tc-km', '18,5');
  await press(page);
  await expect(page.locator('.tax-card-main')).toContainText('934');
  const [saved] = of('rpc/bb_tax_save');
  expect(saved).toEqual({ p_year: 2025, p_set: { commute_distance_km: 18.5 }, p_remove: [] });
  const { taxData } = of('abibot-chat')[0];
  expect(taxData).toMatchObject({ tax_year: 2025, gross_income_brutto: 39000, arrival_date: '2025-02-01', church_member: false });
  expect(taxData).not.toHaveProperty('moving_costs');
  await close();
});

test('vergi hesabı: boş bırakılan eş bilgisi 0 sayılmıyor, soruluyor; çalışmıyorsa tek bir 0 yetiyor', async ({ browser }) => {
  const { page, of, close } = await calculator(browser, fail(500)); // the saved values do not load: nothing stored may be replaced by a 0 nobody typed
  await page.selectOption('#tc-ms', 'married_de');
  await page.fill('#tc-gross', '50.000');
  await page.fill('#tc-lst', '6.000');
  await press(page);
  await expect(page.locator('#tc-error')).toHaveText('Eşinin brüt ücretini yaz. Çalışmıyorsa 0 yaz.');
  await expect(page.locator('#tc-sgross')).toBeFocused();
  await page.fill('#tc-sgross', '30.000');
  await press(page);
  await expect(page.locator('#tc-error')).toHaveText('Eşinden kesilen gelir vergisini yaz. Kesinti yoksa 0 yaz.');
  expect(of('abibot-chat')).toEqual([]);
  expect(of('rpc/bb_tax_save')).toEqual([]);
  await page.fill('#tc-sgross', '0');
  await press(page);
  await expect(page.locator('.tax-card')).toBeVisible();
  expect(of('abibot-chat')[0].taxData).toMatchObject({ spouse_gross_income_brutto: 0, spouse_wage_tax_paid: 0 });
  await close();
});

test('vergi hesabı: kaydedilemezse veya hesaplanamazsa bunu söylüyor', async ({ browser }) => {
  let broken = true;
  const { page, close } = await calculator(browser, fail(500), {
    'abibot-chat': () => (broken ? fail(500, { error: 'server' }) : chat({ taxEstimate: est() })), 'rpc/bb_tax_save': refuse('Vergi bilgilerin şu an kaydedilemiyor.') });
  await expect(page.locator('#tc-error')).toContainText('Kayıtlı bilgilerin yüklenemedi');
  await page.selectOption('#tc-ms', 'single');
  await page.fill('#tc-gross', '42.000');
  await page.fill('#tc-lst', 'çok');
  await press(page);
  await expect(page.locator('#tc-error')).toContainText('geçerli bir sayı gir');
  await page.fill('#tc-lst', '5.600');
  await press(page);
  await expect(page.locator('#tc-error')).toContainText('Hesaplama şu anda yapılamadı');
  broken = false;
  await press(page);
  await expect(page.locator('.tax-card')).toBeVisible();
  await expect(page.locator('.msg').last()).toContainText('vergi formuna kaydedilemedi. Vergi bilgilerin şu an kaydedilemiyor.');
  await close();
});

test('vergi hesabı: kilise sorusu yalnız izin verince geliyor; izin kalkınca yanıtlar hemen siliniyor', async ({ browser }) => {
  const known = { marital_status: 'single', gross_income_brutto: 42000, wage_tax_paid_lohnsteuer: 5600 };
  const { page, of, close } = await calculator(browser, [row(2025, known)]);
  const box = page.locator('#tc-church-ok');
  await expect(page.locator('#tc-gross')).toHaveValue('42000');
  await expect(box).not.toBeChecked();
  await press(page);
  await expect(page.locator('.tax-card')).toContainText('tahminde kilise vergisi yok');
  expect(of('abibot-chat')[0].taxData.church_member).toBe(false);
  expect(of('rpc/bb_tax_save')).toEqual([]); // nothing new, and nothing about the church
  // with consent
  await page.getByRole('button', { name: /Vergimi hesapla/ }).click();
  await page.getByText('Kilise vergisi ödüyorsan').click();
  await expect(page.locator('#tc-church')).toBeHidden();
  await box.check();
  await page.selectOption('#tc-church', 'true');
  await page.selectOption('#tc-state', 'BY');
  await page.fill('#tc-kist', '410');
  await press(page);
  await expect(page.locator('.tax-card')).toHaveCount(2);
  const { p_set: set } = of('rpc/bb_tax_save')[0];
  expect(set).toEqual({ church_member: true, church_consent_at: expect.stringMatching(/^20\d\d-/), federal_state: 'BY', church_tax_paid: 410 });
  await close();

  const again = await calculator(browser, [row(2025, { ...known, ...set })]);
  await expect(again.page.locator('#tc-kist')).toHaveValue('410');
  await again.page.locator('#tc-church-ok').uncheck();
  await expect.poll(() => again.of('rpc/bb_tax_save')).toEqual([{ p_year: 2025, p_set: {}, p_remove: ['church_consent_at', 'church_member', 'church_tax_paid'] }]);
  await expect(again.page.locator('#tc-church')).toBeHidden();
  await again.close();
});

test('vergi kartı: eş ve ayrı beyan için gerekçe doğru, eksik bilgi Türkçe yazıyor', async ({ browser }) => {
  let next = est({ warnings: ['married_separate'], refund: -120 });
  const { page, close } = await open(browser, 'abibot.html?cat=tax', { 'abibot-chat': () => chat({ taxEstimate: next, taxData: { extracted_data: { marital_status: 'married', gross_income_brutto: 42000 } } }) });
  const card = (await ask(page, 'Ayrı beyan verirsem?')).locator('.tax-card');
  await expect(card).toContainText('Ayrı beyan seçtiğin için');
  await expect(card).not.toContainText('yaşamadığı');
  await expect(card).toContainText('Tahmini ek ödeme: ≈ 120 €');
  next = { status: 'missing_data', tax_year: 2025, missing: ['spouse_lives_in_germany'] };
  await ask(page, 'Evliyim');
  await expect(card).toContainText("Eşin Almanya'da mı yaşıyor?");
  await close();
});

// ── abibot-vergi.html ──
test('vergi başlangıç sayfası: paketler yüklenemezse bunu söylüyor ve tekrar deniyor', async ({ browser }) => {
  let broken = true;
  const { page, close } = await open(browser, 'abibot-vergi.html', { tax_packages: () => (broken ? fail(500) : [{ id: 1, slug: 'temel', track: 'angestellte', title_tr: `Temel ${code('title')}`, advisor_price_cents: 12000, bb_price_cents: 3000 }]) });
  const list = page.locator('#av-pk-emp-list');
  await expect(list).toContainText('Yüklenemedi');
  await expect(list).not.toContainText('yayınlanır'); // an error is not "no packages yet"
  broken = false;
  await list.getByRole('button', { name: 'Tekrar dene' }).click();
  await expect(list.locator('.av-pkc')).toContainText(`Temel ${code('title')}`);
  await expect(list.locator('.cost .t')).toContainText('150 €');
  await expect(list).toContainText('Paketini seç');
  await expect(page.locator('#av-pk-kuk-list')).toHaveText('Paketler ve fiyatları, hizmet başladığında burada yayınlanır.'); // nothing to choose there
  expect(await page.locator('body').innerText()).not.toMatch(/özet/i);
  expect(await ran(page)).toEqual([]);
  await close();
});
