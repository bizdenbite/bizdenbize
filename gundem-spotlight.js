/* ============================================================
   BizdenBize — Gündem Spotlight (Vorstellungen: Uzman / İşletme)

   Redakteure legen in mahallem.html einen Gündem-Eintrag vom Typ
   kind = 'expert' oder 'business' an (Tabelle community_news, Feld
   ref_id = ID des Profils, sponsored = Reklam). Dieses Skript holt
   Name, Bild und Link LIVE aus dem Profil; ist das Profil nicht
   (mehr) aktiv / freigegeben, wird die Vorstellung nicht gezeigt.

   Benutzung (mahallem.html):
     var spots = await BBSpotlight.load(restBase, headers, newsRows);
     -> [{ kind, n, href, img, name, sub, category, city }]   (n = Gündem-Zeile; Uzman: sub, İşletme: category und city)
   Angezeigt werden sie von popular.js (İşletmeler / Uzmanlar).
   Schlägt eine Abfrage fehl, schlägt load() fehl; popular.js zeigt dann nur die neuesten.
   ============================================================ */
(function () {
  'use strict';

  var ID_OK = /^[A-Za-z0-9_-]{1,64}$/;

  async function getJson(url, headers) {
    var r = await fetch(url, { headers: headers });
    if (!r.ok) throw new Error(url.split('?')[0] + ': HTTP ' + r.status);
    return r.json();
  }

  function idsOf(rows, kind) {
    var seen = {};
    return rows.filter(function (n) { return n && n.kind === kind && n.ref_id != null; })
      .map(function (n) { return String(n.ref_id); })
      .filter(function (id) { if (!ID_OK.test(id) || seen[id]) return false; seen[id] = 1; return true; });
  }

  async function loadBusinesses(rest, headers, ids) {
    if (!ids.length) return {};
    var rows = await getJson(rest + 'businesses?status=eq.approved&id=in.(' + ids.join(',') + ')&select=id,name,category,city,logo_url,image_url', headers);
    var map = {};
    rows.forEach(function (b) {
      map[String(b.id)] = {
        href: 'business-detail.html?id=' + encodeURIComponent(b.id),
        img: bbUrl(b.logo_url) || bbUrl(b.image_url),
        name: b.name || '',
        category: b.category, city: b.city
      };
    });
    return map;
  }

  async function loadExperts(rest, headers, ids) {
    if (!ids.length) return {};
    var rows = await getJson(rest + 'experts_public?id=in.(' + ids.join(',') + ')&select=id,first_name,last_name,title,avatar_url', headers);
    var map = {};
    rows.forEach(function (e) {
      map[String(e.id)] = {
        href: 'expert-profile.html?id=' + encodeURIComponent(e.id),
        img: bbUrl(e.avatar_url),
        name: ((e.first_name || '') + ' ' + (e.last_name || '')).trim() || '—',
        sub: e.title || ''
      };
    });
    return map;
  }

  async function load(rest, headers, rows) {
    rows = Array.isArray(rows) ? rows : [];
    if (!rows.length) return [];
    var maps = await Promise.all([
      loadBusinesses(rest, headers, idsOf(rows, 'business')),
      loadExperts(rest, headers, idsOf(rows, 'expert'))
    ]);
    var out = [], seen = {};
    rows.forEach(function (n) {
      if (!n || n.ref_id == null) return;
      var map = n.kind === 'business' ? maps[0] : n.kind === 'expert' ? maps[1] : null;
      var p = map && map[String(n.ref_id)];
      var key = n.kind + ':' + n.ref_id;
      if (!p || seen[key]) return;
      seen[key] = 1;
      out.push({ kind: n.kind, n: n, href: p.href, img: p.img, name: p.name, sub: p.sub, category: p.category, city: p.city });
    });
    return out;
  }

  window.BBSpotlight = { load: load };
})();
