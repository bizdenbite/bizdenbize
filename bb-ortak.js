/* BizdenBize — helpers shared by all pages.
   First script in <head>:  <script src="bb-ortak.js"></script>

   Text and addresses that come from a member or from the database
     escBB(v)    before it goes into HTML
     bbUrl(v)    web address, only https:// (else ''). In a template: escBB(bbUrl(x))
     bbLink(v)   like bbUrl, and also pages of this site (messages.html?c=1, /gorus/bir-yazi)
     bbId(v)     id inside onclick="f('…')": letters, digits, - and _ only
   Numbers, dates, search
     bbNum(v)    "45.000" → 45000, "1.200,50" → 1200.5, empty → null, not a number → NaN
     bbDate(d,o) date in the language of the page
     bbFold(v)   for comparing in a search: İ/i/ı, ş/s, capital letters are all the same
   Photos
     bbImage(f)                 smaller copy (longest side 1600 px) as JPEG; the place where it was taken is gone
     bbUpload('avatars', f, px) smaller copy into the own folder under a new name → { path, url }; also takes a PDF
     bbRemoveUpload(url, who)   deletes a picture that is no longer used; who: only when it lies in the folder of one of these ids
   Database. The promise fails with an Error whose message can be shown to the member as it is.
     bbRpc('bb_…', {p_…: …})    calls a database function → its answer
     bbDelete('posts', id)      deletes an own row; fails when nothing was deleted
   Login
     Every request to the database leaves with a valid token: an old one is renewed first.
     bbToken()   promise of the valid token, or ''
     bbLogin()   to the login page and back to this address afterwards
     bbClear()   forgets everything personal in this browser, keeps the language
     A login that a link from an e-mail brings along goes to the login page. After logging out in another tab the page
     opens again; what somebody typed and did not send (bb_draft…) goes when another member logs in on this device.
     bbLogout(to, everywhere)
   Menu at the top and at the bottom of a phone
     toggleAvatarMenu()   for the picture in the menu; the entry of the page is marked by itself (ENTRY)
     bbMenuPicture()      puts the picture or the initials of the member into #nav-avatar
     "Keşfet" is built by site-kesfet.js (loaded by site-footer.js): the page only has the two buttons
   Report
     bbReport('post', id)       window "report this"; types: post, comment, group_post, blog_comment, message (id of the conversation),
                                user, expert, listing, emlak, job, tutor, seeker, swap, event, webinar, business, doctor
   Robots
     var r = bbRobot(element)   shows the check of Cloudflare Turnstile in this element (nothing while ROBOT_KEY is empty)
     r.token()                  promise of the ticket for one request ('' without a key); r.reset() after every use
   Errors
     JavaScript errors of a page are written to the table client_errors, without personal data.
   Year
     <span data-bb-year>2026</span> shows the current year.
   Language
     <body data-yalniz-turkce>  this page has no German version: German mode says so at the top.
   Keyboard
     An element with onclick="…" that is no button or link gets into the Tab order; Enter and Space press it.
     Better still: write a <button>.
   Windows (.modal-overlay, .kesfet-sheet or data-bb-dialog)
     Escape presses the close button (class modal-close, data-bb-close or onclick="close…"), Tab stays inside,
     afterwards the focus is back where it was. Name for screen readers: the heading of the window. */
