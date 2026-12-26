/* BizdenBize — helpers of the pages with listings (is-guc, nachhilfe, ev-takasi, classifieds, emlak, listing-detail, emlak-detail)
   and of events, event-detail and webinar. Load it after bb-ortak.js.

   Page and database
   bbReady(start)                  as soon as the login is known: puts the member's picture into the menu, then start(own id or null)
   bbGet(table, parameters)        → rows, asked with the login of the member. Fails when the answer is an error
   bbOnline()                      parameters for "everybody can see it": active and not over (classified_listings, emlak_listings)
   bbSave(table, data, id)         saves a new entry; with an id it changes this own entry. Fails with an Error whose message can be shown;
                                   its code is 42501 when the database refused without a sentence
   bbSave(table, data, id, 'id,status')   the same, → these columns of the saved entry
   bbRefused(me)                   → that sentence for a new listing: five are online already, or the account is not approved yet
   bbDeleteListing(table, row)     asks, then deletes the own entry and its photos → true; false when the member said no
   bbNames(get, ids)               → function (id) → name of this member

   Own entries
   bbOwnListings({                 the member's own entries with their state; the box stays hidden while there are none
     box: 'own-listings',          id of an empty element
     me: session.user.id,
     get: bbGet,                   (table, parameters) → rows
     sources: [{
       table: 'jobs', owner: 'author_id', columns: 'title,status',       with the column photos the files are deleted together with the entry
       title: (r) => escBB(r.title),              HTML, so escape it
       live: (r) => r.status === 'approved',      can everybody see it?
       over: (r) => …,                            optional: another reason why it is no longer shown
       done: (r) => …,                            optional: a word of its own for a finished entry ("Satıldı"), else ''
       only: 'active=is.true',                    optional: a further filter
     }],
     changed: fetchListings,       runs after an entry was deleted or renewed
     edit: (row) => …,             optional: adds a button "Düzenle"
     drawn: (rows) => …,           optional: runs whenever the list was drawn; null when it could not be loaded
   })                              call it again after something was saved

   Lists
   bbPaged(grid)                   shows the first 30 cards of a list and a button for the next 30. Call it after every drawing
   bbLoadFailed(box, again)        "could not be loaded" with a button that tries again
   bbInRange(price, '100-500')     is the price in this range? '2000+' and 'all' work too; an entry without a price is only in 'all'
   bbEuro(1200.5)                  '€1.200,50'; '' when there is no number
   bbPrice(row)                    the price as every page shows it: '€850/ay' for a rent (tip), 'Pazarlık' or 'Kira belirtilmemiş' without one
   bbWhere(row)                    the place as HTML, 'Mitte, Berlin': what a member typed stays as it is, "Tüm Almanya" gets translated
   bbPhotos(row.photos)            the addresses that lead to our own photo storage. Only these are shown
   bbGallery(box, row.photos, '🚗')   the photos on a detail page: a large one and, when there are more, small ones to choose from; the sign without any

   Forms
   bbAmount('cl-price')            the number in this field ("350.000" → 350000), null when it is empty. Fails with a sentence when it is no number
   bbDraft(key, ids, on)           keeps what is typed into these fields for three days, only while on() is true → { restore(), clear() }
   bbPhotoField(input, box, changed)   up to five photos: choose, look, take away. changed() runs after every change
     .set(urls)                    starts with the photos of an entry, [] for a new one
     .list()                       → [{ url } or { file }]
     .send(save)                   uploads the new ones, then save(addresses). Afterwards the files that were taken away are deleted;
                                   when saving was refused, the new ones

   Events and webinars
   bbToday()                       '2026-12-24': today on the clock of the member, for comparing with event_date
   bbFromToday(field, any)         call it when the form is filled: the date field takes today, later days and the day that stands in it now, so an
                                   entry that is over can still be corrected; any: every day → function () → the sentence for a refused day, else ''
   bbWeb('www.ornek.de')           'https://www.ornek.de/' for an address somebody typed; '' when it is none
   bbMeeting('event', id)          → address of the online meeting ('event' or 'webinar'), '' without one. The database gives it only to people who take part
   bbSaveMeeting('event', id, url, before)   stores it ('' deletes it); before: the address that is stored now

   Contact
   bbPhone('0176 123 45 67')       '491761234567', for wa.me/… and tel:+…; '' when it is no phone number
   bbMail('a@b.de')                the address, or '' when it is no e-mail address
   bbText(text)                    in German mode the German version: for a text that is sent along and not shown on the page
   bbMessage(userId, text, id)     address of the message page with this member, a first text and, if given, the listing it is about */
