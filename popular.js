/* ============================================================
   BizdenBize — "Popüler" / "Beliebt" Reiter-Block (Mahallem) + Gruppen
   Reiter: Kampanyalar | İşletmeler | Uzmanlar | Gruppen
   Anlegen (Kampanya, Gruppe) nur für Admin (RLS in kampanyalar.sql / gruppen.sql).
   Jeder Bereich lädt unabhängig; was nicht geladen werden kann, sagt es an seiner Stelle ("Tekrar dene").
   Die Kampagnen kommen sofort, "Yeni Eklenenler" erst, wenn das Mitglied in die Nähe kommt.

   BBPopular.mount(box, { rest, headers, lang, isAdmin, isEditor, events, spots, write, refresh })
     events: die nächsten Veranstaltungen, die die Seite schon geladen hat (null = nicht geladen)
     spots:  Vorstellungen aus community_news (kind expert / business)
     refresh: lädt die Seite ihre Karte und diesen Block neu
   BBPopular.loadGroups(rest, headers, max) / groupTiles(groups, lang, admin)
   ============================================================ */
(function () {
  'use strict';
  var T = {
    tr: { camp: 'Kampanyalar', biz: 'İşletmeler', exp: 'Uzmanlar', ev: 'Etkinlikler', ls: 'İlanlar', grp: 'Gruplar', newHead: '🆕 Yeni Eklenenler', campHead: '🏷️ Kampanyalar', ad: 'Anzeige / Reklam', failed: 'Yüklenemedi.', again: 'Tekrar dene', pick: 'Editörün seçimi', negotiable: 'Pazarlık', cats: { restoran: 'Restoran', hukuk: 'Avukat', saglik: 'Doktor', berber: 'Berber', market: 'Market', usta: 'Usta', nakliyat: 'Nakliyat', egitim: 'Eğitim' },
          all: { camp: 'Tüm Kampanyalar →', biz: 'Tüm İşletmeler →', exp: 'Tüm Uzmanlar →', ev: 'Tüm Etkinlikler →', ls: 'Tüm İlanlar →', grp: 'Tüm Gruplar →' },
          members: ' üye', empty: 'Henüz içerik yok.', external: 'Harici bağlantı — içerikten BizdenBize sorumlu değildir.',
          addC: '＋ Kampanya ekle', addG: '＋ Grup ekle', save: 'Yayınla', cancel: 'Vazgeç', del: 'Kaldır',
          confirmDel: 'Bunu kaldırmak istiyor musun?', errDel: 'Kaldırılamadı. Birazdan tekrar dene.',
          fBiz: 'İşletme', pick0: '— seç —', fBadge: 'Rozet (ör. %50)', fTTr: 'Başlık (Türkçe)', fTDe: 'Başlık (Almanca)',
          fDTr: 'Açıklama (Türkçe, en çok 300)', fDDe: 'Açıklama (Almanca, en çok 300)', fDays: 'Ne kadar görünsün?',
          days: { 7: '7 gün', 14: '14 gün', 30: '30 gün', 60: '60 gün', 90: '90 gün' },
          fSpon: 'Ücretli tanıtım (Reklam olarak işaretlenir)',
          fNTr: 'Grup adı (Türkçe)', fNDe: 'Grup adı (Almanca)', fCity: 'Şehir',
          fGDTr: 'Kısa açıklama (Türkçe, en çok 300)', fGDDe: 'Kısa açıklama (Almanca, en çok 300)', fRTr: 'Grup kuralları (Türkçe, en çok 800)', fRDe: 'Grup kuralları (Almanca, en çok 800)',
          fFile: 'Görsel yükle (JPG, PNG veya WebP)',
          rulesH: 'Grup kuralları', close: 'Kapat', accept: 'Grup kurallarını okudum ve kabul ediyorum.', acceptFirst: 'Katılmak için önce kuralları kabul et.',
          errC: 'Lütfen işletme seç ve bir başlık gir.', errG: 'Lütfen bir grup adı gir.', errUrl: 'Bağlantılar https:// ile başlamalı.',
          errSave: 'Kaydedilemedi. Yetki yok ya da bağlantı sorunu.' },
    de: { camp: 'Aktionen', biz: 'Betriebe', exp: 'Experten', ev: 'Veranstaltungen', ls: 'Kleinanzeigen', grp: 'Gruppen', newHead: '🆕 Neu auf BizdenBize', campHead: '🏷️ Aktionen', ad: 'Anzeige', failed: 'Konnte nicht geladen werden.', again: 'Noch einmal versuchen', pick: 'Redaktionelle Auswahl', negotiable: 'VB', cats: { restoran: 'Restaurant', hukuk: 'Anwalt', saglik: 'Arzt', berber: 'Friseur', market: 'Supermarkt', usta: 'Handwerker', nakliyat: 'Umzug', egitim: 'Bildung' }, wide: { 'Tüm Almanya': 'Ganz Deutschland', 'Tüm Avrupa': 'Ganz Europa' },
          all: { camp: 'Alle Aktionen →', biz: 'Alle Betriebe →', exp: 'Alle Experten →', ev: 'Alle Veranstaltungen →', ls: 'Alle Kleinanzeigen →', grp: 'Alle Gruppen →' },
          members: ' Mitglieder', empty: 'Noch keine Inhalte.', external: 'Externer Link — für den Inhalt ist BizdenBize nicht verantwortlich.',
          addC: '＋ Aktion hinzufügen', addG: '＋ Gruppe hinzufügen', save: 'Veröffentlichen', cancel: 'Abbrechen', del: 'Entfernen',
          confirmDel: 'Wirklich entfernen?', errDel: 'Konnte nicht entfernt werden. Versuche es gleich noch einmal.',
          fBiz: 'Betrieb', pick0: '— auswählen —', fBadge: 'Badge (z. B. %50)', fTTr: 'Titel (Türkisch)', fTDe: 'Titel (Deutsch)',
          fDTr: 'Beschreibung (Türkisch, max. 300)', fDDe: 'Beschreibung (Deutsch, max. 300)', fDays: 'Wie lange sichtbar?',
          days: { 7: '7 Tage', 14: '14 Tage', 30: '30 Tage', 60: '60 Tage', 90: '90 Tage' },
          fSpon: 'Bezahlte Aktion (wird als Anzeige gekennzeichnet)',
          fNTr: 'Gruppenname (Türkisch)', fNDe: 'Gruppenname (Deutsch)', fCity: 'Stadt',
          fGDTr: 'Kurzbeschreibung (Türkisch, max. 300)', fGDDe: 'Kurzbeschreibung (Deutsch, max. 300)', fRTr: 'Gruppenregeln (Türkisch, max. 800)', fRDe: 'Gruppenregeln (Deutsch, max. 800)',
          fFile: 'Bild hochladen (JPG, PNG oder WebP)',
          rulesH: 'Gruppenregeln', close: 'Schließen', accept: 'Ich habe die Gruppenregeln gelesen und akzeptiere sie.', acceptFirst: 'Akzeptiere zuerst die Regeln, um beizutreten.',
          errC: 'Bitte Betrieb wählen und einen Titel eingeben.', errG: 'Bitte einen Gruppennamen eingeben.', errUrl: 'Links müssen mit https:// beginnen.',
          errSave: 'Konnte nicht gespeichert werden. Keine Berechtigung oder Verbindungsproblem.' }
  };
  var COLORS = ['#D42B2B', '#003399', '#1E7B4B', '#897234', '#185FA5', '#7B4B8C'];
  var active = null;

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
      '.bbp-ext{font-size:11px;color:#6B5E4E;margin-top:8px}' +
      '.bbp-again{border:0;background:none;color:#B0241F;font:inherit;font-weight:700;text-decoration:underline;cursor:pointer;padding:4px}' +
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
    var r = await fetch(url, { headers: headers });
    if (!r.ok) throw new Error(url.split('?')[0] + ': HTTP ' + r.status);
    return r.json();
  }

  // The newest groups (max: how many) with the number of their members. Fails when they cannot be loaded.
  async function loadGroups(rest, headers, max) {
    var both = await Promise.all([
      getJson(rest + 'community_groups?active=eq.true&select=id,name_tr,name_de,city,image_url&order=created_at.desc&limit=' + (max || 100), headers),
      bbRpc('bb_group_counts').catch(function () { return null; }) // without the numbers the city stands there
    ]);
    var map = {}; (both[1] || []).forEach(function (c) { map[String(c.group_id)] = Number(c.n); });
    if (both[1]) both[0].forEach(function (g) { g._n = map[String(g.id)] || 0; });
    return both[0];
  }
  function initial(n) { return ((n || '?').trim()[0] || '?').toUpperCase(); }
  function color(n) { return COLORS[((n || '?').charCodeAt(0) || 0) % COLORS.length]; }

  function card(href, img, name, sub, opts) {
    opts = opts || {};
    var inner = '<div class="bbp-img' + (opts.logo ? ' logo' : '') + '"' + (img ? '' : ' style="background:' + color(name) + '"') + '>'
      + (img ? '<img src="' + escBB(img) + '" alt="" loading="lazy">' : escBB(initial(name))) + '</div>'
      + '<div class="bbp-meta"><div class="bbp-name">' + escBB(name) + '</div>' + (sub ? '<div class="bbp-sub">' + escBB(sub) + '</div>' : '') + '</div>';
    var bdg = opts.badge ? '<span class="bbp-bdg' + (opts.badgeAd ? ' ad' : '') + '">' + escBB(opts.badge) + '</span>' : '';
    var x = opts.delAttr ? '<button type="button" class="bbp-x" ' + opts.delAttr + ' title="' + escBB(opts.delName) + '" aria-label="' + escBB(opts.delName) + '">✕</button>' : '';
    if (!href) return '<div class="bbp-card">' + bdg + inner + x + '</div>';
    var ext = opts.external ? ' target="_blank" rel="noopener noreferrer"' : '';
    return '<div class="bbp-card">' + bdg + '<a href="' + escBB(href) + '"' + ext + ' style="display:block;text-decoration:none;color:inherit">' + inner + '</a>' + x + '</div>';
  }

  function groupTiles(groups, lang, admin) {
    css(); lang = L(lang); var X = T[lang];
    return '<div class="bbp-grid">' + groups.map(function (g) {
      var name = pick(lang, g.name_de, g.name_tr);
      var sub = (g._n != null ? g._n + X.members : '') || g.city || '';
      return card('gruppe.html?id=' + encodeURIComponent(g.id), bbUrl(g.image_url), name, sub, { delAttr: admin ? 'data-gdel="' + escBB(g.id) + '"' : '', delName: X.del });
    }).join('') + '</div>';
  }

  async function mount(box, o) {
    if (!box) return;
    css();
    var lang = L(o.lang), X = T[lang], rest = o.rest, headers = o.headers, admin = !!o.isAdmin, editor = !!o.isEditor;
    var found = {}; // source → its rows; null = could not be loaded
    var SOURCES = {
      camp: function () { return window.BBCampaigns.load(rest, headers, 4); },
      spots: function () { return window.BBSpotlight.load(rest, headers, o.spots); },
      biz: function () { return getJson(rest + 'businesses?status=eq.approved&order=created_at.desc&select=id,name,category,city,logo_url,image_url&limit=6', headers); },
      exp: function () { return getJson(rest + 'experts_public?order=created_at.desc&select=id,first_name,last_name,title,avatar_url&limit=6', headers); },
      ev: function () { return o.events && o.events.slice().sort(function (a, b) { return a.created_at < b.created_at ? 1 : -1; }).slice(0, 3); },
      ls: function () { return getJson(rest + 'classified_listings?active=eq.true&order=created_at.desc&select=id,title,price,city,photos&limit=3', headers); },
      grp: function () { return loadGroups(rest, headers, 4); }
    };
    function load(names) {
      return Promise.all(names.map(async function (t) {
        try { found[t] = await SOURCES[t](); } catch (e) { console.error('popular block, ' + t + ':', e); found[t] = null; }
      }));
    }
    box.innerHTML = '<div></div><div></div>';
    var campBox = box.firstChild, newBox = box.lastChild;

    var ALL = { camp: 'kampanyalar.html', biz: 'business.html', exp: 'uzmanlar.html', ev: 'events.html', ls: 'classifieds.html', grp: 'gruppen.html' };
    function fmtD(d) { try { return new Date(d + 'T00:00:00').toLocaleDateString(lang === 'de' ? 'de-DE' : 'tr-TR', { day: 'numeric', month: 'short' }); } catch (e) { return ''; } }
    function about(b) { return [X.cats[b.category], b.city].filter(Boolean).join(' · '); } // a business: the word for its category, not the key in the database
    function link(page, id) { return page + '?id=' + encodeURIComponent(id); }
    // Vorstellungen (Reklam / redaktionelle Auswahl) stehen vorn in İşletmeler / Uzmanlar, die neuesten danach (ohne Doppelte)
    function withSpots(kind, rows, toCard) {
      var spots = (found.spots || []).filter(function (it) { return it.kind === kind; }).slice(0, 2);
      return spots.map(function (it) {
        return card(it.href, it.img, it.name, kind === 'business' ? about(it) : it.sub, {
          logo: kind === 'business', badge: it.n.sponsored ? X.ad : X.pick, badgeAd: !!it.n.sponsored,
          delAttr: editor ? 'data-sdel="' + escBB(it.n.id) + '"' : '', delName: X.del });
      }).concat(rows.filter(function (r) {
        return !spots.some(function (it) { return String(it.n.ref_id) === String(r.id); });
      }).map(toCard)).slice(0, 4);
    }
    var CARDS = {
      biz: function (rows) { return withSpots('business', rows, function (b) {
        return card(link('business-detail.html', b.id), bbUrl(b.image_url) || bbUrl(b.logo_url), b.name || '', about(b), { logo: !bbUrl(b.image_url) });
      }); },
      exp: function (rows) { return withSpots('expert', rows, function (e) {
        return card(link('expert-profile.html', e.id), bbUrl(e.avatar_url), ((e.first_name || '') + ' ' + (e.last_name || '')).trim() || '—', e.title || '');
      }); },
      ev: function (rows) { return rows.map(function (e) {
        return card(link('event-detail.html', e.id), '', e.title || '', [fmtD(e.event_date), e.city].filter(Boolean).join(' · '));
      }); },
      ls: function (rows) { return rows.map(function (l) {
        var price = l.price != null ? '€' + Number(l.price).toLocaleString('de-DE') : X.negotiable;
        return card(link('listing-detail.html', l.id), bbUrl(l.photos && l.photos[0]), l.title || '', [price, X.wide && X.wide[l.city] || l.city].filter(Boolean).join(' · '));
      }); }
    };
    function pane(t) {
      var rows = found[t], forms = admin && t === 'camp' ? campForm() : admin && t === 'grp' ? grpForm() : '';
      if (!rows) return '<div class="bbp-empty" role="alert">' + escBB(X.failed) + ' <button type="button" class="bbp-again" data-again="' + t + '">' + escBB(X.again) + '</button></div>' + forms;
      var cards = t === 'camp' ? rows.length && window.BBCampaigns.tiles(rows, lang, { editor: admin })
        : t === 'grp' ? rows.length && groupTiles(rows, lang, admin)
        : '<div class="bbp-grid">' + CARDS[t](rows).join('') + '</div>';
      return (cards ? cards + '<a class="bbp-all" href="' + ALL[t] + '">' + escBB(X.all[t]) + '</a>' : '<div class="bbp-empty">' + escBB(X.empty) + '</div>') + forms;
    }
    function campForm() {
      return '<button type="button" class="bbp-add" data-add="c">' + escBB(X.addC) + '</button>'
        + '<form class="bbp-form" data-form="c" novalidate>'
        + '<label>' + escBB(X.fBiz) + '<select id="bbp-biz"><option value="">' + escBB(X.pick0) + '</option></select></label>'
        + '<label>' + escBB(X.fBadge) + '<input id="bbp-badge" maxlength="16"></label>'
        + '<label>' + escBB(X.fTTr) + '<input id="bbp-ttr" maxlength="140"></label>'
        + '<label>' + escBB(X.fTDe) + '<input id="bbp-tde" maxlength="140"></label>'
        + '<label>' + escBB(X.fDTr) + '<textarea id="bbp-dtr" maxlength="300" rows="2"></textarea></label>'
        + '<label>' + escBB(X.fDDe) + '<textarea id="bbp-dde" maxlength="300" rows="2"></textarea></label>'
        + '<label>' + escBB(X.fDays) + '<select id="bbp-days">' + Object.keys(X.days).map(function (d) { return '<option value="' + d + '"' + (d === '30' ? ' selected' : '') + '>' + escBB(X.days[d]) + '</option>'; }).join('') + '</select></label>'
        + '<label class="chk"><input type="checkbox" id="bbp-spon"> ' + escBB(X.fSpon) + '</label>'
        + '<div class="bbp-err"></div><div class="bbp-btns"><button type="submit" class="bbp-save">' + escBB(X.save) + '</button><button type="button" class="bbp-cancel" data-cancel>' + escBB(X.cancel) + '</button></div></form>';
    }
    function grpForm() {
      return '<button type="button" class="bbp-add" data-add="g">' + escBB(X.addG) + '</button>'
        + '<form class="bbp-form" data-form="g" novalidate>'
        + '<label>' + escBB(X.fNTr) + '<input id="bbp-ntr" maxlength="100"></label>'
        + '<label>' + escBB(X.fNDe) + '<input id="bbp-nde" maxlength="100"></label>'
        + '<label>' + escBB(X.fCity) + '<input id="bbp-city" maxlength="80"></label>'
        + '<label>' + escBB(X.fGDTr) + '<textarea id="bbp-gdtr" maxlength="300" rows="2"></textarea></label>'
        + '<label>' + escBB(X.fGDDe) + '<textarea id="bbp-gdde" maxlength="300" rows="2"></textarea></label>'
        + '<label>' + escBB(X.fRTr) + '<textarea id="bbp-rtr" maxlength="800" rows="4"></textarea></label>'
        + '<label>' + escBB(X.fRDe) + '<textarea id="bbp-rde" maxlength="800" rows="4"></textarea></label>'
        + '<label>' + escBB(X.fFile) + '<input id="bbp-file" type="file" accept="image/jpeg,image/png,image/webp"></label>'
        + '<div class="bbp-err"></div><div class="bbp-btns"><button type="submit" class="bbp-save">' + escBB(X.save) + '</button><button type="button" class="bbp-cancel" data-cancel>' + escBB(X.cancel) + '</button></div></form>';
    }
    // A part without content is not shown: only an admin can add something, and a failure is always said
    function shown(t) {
      if (!found[t] || found[t].length || (admin && (t === 'camp' || t === 'grp'))) return true;
      return (found.spots || []).some(function (it) { return it.kind === { biz: 'business', exp: 'expert' }[t]; });
    }
    function drawCampaigns() {
      campBox.innerHTML = shown('camp') ? '<div class="bbp"><div class="bbp-title">' + escBB(X.campHead) + '</div><div class="bbp-pane">' + pane('camp') + '</div></div>' : '';
      wire(campBox);
    }
    function drawNew() {
      var tabs = ['biz', 'exp', 'ev', 'ls', 'grp'].filter(shown);
      if (tabs.indexOf(active) < 0) active = tabs[0];
      newBox.innerHTML = !tabs.length ? '' : '<div class="bbp"><div class="bbp-title">' + escBB(X.newHead) + '</div><div class="bbp-tabs" role="tablist">' + tabs.map(function (t) {
        return '<button type="button" class="bbp-tab" role="tab" data-tab="' + t + '" aria-selected="' + (t === active) + '">' + escBB(X[t]) + '</button>';
      }).join('') + '</div><div class="bbp-pane" role="tabpanel">' + pane(active) + '</div></div>';
      wire(newBox);
    }
    // Loads one source again and draws the part it stands in. The events belong to the page.
    async function again(t) {
      if (t === 'ev' || t === 'spots') return o.refresh();
      await load([t]);
      if (t === 'camp') drawCampaigns(); else drawNew();
    }
    function wire(box) {
      box.querySelectorAll('[data-tab]').forEach(function (b) { b.addEventListener('click', function () {
        active = b.getAttribute('data-tab'); drawNew();
        newBox.querySelector('[aria-selected=true]').focus();
      }); });
      box.querySelectorAll('[data-again]').forEach(function (b) { b.addEventListener('click', function () { b.disabled = true; again(b.getAttribute('data-again')); }); });
      function del(attr, table, t) {
        box.querySelectorAll('[' + attr + ']').forEach(function (b) { b.addEventListener('click', async function (ev) {
          ev.preventDefault(); if (!confirm(X.confirmDel)) return;
          try { await o.write(rest + table + '?id=eq.' + encodeURIComponent(b.getAttribute(attr)), 'DELETE'); } catch (e) { console.error(e); alert(X.errDel); return; }
          again(t);
        }); });
      }
      if (editor) del('data-sdel', 'community_news', 'spots');
      if (!admin) return;
      del('data-cdel', 'campaigns', 'camp');
      del('data-gdel', 'community_groups', 'grp');
      box.querySelectorAll('[data-add]').forEach(function (add) {
        var form = add.nextElementSibling;
        add.addEventListener('click', async function () {
          form.style.display = form.style.display === 'block' ? 'none' : 'block';
          var sel = form.querySelector('#bbp-biz');
          if (sel && sel.options.length < 2) {
            var rows;
            try { rows = await getJson(rest + 'businesses?status=eq.approved&select=id,name,city&order=name.asc&limit=500', headers); }
            catch (e) { console.error(e); form.querySelector('.bbp-err').textContent = X.failed; return; }
            rows.forEach(function (r) { var op = document.createElement('option'); op.value = String(r.id); op.textContent = (r.name || '') + (r.city ? ' · ' + r.city : ''); sel.appendChild(op); });
          }
        });
        form.querySelector('[data-cancel]').addEventListener('click', function () { form.style.display = 'none'; });
        form.addEventListener('submit', async function (ev) {
          ev.preventDefault();
          var v = function (id) { return (form.querySelector('#' + id).value || '').trim(); };
          var err = form.querySelector('.bbp-err'); err.textContent = '';
          var btn = form.querySelector('.bbp-save'), file = null, picture = '';
          try {
            if (form.getAttribute('data-form') === 'c') {
              var bid = v('bbp-biz');
              if (!bid || (!v('bbp-ttr') && !v('bbp-tde'))) { err.textContent = X.errC; return; }
              btn.disabled = true;
              await o.write(rest + 'campaigns', 'POST', {
                business_id: bid, badge: v('bbp-badge') || null, title_tr: v('bbp-ttr') || null, title_de: v('bbp-tde') || null,
                description_tr: v('bbp-dtr') || null, description_de: v('bbp-dde') || null,
                sponsored: form.querySelector('#bbp-spon').checked,
                expires_at: new Date(Date.now() + (parseInt(v('bbp-days'), 10) || 30) * 86400000).toISOString()
              });
            } else {
              if (!v('bbp-ntr') && !v('bbp-nde')) { err.textContent = X.errG; return; }
              file = form.querySelector('#bbp-file').files[0];
              btn.disabled = true;
              if (file) picture = (await bbUpload('group-images', file)).url;
              await o.write(rest + 'community_groups', 'POST', {
                name_tr: v('bbp-ntr') || null, name_de: v('bbp-nde') || null, city: v('bbp-city') || null,
                description_tr: v('bbp-gdtr') || null, description_de: v('bbp-gdde') || null,
                rules_tr: v('bbp-rtr') || null, rules_de: v('bbp-rde') || null,
                image_url: picture || null
              });
            }
          } catch (e) {
            console.error('popular save failed:', e);
            if (picture) bbRemoveUpload(picture);
            err.textContent = file && !picture ? (window.bbT || String)(e.message) : X.errSave;
            btn.disabled = false;
            return;
          }
          again(form.getAttribute('data-form') === 'c' ? 'camp' : 'grp');
        });
      });
    }

    await load(['camp']);
    drawCampaigns();
    new IntersectionObserver(async function (seen, watch) {
      if (!seen.some(function (s) { return s.isIntersecting; })) return;
      watch.disconnect();
      await load(['spots', 'biz', 'exp', 'ev', 'ls', 'grp']);
      drawNew();
    }, { rootMargin: '600px' }).observe(newBox);
  }

  window.BBPopular = { T: T, mount: mount, loadGroups: loadGroups, groupTiles: groupTiles };
})();