(function () {
  'use strict';
  var REF = 'wxjudojlwksivhzjnmim';
  var BASE = 'https://' + REF + '.supabase.co';
  var KEY = 'sb_publishable_52tr_hEnnQ3kllZexTue0Q_ByF71303';

  // ── Text and addresses ──
  var SIGNS = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };
  window.escBB = function (v) {
    return String(v == null ? '' : v).replace(/[&<>"'`]/g, function (c) { return SIGNS[c]; });
  };
  window.bbUrl = function (v) {
    try {
      var u = new URL(String(v == null ? '' : v).trim());
      // no quote, bracket or backslash is left: safe in an attribute, in url(…) and in a script text
      return u.protocol === 'https:' ? u.href.replace(/['"()\\`<>\s]/g, function (c) { return '%' + c.charCodeAt(0).toString(16).toUpperCase(); }) : '';
    } catch (e) { return ''; }
  };
  window.bbLink = function (v) {
    var s = String(v == null ? '' : v).trim();
    if (/^\/?(gorus\/)?[a-z0-9-]+(\.html)?([?#][\w\-=&%.~+/:]*)?$/i.test(s)) return s;
    return window.bbUrl(s);
  };
  window.bbId = function (v) { return String(v == null ? '' : v).replace(/[^\w-]/g, ''); };

  // ── Numbers, dates, search ──
  window.bbNum = function (v) {
    var s = String(v == null ? '' : v).replace(/[\s\u00a0\u202f'’€]|EUR|TL/gi, '');
    if (!s) return null;
    if (!/^-?[\d.,]+$/.test(s)) return NaN;
    var dot = s.lastIndexOf('.'), comma = s.lastIndexOf(',');
    if (dot >= 0 && comma >= 0) { // the last sign is the decimal one: 1.200,50 or 1,200.50
      s = dot > comma ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
    } else if (/^-?\d{1,3}([.,]\d{3})+$/.test(s)) { // groups of three: 45.000
      s = s.replace(/[.,]/g, '');
    } else {
      s = s.replace(',', '.');
    }
    return Number(s); // two decimal signs → NaN
  };
  window.bbDate = function (d, options) {
    var date = d instanceof Date ? d : new Date(d);
    return isNaN(date) ? '' : date.toLocaleDateString(window.BB_LANG === 'de' ? 'de-DE' : 'tr-TR', options);
  };
  window.bbFold = function (v) {
    return String(v == null ? '' : v).toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/ı/g, 'i').replace(/ß/g, 'ss').trim();
  };

  // ── Photos ──
  window.bbImage = function (file, longest) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), address = URL.createObjectURL(file);
      var fail = function () { URL.revokeObjectURL(address); reject(new Error('Bu fotoğraf açılamadı. Lütfen JPG veya PNG seç.')); };
      img.onerror = fail;
      img.onload = function () {
        var k = Math.min(1, (longest || 1600) / Math.max(img.naturalWidth, img.naturalHeight, 1));
        var canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
        var pen = canvas.getContext('2d');
        pen.fillStyle = '#fff'; // JPEG has no transparency
        pen.fillRect(0, 0, canvas.width, canvas.height);
        pen.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(function (blob) {
          if (!blob) return fail();
          URL.revokeObjectURL(address);
          resolve(new File([blob], (file.name || 'foto').replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' }));
        }, 'image/jpeg', 0.85);
      };
      img.src = address;
    });
  };

  window.bbUpload = function (bucket, file, longest) {
    var pdf = file.type === 'application/pdf';
    return Promise.all([pdf ? file : window.bbImage(file, longest), token(false)]).then(function (r) {
      var small = r[0], jwt = r[1];
      if (small.size > (pdf ? 10 : 5) * 1048576) throw new Error(say('Dosya çok büyük. En fazla {n} MB olabilir.', 'Die Datei ist zu groß. Höchstens {n} MB.').replace('{n}', pdf ? 10 : 5));
      if (!jwt) throw new Error(say('Yüklemek için giriş yap.', 'Bitte melde dich zum Hochladen an.'));
      var path = inside(jwt).sub + '/' + crypto.randomUUID() + (pdf ? '.pdf' : '.jpg');
      return window.fetch(BASE + '/storage/v1/object/' + bucket + '/' + path, {
        method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + jwt, 'Content-Type': small.type, 'Cache-Control': bucket === 'verification-docs' ? 'no-store' : 'max-age=31536000' }, body: small, // no copy of a document stays in a browser
      }).catch(function () { return { ok: false }; }).then(function (answer) {
        if (!answer.ok) throw new Error(say('Dosya yüklenemedi. İnternetini kontrol edip tekrar dene.', 'Die Datei konnte nicht hochgeladen werden. Prüfe deine Verbindung und versuche es noch einmal.'));
        return { path: path, url: BASE + '/storage/v1/object/public/' + bucket + '/' + path };
      });
    });
  };
  // The address comes from a row, so it decides nothing alone: bbUrl resolves every "../", the rest has to be <bucket>/<folder>/<name>.
  // Pages where an administrator changes the entry of a member say in whose folder the file may lie: an administrator may delete every file.
  window.bbRemoveUpload = function (url, who) {
    var at = (window.bbUrl(url).split(BASE + '/storage/v1/object/public/')[1] || '').split(/[?#]/)[0];
    if (!/^[\w-]+(\/[\w-][\w.-]*)+$/.test(at)) return Promise.resolve();
    if (Array.isArray(who) && who.indexOf(at.split('/')[1].split('.')[0]) < 0) return Promise.resolve();
    return token(false).then(function (jwt) {
      return window.fetch(BASE + '/storage/v1/object/' + at, { method: 'DELETE', headers: { apikey: KEY, Authorization: 'Bearer ' + jwt } });
    }).catch(function () { /* the picture stays behind; nothing the member could do */ });
  };

  // ── Database ──
  function say(tr, de) { return window.BB_LANG === 'de' ? de : tr; }
  function ask(path, method, body, prefer) {
    return token(false).then(function (jwt) {
      var headers = { apikey: KEY, 'Content-Type': 'application/json' };
      if (jwt) headers.Authorization = 'Bearer ' + jwt;
      if (prefer) headers.Prefer = prefer;
      return window.fetch(BASE + '/rest/v1/' + path, { method: method, headers: headers, body: body && JSON.stringify(body) });
    }).then(function (answer) {
      return answer.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { /* no JSON: an error page */ }
        if (answer.ok) return data;
        throw Object.assign(new Error((data && data.code === 'P0001' && data.message) || ''), { code: data && data.code });
      });
    }).catch(function (e) {
      throw Object.assign(new Error((e.code === 'P0001' && e.message) || say('Şu an olmadı. İnternetini kontrol edip tekrar dene.', 'Das hat gerade nicht geklappt. Prüfe deine Verbindung und versuche es noch einmal.')), { code: e.code });
    });
  }
  window.bbRpc = function (name, params) { return ask('rpc/' + name, 'POST', params || {}); };
  window.bbDelete = function (table, id) {
    return ask(table + '?id=eq.' + encodeURIComponent(id) + '&select=id', 'DELETE', null, 'return=representation').then(function (rows) {
      if (!rows || !rows.length) throw new Error(say('Silinemedi. Sayfayı yenileyip tekrar dene.', 'Konnte nicht gelöscht werden. Lade die Seite neu und versuche es noch einmal.'));
    });
  };

  // ── Login ──
  // A link from an e-mail brings a login along in the address. The login page takes it and says for which account.
  // When Supabase sends somebody elsewhere, to the start page for example, they go on to the login page.
  var onLogin = /^\/login(\.html)?$/.test(location.pathname);
  function brings(part) { // reads the address as the Supabase client does: after "#" and after "?"
    var names = new URLSearchParams(part.slice(1));
    return ['access_token', 'refresh_token', 'error_code', 'error_description'].some(function (k) { return names.has(k); });
  }
  if (brings(location.search) || (!onLogin && brings(location.hash))) {
    var brought = '#' + (brings(location.hash) ? location.hash : location.search).slice(1);
    history.replaceState(null, '', location.pathname + (onLogin ? brought : ''));
    if (!onLogin) location.replace('/login.html' + brought);
  }

  function savedLogin() { // name of the entry that holds the login of this browser
    try { return Object.keys(localStorage).find(function (k) { return /^sb-.+-auth-token$/.test(k); }); } catch (e) { return ''; }
  }
  function savedMember() { // whose login it is
    try { return inside(JSON.parse(localStorage.getItem(savedLogin())).access_token).sub; } catch (e) { return ''; }
  }
  var hadLogin = savedLogin(), hadMember = savedMember();
  function leave() { if (hadLogin && savedMember() !== hadMember) location.reload(); }
  window.addEventListener('storage', function (e) { if (e.key === null || (e.key === hadLogin && savedMember())) leave(); }); // another tab: bbClear(), or somebody else has logged in
  window.addEventListener('pageshow', function (e) { if (e.persisted) leave(); }); // "back" after logging out

  // Pages read the token once, when they open. It is valid for one hour, so a page that stays open would send
  // an old one. Here an old token is replaced on the way out, for all pages at once.
  var send = window.fetch.bind(window);
  var client = null;
  function supabase() {
    return client || (client = import('/supabase.js').then(function (m) { return m.createClient(BASE, KEY, { auth: { autoRefreshToken: false, detectSessionInUrl: false } }); }));
  }
  function token(renew) { // the Supabase client renews the token and shares it with the other tabs
    return supabase()
      .then(function (c) { return renew ? c.auth.refreshSession() : c.auth.getSession(); })
      .then(function (r) { return (r.data && r.data.session && r.data.session.access_token) || ''; })
      .catch(function () { return ''; });
  }
  function inside(jwt) { return JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); }
  function isOld(jwt) {
    try { return inside(jwt).exp * 1000 < Date.now() + 15000; } catch (e) { return false; }
  }
  window.bbToken = function () { return token(false); };
  window.bbLogin = function () {
    location.href = '/login.html?redirect=' + encodeURIComponent(location.pathname.slice(1) + location.search);
  };

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : input instanceof URL ? input.href : '';
    if (url.indexOf(BASE + '/') !== 0 || url.indexOf(BASE + '/auth/') === 0) return send(input, init);
    var headers = new Headers((init && init.headers) || {});
    var old = (headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (old.split('.').length !== 3) return send(input, init).then(function (answer) { // the public key, not a member
      if (answer.status === 401 && hadLogin && !savedLogin()) sessionEnded(); // the login ended after the page had opened
      return answer;
    });
    var go = function (jwt) {
      headers.set('Authorization', 'Bearer ' + jwt);
      return send(url, Object.assign({}, init, { headers: headers }));
    };
    return (isOld(old) ? token(false) : Promise.resolve(old)).then(function (now) {
      return go(now || old).then(function (answer) {
        if (answer.status !== 401) return answer;
        return token(true).then(function (next) { // refused: the clock of this device may be wrong
          if (next && next !== now) return go(next);
          sessionEnded();
          return answer;
        });
      });
    });
  };

  function sessionEnded() {
    if (document.getElementById('bb-session-ended') || onLogin) return;
    var de = window.BB_LANG === 'de';
    var box = document.createElement('div');
    box.id = 'bb-session-ended';
    box.setAttribute('role', 'alert');
    box.setAttribute('data-no-translate', '');
    box.style.cssText = 'position:fixed;left:12px;right:12px;top:12px;z-index:100000;max-width:520px;margin:0 auto;padding:14px 16px;'
      + 'border-radius:12px;background:#1A1208;color:#fff;font:500 14px/1.5 system-ui,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.3)';
    box.textContent = de ? 'Deine Anmeldung ist abgelaufen. ' : 'Oturumun sona erdi. ';
    var link = document.createElement('a');
    link.href = '/login.html';
    link.textContent = de ? 'Bitte melde dich neu an.' : 'Devam etmek için yeniden giriş yap.';
    link.style.cssText = 'color:#FFCC00;font-weight:700';
    link.addEventListener('click', function () {
      try { sessionStorage.setItem('bb_redirect_after_login', location.pathname + location.search); } catch (e) { /* not important */ }
    });
    box.appendChild(link);
    (document.body || document.documentElement).appendChild(box);
  }

  // Drafts and message texts must not stay on a shared computer; the language may.
  window.bbClear = function () {
    var keep = ['bb_lang', 'bb_pwa_dismissed'].map(function (k) { return [k, localStorage.getItem(k)]; });
    localStorage.clear();
    sessionStorage.clear();
    keep.forEach(function (p) { if (p[1] !== null) localStorage.setItem(p[0], p[1]); });
  };
  try {
    var login = JSON.parse(localStorage.getItem(hadLogin)), me = inside((login.currentSession || login).access_token).sub;
    var owner = localStorage.getItem('bb_draft_owner');
    if (owner && owner !== me) Object.keys(localStorage).forEach(function (k) { if (/^bb_draft/.test(k)) localStorage.removeItem(k); });
    localStorage.setItem('bb_draft_owner', me);
  } catch (e) { /* no login, or storage is switched off */ }
  window.bbLogout = function (to, everywhere) {
    return supabase()
      .then(function (c) { return c.auth.signOut({ scope: everywhere ? 'global' : 'local' }); })
      .catch(function () { /* offline: forget the login here anyway */ })
      .then(function () { window.bbClear(); location.replace(to || '/login.html'); });
  };

  // The old login page left these two behind (id and e-mail address of the member); nothing reads them any more.
  try { localStorage.removeItem('bb_auth_token'); localStorage.removeItem('bb_user'); } catch (e) { /* storage is switched off */ }

  // An iPhone enlarges the whole page when somebody taps a field with letters under 16 px, and leaves it like that.
  // Only an iPhone knows -webkit-touch-callout: nothing changes on other devices.
  document.head.insertAdjacentHTML('beforeend', '<style>@supports (-webkit-touch-callout:none){input,select,textarea{font-size:16px!important}}</style>');

  // ── Menu ──
  function byId(id) { return document.getElementById(id); }
  function showMenu(yes) {
    byId('avatar-menu').style.display = yes ? 'block' : 'none';
    byId('nav-avatar').setAttribute('aria-expanded', yes);
  }
  function menuOpen() { return Boolean(byId('avatar-menu')) && byId('avatar-menu').style.display === 'block'; }
  window.toggleAvatarMenu = function () { showMenu(!menuOpen()); };
  document.addEventListener('click', function (event) { if (menuOpen() && !event.target.closest('#nav-avatar,#avatar-menu')) showMenu(false); });
  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape' || !menuOpen()) return;
    if (byId('avatar-menu').contains(document.activeElement)) byId('nav-avatar').focus();
    showMenu(false);
  });
  // site-kesfet.js replaces these two. Pressed before it is loaded: it opens the menu as soon as it is there.
  ['toggleKesfet', 'openKesfetSheet'].forEach(function (name) { window[name] = function () { window.bbKesfetWanted = name; }; });

  // Which entry is marked on which page
  var ENTRY = { mahallem: ['mahallem', 'akademi', 'gruppe', 'gruppen', 'gundem', 'kampanyalar'], ilanlar: ['classifieds'], profil: ['profile'],
    abibot: ['abibot', 'abibot-vergi', 'admin-steuer', 'paket-checkout', 'uzman-paket-fiyatlari'] };
  document.addEventListener('DOMContentLoaded', function () {
    var page = location.pathname.split('/').pop().replace(/\.html$/, '');
    Object.keys(ENTRY).forEach(function (entry) {
      if (ENTRY[entry].indexOf(page) < 0) return;
      ['np-', 'bt-'].forEach(function (bar) { if (byId(bar + entry)) byId(bar + entry).classList.add('active'); });
    });
  });

  window.bbMenuPicture = function () {
    return token(false).then(function (jwt) {
      return jwt ? ask('profiles?select=first_name,last_name,avatar_url&id=eq.' + inside(jwt).sub, 'GET') : [];
    }).then(function (rows) {
      var box = byId('nav-avatar'), member = rows && rows[0];
      if (!box || !member) return;
      var picture = window.bbUrl(member.avatar_url);
      var letters = [member.first_name, member.last_name].map(function (n) { return Array.from((n || '').trim())[0] || ''; }).join('').toLocaleUpperCase('tr') || '?';
      box.setAttribute('data-no-translate', '');
      box.textContent = letters;
      box.style.background = ['#D42B2B', '#185FA5', '#1E7B4B', '#897234', '#534AB7'][letters.charCodeAt(0) % 5]; // white letters can be read on all of them
      if (!picture) return;
      var img = new Image();
      img.alt = '';
      img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:50%';
      img.onload = function () { box.replaceChildren(img); }; // a picture that is gone leaves the initials
      img.src = picture;
    }).catch(function () { /* the menu works without the picture */ });
  };

  // ── Keyboard ──
  // Many cards and tabs are a <div onclick="…">, which only a mouse can press.
  var NATIVE = /^(A|BUTTON|INPUT|SELECT|TEXTAREA|LABEL|SUMMARY|OPTION|BODY)$/;
  function reachable(root) {
    var list = Array.prototype.slice.call(root.querySelectorAll('[onclick]'));
    if (root.hasAttribute && root.hasAttribute('onclick')) list.push(root);
    list.forEach(function (e) {
      if (NATIVE.test(e.tagName) || e.hasAttribute('tabindex')) return;
      if (/overlay|backdrop|modal/i.test(e.id + ' ' + e.getAttribute('class')) || /^\s*event\.stopPropagation\(\);?\s*$/.test(e.getAttribute('onclick'))) return; // the dark area around a window
      e.tabIndex = 0;
      if (!e.hasAttribute('role') && !e.querySelector('a,button,input,select,textarea,[onclick]')) e.setAttribute('role', 'button');
    });
  }
  document.addEventListener('keydown', function (event) {
    var e = event.target;
    if ((event.key !== 'Enter' && event.key !== ' ') || !e.hasAttribute || !e.hasAttribute('onclick') || NATIVE.test(e.tagName) || e.isContentEditable) return;
    event.preventDefault(); // Space would scroll the page
    e.click();
  });

  // ── Windows ──
  var WINDOW = '.modal-overlay,.report-modal-overlay,.bez-overlay,.abz-overlay,.kesfet-sheet,[data-bb-dialog]';
  var CLOSE = '.modal-close,.detail-close,.close-btn,[data-bb-close],[onclick^="close"],[onclick^="window.close"]';
  var FIELDS = 'a[href],button:not([disabled]),input:not([type=hidden]):not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]';
  var opened = []; // [window, element that had the focus before]
  var seen = new WeakSet();
  function visible(e) { return e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; }
  function check(box) {
    var at = opened.findIndex(function (o) { return o[0] === box; });
    if (box.isConnected && visible(box)) {
      if (at >= 0) return;
      opened.push([box, document.activeElement]);
      var close = box.querySelector(CLOSE), title = box.querySelector('h1,h2,h3,h4,.modal-title,.kesfet-sheet-title');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      if (!box.hasAttribute('aria-label') && !box.hasAttribute('aria-labelledby')) box.setAttribute('aria-label', (title && title.textContent.trim()) || say('Pencere', 'Fenster'));
      if (close && !close.hasAttribute('aria-label') && !/\p{L}{2}/u.test(close.textContent)) close.setAttribute('aria-label', say('Kapat', 'Schließen'));
      if (!box.contains(document.activeElement)) { box.tabIndex = -1; box.style.outline = 'none'; box.focus({ preventScroll: true }); }
    } else if (at >= 0) {
      var before = opened.splice(at, 1)[0][1];
      if (before && before.isConnected && (box.contains(document.activeElement) || document.activeElement === document.body)) before.focus({ preventScroll: true });
    }
  }
  var watcher = new MutationObserver(function (changes) { changes.forEach(function (c) { check(c.target); }); });
  function windows(root) {
    var list = Array.prototype.slice.call(root.querySelectorAll(WINDOW));
    if (root.matches && root.matches(WINDOW)) list.push(root);
    list.forEach(function (box) {
      if (seen.has(box)) return;
      seen.add(box);
      watcher.observe(box, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
      check(box);
    });
  }
  document.addEventListener('keydown', function (event) {
    while (opened.length && !(opened[opened.length - 1][0].isConnected && visible(opened[opened.length - 1][0]))) opened.pop();
    var box = opened.length && opened[opened.length - 1][0];
    if (!box || document.querySelector('dialog[open]')) return; // a real <dialog> does all this itself
    if (event.key === 'Escape') {
      var close = box.querySelector(CLOSE);
      if (close) close.click(); else box.click(); // a click on the dark area closes most windows
    } else if (event.key === 'Tab') {
      var fields = Array.prototype.filter.call(box.querySelectorAll(FIELDS), function (e) { return e.getClientRects().length > 0; });
      if (!fields.length) return;
      var edge = event.shiftKey ? fields[0] : fields[fields.length - 1];
      if (document.activeElement === edge || !box.contains(document.activeElement) || document.activeElement === box) {
        event.preventDefault();
        (event.shiftKey ? fields[fields.length - 1] : fields[0]).focus();
      }
    }
  });

  document.addEventListener('DOMContentLoaded', function () {
    if (!document.body) return; // Safari: a page that is left from its head never gets a body
    reachable(document);
    windows(document);
    new MutationObserver(function (changes) {
      changes.forEach(function (c) { c.addedNodes.forEach(function (n) { if (n.nodeType === 1) { reachable(n); windows(n); } }); });
    }).observe(document.body, { childList: true, subtree: true });
  });

  // ── Report ──
  var REASONS = [
    ['fake', 'Sahte hesap veya ilan', 'Falsches Konto oder Inserat'], ['scam', 'Dolandırıcılık', 'Betrug'],
    ['harassment', 'Taciz, hakaret veya tehdit', 'Belästigung, Beleidigung oder Drohung'], ['inappropriate', 'Uygunsuz içerik', 'Unpassender Inhalt'],
    ['spam', 'Spam veya reklam', 'Spam oder Werbung'], ['wrong', 'Yanlış bilgi', 'Falsche Angaben'], ['other', 'Başka bir sebep', 'Anderer Grund'],
  ];
  window.bbReport = function (type, id) {
    return token(false).then(function (jwt) {
      if (!jwt) return window.bbLogin();
      var d = document.createElement('dialog');
      d.setAttribute('data-no-translate', '');
      d.setAttribute('aria-labelledby', 'bb-report-title');
      d.style.cssText = 'width:min(420px,calc(100vw - 32px));margin:auto;padding:24px;border:0;border-radius:18px;background:#fff;color:#1A1208;font:400 14px/1.5 "Instrument Sans",system-ui,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.3)';
      var field = 'display:block;width:100%;margin:4px 0 14px;padding:10px 12px;border:1.5px solid #C9BFB0;border-radius:9px;background:#fff;color:#1A1208;font:inherit;font-size:16px;box-sizing:border-box';
      var button = 'padding:11px 18px;border:0;border-radius:9px;font:inherit;font-weight:600;cursor:pointer;';
      var title = '<h2 id="bb-report-title" style="margin:0 0 4px;font-size:18px">' + say('Bildir', 'Melden') + '</h2>';
      d.innerHTML = '<form method="dialog">' + title
        + '<p style="margin:0 0 16px;color:#5C5142">' + say('Ekibimiz inceler. Bildirdiğin kişi kim olduğunu öğrenmez.', 'Unser Team prüft das. Die gemeldete Person erfährt nicht, wer sie gemeldet hat.') + '</p>'
        + '<label>' + say('Sebep', 'Grund') + '<select required style="' + field + '"><option value="">' + say('Seç…', 'Auswählen …') + '</option>'
        + REASONS.map(function (r) { return '<option value="' + r[0] + '">' + say(r[1], r[2]) + '</option>'; }).join('') + '</select></label>'
        + '<label>' + say('Ne oldu? (isteğe bağlı)', 'Was ist passiert? (freiwillig)') + '<textarea rows="4" maxlength="1000" style="' + field + 'resize:vertical"></textarea></label>'
        + '<p role="alert" style="margin:0 0 12px;color:#B00020;font-weight:600"></p><div style="display:flex;gap:10px;justify-content:flex-end">'
        + '<button type="button" style="' + button + 'background:#EFE9DF;color:#1A1208">' + say('Vazgeç', 'Abbrechen') + '</button>'
        + '<button type="submit" style="' + button + 'background:#B00020;color:#fff">' + say('Gönder', 'Senden') + '</button></div></form>';
      var form = d.querySelector('form'), cancel = d.querySelector('button[type=button]'), submit = d.querySelector('button[type=submit]'), note = d.querySelector('[role=alert]');
      cancel.addEventListener('click', function () { d.close(); });
      d.addEventListener('close', function () { d.remove(); });
      form.addEventListener('submit', function (event) {
        event.preventDefault();
        submit.disabled = true; note.textContent = '';
        window.bbRpc('bb_report', { p_type: type, p_id: String(id), p_reason: d.querySelector('select').value, p_details: d.querySelector('textarea').value.trim() || null }).then(function () {
          form.innerHTML = title + '<p role="status" style="margin:0 0 16px">' + say('Teşekkürler, bildirimin ulaştı.', 'Danke, deine Meldung ist angekommen.') + '</p><button type="button" style="' + button + 'background:#1A1208;color:#fff">' + say('Tamam', 'OK') + '</button>';
          form.querySelector('button').addEventListener('click', function () { d.close(); });
        }).catch(function (e) { note.textContent = e.message; submit.disabled = false; });
      });
      document.body.appendChild(d);
      d.showModal();
    });
  };

  // ── Year ──
  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('[data-bb-year]').forEach(function (e) { e.textContent = new Date().getFullYear(); });
  });

  // ── Robots ──
  var ROBOT_KEY = ''; // public "site key" from Cloudflare; the secret one belongs only into Supabase
  var robotScript = null;
  window.bbRobot = function (box) {
    var ticket = '', id = null, waiting = [];
    function give(t) { ticket = t || ''; waiting.splice(0).forEach(function (f) { f(ticket); }); }
    if (ROBOT_KEY && box) {
      robotScript = robotScript || new Promise(function (ok, no) {
        var s = document.createElement('script');
        s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        s.onload = ok; s.onerror = no;
        document.head.appendChild(s);
      });
      robotScript.then(function () {
        id = window.turnstile.render(box, { sitekey: ROBOT_KEY, language: window.BB_LANG || 'tr', callback: give,
          'expired-callback': function () { ticket = ''; window.turnstile.reset(id); }, 'error-callback': function () { give(''); } });
      }).catch(function () { give(''); });
    }
    return {
      token: function () {
        if (!ROBOT_KEY || ticket) return Promise.resolve(ticket);
        return new Promise(function (ok) { waiting.push(ok); setTimeout(function () { ok(ticket); }, 15000); });
      },
      reset: function () { ticket = ''; if (id !== null) window.turnstile.reset(id); },
    };
  };

  // ── Language ──
  document.addEventListener('DOMContentLoaded', function () {
    if (document.body && document.body.hasAttribute('data-yalniz-turkce') && localStorage.getItem('bb_lang') === 'de') {
      var note = document.createElement('p');
      note.lang = 'de'; note.textContent = 'Diese Seite gibt es zurzeit nur auf Türkisch.';
      note.style.cssText = 'margin:0;padding:10px 16px;background:#FFF4D6;color:#5C4400;font:14px/1.5 sans-serif;text-align:center';
      document.body.prepend(note);
    }
  });

  // ── Errors ──
  var reported = {}, count = 0;
  function report(message, file, line) {
    var text = String(message || '');
    if (count >= 5 || !/(^|\.)bizdenbize\.com$/.test(location.hostname)) return;
    if (!text || /^Script error|Failed to fetch|NetworkError|Load failed|AbortError|ResizeObserver/i.test(text)) return; // no network, or not our code
    if (file && file.indexOf(location.origin) !== 0) return;
    text = text.replace(/[^\s@]+@[^\s@]+/g, '<e-posta>').replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, '<id>').replace(/eyJ[\w.-]+/g, '<anahtar>').replace(/\d{5,}/g, '<sayı>').slice(0, 300);
    if (reported[text]) return;
    reported[text] = true; count++;
    var ua = navigator.userAgent;
    send(BASE + '/rest/v1/rpc/bb_log_error', {
      method: 'POST', keepalive: true, headers: { apikey: KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_page: location.pathname.slice(0, 80),
        p_message: text,
        p_place: (file ? file.replace(location.origin, '').split('?')[0] : '') + (line ? ':' + line : ''),
        p_browser: ((/(Edg|OPR|SamsungBrowser|Firefox|FxiOS|CriOS|Chrome|Version)\/(\d+)/.exec(ua) || [''])[0]) + (/Mobi/.test(ua) ? ' mobil' : ''),
      }),
    }).catch(function () { /* an error report must never cause an error */ });
  }
  window.addEventListener('error', function (e) { if (e.message) report(e.message, e.filename, e.lineno); });
  window.addEventListener('unhandledrejection', function (e) { report((e.reason && e.reason.message) || e.reason, '', 0); });
})();
