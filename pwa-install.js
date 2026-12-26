/* ============================================================
   BizdenBize — gemeinsamer Installationshinweis (PWA)
   Wird von site-footer.js geladen. Ersetzt die acht einzeln
   kopierten Banner. Registriert auch den Service Worker.
   - Android/Chrome/Edge: Button "Yükle" löst die Installation aus.
   - iPhone/iPad (Safari): Anleitung "Paylaş → Ana Ekrana Ekle".
   - Nicht in der installierten App, nicht auf login/onboarding.
   - ✕ merkt sich die Entscheidung 14 Tage.
   ============================================================ */
(function () {
  'use strict';
  if (window.__bbPwa) return; window.__bbPwa = true;

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () {});
    });
  }

  var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  if (standalone) return;
  if (/(login|onboarding|offline)\.html$/.test(location.pathname)) return;

  var KEY = 'bb_pwa_dismissed', DAYS = 14;
  function dismissed() { try { var t = +localStorage.getItem(KEY); return t && Date.now() - t < DAYS * 864e5; } catch (e) { return false; } }
  function remember() { try { localStorage.setItem(KEY, String(Date.now())); } catch (e) {} }
  if (dismissed()) return;

  var de = false; try { de = localStorage.getItem('bb_lang') === 'de'; } catch (e) {}
  var T = de
    ? { title: 'BizdenBize auf dem Startbildschirm', sub: 'Öffnet sich wie eine App, ohne App-Store.', btn: 'Installieren', ios: 'Tippe unten in Safari auf „Teilen“ ⎙ und wähle „Zum Home-Bildschirm“.', close: 'Schließen' }
    : { title: 'BizdenBize’yi ana ekrana ekle', sub: 'Uygulama gibi açılır, mağazadan indirmen gerekmez.', btn: 'Yükle', ios: 'Safari’de alttaki Paylaş ⎙ simgesine dokun, sonra “Ana Ekrana Ekle”yi seç.', close: 'Kapat' };

  var ua = navigator.userAgent;
  var isIOS = /iPhone|iPad|iPod/.test(ua) && !window.MSStream;
  var isIOSSafari = isIOS && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  var deferred = null, shown = false;

  function show(mode) {
    if (shown || !document.body) return; shown = true;
    var b = document.createElement('div');
    b.id = 'bb-pwa-banner'; b.setAttribute('role', 'dialog'); b.setAttribute('aria-label', T.title);
    b.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;background:#003399;color:#fff;border-radius:14px;padding:12px 14px;display:flex;align-items:center;gap:12px;box-shadow:0 6px 24px rgba(0,0,0,.28);font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;';
    var img = document.createElement('img'); img.src = '/icons/icon-96.png'; img.alt = ''; img.style.cssText = 'width:44px;height:44px;border-radius:10px;flex-shrink:0;';
    var box = document.createElement('div'); box.style.cssText = 'flex:1;min-width:0;';
    var t = document.createElement('div'); t.textContent = T.title; t.style.cssText = 'font-size:14px;font-weight:700;';
    var s = document.createElement('div'); s.textContent = mode === 'ios' ? T.ios : T.sub; s.style.cssText = 'font-size:12px;opacity:.85;margin-top:2px;line-height:1.4;';
    box.appendChild(t); box.appendChild(s);
    b.appendChild(img); b.appendChild(box);
    if (mode === 'prompt') {
      var i = document.createElement('button'); i.type = 'button'; i.textContent = T.btn;
      i.style.cssText = 'background:#FFCC00;color:#1A1208;border:0;border-radius:8px;padding:9px 16px;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap;';
      i.onclick = function () {
        b.remove(); if (!deferred) return;
        deferred.prompt();
        deferred.userChoice.then(function (r) { if (r && r.outcome !== 'accepted') remember(); }).catch(function () {});
        deferred = null;
      };
      b.appendChild(i);
    }
    var x = document.createElement('button'); x.type = 'button'; x.textContent = '✕'; x.setAttribute('aria-label', T.close);
    x.style.cssText = 'background:rgba(255,255,255,.15);color:#fff;border:0;border-radius:8px;padding:8px 10px;font-size:15px;cursor:pointer;flex-shrink:0;';
    x.onclick = function () { remember(); b.remove(); };
    b.appendChild(x);
    document.body.appendChild(b);
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); deferred = e;
    setTimeout(function () { show('prompt'); }, 4000);
  });
  window.addEventListener('appinstalled', function () {
    var b = document.getElementById('bb-pwa-banner'); if (b) b.remove(); deferred = null; remember();
  });
  if (isIOSSafari) setTimeout(function () { show('ios'); }, 6000);
})();
