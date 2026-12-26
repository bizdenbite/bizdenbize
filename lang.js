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
    var show = function () { document.documentElement.style.visibility = ''; };
    window.bbLangFailed = show;
    setTimeout(show, 2500); // slow connection: better Turkish than an empty page
    document.write('<script src="lang-de.js" onerror="bbLangFailed()"><\/script>');
  }
  function build() {
    if (document.querySelector('.hl-switch, .bb-lang-sw')) return;
    var css = document.createElement('style');
    css.textContent =
      '.bb-lang-sw{display:inline-flex;background:rgba(0,0,0,.07);border-radius:999px;padding:3px;gap:2px;flex-shrink:0;margin:0 6px}' +
      '.bb-lang-sw button{border:0;background:transparent;display:inline-flex;align-items:center;padding:6px 9px;border-radius:999px;cursor:pointer;opacity:.5}' +
      '.bb-lang-sw button .bb-flag{display:block;border-radius:2px}' +
      '.bb-lang-sw button:hover{opacity:.85}' +
      '.bb-lang-sw button.on{background:#fff;opacity:1;box-shadow:0 1px 3px rgba(0,0,0,.15)}' +
      '.bb-lang-fixed{position:fixed;top:10px;right:10px;z-index:9998}' +
      '.bb-lang-by{display:flex;align-items:center;gap:6px;min-width:0}.bb-lang-by a{min-width:0;overflow:hidden;text-overflow:ellipsis}' +
      '@media(max-width:600px){.bb-lang-by a{white-space:nowrap}nav:has(>.bb-lang-by) :is(.nav-divider,.nav-title,.nav-primary-link,span[style]){display:none}}';
    document.head.appendChild(css);
    var w = document.createElement('div');
    w.className = 'bb-lang-sw'; w.setAttribute('role', 'group'); w.setAttribute('aria-label', 'Dil / Sprache');
    w.setAttribute('data-no-translate', '');
    w.innerHTML = '<button type="button" data-l="tr" aria-label="Türkçe" title="Türkçe">'+'<svg class="bb-flag" viewBox="0 0 30 20" width="22" height="15" aria-hidden="true" focusable="false"><rect width="30" height="20" rx="2.5" fill="#E30A17"/><circle cx="10.4" cy="10" r="5" fill="#fff"/><circle cx="11.7" cy="10" r="4" fill="#E30A17"/><polygon fill="#fff" points="15.20,7.30 15.85,9.11 17.77,9.17 16.25,10.34 16.79,12.18 15.20,11.10 13.61,12.18 14.15,10.34 12.63,9.17 14.55,9.11"/></svg>'+'</button><button type="button" data-l="de" aria-label="Deutsch" title="Deutsch">'+'<svg class="bb-flag" viewBox="0 0 30 20" width="22" height="15" aria-hidden="true" focusable="false"><clipPath id="bbdc2"><rect width="30" height="20" rx="2.5"/></clipPath><g clip-path="url(#bbdc2)"><rect width="30" height="7" fill="#000"/><rect y="6.67" width="30" height="6.67" fill="#DD0000"/><rect y="13.33" width="30" height="6.67" fill="#FFCE00"/></g></svg>'+'</button>';
    [].forEach.call(w.querySelectorAll('button'), function (b) {
      if (b.getAttribute('data-l') === lang) b.className = 'on';
      b.addEventListener('click', function () {
        if (b.getAttribute('data-l') === lang) return;
        set(b.getAttribute('data-l'));
        var here = new URL(location.href);
        if (here.searchParams.has('lang')) { here.searchParams.delete('lang'); location.replace(here.href); } // the address must not win over the button
        else location.reload();
      });
    });
    var host = document.querySelector('.nav-right') || document.querySelector('nav .nav-links');
    var link = host ? null : document.querySelector('nav > a:last-child:not(:first-child), header .bar > a:last-child');
    if (link) { // a bar with only a "back" or profile link: the switch stands next to it, not on top of it
      host = document.createElement('span'); host.className = 'bb-lang-by';
      link.parentNode.insertBefore(host, link); host.appendChild(link);
    }
    if (host) host.insertBefore(w, host.firstChild);
    else { w.className += ' bb-lang-fixed'; document.body.appendChild(w); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();
