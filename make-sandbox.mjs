#!/usr/bin/env node
/**
 * BizdenBize — create the sandbox copy
 * ====================================
 *
 * Usage:   node sandbox/make-sandbox.mjs <source folder> <target folder>
 *
 * Turns the site's source code into a copy that talks ONLY to the sandbox
 * Supabase project:
 *
 *   1. Replaces the project ID and publishable key (and, if entered, the
 *      Maps key) in all pages.
 *   2. Adds a red "SANDBOX" bar at the bottom and sets noindex.
 *   3. At the end, CHECKS that the result contains neither the ID nor the
 *      key of the live project anywhere. If anything is left, the script
 *      stops and NOTHING is published.
 *
 * The source files are never modified. The result must never reach the
 * branch "main"; the GitHub Action writes it only to "sandbox-deploy".
 *
 * Exit code: 0 = done, 1 = error (target folder removed or incomplete).
 */
import fs from 'fs';
import path from 'path';

const [src, out] = process.argv.slice(2);
if (!src || !out) { console.error('Usage: make-sandbox.mjs <source> <target>'); process.exit(1); }

const cfg = JSON.parse(fs.readFileSync(path.join(src, 'sandbox', 'config.json'), 'utf8'));
const { live, sandbox } = cfg;

function fail(msg) { console.error('ERROR: ' + msg); process.exit(1); }

// ── Check the inputs ─────────────────────────────────────────────
if (!live?.ref || !live?.anonKey) fail('config.json: live.ref and live.anonKey are missing.');
if (!sandbox?.ref || !sandbox?.anonKey) fail('config.json: sandbox.ref and sandbox.anonKey are still empty. Create the sandbox project first and enter its values.');
if (!/^[a-z0-9]{20}$/.test(sandbox.ref)) fail('sandbox.ref does not look like a Supabase project ref (20 lowercase letters/digits): ' + sandbox.ref);
if (sandbox.ref === live.ref) fail('sandbox.ref equals live.ref. That would point the sandbox at the real database.');
if (sandbox.anonKey === live.anonKey) fail('sandbox.anonKey equals live.anonKey.');
if (/service_role|secret/i.test(sandbox.anonKey) || sandbox.anonKey.startsWith('sb_secret_')) fail('sandbox.anonKey looks like a secret key. Enter only the publishable/anon key.');
if (!/^(sb_publishable_|eyJ)/.test(sandbox.anonKey)) fail('sandbox.anonKey starts with neither sb_publishable_ nor eyJ.');
if (sandbox.mapsKey && sandbox.mapsKey === live.mapsKey) fail('sandbox.mapsKey equals live.mapsKey; use a separate key for the sandbox.');

// ── Copy and rewrite ─────────────────────────────────────────────
const SKIP_DIRS = new Set(['.git', '.github', 'node_modules', 'backend', 'supabase', 'tools', 'sandbox', 'scripts', '_out']);
const TEXT_EXT = new Set(['.html', '.js', '.json', '.css', '.txt', '.xml', '.webmanifest']);
const SKIP_EXT = new Set(['.sql', '.ts', '.md']);

const BANNER = '<div id="bb-sandbox-bar" style="position:fixed;left:0;right:0;bottom:0;z-index:2147483647;' +
  'background:#D42B2B;color:#fff;font:600 12px/1.2 system-ui,sans-serif;text-align:center;padding:6px 8px;' +
  'pointer-events:none;letter-spacing:.02em">SANDBOX — test environment, no real data</div>';
const NOINDEX = '<meta name="robots" content="noindex,nofollow">';

const stats = { files: 0, text: 0, changed: 0, html: 0, replaced: 0 };

function rewrite(text, isHtml) {
  let n = 0;
  const swap = (from, to) => { if (!from) return; const parts = text.split(from); n += parts.length - 1; text = parts.join(to); };
  swap(live.ref, sandbox.ref);
  swap(live.anonKey, sandbox.anonKey);
  if (sandbox.mapsKey) swap(live.mapsKey, sandbox.mapsKey);
  if (isHtml) {
    if (!text.includes('bb-sandbox-bar')) {
      const i = text.lastIndexOf('</body>');
      text = i >= 0 ? text.slice(0, i) + BANNER + text.slice(i) : text + BANNER;
      n++;
    }
    if (!text.includes('name="robots"')) {
      const m = text.match(/<head[^>]*>/i);
      if (m) { const j = m.index + m[0].length; text = text.slice(0, j) + NOINDEX + text.slice(j); n++; }
    }
  }
  return [text, n];
}

function walk(dir, rel) {
  fs.mkdirSync(path.join(out, rel), { recursive: true });
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = path.join(rel, e.name);
    if (e.isDirectory()) { if (rel === '' && SKIP_DIRS.has(e.name)) continue; walk(dir, r); continue; }
    if (!e.isFile()) continue;
    const ext = path.extname(e.name).toLowerCase();
    if (SKIP_EXT.has(ext)) continue;
    stats.files++;
    const from = path.join(dir, r), to = path.join(out, r);
    if (TEXT_EXT.has(ext)) {
      stats.text++;
      const orig = fs.readFileSync(from, 'utf8');
      const [t, n] = rewrite(orig, ext === '.html');
      if (ext === '.html') stats.html++;
      if (t !== orig) stats.changed++;
      stats.replaced += n;
      fs.writeFileSync(to, t);
    } else {
      fs.copyFileSync(from, to);
    }
  }
}

if (fs.existsSync(out)) fs.rmSync(out, { recursive: true, force: true });
walk(src, '');

// ── Cross-check: nothing of the live project may be left ─────────
const leaks = [];
(function scan(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { scan(p); continue; }
    const s = fs.readFileSync(p).toString('latin1');
    for (const needle of [live.ref, live.anonKey]) if (s.includes(needle)) leaks.push(`${path.relative(out, p)} contains ${needle.slice(0, 12)}…`);
  }
})(out);

if (leaks.length) {
  console.error('ERROR: The result still contains the live project:');
  for (const l of leaks.slice(0, 20)) console.error('  ' + l);
  fs.rmSync(out, { recursive: true, force: true });
  process.exit(1);
}
if (!stats.replaced) fail('Nothing was replaced. Wrong source folder?');
if (stats.html < 10) fail('Fewer than 10 HTML pages found (' + stats.html + '). Wrong source folder?');

console.log(`Sandbox copy done: ${stats.files} files, ${stats.html} pages, ${stats.changed} files changed, ${stats.replaced} replacements. Live project references in the result: 0.`);
