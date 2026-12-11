/* ============================================================
   BizdenBize — Gündem Spotlight (Vorstellungen: Uzman / İşletme)

   Redakteure legen in mahallem.html einen Gündem-Eintrag vom Typ
   kind = 'expert' oder 'business' an (Tabelle community_news, Feld
   ref_id = ID des Profils, sponsored = Reklam). Dieses Skript holt
   Name, Bild und Link LIVE aus dem Profil; ist das Profil nicht
   (mehr) aktiv / freigegeben, wird die Vorstellung nicht gezeigt.

   Benutzung (mahallem.html):
     var spots = await BBSpotlight.load(restBase, headers, newsRows);
     -> [{ kind, n, href, img, name, sub }]   (n = Gündem-Zeile)
   Angezeigt werden sie von popular.js (İşletmeler / Uzmanlar).
   Fehlt das Skript oder schlägt etwas fehl, bleibt der Bereich leer.
   ============================================================ */
(function () {
  'use strict';

  var ID_OK = /^[A-Za-z0-9_-]{1,64}$/;

  function https(u) { return (typeof u === 'string' && u.indexOf('https://') === 0) ? u : ''; }

  async function getJson(url, headers) {
    try { var r = await fetch(url, { headers: headers }); if (!r.ok) return []; var j = await r.json(); return Array.isArray(j) ? j : []; }
    catch (e) { return []; }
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
        img: https(b.logo_url) || https(b.image_url),
        name: b.name || '',
        sub: [b.category, b.city].filter(Boolean).join(' · ')
      };
    });
    return map;
  }

  async function loadExperts(rest, headers, ids) {
    if (!ids.length) return {};
    var list = ids.join(',');
    var res = await Promise.all([
      getJson(rest + 'expert_rating_summary?is_active=eq.true&expert_id=in.(' + list + ')&select=expert_id,first_name,last_name,title', headers),
      getJson(rest + 'experts?is_active=eq.true&id=in.(' + list + ')&select=id,profiles:profile_id(avatar_url)', headers)
    ]);
    var avatars = {};
    res[1].forEach(function (r) {
      avatars[String(r.id)] = r.profiles && !Array.isArray(r.profiles) ? https(r.profiles.avatar_url) : '';
    });
    var map = {};
    res[0].forEach(function (e) {
      var id = String(e.expert_id);
      map[id] = {
        href: 'expert-profile.html?id=' + encodeURIComponent(id),
        img: avatars[id] || '',
        name: ((e.first_name || '') + ' ' + (e.last_name || '')).trim() || 'Uzman',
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
      out.push({ kind: n.kind, n: n, href: p.href, img: p.img, name: p.name, sub: p.sub });
    });
    return out;
  }

  window.BBSpotlight = { load: load };
})();
