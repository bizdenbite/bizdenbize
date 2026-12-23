/* BizdenBize — helpers of the pages with listings (is-guc, nachhilfe, ev-takasi). Load it after bb-ortak.js.

   bbOwnListings({                 the member's own entries with their state; the box stays hidden while there are none
     box: 'own-listings',          id of an empty element
     me: session.user.id,
     get: sbGetAuth,               (table, parameters) → rows
     sources: [{
       table: 'jobs', owner: 'author_id', columns: 'title,status',
       title: (r) => escBB(r.title),              HTML, so escape it
       live: (r) => r.status === 'approved',      can everybody see it?
       over: (r) => …,                            optional: another reason why it is no longer shown
       only: 'active=is.true',                    optional: a further filter
     }],
     changed: fetchListings,       runs after an entry was deleted or renewed
     edit: (row) => …,             optional: adds a button "Düzenle"
   })                              call it again after something was saved
   bbSave(table, data, id)         saves a new entry; with an id it changes this own entry. Fails with an Error whose message can be shown
   bbNames(get, ids)               → function (id) → name of this member
   bbPaged(grid)                   shows the first 30 cards of a list and a button for the next 30. Call it after every drawing
   bbLoadFailed(box, again)        "could not be loaded" with a button that tries again
   bbPhone('0176 123 45 67')       '491761234567', for wa.me/… and tel:+…; '' when it is no phone number
   bbMail('a@b.de')                the address, or '' when it is no e-mail address
   bbText(text)                    in German mode the German version: for a text that is sent along and not shown on the page
   bbMessage(userId, text)         address of the message page with this member and a first text */
