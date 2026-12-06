/* BizdenBize — Hinweisleiste für Unternehmen/Fachleute mit offener Nachweisfrist.
   Einbinden (am Ende von <body>):  <script type="module" src="verification-banner.js"></script>
   Zeigt NUR bei verification_status = 'pending_verification' und ohne hochgeladenen Nachweis. */
import { createClient } from '/supabase.js';
const sb = createClient('https://nsizpnhffjmockgeyqto.supabase.co', 'sb_publishable_KFF6r8T9sYm7cMKVxKZheA_GNo7VJft');
(async function () {
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return;
    const { data: p } = await sb.from('profiles').select('verification_status, verification_deadline').eq('id', session.user.id).single();
    if (!p || p.verification_status !== 'pending_verification') return;
    const { count } = await sb.from('verification_documents').select('id', { count: 'exact', head: true }).eq('profile_id', session.user.id);
    if (count > 0) return;                                     // Nachweis liegt vor: keine Mahnung
    const L = (window.BB_LANG === 'de') ? 'de' : 'tr';
    const days = Math.max(0, Math.ceil((new Date(p.verification_deadline) - Date.now()) / 864e5));
    const txt = L === 'de'
      ? `⏳ Noch ${days} Tag(e): Lade deine Nachweise hoch, sonst wird deine Registrierung gelöscht. →`
      : `⏳ ${days} gün kaldı: Belgelerini yükle, aksi halde kaydın silinir. →`;
    const a = document.createElement('a');
    a.href = 'nachweis.html'; a.textContent = txt; a.setAttribute('data-no-translate', '');
    a.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:9990;display:block;text-align:center;padding:12px 16px;background:#D42B2B;color:#fff;font:600 14px/1.4 "Instrument Sans",sans-serif;text-decoration:none';
    document.body.appendChild(a);
  } catch (e) { console.warn('[verification-banner]', e); }
})();
