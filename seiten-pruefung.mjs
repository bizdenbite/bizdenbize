#!/usr/bin/env node
/**
 * BizdenBize — page check
 * =======================
 *
 * Looks for the kind of defect nobody reports because nothing crashes:
 * a button looks usable, you click it, and nothing happens.
 *
 * Checked per HTML page:
 *
 *   1. Handlers without a function
 *      onclick="doSomething()" — and doSomething exists nowhere. The button
 *      throws an error into a console nobody has open.
 *
 *   2. Duplicate IDs
 *      Two elements with the same id. getElementById takes the first one,
 *      the rest is unreachable.
 *
 *   3. Blocked components
 *      Shared components often start with
 *          if (document.getElementById('xyz')) return;
 *      If an element with that id is already hard-coded in the HTML, the
 *      component aborts — and does not attach its click handlers. That is
 *      exactly how the contact (İletişim) button on nachhilfe.html broke:
 *      the window opened, the buttons did nothing.
 *
 *   4. Syntax errors in inline scripts
 *
 * Usage:    node seiten-pruefung.mjs [repo-directory]
 * Setup:    npm install acorn acorn-walk jsdom   (the workflow does this)
 * Exit:     0 = clean, 1 = findings
 *
 * -- Pitfalls that produced real false alarms while building this --
 *
 *  * <script type="module"> must be parsed as a module, otherwise every
 *    import fails and the file counts as empty. Then every function in it
 *    looks "undefined". Hence: try as a script first, as a module on error.
 *
 *  * A module has its own scope. function x(){} inside it is NOT global
 *    and not reachable from onclick. Only window.x = ... makes it global.
 *    That is not a false alarm but a real trap — deliberately counted here.
 *
 *  * Files wrapped in an IIFE — (function(){ ... })() — also export only
 *    via window.
 *
 *  * site-footer.js loads site-kesfet.js at runtime. It appears in no
 *    <script src>, yet its functions are global. Without this special case
 *    the check reports toggleKesfet & co. as missing on twenty pages.
 *    All wrong.
 *
 *  * rgba(), var(), calc() in style attributes are not function calls.
 *    Neither are .setItem() or .click() — methods on an object. Only
 *    free-standing identifiers count.
 */

import fs from 'fs';
import path from 'path';
import * as acorn from 'acorn';
import * as walk from 'acorn-walk';
import { JSDOM } from 'jsdom';

const REPO = process.argv[2] || '.';

// ── Parsen: erst klassisches Skript, sonst Modul ──────────────────
function parseAny(src) {
  try {
    return { ast: acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true }), isModule: false };
  } catch (e1) {
    try {
      return { ast: acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module' }), isModule: true };
    } catch (e2) {
      return { ast: null, isModule: false, error: e1.message };
    }
  }
}