(function () {
  'use strict';
  const BASE = 'https://wxjudojlwksivhzjnmim.supabase.co';
  const KEY = 'sb_publishable_52tr_hEnnQ3kllZexTue0Q_ByF71303'; // the public key, as in every page
  const DAY = 864e5;
  const COLOR = { 'Yayında': '#1E7B4B', 'Onay bekliyor': '#8A6D00', 'Süresi doldu': '#6B5E4E', 'Reddedildi': '#B82424' };

  const style = document.createElement('style');
  style.textContent = `
    .own { background: #fff; border: 1px solid var(--sand, #D4C5A9); border-radius: 14px; padding: 4px 16px; margin-bottom: 16px; }
    .own summary { padding: 9px 0; font-size: 14px; font-weight: 700; cursor: pointer; }
    .own-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 9px 0; border-top: 1px solid var(--warm, #F0EAE0); font-size: 13px; }
    .own-text { flex: 1 1 200px; min-width: 0; overflow-wrap: anywhere; }
    .own-text div { font-size: 12px; color: var(--muted, #6B5E4E); margin-top: 2px; }
    .list-btn { padding: 8px 14px; border: 1.5px solid var(--sand, #D4C5A9); border-radius: 9px; background: #fff; color: var(--ink, #1A1208); font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
    .list-btn:hover { border-color: var(--ink, #1A1208); }
    .list-btn:disabled { opacity: .5; cursor: default; }
    .list-more { grid-column: 1 / -1; justify-self: center; margin-top: 4px; padding: 11px 24px; }
    .list-failed { grid-column: 1 / -1; padding: 40px 16px; text-align: center; font-size: 14px; }
    .list-failed p { margin: 0 0 12px; }`;
  document.head.appendChild(style);

  window.bbOwnListings = async function (o) {
    const box = document.getElementById(o.box);
    let rows;
    try {
      rows = (await Promise.all(o.sources.map(async (s) => (await o.get(s.table,
        `select=id,created_at,expires_at,${s.columns}&${s.owner}=eq.${o.me}${s.only ? '&' + s.only : ''}&order=created_at.desc&limit=100`)).map((r) => [s, r])))).flat();
    } catch (e) {
      console.error('Own listings:', e);
      box.hidden = false;
      bbLoadFailed(box, () => bbOwnListings(o));
      return;
    }
    const before = box.querySelector('details');
    const open = before ? before.open : rows.length < 4; // a long list starts closed
    box.hidden = !rows.length;
    box.innerHTML = `<details class="own" ${open ? 'open' : ''}><summary>İlanlarım (${rows.length})</summary>` + rows.map(([s, r], i) => {
      const left = r.expires_at ? new Date(r.expires_at) - Date.now() : Infinity;
      const past = !!s.over && s.over(r); // renewing would not help
      const state = r.status === 'rejected' ? 'Reddedildi' : past || left <= 0 ? 'Süresi doldu' : s.live(r) ? 'Yayında' : 'Onay bekliyor';
      const button = (act, text) => `<button type="button" class="list-btn" data-act="${act}" data-row="${i}" aria-describedby="own-${i}">${text}</button>`;
      return `<div class="own-row">
        <div class="own-text"><strong id="own-${i}">${s.title(r)}</strong>
          <div><strong style="color:${COLOR[state]}">${state}</strong>${state === 'Yayında' && r.expires_at ? ` · <span>Son gün: ${bbDate(r.expires_at)}</span>` : ''}</div></div>
        ${left < 7 * DAY && !past && state !== 'Reddedildi' ? button('renew', 'Yenile') : ''}${o.edit ? button('edit', 'Düzenle') : ''}${button('delete', 'Sil')}</div>`;
    }).join('') + '</details>';

    box.onclick = async (event) => {
      const b = event.target.closest('button[data-act]');
      if (!b) return;
      const [s, r] = rows[b.dataset.row];
      if (b.dataset.act === 'edit') { o.edit(r); return; }
      if (b.dataset.act === 'delete' && !confirm('Bu ilan silinsin mi? Geri alınamaz.')) return;
      b.disabled = true;
      try {
        if (b.dataset.act === 'delete') await bbDelete(s.table, r.id);
        else await bbRpc('bb_renew_listing', { p_table: s.table, p_id: r.id });
      } catch (e) {
        alert(e.message);
        b.disabled = false;
        return;
      }
      await bbOwnListings(o);
      o.changed();
    };
  };

  window.bbSave = async function (table, data, id) {
    const jwt = await bbToken();
    const answer = await fetch(`${BASE}/rest/v1/${table}${id ? `?select=id&id=eq.${encodeURIComponent(id)}` : ''}`, {
      method: id ? 'PATCH' : 'POST',
      headers: { apikey: KEY, Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json', Prefer: id ? 'return=representation' : 'return=minimal' },
      body: JSON.stringify(data),
    }).catch((e) => { console.error('Not sent:', e); return null; });
    const body = answer && await answer.json().catch(() => null); // empty after a new entry
    if (answer && answer.ok && (!id || (body && body.length))) return;
    if (body) console.error('Not saved:', table, body.code || 'no row', body.message || '');
    throw new Error(body && body.code === 'P0001' ? body.message : 'Kaydedilemedi. İnternetini kontrol edip tekrar dene.');
  };

  window.bbNames = async function (get, ids) {
    const list = [...new Set(ids.filter(Boolean))];
    const names = {};
    try {
      for (let i = 0; i < list.length; i += 100) { // a longer address would be refused
        (await get('profiles_public', `select=id,first_name,last_name&id=in.(${list.slice(i, i + 100).join(',')})`))
          .forEach((p) => { names[p.id] = `${p.first_name || ''} ${p.last_name || ''}`.trim() || 'Üye'; });
      }
    } catch (e) {
      console.error('Names:', e);
      return (id) => names[id] || 'Üye';
    }
    return (id) => names[id] || 'Eski üye'; // no row: this member is no longer here
  };

  window.bbPaged = function (grid) {
    const cards = [...grid.children];
    let shown = 30;
    if (cards.length <= shown) return;
    const show = () => cards.forEach((c, i) => { c.style.display = i < shown ? '' : 'none'; });
    show();
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'list-btn list-more';
    more.textContent = 'Daha fazla göster';
    grid.append(more);
    more.addEventListener('click', () => {
      const first = cards[shown];
      shown += 30;
      show();
      if (cards.length <= shown) more.remove();
      (first.tabIndex < 0 ? first.querySelector('a,button') || first : first).focus({ preventScroll: true }); // the keyboard goes on with the new cards
    });
  };

  window.bbLoadFailed = function (box, again) {
    box.innerHTML = '<div class="list-failed" role="alert"><p>Yüklenemedi. İnternetini kontrol et.</p><button type="button" class="list-btn">Tekrar dene</button></div>';
    box.querySelector('button').addEventListener('click', again);
  };

  window.bbPhone = function (v) {
    let n = String(v == null ? '' : v).replace(/\(0\)/g, '');
    if (/[^\d\s()+/.-]/.test(n)) return ''; // a word or an e-mail address
    n = n.replace(/[^\d+]/g, '').replace(/^00/, '+');
    if (n[0] === '+') n = n.slice(1);
    else if (n[0] === '0') n = '49' + n.slice(1); // 0176 … is a number in Germany
    else if (!/^(49|90)/.test(n)) return ''; // no country code: we would guess
    return /^[1-9]\d{7,14}$/.test(n) ? n : '';
  };

  window.bbMail = function (v) {
    const mail = String(v == null ? '' : v).trim();
    return /^[^\s@?&"'<>]+@[^\s@?&"'<>]+\.[^\s@?&"'<>]+$/.test(mail) ? mail : '';
  };

  window.bbText = (text) => window.bbT ? bbT(text) : text;

  window.bbMessage = (userId, text) => 'messages.html?' + new URLSearchParams({ with: userId, ref: bbText(text) + ' ' });
})();
