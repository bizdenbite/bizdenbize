// The main forms: filled in and sent, the right thing is stored;
// when the server refuses, the member is told so and is never shown a success message.
import { test, expect } from '@playwright/test';
import { fillForm, lines, verdict, visit } from './lib/visit.mjs';

const ID = '33333331-3333-4333-8333-333333333331';
const press = (pattern) => (page) => page.evaluate((p) => {
  const all = [...document.querySelectorAll('button')].filter((b) => b.offsetParent !== null && !b.disabled && !b.closest('nav'));
  const button = all.filter((b) => new RegExp(p, 'i').test(b.innerText)).pop();
  if (!button) throw new Error(`düğme bulunamadı: ${p}`);
  button.click();
}, pattern);
const call = (code) => (page) => page.evaluate(code);

// name, page, how to open the form, how to send it, what must be stored, visitor or member
const FORMS = [
  ['iletişim formu', 'iletisim.html', null, call('submitContact()'), /POST .*\/contact_messages/, false],
  ['bülten', 'blog.html', null, press('kayd|kayıt|abone'), /POST .*\/newsletter/, false],
  ['giriş', 'login.html', null, press('^\\s*giriş yap'), /POST \/auth\/v1\/token/, false],
  ['kayıt', 'login.html?tab=register', null, (page) => page.click('#register-btn', { timeout: 4000 }), /POST \/auth\/v1\/signup/, false],
  ['görüş yazısı', 'gorus-gonder.html', null, press('gönder'), /POST .*\/blog_submissions/],
  ['paylaşım', 'mahallem.html', null, call('window.submitNewPost()'), /POST .*\/posts /],
  ['özel mesaj', 'messages.html', call(`document.querySelector('.conv-item').click()`), call('sendMsg()'), /POST .*\/messages /],
  ['profil bilgileri', 'profile.html', null, press('değişiklikleri kaydet'), /PATCH .*\/profiles /],
  ['iş ilanı', 'is-guc.html', call('openPostModal()'), call('submitPost()'), /POST .*\/jobs /],
  ['ev takası', 'ev-takasi.html', call('openPostModal()'), call('submitPost()'), /POST .*\/swap_offers /],
  ['emlak ilanı', 'emlak.html', call('openModal()'), call('submitAd()'), /POST .*\/emlak_listings /],
  ['ikinci el ilanı', 'classifieds.html', call('openModal()'), call('submitAd()'), /POST .*\/classified_listings /],
  ['ders veren', 'nachhilfe.html', call('openTutorModal()'), call('submitTutor()'), /POST .*\/tutors /],
  ['ders arayan', 'nachhilfe.html', call('openSeekModal()'), call('submitSeek()'), /POST .*\/seeker_requests /],
  ['etkinlik önerisi', 'events.html', call('openModal()'), call('submitEvent()'), /POST .*\/events /],
  ['işletme ekleme', 'business.html', call('openAddBiz()'), call('submitBiz()'), /POST .*\/businesses /],
  ['işletme yorumu', `business-detail.html?id=${ID}`, call('toggleReviewForm()'), call('submitReview()'), /(POST|PATCH) .*\/business_reviews /],
  ['uzmana soru', `expert-profile.html?id=${ID}`, call('openAskModal()'), call('submitDirectQuestion()'), /POST .*\/rpc\/bb_ask_expert /],
  ['doktor önerisi', 'saglik.html', call('openAddModal()'), call('submitAdd()'), /POST .*\/doctors /],
  ['webinar önerisi', 'webinar.html', call('openHostModal()'), call('submitHost()'), /POST .*\/webinars /],
  ['kaynak önerisi', 'library.html', call('openSuggestModal()'), call('submitSuggestion()'), /POST .*\/suggestions /],
  ['AbiBOT sorusu', 'abibot.html', null, call('sendMessage()'), /POST .*\/abibot-chat /],
];

const SUCCESS = /iletildi|gönderildi|yayınlandı|kaydedildi|alındı|teşekkür|bize ulaştı/i;
const FAILURE = /edilemedi|yapılamadı|gönderilemedi|kaydedilemedi|ters gitti|hata|tekrar dene|izniniz yok|sorun|kabul edilmedi|aktif değil|sınırına ulaş/i;

async function send(browser, [name, path, open, submit, saves, member = true], rejectWrites) {
  const v = await visit(browser, { path, loggedIn: member, rejectWrites });
  if (open) { await open(v.page); await v.page.waitForTimeout(400); }
  await fillForm(v.page);
  await v.page.waitForTimeout(200);
  const before = new Set(await lines(v.page));
  await submit(v.page);
  for (let n = 0; n < 40 && !v.log.writes.some((w) => saves.test(w)); n++) await v.page.waitForTimeout(250); // a slow computer needs longer
  await v.page.waitForTimeout(1500);
  const toast = await v.page.evaluate(() => [...document.querySelectorAll('[id*=toast],[class*=toast],[id*=error],[class*=error],[id*=msg]')]
    .filter((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed').map((e) => e.innerText));
  const said = [...(await lines(v.page)).filter((x) => !before.has(x)), ...toast, ...v.log.dialogs].join(' | ');
  await v.close();
  return { name, log: v.log, said };
}

for (const form of FORMS) {
  test(`${form[0]}: gönderilince kaydediliyor`, async ({ browser }) => {
    const { log } = await send(browser, form, false);
    const problems = [...log.problems];
    if (!log.writes.some((w) => form[4].test(w))) problems.push(`beklenen kayıt isteği gitmedi. Gidenler: ${log.writes.map((w) => w.slice(0, 60)).join(', ') || 'yok'}`);
    expect(verdict('form-kayit', form[0], problems)).toEqual([]);
  });

  test(`${form[0]}: sunucu reddedince üye bunu öğreniyor`, async ({ browser }) => {
    const { said } = await send(browser, form, true);
    const problems = [];
    if (SUCCESS.test(said) && !FAILURE.test(said)) problems.push('kayıt reddedildi ama başarı mesajı çıktı');
    else if (!FAILURE.test(said)) problems.push('kayıt reddedildi ama üye bir şey görmedi');
    expect(verdict('form-red', form[0], problems)).toEqual([]);
  });
}