/** Namen, die wirklich global werden. */
function globalNames(src, forceModuleScope) {
  const r = parseAny(src);
  if (!r.ast) return { names: new Set(), parseError: r.error };
  const names = new Set();

  // window.X = ... always counts, however deeply nested
  walk.simple(r.ast, {
    AssignmentExpression(n) {
      const l = n.left;
      if (l.type === 'MemberExpression' && !l.computed &&
          l.object.type === 'Identifier' && (l.object.name === 'window' || l.object.name === 'globalThis') &&
          l.property.type === 'Identifier') names.add(l.property.name);
    }
  });

  // Deklarationen auf oberster Ebene nur, wenn kein eigener Scope drumherum
  if (!(forceModuleScope || r.isModule)) {
    for (const n of r.ast.body) {
      if ((n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') && n.id) names.add(n.id.name);
      if (n.type === 'VariableDeclaration')
        for (const d of n.declarations) if (d.id.type === 'Identifier') names.add(d.id.name);
    }
  }
  return { names, parseError: null };
}

/** Is the whole file wrapped in an IIFE? */
function isWrapped(src) {
  const r = parseAny(src);
  if (!r.ast) return false;
  const body = r.ast.body.filter(n => n.type !== 'EmptyStatement');
  if (body.length !== 1 || body[0].type !== 'ExpressionStatement') return false;
  const e = body[0].expression;
  return e.type === 'CallExpression' || (e.type === 'UnaryExpression' && e.argument.type === 'CallExpression');
}

// Globale Namen, die der Browser mitbringt — nie als fehlend melden
const BROWSER = new Set(['alert','confirm','prompt','fetch','setTimeout','setInterval','clearTimeout','clearInterval',
  'parseInt','parseFloat','encodeURIComponent','decodeURIComponent','isNaN','isFinite','Number','String','Boolean',
  'Array','Object','JSON','Math','Date','RegExp','Promise','Map','Set','Error','URL','URLSearchParams','FormData',
  'requestAnimationFrame','structuredClone','btoa','atob','open','close','print','scrollTo','getComputedStyle','Image']);

const ON_ATTR = /^on(click|change|submit|input|focus|blur|keyup|keydown|keypress|mouseover|mouseout|dblclick)$/i;

function auditPage(file) {
  const html = fs.readFileSync(path.join(REPO, file), 'utf8');
  const doc = new JSDOM(html).window.document;   // Skripte laufen bewusst NICHT
  const found = { file, dupIds: [], missing: [], blocked: [], parseErrors: [] };

  const seen = {};
  for (const el of doc.querySelectorAll('[id]')) seen[el.id] = (seen[el.id] || 0) + 1;
  found.dupIds = Object.entries(seen).filter(([, n]) => n > 1);

  const defined = new Set();

  for (const s of doc.querySelectorAll('script')) {
    const src = s.getAttribute('src');
    if (src) {
      if (/^https?:|^\/\//.test(src)) continue;          // CDN interessiert nicht
      const base = src.split('?')[0].replace(/^\.?\//, '');
      const p = path.join(REPO, base);
      if (!fs.existsSync(p)) { found.parseErrors.push(`${base}: file missing from the repo`); continue; }
      const js = fs.readFileSync(p, 'utf8');
      const declaredModule = (s.getAttribute('type') || '').includes('module');
      const { names, parseError } = globalNames(js, isWrapped(js) || declaredModule);
      if (parseError) found.parseErrors.push(`${base}: ${parseError}`);
      names.forEach(n => defined.add(n));

      // Baustein, der bei vorhandenem Markup abbricht
      for (const m of js.matchAll(/getElementById\(['"]([^'"]+)['"]\)\)\s*return/g))
        if (doc.getElementById(m[1])) found.blocked.push([base, m[1]]);
    } else {
      const body = s.textContent || '';
      if (!body.trim()) continue;
      const isModule = (s.getAttribute('type') || '').includes('module');
      const { names, parseError } = globalNames(body, isModule);
      if (parseError) found.parseErrors.push(`inline: ${parseError}`);
      names.forEach(n => defined.add(n));
    }
  }

  // site-footer.js zieht site-kesfet.js zur Laufzeit nach
  if (doc.querySelector('script[src*="site-footer.js"]') && fs.existsSync(path.join(REPO, 'site-kesfet.js'))) {
    const kjs = fs.readFileSync(path.join(REPO, 'site-kesfet.js'), 'utf8');
    globalNames(kjs, isWrapped(kjs)).names.forEach(n => defined.add(n));
  }

  // Calls in the handler attributes
  const called = new Map();
  for (const el of doc.querySelectorAll('*')) {
    for (const a of Array.from(el.attributes)) {
      if (!ON_ATTR.test(a.name)) continue;
      const r = parseAny(a.value);
      if (!r.ast) continue;
      walk.simple(r.ast, {
        CallExpression(n) {                              // nur freistehend, nicht obj.methode()
          if (n.callee.type === 'Identifier' && !BROWSER.has(n.callee.name) && !called.has(n.callee.name))
            called.set(n.callee.name, `<${el.tagName.toLowerCase()} ${a.name}>`);
        }
      });
    }
  }
  found.missing = [...called.keys()].filter(n => !defined.has(n)).sort().map(n => `${n} ${called.get(n)}`);
  return found;
}

// ── Lauf ──────────────────────────────────────────────────────────
const pages = fs.readdirSync(REPO).filter(f => f.endsWith('.html')).sort();
const hits = pages.map(auditPage)
  .filter(r => r.dupIds.length || r.missing.length || r.blocked.length || r.parseErrors.length);

console.log(`${pages.length} pages checked — ${hits.length} with findings\n`);
for (const r of hits) {
  console.log('── ' + r.file);
  if (r.blocked.length)     console.log('   Component blocked     :', r.blocked.map(([f, i]) => `${f} waits for #${i}`).join(', '));
  if (r.dupIds.length)      console.log('   Duplicate ID          :', r.dupIds.map(([i, n]) => `${i} (${n}×)`).join(', '));
  if (r.missing.length)     console.log('   Handler without func. :', r.missing.join(', '));
  if (r.parseErrors.length) console.log('   Syntax problem        :', r.parseErrors.join(' | '));
}
if (!hits.length) console.log('No dead handlers, no duplicate IDs, no blocked components.');
process.exit(hits.length ? 1 : 0);
