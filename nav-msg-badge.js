// nav-msg-badge.js: on all pages for members (module script at the end of the page)
//   - number of unread messages on every 💬 (.nav-msg)
//   - links to the admin panel and the expert panel in the avatar menu, for those who may open them
//   - after coming back to the page, or when a notification arrives, the number is asked again, and so are the bell and
//     the list of conversations on pages that have them (window.loadNotifications, window.loadConversations)
//   - button "Geri bildirim" at the right edge, colours of the word mark
import { createClient } from '/supabase.js';

const SB_URL = 'https://wxjudojlwksivhzjnmim.supabase.co';
const SB_KEY = 'sb_publishable_52tr_hEnnQ3kllZexTue0Q_ByF71303';

const style = document.createElement('style');
style.textContent = `
  .nav-msg { position: relative; }
  .nav-msg-badge {
    position: absolute; top: 0px; right: 0px;
    min-width: 16px; height: 16px; padding: 0 4px;
    background: var(--red, #D42B2B); color: #fff;
    font-size: 10px; font-weight: 700; line-height: 16px;
    border-radius: 999px; text-align: center;
    box-shadow: 0 0 0 2px var(--cream, #FAF7F2);
    display: none; pointer-events: none;
  }
  #bb-feedback-btn {
    position: fixed; right: 0; top: 58%; transform: translateY(-50%);
    z-index: 340; writing-mode: vertical-rl; /* above the page, below every window */
    background: var(--navy, #003399); color: #fff; border: none;
    border-radius: 8px 0 0 8px; padding: 14px 6px; cursor: pointer;
    font-family: 'Instrument Sans', system-ui, sans-serif;
    font-size: 12px; font-weight: 600; letter-spacing: .4px; text-decoration: none;
    box-shadow: -2px 2px 8px rgba(0,0,0,.18);
  }
  #bb-feedback-btn:hover { filter: brightness(1.1); }
  a.nav-logo-link > span { display: inline-block; background: #003399; padding: 4px 9px 5px; border-radius: 5px; color: #FFCC00; }`;
document.head.appendChild(style);

// ── Unread messages ──
const icons = [...document.querySelectorAll('.nav-msg')];
for (const icon of icons) {
  const badge = document.createElement('span');
  badge.className = 'nav-msg-badge';
  icon.append(badge);
}
function paint(n) {
  for (const icon of icons) {
    const badge = icon.querySelector('.nav-msg-badge');
    badge.textContent = n > 9 ? '9+' : n;
    badge.style.display = n ? 'block' : 'none';
    if (icon.matches('a,button')) icon.setAttribute('aria-label', n ? `Mesajlar, ${n} okunmamış` : 'Mesajlar');
  }
}

async function start() {
  const sb = createClient(SB_URL, SB_KEY);
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return; // not logged in
  const me = session.user.id;

  let asked = 0;
  const refresh = window.__refreshMsgBadge = async () => { // messages.html calls it after reading a conversation
    asked = Date.now();
    const { data, error } = await sb.rpc('unread_message_count');
    if (error) console.warn('unread_message_count:', error.message); else paint(Number(data) || 0);
  };
  const refreshAll = () => { refresh(); window.loadNotifications?.(); window.loadConversations?.(); };
  refresh();
  addPanelLinks(sb, me);

  // Coming back fires several events at once: they count as one
  const back = () => { if (document.visibilityState === 'visible' && Date.now() - asked > 5000) refreshAll(); };
  document.addEventListener('visibilitychange', back);
  window.addEventListener('focus', back);
  window.addEventListener('pageshow', (e) => { if (e.persisted) refreshAll(); }); // "back" button: the old page comes out of the memory

  let soon;
  const refreshSoon = () => { clearTimeout(soon); soon = setTimeout(refreshAll, 1000); }; // several at once: ask after the last one
  sb.realtime.setAuth(session.access_token); // so that the database sends me my rows, and only mine
  sb.channel('notif-live-' + me)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${me}` }, refreshSoon)
    .subscribe();
  sb.channel('msg-live-' + me)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, ({ new: m }) => { if (m.sender_id !== me) refreshSoon(); })
    .subscribe();
}

// ── Links in the avatar menu (on a phone there is no side column) ──
async function addPanelLinks(sb, me) {
  const profileLink = document.querySelector('#avatar-menu a');
  if (!profileLink) return;
  let role = JSON.parse(sessionStorage.getItem('bb_role')); // asked once an hour, not on every page
  if (role?.id !== me || Date.now() - role.at > 36e5) {
    const [own, expert] = await Promise.all([
      sb.from('profiles').select('is_admin').eq('id', me).maybeSingle(),
      sb.from('experts').select('id').eq('profile_id', me).eq('is_active', true),
    ]);
    role = { id: me, at: Date.now(), admin: !!own.data?.is_admin, expert: !!expert.data?.length };
    if (!own.error && !expert.error) sessionStorage.setItem('bb_role', JSON.stringify(role));
  }
  const add = (id, href, text) => {
    const a = document.createElement('a');
    a.id = id;
    a.href = href;
    a.textContent = text;
    a.style.cssText = 'display:flex;align-items:center;gap:9px;padding:9px 12px;border-radius:8px;font-size:13px;font-weight:500;color:#1A1208;text-decoration:none;';
    profileLink.after(a);
  };
  if (role.admin) add('avatar-admin-link', 'admin.html', '⚙️ Admin Paneli');
  if (role.expert) add('avatar-expert-link', 'expert-panel.html', '🛡️ Uzman Paneli');
}

if (icons.length) start().catch((e) => console.warn('nav-msg-badge:', e));

// ── Feedback: opens an e-mail that already names the page ──
const feedback = document.createElement('a');
feedback.id = 'bb-feedback-btn';
feedback.href = 'mailto:support@bizdenbize.com';
feedback.textContent = 'Geri bildirim';
feedback.addEventListener('click', () => {
  const now = new Date().toLocaleString(window.BB_LANG === 'de' ? 'de-DE' : 'tr-TR');
  const [subject, body] = window.BB_LANG === 'de'
    ? ['BizdenBize Feedback', `Hallo,

schreib dein Feedback hier drunter (ein Problem, einen Vorschlag oder etwas, das dir gefällt):



📎 Häng bitte einen SCREENSHOT an diese E-Mail, wenn du einen hast. So sehen wir das Problem viel schneller.

--------------------------------
Seite: ${location.href}
Datum: ${now}`]
    : ['BizdenBize Geri Bildirim', `Merhaba,

Geri bildirimini aşağıya yaz (bir sorun, öneri ya da beğendiğin bir şey):



📎 Lütfen varsa EKRAN GÖRÜNTÜNÜ bu e-postaya ekle — sorunu görmemize çok yardımcı olur.

--------------------------------
Sayfa: ${location.href}
Tarih: ${now}`];
  feedback.href = `mailto:support@bizdenbize.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
});
document.body.append(feedback);
