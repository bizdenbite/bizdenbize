/* BizdenBize — Sprachwahl TR | DE für alle Seiten.
   Speicher: localStorage 'bb_lang' ('tr' oder 'de'); Link-Parameter ?lang=de|tr.
   Türkisch ist der Standard. Für Deutsch wird lang-de.js nachgeladen. */
(function () {
  var KEY = 'bb_lang';
  function get() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function set(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }
  var q = /[?&]lang=(de|tr)\b/.exec(location.search);
  if (q) set(q[1]);
  var lang = get() === 'de' ? 'de' : 'tr';
  window.BB_LANG = lang;
  document.documentElement.lang = lang;
  if (lang === 'de') {
    document.documentElement.style.visibility = 'hidden';
    document.write('<script src="lang-de.js"><\/script>');
  }
  function build() {
    if (document.querySelector('.hl-switch, .bb-lang-sw')) return;
    var css = document.createElement('style');
    css.textContent =
      '.bb-lang-sw{display:inline-flex;background:rgba(0,0,0,.07);border-radius:999px;padding:3px;gap:2px;flex-shrink:0;margin:0 6px}' +
      '.bb-lang-sw button{border:0;background:transparent;font:700 11px/1 inherit;font-family:inherit;letter-spacing:.06em;color:#7a6f60;padding:6px 9px;border-radius:999px;cursor:pointer}' +
      '.bb-lang-sw button.on{background:#fff;color:#1A1208;box-shadow:0 1px 3px rgba(0,0,0,.15)}' +
      '.bb-lang-fixed{position:fixed;top:10px;right:10px;z-index:9998}';
    document.head.appendChild(css);
    var w = document.createElement('div');
    w.className = 'bb-lang-sw'; w.setAttribute('role', 'group'); w.setAttribute('aria-label', 'Dil / Sprache');
    w.setAttribute('data-no-translate', '');
    w.innerHTML = '<button type="button" data-l="tr" aria-label="Türkçe">TR</button><button type="button" data-l="de" aria-label="Deutsch">DE</button>';
    [].forEach.call(w.querySelectorAll('button'), function (b) {
      if (b.getAttribute('data-l') === lang) b.className = 'on';
      b.addEventListener('click', function () {
        if (b.getAttribute('data-l') === lang) return;
        set(b.getAttribute('data-l'));
        location.reload();
      });
    });
    var host = document.querySelector('.nav-right') || document.querySelector('nav .nav-links');
    if (host) host.insertBefore(w, host.firstChild);
    else { w.className += ' bb-lang-fixed'; document.body.appendChild(w); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();
