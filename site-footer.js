/* ============================================================
   BizdenBize — shared site footer
   ------------------------------------------------------------
   The footer was hand-copied into 17 pages and had drifted badly:
   four different background colours, © 2025 on eleven pages and
   © 2026 on three, different link sets per page, and a slogan
   saying "Avrupa" while the platform launches Germany-first.

   One definition, injected everywhere:
     <script src="site-footer.js" defer></script>

   Behaviour:
   - Replaces an existing <footer> if the page has one, otherwise
     appends. So a page can be migrated by adding the tag alone.
   - Skips pages that opt out with <body data-no-footer> (the chat
     and admin layouts, where a page-bottom footer is never visible).
   - Self-contained inline styles: no dependency on per-page CSS.
   - Carries the descriptor line "Almanya’daki güvenilir Türklerin Dijital Mahallesi".
   ============================================================ */
(function () {
  'use strict';

  // ── Keşfet menüsü ──────────────────────────────────────────
  // Menü kendi dosyasında (site-kesfet.js). Neden BURADAN
  // yükleniyor: bu dosya zaten 29 sayfada var, menünün olduğu
  // sayfaların hepsini kapsıyor. Aksi halde aynı script etiketi
  // 20 sayfaya elle eklenecekti — menünün 40 yere kopyalanmış
  // olmasının sebebi de tam olarak buydu.
  // Bir sayfaya doğrudan eklemek istersen:
  //   <script src="site-kesfet.js" defer></script>
  // İki kez yüklenmesi sorun değil, dosya kendini bir kez kurar.
  if (!document.querySelector('script[src*="site-kesfet.js"]')) {
    var k = document.createElement('script');
    k.src = 'site-kesfet.js';
    k.defer = true;
    document.head.appendChild(k);
  }

  // ── PWA: Installationshinweis + Service Worker (pwa-install.js) ──
  if (!document.querySelector('script[src*="pwa-install.js"]')) {
    var pw = document.createElement('script');
    pw.src = 'pwa-install.js';
    pw.defer = true;
    document.head.appendChild(pw);
  }

  // ── Favicon ────────────────────────────────────────────────
  // Sekme simgesi tek yerden gelir (bu dosya zaten çoğu sayfada var).
  // Sayfada kendi favicon'u varsa dokunmaz. Dosyalar icons/ klasöründe.
  if (!document.querySelector('link[rel~="icon"]')) {
    var fi = document.createElement('link');
    fi.rel = 'icon'; fi.type = 'image/png'; fi.sizes = '96x96';
    fi.href = 'icons/icon-96.png';
    document.head.appendChild(fi);
  }
  if (!document.querySelector('link[rel="apple-touch-icon"]')) {
    var ai = document.createElement('link');
    ai.rel = 'apple-touch-icon'; ai.href = 'icons/bb-180.png';
    document.head.appendChild(ai);
  }

  var YEAR = new Date().getFullYear();

  var PLATFORM = [
    ['mahallem.html',    '🏘️ Mahallem'],
    ['classifieds.html', '🛍️ İlanlar'],
    ['events.html',      '🎉 Etkinlikler'],
    ['business.html',    '🏢 İşletmeler'],
    ['uzmanlar.html',    '👨‍⚖️ Uzmanlar'],
    ['is-guc.html',      '💼 İş Ver & Bul'],
    ['ev-takasi.html',   '🏡 Tatil Takası'],
    ['akademi.html',     '🎓 Akademi'],
    ['blog.html',        '✍️ Görüşler'],
    ['abibot.html',      '🤖 AbiBOT']
  ];

  var DESTEK = [
    ['hakkimizda.html', 'Hakkımızda'],
    ['sss.html',        'SSS'],
    ['iletisim.html',   'İletişim'],
    ['mailto:support@bizdenbize.com', 'support@bizdenbize.com'],
    ['abibot.html',     "🤖 AbiBOT'a Sor"]
  ];

  // All four core documents live in legal.html as tabs. The standalone
  // gizlilik/kullanim-kosullari/cerez-politikasi pages are now redirect stubs
  // kept only for old links; point straight at the anchors so members do not
  // take a redirect hop, and so the two copies cannot drift apart again.
  var YASAL = [
    ['legal.html#privacy',           'Gizlilik Politikası'],
    ['legal.html#terms',             'Kullanım Şartları'],
    ['legal.html#cookies',           'Çerez Politikası'],
    ['legal.html#impressum',         'Impressum'],
    ['legal.html#section-listings',  'İlan Kuralları'],
    ['ucretlendirme.html',           'Ücretlendirme']
  ];

  // Eigene Konten (Stand 28.11.2026). Falls später ein Benutzername für
  // Facebook gesetzt wird: https://facebook.com/BENUTZERNAME eintragen.
  var SOCIAL = [
    ['https://instagram.com/bizdenbize_almanya', 'Instagram', '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="#fff" stroke="none"/></svg>'],
    // TikTok: erst wieder eintragen, wenn das Konto fertig ist:
    // ['https://www.tiktok.com/@bizdenbize_almanya', 'TikTok', '🎵'],
    ['https://www.facebook.com/profile.php?id=61596800200548', 'Facebook', '<svg width="18" height="18" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M13.5 21v-7.5h2.5l.5-3h-3V8.6c0-.9.3-1.5 1.6-1.5H16.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.400-3.8 3.900v2.300H8v3h2.500V21h3z"/></svg>']
  ];

  function col(title, items) {
    return '<div><div style="font-size:11px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;' +
      'color:rgba(255,255,255,.7);margin-bottom:14px;">' + title + '</div>' +
      items.map(function (l) {
        return '<a href="' + l[0] + '" style="display:block;font-size:13px;color:rgba(255,255,255,.75);' +
          'text-decoration:none;margin-bottom:9px;line-height:1.4;" ' +
          'onmouseover="this.style.color=\'#fff\'" ' +
          'onmouseout="this.style.color=\'rgba(255,255,255,.75)\'">' + l[1] + '</a>';
      }).join('') + '</div>';
  }

  function build() {
    var el = document.createElement('footer');
    el.id = 'bb-site-footer';
    // display/flex/grid are forced: several pages style the <footer> ELEMENT
    // themselves (index has `footer{flex-direction:column}`), and the injected
    // footer would otherwise inherit it and lay out sideways. grid-column
    // covers pages whose <body> is itself a grid (login).
    el.style.cssText = 'display:block;flex-direction:initial;align-items:initial;text-align:left;' +
      'grid-column:1/-1;width:100%;box-sizing:border-box;' +
      'background:var(--deep, #002266);color:#fff;padding:56px 24px 28px;margin-top:56px;';

    el.innerHTML =
      '<div style="max-width:1160px;margin:0 auto;display:grid;grid-template-columns:1.6fr 1fr 1fr 1fr;gap:40px;">' +

        '<div>' +
          '<a href="index.html" style="text-decoration:none;display:inline-block;margin-bottom:14px;">' +
            '<span style="display:inline-block;background:#003399;padding:4px 9px 5px;border-radius:5px;' +
            'font-family:Georgia,\'Times New Roman\',serif;font-weight:700;font-size:22px;line-height:1;' +
            'letter-spacing:-.3px;color:#FFCC00;white-space:nowrap;">Bizden<span style="color:#FFFFFF;">Bize</span></span>' +
          '</a>' +
          // Germany-first: the old copy said "Avrupa'daki Türk topluluğu",
          // which promised a reach the platform doesn't have yet.
          '<p style="font-size:13px;color:rgba(255,255,255,.75);line-height:1.7;max-width:320px;margin:0 0 18px;">' +
            'Almanya\'daki güvenilir Türklerin Dijital Mahallesi. ' +
            'Komşunla bağlan, bilgine ulaş, işini bul.</p>' +
          '<div style="display:flex;gap:8px;">' +
            SOCIAL.map(function (s) {
              return '<a href="' + s[0] + '" target="_blank" rel="noopener" title="' + s[1] + '" ' +
                'style="width:34px;height:34px;border-radius:9px;background:rgba(255,255,255,.08);' +
                'display:flex;align-items:center;justify-content:center;text-decoration:none;font-size:15px;">' +
                s[2] + '</a>';
            }).join('') +
          '</div>' +
        '</div>' +

        col('Platform', PLATFORM) +
        col('Destek', DESTEK) +
        col('Yasal', YASAL) +
      '</div>' +

      '<div style="max-width:1160px;margin:36px auto 0;padding-top:20px;border-top:1px solid rgba(255,255,255,.1);' +
        'display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;font-size:12px;color:rgba(255,255,255,.7);">' +
        '<span>© ' + YEAR + ' BizdenBize · Almanya\'daki güvenilir Türklerin Dijital Mahallesi.</span>' +
        '<span>BizdenBize bu platformdaki üçüncü taraf içerik ve ilanlardan sorumlu değildir.</span>' +
      '</div>' +

      '<style>@media(max-width:820px){#bb-site-footer > div:first-child{grid-template-columns:1fr 1fr!important;gap:28px!important;}}' +
      '@media(max-width:520px){#bb-site-footer > div:first-child{grid-template-columns:1fr!important;}}</style>';

    return el;
  }

  function init() {
    if (document.body.hasAttribute('data-no-footer')) return;
    if (document.getElementById('bb-site-footer')) return;

    var existing = document.querySelector('footer');
    if (existing) {
      existing.parentNode.replaceChild(build(), existing);
    } else {
      document.body.appendChild(build());
    }

    // legal-footer.js appends a links-only strip on pages with no footer.
    // Once this runs there IS a footer, so remove the duplicate.
    var strip = document.getElementById('bb-legal-footer');
    if (strip) strip.remove();

    // Ana sayfa kendi çevirisini taşır ve lang.js yüklemez: Almanca seçiliyse alt bölüm için sözlük burada yüklenir.
    var german = false; try { german = localStorage.getItem('bb_lang') === 'de'; } catch (e) {}
    if (german && !window.BB_LANG) {
      var words = document.createElement('script'); words.src = 'lang-de.js'; document.head.appendChild(words);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
