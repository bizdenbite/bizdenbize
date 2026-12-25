/* ============================================================
   BizdenBize — shared legal footer
   ------------------------------------------------------------
   Impressumspflicht: the Impressum has to be reachable from every
   page. Rather than pasting the same markup into 20+ files (which is
   how the nav avatar ended up broken on three pages), this injects it
   once from a single source.

   Add to any page with:  <script src="legal-footer.js" defer></script>

   Behaviour:
   - Does nothing if the footer of the page already links to legal.html,
     so it is safe to include everywhere.
   - Inherits the page's text colour, so it works on the cream pages
     and the dark ones (admin, abibot) without per-page styling.
   - Adds clearance for the mobile bottom tab bar where one exists,
     otherwise the links sit underneath it and can't be tapped.
   ============================================================ */
(function () {
  'use strict';

  function init() {
    // Skip only if a footer of the page already has a legal link. A legal link in the body copy does not
    // count (the legal pages link to each other), and neither does a footer without one: 11 pages had such a
    // footer and therefore no Impressum.
    if (document.querySelector('footer a[href*="legal.html"]')) return;
    if (document.getElementById('bb-legal-footer')) return;

    var LINKS = [
      ['legal.html#impressum', 'Impressum'],
      ['legal.html#privacy', 'Gizlilik'],
      ['legal.html#terms', 'Kullanım Şartları'],
      ['legal.html#cookies', 'Çerezler']
    ];

    var wrap = document.createElement('div');
    wrap.id = 'bb-legal-footer';

    // A bottom tab bar is fixed over the page; without clearance the
    // footer renders behind it and the links can't be reached.
    var hasTabBar = !!document.querySelector(
      '.bottom-tab-bar, .bottom-nav, .tabbar, #bottom-tab-bar, #bottom-nav'
    );

    wrap.style.cssText = [
      'margin-top:36px',
      'padding:18px 24px ' + (hasTabBar ? '86px' : '28px'),
      'border-top:1px solid currentColor',
      'display:flex',
      'flex-wrap:wrap',
      'gap:8px',
      'align-items:center',
      'justify-content:center',
      'font-size:12px',
      'line-height:1.6',
      'text-align:center',
      'opacity:.85'
    ].join(';');

    var frag = '';
    LINKS.forEach(function (l, i) {
      if (i) frag += '<span style="opacity:.5;">·</span>';
      frag += '<a href="' + l[0] + '" style="color:inherit;text-decoration:none;">' + l[1] + '</a>';
    });
    frag += '<span style="width:100%;font-size:11.5px;">© ' + new Date().getFullYear() + ' BizdenBize · Almanya’da hayat el ele daha kolay.</span>';
    wrap.innerHTML = frag;

    // Underline on hover only — keeps it quiet until you reach for it.
    wrap.querySelectorAll('a').forEach(function (a) {
      a.addEventListener('mouseenter', function () { a.style.textDecoration = 'underline'; });
      a.addEventListener('mouseleave', function () { a.style.textDecoration = 'none'; });
    });

    // Prefer an existing footer or main element so the links land inside
    // the page's own layout rather than after it.
    var host = document.querySelector('footer') || document.querySelector('main') || document.body;
    host.appendChild(wrap);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
