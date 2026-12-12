/* tax-api.js — gemeinsame Helfer für AbiBOT Vergi (Pakete, Checkout, Berater, Admin).
   Nutzt die Sitzung aus window._currentSession (auth-gate.js). Kein eigener Login. */
(function () {
  'use strict';
  var SB = 'https://wxjudojlwksivhzjnmim.supabase.co';
  var ANON = 'sb_publishable_52tr_hEnnQ3kllZexTue0Q_ByF71303';
  var tok = null, uid = null;

  function lang() {
    var l = 'tr';
    try { l = window.BB_LANG || localStorage.getItem('bb_language') || localStorage.getItem('bb_lang') || 'tr'; } catch (e) {}
    return l === 'de' ? 'de' : 'tr';
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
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
    if (!s || !s.access_token) { window.location.replace('login.html'); return null; }
    tok = s.access_token; uid = s.user && s.user.id;
    return { uid: uid };
  }
  async function get(path) {
    var r = await fetch(SB + '/rest/v1/' + path, { headers: hdr() });
    if (!r.ok) throw new Error('get_' + r.status);
    return r.json();
  }
  // Schreibzugriffe: PostgREST meldet RLS-Sperren als 200 + leere Liste -> als Fehler behandeln
  async function change(method, path, body, prefer) {
    var r = await fetch(SB + '/rest/v1/' + path, {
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
    var r = await fetch(SB + '/rest/v1/rpc/' + name, { method: 'POST', headers: hdr({ 'Content-Type': 'application/json' }), body: JSON.stringify(args || {}) });
    var data = null;
    try { data = await r.json(); } catch (e) {}
    if (!r.ok) { var m = (data && (data.message || data.hint)) || ('rpc_' + r.status); var err = new Error(m); err.code = m; throw err; }
    return data;
  }
  async function fn(action, extra) {
    var body = { action: action }; for (var k in (extra || {})) body[k] = extra[k];
    var r = await fetch(SB + '/functions/v1/tax-pay', { method: 'POST', headers: hdr({ 'Content-Type': 'application/json' }), body: JSON.stringify(body) });
    var data = null; try { data = await r.json(); } catch (e) {}
    if (!r.ok) { var err = new Error((data && data.error) || ('fn_' + r.status)); err.code = (data && data.error) || ('fn_' + r.status); throw err; }
    return data;
  }
  function pick(o, tr, de) { return (lang() === 'de' ? o[de] : o[tr]) || o[tr] || o[de] || ''; }

  window.BBTax = { lang: lang, esc: esc, eur: eur, ready: ready, get: get, change: change, rpc: rpc, fn: fn, pick: pick,
    uid: function () { return uid; } };
})();
