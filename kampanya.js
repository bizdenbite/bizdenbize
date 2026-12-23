/* ============================================================
   BizdenBize — Kampanyalar (Rabatt- und Aktionsangebote von Betrieben)

   Gemeinsamer Baustein für mahallem.html (Reiter "Kampanyalar") und
   kampanyalar.html. Daten: Tabelle public.campaigns (kampanyalar.sql).
   Name und Logo des Betriebs kommen LIVE aus public.businesses; ist
   der Betrieb nicht (mehr) freigegeben, wird die Kampanya nicht gezeigt.

   Kennzeichnung (Werbung): sponsored = true -> "Anzeige / Reklam" (Deutsch: "Anzeige").

   Benutzung:
     var items = await BBCampaigns.load(restBase, headers, 4);   // höchstens 4; ohne Zahl alle
     BBCampaigns.rows(items, lang, { editor, max })   // kompakte Zeilen (Mahallem)
     BBCampaigns.tiles(items, lang, {})               // große Karten (Seite)
   Können sie nicht geladen werden, schlägt load() fehl: so sieht ein
   Fehler nie aus wie "keine Kampanya".
   ============================================================ */
(function () {
  'use strict';

  var T = {
    tr: { pill: 'KAMPANYA', ad: 'Anzeige / Reklam', go: 'Fırsatı gör →', until: 'Son gün: ', del: 'Kaldır', locale: 'tr-TR' },
    de: { pill: 'AKTION', ad: 'Anzeige', go: 'Zum Angebot →', until: 'Gültig bis: ', del: 'Entfernen', locale: 'de-DE' }
  };
  var COLORS = ['#D42B2B', '#003399', '#1E7B4B', '#897234', '#185FA5', '#7B4B8C'];
  var ID_OK = /^[A-Za-z0-9_-]{1,64}$/;

  function langOf(l) { return l === 'de' ? 'de' : 'tr'; }
  function pick(lang, de, tr) { return lang === 'de' ? (de || tr) : (tr || de); }
  function fmt(d, loc) { try { return new Date(d).toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } }

  function css() {
    if (document.getElementById('bbc-style')) return;
    var st = document.createElement('style');
    st.id = 'bbc-style';
    st.textContent =
      /* kompakte Zeilen */
      '.bbc-row{display:flex;gap:10px;align-items:center;padding:6px 0;text-decoration:none;color:inherit}' +
      '.bbc-th{flex:0 0 38px;width:38px;height:38px;border-radius:50%;overflow:hidden;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:15px;background:#C9A84C}' +
      '.bbc-th img{width:100%;height:100%;object-fit:cover;background:#fff}' +
      '.bbc-rb{flex:1;min-width:0;display:flex;flex-direction:column}' +
      '.bbc-rt{font-size:14px;font-weight:600;color:#1A1208;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.bbc-rs{font-size:12px;color:#6B5E4E;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.bbc-bd{flex:0 0 auto;font-size:12px;font-weight:800;color:#fff;background:#D42B2B;border-radius:8px;padding:3px 8px;white-space:nowrap}' +
      '.bbc-ad{display:inline-block;font-size:10px;font-weight:700;background:#FDE8E8;color:#B0241F;border-radius:8px;padding:1px 6px;margin-left:6px;vertical-align:1px}' +
      '.bbc-x{border:0;background:none;color:#6B5E4E;cursor:pointer;font-size:14px;padding:2px 6px}' +
      '.bbc-row:hover .bbc-rt{color:#B5451B}' +
      /* große Karten */
      '.bbc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px}' +
      '.bbc-tile{background:#fff;border:1px solid rgba(212,197,169,.6);border-radius:14px;overflow:hidden;display:flex;flex-direction:column;position:relative}' +
      '.bbc-top{background:linear-gradient(135deg,#D42B2B,#8F1C1C);color:#fff;text-align:center;padding:16px 12px 34px;position:relative}' +
      '.bbc-pill{display:inline-block;font-size:10px;font-weight:700;letter-spacing:.08em;background:rgba(255,255,255,.22);border-radius:12px;padding:3px 10px}' +
      '.bbc-badge{font-family:"Playfair Display",serif;font-size:38px;font-weight:900;line-height:1.1;margin-top:8px;overflow-wrap:anywhere}' +
      '.bbc-logo{width:46px;height:46px;border-radius:50%;border:3px solid #fff;margin:-23px auto 0;overflow:hidden;background:#C9A84C;color:#fff;font-weight:700;display:flex;align-items:center;justify-content:center;position:relative;z-index:1}' +
      '.bbc-logo img{width:100%;height:100%;object-fit:cover;background:#fff}' +
      '.bbc-body{padding:8px 16px 16px;text-align:center;display:flex;flex-direction:column;flex:1}' +
      '.bbc-biz{font-size:13px;color:#6B5E4E}' +
      '.bbc-title{font-size:15px;font-weight:700;color:#1A1208;line-height:1.35;margin-top:2px;overflow-wrap:anywhere}' +
      '.bbc-desc{font-size:13px;color:#4a3f33;line-height:1.5;margin-top:6px;overflow-wrap:anywhere}' +
      '.bbc-go{display:inline-block;align-self:center;margin-top:12px;font-size:12.5px;font-weight:700;color:#B0241F;background:#FDE8E8;border-radius:14px;padding:6px 14px;text-decoration:none}' +
      '.bbc-until{font-size:11px;color:#6B5E4E;margin-top:8px}' +
      '.bbc-tile .bbc-x{position:absolute;top:6px;right:8px;color:#fff}';
    document.head.appendChild(st);
  }

  async function getJson(url, headers) {
    var r = await fetch(url, { headers: headers });
    if (!r.ok) throw new Error(url.split('?')[0] + ': HTTP ' + r.status);
    return r.json();
  }

  async function load(rest, headers, max) {
    var now = new Date().toISOString();
    // a few more than are shown: a campaign disappears when its business is no longer approved
    var rows = await getJson(rest + 'campaigns?select=id,business_id,badge,title_tr,title_de,description_tr,description_de,sponsored,expires_at'
      + '&starts_at=lte.' + now + '&expires_at=gt.' + now + '&order=pinned.desc,created_at.desc&limit=' + (max ? max * 3 : 100), headers);
    rows = rows.filter(function (c) { return ID_OK.test(String(c.business_id || '')); });
    if (!rows.length) return [];
    var ids = []; rows.forEach(function (c) { if (ids.indexOf(c.business_id) < 0) ids.push(c.business_id); });
    var biz = await getJson(rest + 'businesses?status=eq.approved&id=in.(' + ids.join(',') + ')&select=id,name,logo_url,image_url', headers);
    var map = {}; biz.forEach(function (b) { map[String(b.id)] = b; });
    var out = [];
    rows.forEach(function (c) {
      var b = map[String(c.business_id)];
      if (!b) return;
      out.push({ c: c, name: b.name || '', logo: bbUrl(b.logo_url) || bbUrl(b.image_url),
                 href: 'business-detail.html?id=' + encodeURIComponent(c.business_id) });
    });
    return max ? out.slice(0, max) : out;
  }

  function logo(it, cls) {
    var col = COLORS[(it.name.charCodeAt(0) || 0) % COLORS.length];
    return it.logo
      ? '<span class="' + cls + '"><img src="' + escBB(it.logo) + '" alt="" loading="lazy"></span>'
      : '<span class="' + cls + '" style="background:' + col + '">' + escBB((it.name.trim()[0] || '?').toUpperCase()) + '</span>';
  }

  function rows(items, lang, opts) {
    css();
    lang = langOf(lang);
    var X = T[lang], editor = !!(opts && opts.editor), max = (opts && opts.max) || 0;
    var list = max ? items.slice(0, max) : items;
    return list.map(function (it) {
      var c = it.c, title = pick(lang, c.title_de, c.title_tr);
      return '<div style="display:flex;align-items:center">'
        + '<a class="bbc-row" style="flex:1;min-width:0" href="' + escBB(it.href) + '">' + logo(it, 'bbc-th')
        + '<span class="bbc-rb"><span class="bbc-rt">' + escBB(title) + (c.sponsored ? '<span class="bbc-ad">' + escBB(X.ad) + '</span>' : '') + '</span>'
        + '<span class="bbc-rs">' + escBB(it.name) + '</span></span>'
        + (c.badge ? '<span class="bbc-bd">' + escBB(c.badge) + '</span>' : '') + '</a>'
        + (editor ? '<button type="button" class="bbc-x" data-cdel="' + escBB(c.id) + '" title="' + escBB(X.del) + '" aria-label="' + escBB(X.del) + '">✕</button>' : '')
        + '</div>';
    }).join('');
  }

  function tiles(items, lang, opts) {
    css();
    lang = langOf(lang);
    var X = T[lang];
    return '<div class="bbc-grid">' + items.map(function (it) {
      var c = it.c, title = pick(lang, c.title_de, c.title_tr), desc = pick(lang, c.description_de, c.description_tr);
      return '<article class="bbc-tile">'
        + '<div class="bbc-top"><span class="bbc-pill">' + escBB(X.pill) + '</span>' + (c.sponsored ? '<span class="bbc-ad" style="background:rgba(255,255,255,.9)">' + escBB(X.ad) + '</span>' : '')
        + (c.badge ? '<div class="bbc-badge">' + escBB(c.badge) + '</div>' : '') + '</div>'
        + logo(it, 'bbc-logo')
        + '<div class="bbc-body"><div class="bbc-biz">' + escBB(it.name) + '</div>'
        + '<div class="bbc-title">' + escBB(title) + '</div>'
        + (desc ? '<div class="bbc-desc">' + escBB(desc) + '</div>' : '')
        + '<a class="bbc-go" href="' + escBB(it.href) + '">' + escBB(X.go) + '</a>'
        + '<div class="bbc-until">' + escBB(X.until + fmt(c.expires_at, X.locale)) + '</div></div>'
        + (opts && opts.editor ? '<button type="button" class="bbc-x" data-cdel="' + escBB(c.id) + '" title="' + escBB(X.del) + '" aria-label="' + escBB(X.del) + '">✕</button>' : '')
        + '</article>';
    }).join('') + '</div>';
  }

  window.BBCampaigns = { T: T, load: load, rows: rows, tiles: tiles };
})();