(function () {
  'use strict';
  const BASE = 'https://nsizpnhffjmockgeyqto.supabase.co';
  const KEY = 'sb_publishable_KFF6r8T9sYm7cMKVxKZheA_GNo7VJft'; // the public key, as in every page
  const DAY = 864e5;
  const PHOTOS = BASE + '/storage/v1/object/public/listing-photos/';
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
    .list-failed p { margin: 0 0 12px; }
    .photo-main { display: flex; align-items: center; justify-content: center; aspect-ratio: 4/3; overflow: hidden; border-radius: 14px; background: var(--warm, #F0EAE0); font-size: 72px; }
    .photo-main img, .photo-row img { display: block; width: 100%; height: 100%; object-fit: cover; font-size: 13px; }
    .photo-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
    .photo-row button { width: 64px; height: 64px; padding: 0; overflow: hidden; border: 2px solid transparent; border-radius: 8px; background: none; cursor: pointer; }
    .photo-row button[aria-pressed=true] { border-color: var(--red, #D42B2B); }
    .photo-item { position: relative; width: 60px; height: 60px; }
    .photo-item img { display: block; width: 100%; height: 100%; object-fit: cover; border: 1px solid var(--sand, #D4C5A9); border-radius: 8px; }
    .photo-item button { position: absolute; top: -8px; right: -8px; width: 24px; height: 24px; border: 0; border-radius: 50%; background: var(--red, #D42B2B); color: #fff; font-size: 15px; line-height: 1; cursor: pointer; }
    .photo-note { flex-basis: 100%; font-size: 12px; color: var(--red, #D42B2B); }`;
  document.head.appendChild(style);

  // ── Page and database ──
  window.bbReady = function (start) {
    const go = async () => {
      await window._authReady; // made by the module script in <head>
      const me = window._currentSession ? window._currentSession.user.id : null;
      bbMenuPicture();
      start(me);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
  };

  window.bbGet = async function (table, parameters) {
    const jwt = await bbToken();
    const answer = await fetch(`${BASE}/rest/v1/${table}?${parameters}`, { headers: { apikey: KEY, ...(jwt && { Authorization: 'Bearer ' + jwt }) } });
    if (!answer.ok) throw new Error(`${table}: ${answer.status}`);
    return answer.json();
  };
  window.bbOnline = () => `active=is.true&or=(expires_at.is.null,expires_at.gt.${new Date().toISOString()})`;

  // ── Own entries ──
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
      if (o.drawn) o.drawn(null);
      return;
    }
    const before = box.querySelector('details');
    const open = before ? before.open : rows.length < 4; // a long list starts closed
    box.hidden = !rows.length;
    box.innerHTML = `<details class="own" ${open ? 'open' : ''}><summary>İlanlarım (${rows.length})</summary>` + rows.map(([s, r], i) => {
      const left = r.expires_at ? new Date(r.expires_at) - Date.now() : Infinity;
      const done = s.done && s.done(r);
      const past = !!done || (!!s.over && s.over(r)); // renewing would not help
      const state = r.status === 'rejected' ? 'Reddedildi' : done || (past || left <= 0 ? 'Süresi doldu' : s.live(r) ? 'Yayında' : 'Onay bekliyor');
      const button = (act, text) => `<button type="button" class="list-btn" data-act="${act}" data-row="${i}" aria-describedby="own-${i}">${text}</button>`;
      return `<div class="own-row">
        <div class="own-text"><strong id="own-${i}">${s.title(r)}</strong>
          <div><strong style="color:${COLOR[state] || '#6B5E4E'}">${state}</strong>${state === 'Yayında' && r.expires_at ? ` · <span>Son gün: ${bbDate(r.expires_at)}</span>` : ''}</div></div>
        ${left < 7 * DAY && !past && state !== 'Reddedildi' ? button('renew', 'Yenile') : ''}${o.edit ? button('edit', 'Düzenle') : ''}${button('delete', 'Sil')}</div>`;
    }).join('') + '</details>';
    if (o.drawn) o.drawn(rows.map(([, r]) => r));

    box.onclick = async (event) => {
      const b = event.target.closest('button[data-act]');
      if (!b) return;
      const [s, r] = rows[b.dataset.row];
      if (b.dataset.act === 'edit') { o.edit(r); return; }
      b.disabled = true;
      try {
        if (b.dataset.act === 'renew') await bbRpc('bb_renew_listing', { p_table: s.table, p_id: r.id });
        else if (!await bbDeleteListing(s.table, r)) { b.disabled = false; return; }
      } catch (e) {
        alert(e.message);
        b.disabled = false;
        return;
      }
      await bbOwnListings(o);
      o.changed();
    };
  };

  window.bbDeleteListing = async function (table, r) {
    if (!confirm('Bu ilan silinsin mi? Geri alınamaz.')) return false;
    await bbDelete(table, r.id);
    bbPhotos(r.photos).forEach(bbRemoveUpload);
    return true;
  };

  window.bbSave = async function (table, data, id, columns) {
    const jwt = await bbToken();
    if (!jwt) throw new Error('Kaydedilemedi. Yeniden giriş yapıp tekrar dene.');
    const back = columns || (id ? 'id' : ''); // what the database sends back
    const answer = await fetch(`${BASE}/rest/v1/${table}${back && `?select=${back}`}${id ? `&id=eq.${encodeURIComponent(id)}` : ''}`, {
      method: id ? 'PATCH' : 'POST',
      headers: { apikey: KEY, Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json', Prefer: back ? 'return=representation' : 'return=minimal' },
      body: JSON.stringify(data),
    }).catch((e) => { console.error('Not sent:', e); return null; });
    const body = answer && await answer.json().catch(() => null); // empty after a new entry without columns
    if (answer && answer.ok && (!back || (body && body.length))) return back ? body[0] : undefined;
    if (body) console.error('Not saved:', table, body.code || 'no row', body.message || '');
    const why = body && body.code === 'P0001' ? body.message // a sentence from our own database rules
      : answer ? 'Kaydedilemedi. Yazdığını kopyala, sayfayı yenile ve tekrar dene. Sorun sürerse support@bizdenbize.com adresine yaz.' : 'Kaydedilemedi. İnternetini kontrol edip tekrar dene.';
    throw Object.assign(new Error(why), { code: body && body.code });
  };
  window.bbRefused = async function (me) {
    const own = await Promise.all(['classified_listings', 'emlak_listings'].map((t) => bbGet(t, `select=id&created_by=eq.${me}&${bbOnline()}&limit=5`))).catch(() => []);
    return own.flat().length >= 5
      ? 'İlan sınırına ulaştın. Şu anda yayında 5 aktif ilanın var — düzenli ve yüksek sayıda ilan vermek artık kişisel değil ticari kullanım sayılıyor. Bir ilanını silince yeni ilan verebilirsin. İşletme olarak devam etmek istersen bize yaz: bizdenbize.com/iletisim.html'
      : 'İlan kaydedilemedi. Üyeliğin henüz onaylanmamış olabilir. Sorun sürerse bize yaz: bizdenbize.com/iletisim.html';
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

  // ── Lists ──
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

  window.bbInRange = function (price, range) {
    if (range === 'all') return true;
    const [from, to] = range.split(/[-+]/);
    return price != null && price >= Number(from) && price <= (to ? Number(to) : Infinity);
  };
  window.bbEuro = (n) => n == null || n === '' || isNaN(n) ? '' : '€' + Number(n).toLocaleString('de-DE', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  window.bbPrice = function (r) {
    const rent = !!r.tip && r.tip !== 'satilik';
    return bbEuro(r.price) ? bbEuro(r.price) + (rent ? '/ay' : '') : rent ? 'Kira belirtilmemiş' : 'Pazarlık';
  };
  window.bbWhere = (r) => [r.location, r.city].filter(Boolean)
    .map((x) => `<span${/^Tüm (Almanya|Avrupa)$/.test(x) ? '' : ' data-no-translate'}>${escBB(x)}</span>`).join(', ');
  window.bbPhotos = (list) => (Array.isArray(list) ? list : []).map(bbUrl).filter((url) => url.startsWith(PHOTOS));

  window.bbGallery = function (box, photos, sign) {
    const urls = bbPhotos(photos);
    box.innerHTML = `<div class="photo-main">${urls.length ? `<img src="${escBB(urls[0])}" alt="İlan fotoğrafı">` : sign}</div>`
      + (urls.length > 1 ? `<div class="photo-row">${urls.map((url, i) => `<button type="button" data-i="${i}" aria-label="Fotoğraf ${i + 1}" aria-pressed="${!i}"><img src="${escBB(url)}" alt=""></button>`).join('')}</div>` : '');
    box.addEventListener('click', (event) => {
      const chosen = event.target.closest('button');
      if (!chosen) return;
      box.querySelector('.photo-main img').src = urls[chosen.dataset.i];
      box.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b === chosen));
    });
  };

  // ── Forms ──
  window.bbAmount = function (id) {
    const field = document.getElementById(id), n = bbNum(field.value);
    if (n === null || n >= 0) return n;
    field.focus();
    throw new Error(`“${field.labels[0].textContent}”: yalnız rakam yaz, örneğin 1.200`);
  };

  window.bbDraft = function (key, ids, on) {
    const fields = ids.map((id) => document.getElementById(id));
    let timer = 0;
    const write = () => {
      if (!on()) return;
      try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), v: Object.fromEntries(fields.map((e) => [e.id, e.value])) })); } catch (e) { /* storage is full or switched off */ }
    };
    fields.forEach((e) => e.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(write, 500); }));
    return {
      restore() {
        let draft = null;
        try { draft = JSON.parse(localStorage.getItem(key)); } catch (e) { /* cannot be read */ }
        if (!draft || !draft.v || Date.now() - draft.t > 3 * DAY) { localStorage.removeItem(key); return; }
        fields.forEach((e) => { if (draft.v[e.id]) e.value = draft.v[e.id]; });
      },
      clear() { clearTimeout(timer); localStorage.removeItem(key); },
    };
  };

  window.bbPhotoField = function (input, box, changed) {
    const MAX = 5;
    let list = [], before = []; // before: what stands in the database
    const take = (p, note) => {
      list = list.filter((x) => x !== p);
      if (p.view) URL.revokeObjectURL(p.view);
      draw(note);
    };
    function draw(note) {
      box.replaceChildren(...list.map((p) => {
        const item = document.createElement('div'), img = document.createElement('img'), x = document.createElement('button');
        item.className = 'photo-item';
        img.alt = '';
        img.src = p.view || p.url;
        if (p.file) img.addEventListener('error', () => take(p, 'Bu fotoğraf açılamadı. Lütfen JPG veya PNG seç.'));
        x.type = 'button';
        x.textContent = '×';
        x.setAttribute('aria-label', 'Fotoğrafı çıkar');
        x.addEventListener('click', () => { take(p); input.focus(); });
        item.append(img, x);
        return item;
      }));
      if (note) {
        const line = document.createElement('div');
        line.className = 'photo-note';
        line.setAttribute('role', 'alert');
        line.textContent = note;
        box.append(line);
      }
      if (changed) changed();
    }
    input.addEventListener('change', () => {
      const files = [...input.files], room = MAX - list.length;
      input.value = ''; // so that the same file can be chosen again
      list.push(...files.slice(0, room).map((file) => ({ file, view: URL.createObjectURL(file) })));
      draw(files.length > room && 'En fazla 5 fotoğraf ekleyebilirsin.');
    });
    return {
      set(urls) {
        list.forEach((p) => { if (p.view) URL.revokeObjectURL(p.view); });
        before = bbPhotos(urls);
        list = before.map((url) => ({ url }));
        draw();
      },
      list: () => list,
      async send(save) {
        const all = [...list], fresh = all.filter((p) => !p.url);
        const undo = () => fresh.forEach((p) => { if (p.url) bbRemoveUpload(p.url); p.url = ''; });
        try {
          for (const p of fresh) p.url = (await bbUpload('listing-photos', p.file)).url;
        } catch (e) { undo(); throw e; }
        try {
          await save(all.map((p) => p.url));
        } catch (e) {
          if (e.code) undo(); // without an answer the entry may be there: then it needs its photos
          throw e;
        }
        before.filter((url) => !all.some((p) => p.url === url)).forEach(bbRemoveUpload);
        before = all.map((p) => p.url);
      },
    };
  };

  // ── Events and webinars ──
  window.bbToday = () => new Date().toLocaleDateString('sv'); // Swedish dates look like 2026-12-24

  window.bbFromToday = function (field, any) {
    const stored = field.value, today = bbToday();
    field.min = any ? '' : stored && stored < today ? stored : today;
    return () => (any || field.value === stored || field.value >= bbToday() ? '' : 'Geçmiş bir tarih seçemezsin. Bugünü ya da daha sonraki bir günü seç.');
  };

  window.bbWeb = function (v) {
    const address = String(v == null ? '' : v).trim().replace(/^https?:\/\//i, '');
    return /^[^\s/?#:@.]+(\.[^\s/?#:@.]+)+(:\d+)?([/?#]\S*)?$/.test(address) ? bbUrl('https://' + address) : '';
  };

  const MEETING = { event: ['event_meeting_links', 'event_id', 'meeting_url'], webinar: ['webinar_links', 'webinar_id', 'meeting_link'] };
  window.bbMeeting = async function (kind, id) {
    const [table, key, column] = MEETING[kind];
    const [row] = await bbGet(table, `select=${column}&${key}=eq.${encodeURIComponent(id)}`);
    return (row && row[column]) || '';
  };
  window.bbSaveMeeting = async function (kind, id, url, before) {
    if (url === before) return;
    const [table, key, column] = MEETING[kind];
    const rows = () => window._authSb.from(table);
    let saved = await (url ? rows().update({ [column]: url }) : rows().delete()).eq(key, id).select(key);
    if (url && saved.data && !saved.data.length) saved = await rows().insert({ [key]: id, [column]: url }).select(key); // the first one
    if (saved.data && saved.data.length) return;
    console.error('Meeting not saved:', saved.error ? `${saved.error.code} ${saved.error.message}` : 'no row');
    throw new Error('Kaydedilemedi. İnternetini kontrol edip tekrar dene.');
  };

  // ── Contact ──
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

  window.bbMessage = (userId, text, id) => 'messages.html?' + new URLSearchParams({ with: userId, ref: bbText(text) + ' ', ...(id && { listing: id }) });
})();
