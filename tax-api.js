/* tax-api.js — helpers of the tax pages (abibot-vergi, vergi-formu, paket-checkout, uzman-paket-fiyatlari, admin-steuer).
   Load it after bb-ortak.js. It uses the login of the page (window._currentSession) and has none of its own.

   BBTax.ready()                     waits for the login → { uid }; without one: to the login page, null
   BBTax.get(path)                   → rows
   BBTax.change(method, path, body)  writes; fails when nothing was written → rows
   BBTax.rpc(name, args)             database function. Its Error has the name of the refusal in .code
   BBTax.fn(action, extra)           server function "tax-pay" (Stripe); its Error too
   BBTax.help(error)                 what a person can do now: check the connection, or wait because the server refused.
                                     The page says first what did not work: 'Kaydedilemedi. ' + BBTax.help(error)
   BBTax.eur(cents), .pick(row, 'title_tr', 'title_de'), .lang(), .esc(v), .uid()
   BBTax.church                      church membership: asked, used and stored only with an own consent (form and chat)
     .consent                        the field that holds the time of the consent; stored together with the answers
     .fields                         the answers; they are deleted when the consent is taken back
     .text.tr, .text.de              { label, why }: the sentence beside the box and what it means */
(function () {
  'use strict';
  var SB = 'https://nsizpnhffjmockgeyqto.supabase.co';
  var ANON = 'sb_publishable_KFF6r8T9sYm7cMKVxKZheA_GNo7VJft';
  var tok = null, uid = null;

  function lang() {
    var l = 'tr';
    try { l = window.BB_LANG || localStorage.getItem('bb_language') || localStorage.getItem('bb_lang') || 'tr'; } catch (e) {}
    return l === 'de' ? 'de' : 'tr';
  }
  function eur(cents) {
    var v = (Number(cents) || 0) / 100;
    var s = v.toLocaleString(lang() === 'de' ? 'de-DE' : 'tr-TR', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
    return s + ' €';
  }
  function hdr(extra) {
    var h = { apikey: ANON, Authorization: 'Bearer ' + tok, Accept: 'application/json' };
    for (var k in (extra || {})) h[k] = extra[k];
    return h;
  }
  async function ready() {
    var waited = 0;
    while (!window._authReady && waited < 4000) { await new Promise(function (r) { setTimeout(r, 50); }); waited += 50; }
    try { if (window._authReady) await window._authReady; } catch (e) {}
    var s = window._currentSession;
    if (!s || !s.access_token) { bbLogin(); return null; }
    tok = s.access_token; uid = s.user && s.user.id;
    return { uid: uid };
  }
  // Without a connection the error has the code "offline"
  function send(path, init) {
    return fetch(SB + path, init).catch(function () { var err = new Error('offline'); err.code = 'offline'; throw err; });
  }
  var HELP = {
    tr: { offline: 'İnternetini kontrol edip tekrar dene.', refused: 'Biraz sonra tekrar dene. Sorun sürerse support@bizdenbize.com adresine yaz.' },
    de: { offline: 'Prüf deine Internetverbindung und versuch es noch einmal.', refused: 'Versuch es etwas später noch einmal. Wenn es wieder nicht geht, schreib an support@bizdenbize.com.' }
  };
  function help(error, l) { return HELP[l || lang()][error && error.code === 'offline' ? 'offline' : 'refused']; }
  async function get(path) {
    var r = await send('/rest/v1/' + path, { headers: hdr() });
    if (!r.ok) throw new Error('get_' + r.status);
    return r.json();
  }
  // Schreibzugriffe: PostgREST meldet RLS-Sperren als 200 + leere Liste -> als Fehler behandeln
  async function change(method, path, body, prefer) {
    var r = await send('/rest/v1/' + path, {
      method: method,
      headers: hdr({ 'Content-Type': 'application/json', Prefer: (prefer ? prefer + ',' : '') + 'return=representation' }),
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    if (!r.ok) throw new Error('change_' + r.status);
    var rows = await r.json();
    if (!Array.isArray(rows) || !rows.length) throw new Error('change_blocked');
    return rows;
  }
  async function rpc(name, args) {
    var r = await send('/rest/v1/rpc/' + name, { method: 'POST', headers: hdr({ 'Content-Type': 'application/json' }), body: JSON.stringify(args || {}) });
    var data = null;
    try { data = await r.json(); } catch (e) {}
    if (!r.ok) { var m = (data && (data.message || data.hint)) || ('rpc_' + r.status); var err = new Error(m); err.code = m; throw err; }
    return data;
  }
  async function fn(action, extra) {
    var body = { action: action }; for (var k in (extra || {})) body[k] = extra[k];
    var r = await send('/functions/v1/tax-pay', { method: 'POST', headers: hdr({ 'Content-Type': 'application/json' }), body: JSON.stringify(body) });
    var data = null; try { data = await r.json(); } catch (e) {}
    if (!r.ok) { var err = new Error((data && data.error) || ('fn_' + r.status)); err.code = (data && data.error) || ('fn_' + r.status); throw err; }
    return data;
  }
  var church = {
    consent: 'church_consent_at',
    fields: ['church_member', 'spouse_church_member', 'church_tax_paid', 'spouse_church_tax_paid'],
    text: {
      tr: { label: 'Kilise üyeliğiyle ilgili yanıtlarımın vergi hesabı için saklanmasına ve kullanılmasına açıkça izin veriyorum.',
        why: 'Bu sorular dinî inancın hakkında bilgi verebilir. Yanıtlamak zorunda değilsin; o zaman tahmin kilise vergisi olmadan hesaplanır. AbiBOT\'a vergi sorusu sorduğunda yanıtların yapay zekâ sağlayıcımıza (Anthropic) da iletilir. İşareti istediğin an kaldırabilirsin, yanıtların o anda silinir.' },
      de: { label: 'Ich willige ausdrücklich ein, dass meine Angaben zur Kirchenmitgliedschaft für die Steuerberechnung gespeichert und verwendet werden.',
        why: 'Diese Fragen können etwas über deinen Glauben aussagen. Du musst sie nicht beantworten; die Schätzung wird dann ohne Kirchensteuer berechnet. Wenn du AbiBOT eine Steuerfrage stellst, gehen auch diese Angaben an unseren KI-Anbieter (Anthropic). Du kannst den Haken jederzeit entfernen, deine Angaben werden dann sofort gelöscht.' }
    }
  };
  function pick(o, tr, de) { return (lang() === 'de' ? o[de] : o[tr]) || o[tr] || o[de] || ''; }

  window.BBTax = { lang: lang, esc: window.escBB, eur: eur, ready: ready, get: get, change: change, rpc: rpc, fn: fn, help: help, pick: pick, church: church,
    uid: function () { return uid; } };
})();
