/* BizdenBize — reminder for businesses and experts who still have to hand in a document.
   At the end of <body>:  <script type="module" src="verification-banner.js"></script>
   Only while verification_status = 'pending_verification' and no document is in review or accepted:
   after a rejected document the reminder is back. */
import { createClient } from '/supabase.js';
const sb = createClient('https://wxjudojlwksivhzjnmim.supabase.co', 'sb_publishable_52tr_hEnnQ3kllZexTue0Q_ByF71303');

async function remind() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return;
  const id = session.user.id;
  // "Nothing to hand in" holds for an hour, so nearly every member is asked about only once. charta.js deletes the note after an application.
  const note = JSON.parse(sessionStorage.getItem('bb_verification'));
  if (note?.id === id && Date.now() - note.at < 36e5) return;

  const own = await sb.from('profiles').select('verification_status, verification_deadline').eq('id', id).maybeSingle();
  if (own.error) return;
  if (own.data?.verification_status !== 'pending_verification') return sessionStorage.setItem('bb_verification', JSON.stringify({ id, at: Date.now() }));
  const docs = await sb.from('verification_documents').select('status').eq('profile_id', id);
  if (docs.error || docs.data.some((d) => d.status !== 'rejected')) return;

  const de = window.BB_LANG === 'de';
  const deadline = own.data.verification_deadline;
  const days = Math.ceil((new Date(deadline) - Date.now()) / 864e5);
  const time = !deadline ? '' : days > 0 ? (de ? `⏳ Noch ${days} ${days === 1 ? 'Tag' : 'Tage'}: ` : `⏳ ${days} gün kaldı: `) : (de ? '⏳ Die Frist ist abgelaufen: ' : '⏳ Süre doldu: ');
  const a = document.createElement('a');
  a.href = 'nachweis.html';
  a.textContent = time + (de ? 'Lade deinen Nachweis hoch →' : 'Belgeni yükle →');
  a.setAttribute('data-no-translate', '');
  const bar = getComputedStyle(document.body).paddingBottom; // on a phone the page keeps this space free for the tabs at the bottom
  a.style.cssText = `position:fixed;left:0;right:0;bottom:${bar};z-index:290;display:block;text-align:center;padding:12px 16px;background:#D42B2B;color:#fff;font:600 14px/1.4 "Instrument Sans",sans-serif;text-decoration:none`;
  document.body.appendChild(a);
  document.body.style.paddingBottom = parseFloat(bar) + a.offsetHeight + 'px'; // the end of the page stays readable
}
remind().catch((e) => console.warn('[verification-banner]', e));
