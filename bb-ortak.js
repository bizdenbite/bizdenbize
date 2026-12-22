/* BizdenBize — helpers shared by all pages.
   First script in <head>:  <script src="bb-ortak.js"></script>

   Text and addresses that come from a member or from the database
     escBB(v)    before it goes into HTML
     bbUrl(v)    web address, only https:// (else ''). In a template: escBB(bbUrl(x))
     bbLink(v)   like bbUrl, and also pages of this site (messages.html?c=1)
     bbId(v)     id inside onclick="f('…')": letters, digits, - and _ only
   Numbers, dates, search
     bbNum(v)    "45.000" → 45000, "1.200,50" → 1200.5, empty → null, not a number → NaN
     bbDate(d,o) date in the language of the page
     bbFold(v)   for comparing in a search: İ/i/ı, ş/s, capital letters are all the same
   Photos
     bbImage(f)  smaller copy (longest side 1600 px) as JPEG; the place where it was taken is gone
   Login
     Every request to the database leaves with a valid token: an old one is renewed first.
     bbToken()   the valid token, or ''
     bbClear()   forgets everything personal in this browser, keeps the language
     bbLogout(to, everywhere)
   Robots
     var r = bbRobot(element)   shows the check of Cloudflare Turnstile in this element (nothing while ROBOT_KEY is empty)
     r.token()                  promise of the ticket for one request ('' without a key); r.reset() after every use
   Errors
     JavaScript errors of a page are written to the table client_errors, without personal data.
   Year
     <span data-bb-year>2026</span> shows the current year.
   Keyboard
     An element with onclick="…" that is no button or link gets into the Tab order; Enter and Space press it.
     Better still: write a <button>. */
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
    if (/^\/?[a-z0-9-]+(\.html)?([?#][\w\-=&%.~+/:]*)?$/i.test(s)) return s;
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

  // ── Login ──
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
  function isOld(jwt) {
    try { return JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000 < Date.now() + 15000; } catch (e) { return false; }
  }
  window.bbToken = function () { return token(false); };

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : input instanceof URL ? input.href : '';
    if (url.indexOf(BASE + '/') !== 0 || url.indexOf(BASE + '/auth/') === 0) return send(input, init);
    var headers = new Headers((init && init.headers) || {});
    var old = (headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (old.split('.').length !== 3) return send(input, init); // the public key, not a member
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
    if (document.getElementById('bb-session-ended') || /(^|\/)login(\.html)?$/.test(location.pathname)) return;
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
  window.bbLogout = function (to, everywhere) {
    return supabase()
      .then(function (c) { return c.auth.signOut({ scope: everywhere ? 'global' : 'local' }); })
      .catch(function () { /* offline: forget the login here anyway */ })
      .then(function () { window.bbClear(); location.replace(to || '/login.html'); });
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
  document.addEventListener('DOMContentLoaded', function () {
    reachable(document);
    new MutationObserver(function (changes) {
      changes.forEach(function (c) { c.addedNodes.forEach(function (n) { if (n.nodeType === 1) reachable(n); }); });
    }).observe(document.body, { childList: true, subtree: true });
  });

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
