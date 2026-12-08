/* ============================================================
   BizdenBize — "Popüler" / "Beliebt" Reiter-Block (Mahallem) + Gruppen
   Reiter: Kampanyalar | İşletmeler | Uzmanlar | Gruppen
   Anlegen (Kampanya, Gruppe) nur für Admin (RLS in kampanyalar.sql / gruppen.sql).
   Jeder Bereich lädt unabhängig; Fehler = leerer Reiter, nie ein kaputtes Layout.

   BBPopular.mount(box, { rest, headers, lang, isAdmin, write })
   BBPopular.loadGroups(rest, headers) / groupTiles(groups, lang, admin)
   ============================================================ */
(function () {
  'use strict';
  var T = {
    tr: { camp: 'Kampanyalar', biz: 'İşletmeler', exp: 'Uzmanlar', ev: 'Etkinlikler', ls: 'İlanlar', grp: 'Gruplar', newHead: '🆕 Yeni Eklenenler', campHead: '🏷️ Kampanyalar', ad: 'Reklam', pick: 'Editörün seçimi', negotiable: 'Pazarlık',
          all: { camp: 'Tüm Kampanyalar →', biz: 'Tüm İşletmeler →', exp: 'Tüm Uzmanlar →', ev: 'Tüm Etkinlikler →', ls: 'Tüm İlanlar →', grp: 'Tüm Gruplar →' },
          members: ' üye', empty: 'Henüz içerik yok.', external: 'Harici bağlantı — içerikten BizdenBize sorumlu değildir.',
          addC: '＋ Kampanya ekle', addG: '＋ Grup ekle', save: 'Yayınla', cancel: 'Vazgeç', del: 'Kaldır',
          confirmDel: 'Bunu kaldırmak istiyor musun?',
          fBiz: 'İşletme', pick0: '— seç —', fBadge: 'Rozet (ör. %50)', fTTr: 'Başlık (Türkçe)', fTDe: 'Başlık (Almanca)',
          fDTr: 'Açıklama (Türkçe, en çok 300)', fDDe: 'Açıklama (Almanca, en çok 300)', fDays: 'Ne kadar görünsün?',
          days: { 7: '7 gün', 14: '14 gün', 30: '30 gün', 60: '60 gün', 90: '90 gün' },
          fSpon: 'Ücretli tanıtım (Reklam olarak işaretlenir)',
          fNTr: 'Grup adı (Türkçe)', fNDe: 'Grup adı (Almanca)', fCity: 'Şehir', fImg: 'Görsel (https://…)',
          fJoin: 'Katılım bağlantısı (https://…, ör. WhatsApp)', fCount: 'Üye sayısı (isteğe bağlı)',
          fGDTr: 'Kısa açıklama (Türkçe, en çok 300)', fGDDe: 'Kısa açıklama (Almanca, en çok 300)', fRTr: 'Grup kuralları (Türkçe, en çok 800)', fRDe: 'Grup kuralları (Almanca, en çok 800)',
          fFile: 'Görsel yükle (JPG, PNG veya WebP, en çok 2 MB)', errFile: 'Görsel JPG, PNG veya WebP olmalı ve en çok 2 MB olabilir.', errUp: 'Görsel yüklenemedi.',
          joinBtn: 'Gruba katıl →', rulesH: 'Grup kuralları', close: 'Kapat', accept: 'Grup kurallarını okudum ve kabul ediyorum.', acceptFirst: 'Katılmak için önce kuralları kabul et.',
          errC: 'Lütfen işletme seç ve bir başlık gir.', errG: 'Lütfen bir grup adı gir.', errUrl: 'Bağlantılar https:// ile başlamalı.',
          errSave: 'Kaydedilemedi. Yetki yok ya da bağlantı sorunu.' },
    de: { camp: 'Aktionen', biz: 'Betriebe', exp: 'Experten', ev: 'Veranstaltungen', ls: 'Kleinanzeigen', grp: 'Gruppen', newHead: '🆕 Neu auf BizdenBize', campHead: '🏷️ Aktionen', ad: 'Anzeige', pick: 'Redaktionelle Auswahl', negotiable: 'VB',
          all: { camp: 'Alle Aktionen →', biz: 'Alle Betriebe →', exp: 'Alle Experten →', ev: 'Alle Veranstaltungen →', ls: 'Alle Kleinanzeigen →', grp: 'Alle Gruppen →' },
          members: ' Mitglieder', empty: 'Noch keine Inhalte.', external: 'Externer Link — für den Inhalt ist BizdenBize nicht verantwortlich.',
          addC: '＋ Aktion hinzufügen', addG: '＋ Gruppe hinzufügen', save: 'Veröffentlichen', cancel: 'Abbrechen', del: 'Entfernen',
          confirmDel: 'Wirklich entfernen?',
          fBiz: 'Betrieb', pick0: '— auswählen —', fBadge: 'Badge (z. B. %50)', fTTr: 'Titel (Türkisch)', fTDe: 'Titel (Deutsch)',
          fDTr: 'Beschreibung (Türkisch, max. 300)', fDDe: 'Beschreibung (Deutsch, max. 300)', fDays: 'Wie lange sichtbar?',
          days: { 7: '7 Tage', 14: '14 Tage', 30: '30 Tage', 60: '60 Tage', 90: '90 Tage' },
          fSpon: 'Bezahlte Aktion (wird als Anzeige gekennzeichnet)',
          fNTr: 'Gruppenname (Türkisch)', fNDe: 'Gruppenname (Deutsch)', fCity: 'Stadt', fImg: 'Bild (https://…)',
          fJoin: 'Beitritts-Link (https://…, z. B. WhatsApp)', fCount: 'Mitgliederzahl (optional)',
          fGDTr: 'Kurzbeschreibung (Türkisch, max. 300)', fGDDe: 'Kurzbeschreibung (Deutsch, max. 300)', fRTr: 'Gruppenregeln (Türkisch, max. 800)', fRDe: 'Gruppenregeln (Deutsch, max. 800)',
          fFile: 'Bild hochladen (JPG, PNG oder WebP, max. 2 MB)', errFile: 'Das Bild muss JPG, PNG oder WebP sein und darf höchstens 2 MB groß sein.', errUp: 'Bild konnte nicht hochgeladen werden.',
          joinBtn: 'Der Gruppe beitreten →', rulesH: 'Gruppenregeln', close: 'Schließen', accept: 'Ich habe die Gruppenregeln gelesen und akzeptiere sie.', acceptFirst: 'Akzeptiere zuerst die Regeln, um beizutreten.',
          errC: 'Bitte Betrieb wählen und einen Titel eingeben.', errG: 'Bitte einen Gruppennamen eingeben.', errUrl: 'Links müssen mit https:// beginnen.',
          errSave: 'Konnte nicht gespeichert werden. Keine Berechtigung oder Verbindungsproblem.' }
  };
  var COLORS = ['#D42B2B', '#003399', '#1E7B4B', '#C9A84C', '#185FA5', '#7B4B8C'];
  var ID_OK = /^[A-Za-z0-9_-]{1,64}$/;
  var active = null;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function https(u) { return (typeof u === 'string' && u.indexOf('https://') === 0) ? u : ''; }
  function L(l) { return l === 'de' ? 'de' : 'tr'; }
  function pick(lang, de, tr) { return lang === 'de' ? (de || tr) : (tr || de); }

  function css() {
    if (document.getElementById('bbp-style')) return;
    var st = document.createElement('style'); st.id = 'bbp-style';
    st.textContent =
      '.bbp{background:#fff;border:1px solid rgba(212,197,169,.6);border-radius:16px;margin:0 0 18px;overflow:hidden}' +
      '.bbp-tabs{display:flex;gap:2px;overflow-x:auto;border-bottom:1px solid rgba(212,197,169,.6);padding:0 8px;-webkit-overflow-scrolling:touch}' +
      '.bbp-tab{flex:0 0 auto;border:0;background:none;cursor:pointer;font:600 13.5px inherit;font-family:inherit;color:#6B5E4E;padding:13px 12px;border-bottom:2px solid transparent;white-space:nowrap}' +
      '.bbp-tab[aria-selected=true]{color:#1A1208;border-bottom-color:#C9A84C}' +
      '.bbp-pane{padding:14px}' +
      '.bbp-title{padding:14px 16px 0;font-size:15px;font-weight:800;color:#1A1208}' +
      '.bbp-bdg{position:absolute;top:8px;left:8px;z-index:1;font-size:10px;font-weight:700;border-radius:8px;padding:2px 7px;background:#F0EAE0;color:#6B5E4E}' +
      '.bbp-bdg.ad{background:#FDE8E8;color:#B0241F}' +
      '.bbp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px}' +
      '.bbp-card{display:block;text-decoration:none;color:inherit;background:#fff;border:1px solid rgba(212,197,169,.6);border-radius:12px;overflow:hidden;position:relative}' +
      '.bbp-card:hover{box-shadow:0 4px 16px rgba(0,0,0,.08)}' +
      '.bbp-img{width:100%;aspect-ratio:4/3;background:#FAF6EE;display:flex;align-items:center;justify-content:center;overflow:hidden;font:700 34px "Playfair Display",serif;color:#fff}' +
      '.bbp-img img{width:100%;height:100%;object-fit:cover}' +
      '.bbp-img.logo img{object-fit:contain;padding:10px;box-sizing:border-box}' +
      '.bbp-meta{padding:9px 11px;background:#F8F9FA}' +
      '.bbp-name{font-size:13.5px;font-weight:700;color:#1A1208;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.bbp-sub{font-size:11.5px;color:#6B5E4E;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.bbp-all{display:block;text-align:right;margin-top:12px;padding-top:10px;border-top:1px solid rgba(212,197,169,.5);font-size:13px;font-weight:700;color:#D42B2B;text-decoration:none}' +
      '.bbp-empty{padding:18px 4px;color:#6B5E4E;font-size:13.5px}' +
      '.bbp-ext{font-size:11px;color:#8a7d6b;margin-top:8px}' +
      '.bbp-add{margin-top:12px;border:1px dashed #C9A84C;background:#FFFBF2;color:#6B5E4E;border-radius:10px;padding:8px 12px;font-size:13px;font-weight:600;cursor:pointer}' +
      '.bbp-form{display:none;margin-top:10px;background:#FAF6EE;border:1px solid rgba(212,197,169,.7);border-radius:12px;padding:12px}' +
      '.bbp-form label{display:block;font-size:12px;font-weight:600;color:#4a3f33;margin-bottom:8px}' +
      '.bbp-form input,.bbp-form select,.bbp-form textarea{display:block;width:100%;box-sizing:border-box;margin-top:3px;padding:7px 9px;border:1px solid #D4C5A9;border-radius:8px;font:13px inherit;font-family:inherit;background:#fff}' +
      '.bbp-form .chk{display:flex;gap:6px;align-items:center}.bbp-form .chk input{width:auto;margin:0}' +
      '.bbp-err{color:#B0241F;font-size:12.5px;min-height:16px;margin-bottom:6px}' +
      '.bbp-btns{display:flex;gap:8px}.bbp-btns button{border:0;border-radius:8px;padding:8px 14px;font-size:13px;font-weight:700;cursor:pointer}' +
      '.bbp-save{background:#D42B2B;color:#fff}.bbp-cancel{background:#E8E0D0;color:#4a3f33}' +
      '.bbp-pr{color:#B0241F;font-weight:700}' +
      '.bbp-ov{position:fixed;inset:0;background:rgba(20,12,4,.55);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px}' +
      '.bbp-md{background:#fff;border-radius:16px;max-width:520px;width:100%;max-height:90vh;overflow:auto;position:relative}' +
      '.bbp-md .bbp-img{border-radius:16px 16px 0 0}' +
      '.bbp-mb{padding:16px 18px 20px}' +
      '.bbp-mt{font-size:19px;font-weight:800;color:#1A1208;overflow-wrap:anywhere}' +
      '.bbp-ms{font-size:13px;color:#6B5E4E;margin-top:2px}' +
      '.bbp-mp{font-size:14px;color:#2d2418;line-height:1.55;margin-top:12px;white-space:pre-wrap;overflow-wrap:anywhere}' +
      '.bbp-mh{font-size:13px;font-weight:800;color:#1A1208;margin-top:16px}' +
      '.bbp-mr{background:#FAF6EE;border:1px solid rgba(212,197,169,.7);border-radius:10px;padding:10px 12px;margin-top:6px}' +
      '.bbp-mj[aria-disabled=true]{background:#C9C0B0;cursor:not-allowed;pointer-events:auto}' +
      '.bbp-ac{display:flex;gap:8px;align-items:flex-start;margin-top:12px;font-size:13px;font-weight:600;color:#1A1208;line-height:1.4}.bbp-ac input{margin-top:2px;width:18px;height:18px;flex:0 0 auto}' +
      '.bbp-mj{display:inline-block;margin-top:16px;background:#D42B2B;color:#fff;font-weight:700;font-size:14px;border-radius:12px;padding:10px 18px;text-decoration:none}' +
      '.bbp-mx{position:absolute;top:8px;right:8px;z-index:2;width:30px;height:30px;border-radius:50%;border:0;background:rgba(255,255,255,.92);cursor:pointer;font-size:14px}' +
      '.bbp-card[data-gopen]{cursor:pointer}' +
      '.bbp-card .bbc-x,.bbp-card .bbp-x{position:absolute;top:6px;right:6px;background:rgba(255,255,255,.9);border:0;border-radius:50%;width:24px;height:24px;cursor:pointer;color:#B0241F;font-size:12px}';
    document.head.appendChild(st);
  }

  async function getJson(url, headers) {
    try { var r = await fetch(url, { headers: headers }); if (!r.ok) return []; var j = await r.json(); return Array.isArray(j) ? j : []; }
    catch (e) { return []; }
  }

  var CTX = null;
  async function loadGroups(rest, headers) {
    CTX = { rest: rest, headers: headers };
    return getJson(rest + 'community_groups?active=eq.true&select=*&order=created_at.desc&limit=100', headers);
  }
  function initial(n) { return ((n || '?').trim()[0] || '?').toUpperCase(); }
  function color(n) { return COLORS[((n || '?').charCodeAt(0) || 0) % COLORS.length]; }

  function card(href, img, name, sub, opts) {
    opts = opts || {};
    var inner = '<div class="bbp-img' + (opts.logo ? ' logo' : '') + '"' + (img ? '' : ' style="background:' + color(name) + '"') + '>'
      + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy">' : esc(initial(name))) + '</div>'
      + '<div class="bbp-meta"><div class="bbp-name">' + esc(name) + '</div>' + (sub ? '<div class="bbp-sub">' + esc(sub) + '</div>' : '') + '</div>';
    var bdg = opts.badge ? '<span class="bbp-bdg' + (opts.badgeAd ? ' ad' : '') + '">' + esc(opts.badge) + '</span>' : '';
    var x = opts.delAttr ? '<button type="button" class="bbp-x" ' + opts.delAttr + ' aria-label="x">✕</button>' : '';
    if (!href) return '<div class="bbp-card">' + bdg + inner + x + '</div>';
    var ext = opts.external ? ' target="_blank" rel="noopener noreferrer"' : '';
    return '<div class="bbp-card">' + bdg + '<a href="' + esc(href) + '"' + ext + ' style="display:block;text-decoration:none;color:inherit">' + inner + '</a>' + x + '</div>';
  }

  var GROUPS = {};
  function groupTiles(groups, lang, admin) {
    css(); lang = L(lang); var X = T[lang];
    groups.forEach(function (g) { GROUPS[String(g.id)] = g; });
    return '<div class="bbp-grid">' + groups.map(function (g) {
      var name = pick(lang, g.name_de, g.name_tr);
      var sub = (g.member_count != null ? g.member_count + X.members : '') || g.city || '';
      var c = card('', https(g.image_url), name, sub, { delAttr: admin ? 'data-gdel="' + esc(g.id) + '"' : '' });
      return c.replace('<div class="bbp-card">', '<div class="bbp-card" data-gopen="' + esc(g.id) + '" tabindex="0" role="button">');
    }).join('') + '</div>';
  }

  function openGroup(id, lang) {
    var g = GROUPS[String(id)]; if (!g) return;
    lang = L(lang); var X = T[lang];
    var name = pick(lang, g.name_de, g.name_tr), desc = pick(lang, g.description_de, g.description_tr), rules = pick(lang, g.rules_de, g.rules_tr);
    var sub = [g.member_count != null ? g.member_count + X.members : '', g.city].filter(Boolean).join(' · ');
    var join = https(g.join_url), img = https(g.image_url);
    var ov = document.createElement('div'); ov.className = 'bbp-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = '<div class="bbp-md"><button type="button" class="bbp-mx" aria-label="' + esc(X.close) + '">✕</button>'
      + (img ? '<div class="bbp-img"><img src="' + esc(img) + '" alt=""></div>' : '')
      + '<div class="bbp-mb"><div class="bbp-mt">' + esc(name) + '</div>' + (sub ? '<div class="bbp-ms">' + esc(sub) + '</div>' : '')
      + (desc ? '<div class="bbp-mp">' + esc(desc) + '</div>' : '')
      + (rules ? '<div class="bbp-mh">' + esc(X.rulesH) + '</div><div class="bbp-mr bbp-mp" style="margin-top:6px">' + esc(rules) + '</div>' : '')
      + (join && rules ? '<label class="bbp-ac"><input type="checkbox" id="bbp-acc"> <span>' + esc(X.accept) + '</span></label>' : '')
      + (join ? '<a class="bbp-mj" id="bbp-join" href="' + esc(join) + '" target="_blank" rel="noopener noreferrer"' + (rules ? ' aria-disabled="true"' : '') + '>' + esc(X.joinBtn) + '</a><div class="bbp-ext" id="bbp-jhint">' + esc(rules ? X.acceptFirst : X.external) + '</div>' : '')
      + '</div></div>';
    function close() { ov.remove(); document.removeEventListener('keydown', onKey); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    ov.addEventListener('click', function (e) { if (e.target === ov || e.target.closest('.bbp-mx')) close(); });
    document.addEventListener('keydown', onKey);
    var acc = ov.querySelector('#bbp-acc'), jb = ov.querySelector('#bbp-join'), hint = ov.querySelector('#bbp-jhint');
    if (acc && jb) {
      acc.addEventListener('change', function () {
        jb.setAttribute('aria-disabled', acc.checked ? 'false' : 'true');
        hint.textContent = acc.checked ? X.external : X.acceptFirst;
      });
      jb.addEventListener('click', function (e) {
        if (!acc.checked) { e.preventDefault(); return; }
        // Nachweis der Zustimmung (Link öffnet sofort; Speichern läuft im Hintergrund)
        try {
          if (CTX) fetch(CTX.rest + 'group_rule_consents', { method: 'POST', keepalive: true,
            headers: { apikey: CTX.headers.apikey, Authorization: CTX.headers.Authorization, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
            body: JSON.stringify({ group_id: g.id }) }).catch(function () {});
        } catch (err) {}
      });
    }
    document.body.appendChild(ov);
  }
  if (!window.__bbpGroupClick) {
    window.__bbpGroupClick = true;
    var lg = function () { return L(window.BB_LANG || (function () { try { return localStorage.getItem('bb_language'); } catch (e) { return 'tr'; } })()); };
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-gdel]')) return;
      var c = e.target.closest('[data-gopen]'); if (c) openGroup(c.getAttribute('data-gopen'), lg());
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var c = e.target.closest && e.target.closest('[data-gopen]'); if (c) { e.preventDefault(); openGroup(c.getAttribute('data-gopen'), lg()); }
    });
  }

  async function mount(box, o) {
    if (!box) return;
    css();
    CTX = { rest: o.rest, headers: o.headers };
    var lang = L(o.lang), X = T[lang], rest = o.rest, headers = o.headers, admin = !!o.isAdmin, editor = !!o.isEditor;
    var camps = [], biz = [], exps = [], groups = [], evs = [], lsts = [];
    var spots = Array.isArray(o.spots) ? o.spots : [];
    var today = new Date(); today = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
    var jobs = [
      (async function () { try { if (window.BBCampaigns) camps = await window.BBCampaigns.load(rest, headers); } catch (e) { camps = []; } })(),
      (async function () { biz = await getJson(rest + 'businesses?status=eq.approved&order=created_at.desc&select=id,name,category,city,logo_url,image_url&limit=6', headers); })(),
      (async function () {
        var rows = await getJson(rest + 'experts?is_active=eq.true&order=created_at.desc&select=id,profiles:profile_id(avatar_url)&limit=6', headers);
        if (!rows.length) rows = await getJson(rest + 'experts?is_active=eq.true&order=created_at.desc&select=id&limit=6', headers);
        var ids = rows.map(function (r) { return String(r.id); }).filter(function (id) { return ID_OK.test(id); });
        var info = ids.length ? await getJson(rest + 'expert_rating_summary?is_active=eq.true&expert_id=in.(' + ids.join(',') + ')&select=expert_id,first_name,last_name,title', headers) : [];
        exps = ids.map(function (id) {
          var i = info.filter(function (e) { return String(e.expert_id) === id; })[0];
          var r = rows.filter(function (x) { return String(x.id) === id; })[0];
          if (!i) return null;
          var av = r && r.profiles && !Array.isArray(r.profiles) ? https(r.profiles.avatar_url) : '';
          return { id: id, name: ((i.first_name || '') + ' ' + (i.last_name || '')).trim() || 'Uzman', title: i.title || '', img: av };
        }).filter(Boolean);
      })(),
      (async function () { evs = await getJson(rest + 'events?status=eq.approved&event_date=gte.' + today + '&order=created_at.desc&select=id,title,event_date,city,venue&limit=3', headers); })(),
      (async function () { lsts = await getJson(rest + 'classified_listings?active=eq.true&order=created_at.desc&select=id,title,price,city,photos&limit=3', headers); })(),
      (async function () { groups = await loadGroups(rest, headers); })()
    ];
    await Promise.all(jobs);

    // Vorstellungen (Reklam / redaktionelle Auswahl) stehen vorn in İşletmeler / Uzmanlar, die neuesten danach (ohne Doppelte)
    function spotCards(kind) {
      return spots.filter(function (it) { return it.kind === kind; }).slice(0, 2).map(function (it) {
        return { id: String(it.n.ref_id), html: card(it.href, https(it.img), it.name, it.sub, {
          logo: kind === 'business', badge: it.n.sponsored ? X.ad : X.pick, badgeAd: !!it.n.sponsored,
          delAttr: editor ? 'data-sdel="' + esc(it.n.id) + '"' : '' }) };
      });
    }
    var sb = spotCards('business'), se = spotCards('expert');
    var hasBiz = biz.length || sb.length, hasExp = exps.length || se.length;

    var tabs = [];
    if (hasBiz) tabs.push('biz');
    if (hasExp) tabs.push('exp');
    if (evs.length) tabs.push('ev');
    if (lsts.length) tabs.push('ls');
    if (groups.length || admin) tabs.push('grp');
    var showCamp = camps.length || admin;
    if (!tabs.length && !showCamp) { box.innerHTML = ''; return; }
    if (tabs.indexOf(active) < 0) active = tabs[0];

    var ALL = { camp: 'kampanyalar.html', biz: 'business.html', exp: 'uzmanlar.html', ev: 'events.html', ls: 'classifieds.html', grp: 'gruppen.html' };
    function fmtD(d) { try { return new Date(d + 'T00:00:00').toLocaleDateString(lang === 'de' ? 'de-DE' : 'tr-TR', { day: 'numeric', month: 'short' }); } catch (e) { return ''; } }
    function pane(t) {
      var h = '', n = 0;
      if (t === 'camp') { n = camps.length; h = camps.length ? window.BBCampaigns.tiles(camps.slice(0, 4), lang, { editor: admin }) : '<div class="bbp-empty">' + esc(X.empty) + '</div>'; }
      if (t === 'biz') {
        var skip = sb.map(function (x) { return x.id; });
        var cards = sb.map(function (x) { return x.html; }).concat(biz.filter(function (b) { return skip.indexOf(String(b.id)) < 0; }).map(function (b) {
          var img = https(b.image_url) || https(b.logo_url);
          return card('business-detail.html?id=' + encodeURIComponent(b.id), img, b.name || '', [b.category, b.city].filter(Boolean).join(' · '), { logo: !https(b.image_url) });
        }));
        n = cards.length; h = '<div class="bbp-grid">' + cards.slice(0, 4).join('') + '</div>';
      }
      if (t === 'exp') {
        var skipE = se.map(function (x) { return x.id; });
        var cardsE = se.map(function (x) { return x.html; }).concat(exps.filter(function (e) { return skipE.indexOf(String(e.id)) < 0; }).map(function (e) {
          return card('expert-profile.html?id=' + encodeURIComponent(e.id), e.img, e.name, e.title, {});
        }));
        n = cardsE.length; h = '<div class="bbp-grid">' + cardsE.slice(0, 4).join('') + '</div>';
      }
      if (t === 'ev') { n = evs.length; h = '<div class="bbp-grid">' + evs.map(function (e) {
        return card('event-detail.html?id=' + encodeURIComponent(e.id), '', e.title || '', [fmtD(e.event_date), e.city].filter(Boolean).join(' · '), {});
      }).join('') + '</div>'; }
      if (t === 'ls') { n = lsts.length; h = '<div class="bbp-grid">' + lsts.map(function (l) {
        var ph = Array.isArray(l.photos) ? https(l.photos[0]) : '';
        var pr = l.price != null ? '€' + Number(l.price).toLocaleString('de-DE') : X.negotiable;
        return card('listing-detail.html?id=' + encodeURIComponent(l.id), ph, l.title || '', [pr, l.city].filter(Boolean).join(' · '), {});
      }).join('') + '</div>'; }
      if (t === 'grp') { n = groups.length; h = groups.length ? groupTiles(groups.slice(0, 4), lang, admin) : '<div class="bbp-empty">' + esc(X.empty) + '</div>'; }
      var forms = '';
      if (admin && t === 'camp') forms = campForm(); if (admin && t === 'grp') forms = grpForm();
      return h + (n ? '<a class="bbp-all" href="' + ALL[t] + '">' + esc(X.all[t]) + '</a>' : '') + forms;
    }
    function campForm() {
      return '<button type="button" class="bbp-add" data-add="c">' + esc(X.addC) + '</button>'
        + '<form class="bbp-form" data-form="c" novalidate>'
        + '<label>' + esc(X.fBiz) + '<select id="bbp-biz"><option value="">' + esc(X.pick0) + '</option></select></label>'
        + '<label>' + esc(X.fBadge) + '<input id="bbp-badge" maxlength="16"></label>'
        + '<label>' + esc(X.fTTr) + '<input id="bbp-ttr" maxlength="140"></label>'
        + '<label>' + esc(X.fTDe) + '<input id="bbp-tde" maxlength="140"></label>'
        + '<label>' + esc(X.fDTr) + '<textarea id="bbp-dtr" maxlength="300" rows="2"></textarea></label>'
        + '<label>' + esc(X.fDDe) + '<textarea id="bbp-dde" maxlength="300" rows="2"></textarea></label>'
        + '<label>' + esc(X.fDays) + '<select id="bbp-days">' + Object.keys(X.days).map(function (d) { return '<option value="' + d + '"' + (d === '30' ? ' selected' : '') + '>' + esc(X.days[d]) + '</option>'; }).join('') + '</select></label>'
        + '<label class="chk"><input type="checkbox" id="bbp-spon"> ' + esc(X.fSpon) + '</label>'
        + '<div class="bbp-err"></div><div class="bbp-btns"><button type="submit" class="bbp-save">' + esc(X.save) + '</button><button type="button" class="bbp-cancel" data-cancel>' + esc(X.cancel) + '</button></div></form>';
    }
    function grpForm() {
      return '<button type="button" class="bbp-add" data-add="g">' + esc(X.addG) + '</button>'
        + '<form class="bbp-form" data-form="g" novalidate>'
        + '<label>' + esc(X.fNTr) + '<input id="bbp-ntr" maxlength="100"></label>'
        + '<label>' + esc(X.fNDe) + '<input id="bbp-nde" maxlength="100"></label>'
        + '<label>' + esc(X.fCity) + '<input id="bbp-city" maxlength="80"></label>'
        + '<label>' + esc(X.fGDTr) + '<textarea id="bbp-gdtr" maxlength="300" rows="2"></textarea></label>'
        + '<label>' + esc(X.fGDDe) + '<textarea id="bbp-gdde" maxlength="300" rows="2"></textarea></label>'
        + '<label>' + esc(X.fRTr) + '<textarea id="bbp-rtr" maxlength="800" rows="4"></textarea></label>'
        + '<label>' + esc(X.fRDe) + '<textarea id="bbp-rde" maxlength="800" rows="4"></textarea></label>'
        + '<label>' + esc(X.fFile) + '<input id="bbp-file" type="file" accept="image/jpeg,image/png,image/webp"></label>'
        + '<label>' + esc(X.fJoin) + '<input id="bbp-join" type="url" maxlength="500" placeholder="https://"></label>'
        + '<label>' + esc(X.fCount) + '<input id="bbp-cnt" type="number" min="0" max="1000000"></label>'
        + '<div class="bbp-err"></div><div class="bbp-btns"><button type="submit" class="bbp-save">' + esc(X.save) + '</button><button type="button" class="bbp-cancel" data-cancel>' + esc(X.cancel) + '</button></div></form>';
    }
    function render() {
      var h = '';
      if (showCamp) h += '<div class="bbp"><div class="bbp-title">' + esc(X.campHead) + '</div><div class="bbp-pane">' + pane('camp') + '</div></div>';
      if (tabs.length) h += '<div class="bbp"><div class="bbp-title">' + esc(X.newHead) + '</div><div class="bbp-tabs" role="tablist">' + tabs.map(function (t) {
        return '<button type="button" class="bbp-tab" role="tab" data-tab="' + t + '" aria-selected="' + (t === active) + '">' + esc(X[t]) + '</button>';
      }).join('') + '</div><div class="bbp-pane">' + pane(active) + '</div></div>';
      box.innerHTML = h;
      wire();
    }
    function wire() {
      box.querySelectorAll('[data-tab]').forEach(function (b) { b.addEventListener('click', function () { active = b.getAttribute('data-tab'); render(); }); });
      function del(sel, attr, table, ok) {
        box.querySelectorAll(sel).forEach(function (b) { b.addEventListener('click', async function (ev) {
          ev.preventDefault(); if (!confirm(X.confirmDel)) return;
          try { await o.write(rest + table + '?id=eq.' + encodeURIComponent(b.getAttribute(attr)), 'DELETE'); if (o.refresh) o.refresh(); else mount(box, o); } catch (e) { console.error(e); }
        }); });
      }
      if (editor) del('[data-sdel]', 'data-sdel', 'community_news');
      if (!admin) return;
      del('[data-cdel]', 'data-cdel', 'campaigns');
      del('[data-gdel]', 'data-gdel', 'community_groups');
      box.querySelectorAll('[data-add]').forEach(function (add) {
        var form = add.nextElementSibling;
        add.addEventListener('click', async function () {
          form.style.display = form.style.display === 'block' ? 'none' : 'block';
          var sel = form.querySelector('#bbp-biz');
          if (sel && sel.options.length < 2) {
            var rows = await getJson(rest + 'businesses?status=eq.approved&select=id,name,city&order=name.asc&limit=500', headers);
            rows.forEach(function (r) { var op = document.createElement('option'); op.value = String(r.id); op.textContent = (r.name || '') + (r.city ? ' · ' + r.city : ''); sel.appendChild(op); });
          }
        });
        form.querySelector('[data-cancel]').addEventListener('click', function () { form.style.display = 'none'; });
        form.addEventListener('submit', async function (ev) {
          ev.preventDefault();
          var v = function (id) { return (form.querySelector('#' + id).value || '').trim(); };
          var err = form.querySelector('.bbp-err'); err.textContent = '';
          var btn = form.querySelector('.bbp-save');
          try {
            if (form.getAttribute('data-form') === 'c') {
              var bid = v('bbp-biz');
              if (!bid || !ID_OK.test(bid) || (!v('bbp-ttr') && !v('bbp-tde'))) { err.textContent = X.errC; return; }
              btn.disabled = true;
              await o.write(rest + 'campaigns', 'POST', {
                business_id: bid, badge: v('bbp-badge') || null, title_tr: v('bbp-ttr') || null, title_de: v('bbp-tde') || null,
                description_tr: v('bbp-dtr') || null, description_de: v('bbp-dde') || null,
                sponsored: form.querySelector('#bbp-spon').checked,
                expires_at: new Date(Date.now() + (parseInt(v('bbp-days'), 10) || 30) * 86400000).toISOString()
              });
            } else {
              if (!v('bbp-ntr') && !v('bbp-nde')) { err.textContent = X.errG; return; }
              var join = v('bbp-join');
              if (join && !/^https:\/\/\S+$/.test(join)) { err.textContent = X.errUrl; return; }
              var fileEl = form.querySelector('#bbp-file'), file = fileEl && fileEl.files && fileEl.files[0], imgUrl = null;
              if (file && (['image/jpeg', 'image/png', 'image/webp'].indexOf(file.type) < 0 || file.size > 2 * 1024 * 1024)) { err.textContent = X.errFile; return; }
              var cnt = v('bbp-cnt');
              btn.disabled = true;
              if (file) {
                var ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
                var name = (window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)) + '.' + ext;
                var sbase = rest.replace('/rest/v1/', '/storage/v1/');
                var uh = { apikey: headers.apikey, Authorization: headers.Authorization, 'Content-Type': file.type, 'x-upsert': 'false' };
                var up = await fetch(sbase + 'object/group-images/' + name, { method: 'POST', headers: uh, body: file });
                if (!up.ok) { err.textContent = X.errUp; btn.disabled = false; return; }
                imgUrl = sbase + 'object/public/group-images/' + name;
              }
              await o.write(rest + 'community_groups', 'POST', {
                name_tr: v('bbp-ntr') || null, name_de: v('bbp-nde') || null, city: v('bbp-city') || null,
                description_tr: v('bbp-gdtr') || null, description_de: v('bbp-gdde') || null,
                rules_tr: v('bbp-rtr') || null, rules_de: v('bbp-rde') || null,
                image_url: imgUrl, join_url: join || null, member_count: cnt === '' ? null : Math.max(0, parseInt(cnt, 10) || 0)
              });
            }
            mount(box, o);
          } catch (e) { console.error('popular save failed:', e); err.textContent = X.errSave; btn.disabled = false; }
        });
      });
    }
    render();
  }

  window.BBPopular = { T: T, mount: mount, loadGroups: loadGroups, groupTiles: groupTiles };
})();
