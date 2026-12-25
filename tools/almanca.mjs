// Which texts have no German version in lang-de.js?
//   node tools/almanca.mjs                    number of missing texts per page
//   node tools/almanca.mjs saglik.html        the missing texts of one page (or of one script: bb-ortak.js), with their lines
//   node tools/almanca.mjs saglik.html --json the same as {"Türkçe": ""}, ready to be filled in
// {n} stands for a changing part ("{n} üye"). Not counted: texts of members (data-no-translate) and code lines that end with "// stays Turkish".
import fs from 'node:fs';
import { parse } from 'acorn';
import { JSDOM } from 'jsdom';

const root = new URL('../', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, root), 'utf8').replace(/\r/g, '');
const tidy = (s) => s.replace(/\s+/g, ' ').trim();

const source = read('lang-de.js');
const DICT = new Function(`return ${source.slice(source.indexOf('{', source.indexOf('var DICT')), source.indexOf('\n};') + 2)}`)();
for (const extra of process.env.BB_DE ? [process.env.BB_DE] : []) Object.assign(DICT, JSON.parse(fs.readFileSync(extra, 'utf8'))); // texts that are not merged yet
const patterns = Object.keys(DICT).filter((k) => k.includes('{n}')).map((k) => new RegExp(`^${k.split('{n}').map((p) => p.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&')).join('(.+?)')}$`));
const known = (s) => s in DICT || patterns.some((p) => p.test(s));

const words = (s) => s.toLocaleLowerCase('tr').match(/\p{L}{2,}/gu) || [];
const german = new Set(Object.values(DICT).flatMap(words));
const turkish = new Set([...Object.keys(DICT).flatMap(words), 've', 'ile', 'için', 'bir', 'bu', 'çok', 'daha', 'yok', 'var', 'yeni'].filter((w) => !german.has(w)));
const isTurkish = (s) => !/^(BizdenBize|Bizden|Bize)$/.test(s) && !/[{}]|=>|;$|:not\(|[a-z-]:[^;]+;|\dpx|\w=\w+\.|^[a-z][\w-]*$|^[#.\/](?! )|^https?:|^[\w-]+\.(html|js|css|png)\b/.test(s) && (/[ğışİĞŞ]/.test(s) || words(s).some((w) => turkish.has(w)));

const SKIP = 'script,style,textarea,code,pre,noscript,[data-no-translate],[data-de]';
function textsOf(node, window) {
  const out = [];
  const walk = (n) => {
    if (n.nodeType === 3) { if (n.nodeValue.trim()) out.push(n.nodeValue); return; }
    if (n.nodeType === 1) {
      if (n.matches(SKIP) && !(n.tagName === 'TEXTAREA' && !n.closest('[data-no-translate],[data-de]'))) return;
      for (const a of ['placeholder', 'title', 'aria-label', 'alt']) if (n.hasAttribute(a)) out.push(n.getAttribute(a));
      if (n.tagName === 'INPUT' && /^(button|submit)$/.test(n.type)) out.push(n.value);
    }
    if (n.tagName !== 'TEXTAREA') n.childNodes.forEach(walk);
  };
  walk(node);
  return out;
}

const GAP = '\u0001';
function flat(n) { // "a" + b + `c${d}` → one text with gaps
  if (n.type === 'Literal') return typeof n.value === 'string' ? n.value : String(n.value);
  if (n.type === 'TemplateLiteral') return n.quasis.map((q, i) => (q.value.cooked ?? q.value.raw) + (i < n.expressions.length ? GAP : '')).join('');
  if (n.type === 'BinaryExpression' && n.operator === '+') return flat(n.left) + flat(n.right);
  return GAP;
}
const NOT_SHOWN = /^(console\.\w+|(querySelector|querySelectorAll|getElementById|getAttribute|setAttribute|hasAttribute|removeAttribute|addEventListener|getItem|setItem|removeItem|includes|indexOf|startsWith|endsWith|test|match|split|closest|matches|eq|neq|select|from|order|rpc|fetch|contains|add|remove|toggle|RegExp|createElement|postMessage)$)/;
function stringsOf(code) {
  let ast;
  for (const sourceType of ['script', 'module']) { try { ast = parse(code, { ecmaVersion: 'latest', sourceType, locations: true, allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true }); break; } catch { /* next */ } }
  const out = [];
  const visit = (n, parent) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach((x) => visit(x, parent)); return; }
    if (n.type === 'CallExpression' || n.type === 'NewExpression') {
      const name = n.callee.property?.name || n.callee.name || '';
      visit(n.callee, n);
      const full = n.callee.object?.name ? `${n.callee.object.name}.${name}` : name;
      if (NOT_SHOWN.test(name) || NOT_SHOWN.test(full)) { n.arguments.filter((a) => /Function/.test(a.type)).forEach((a) => visit(a, n)); return; }
      visit(n.arguments, n); return;
    }
    if (n.type === 'BinaryExpression' && /^[!=]==?$/.test(n.operator)) return;
    if (n.type === 'SwitchCase') { visit(n.consequent, n); return; }
    if (n.type === 'ConditionalExpression' && /['"]de['"]|BB_LANG|\bde\b/.test(code.slice(n.test.start, n.test.end))) return; // has its own German text
    if (n.type === 'ObjectExpression') { const keys = n.properties.map((p) => p.key?.name || p.key?.value); if (keys.includes('tr') && keys.includes('de')) return; }
    if (n.type === 'Property') { visit(n.value, n); return; }
    if (n.type === 'Literal' || n.type === 'TemplateLiteral' || (n.type === 'BinaryExpression' && n.operator === '+')) {
      const text = flat(n);
      if (/\p{L}{2}/u.test(text)) out.push([n.loc.start.line, text]);
      const inner = (m) => { (m.expressions || [m.left, m.right]).filter(Boolean).forEach((x) => (/^(Literal|TemplateLiteral)$/.test(x.type) && m.type === 'BinaryExpression' ? (x.expressions || []).forEach((e) => visit(e, m)) : x.type === 'BinaryExpression' && x.operator === '+' ? inner(x) : visit(x, m))); };
      if (n.type !== 'Literal') inner(n);
      return;
    }
    for (const k in n) if (k !== 'loc' && n[k] && typeof n[k] === 'object') visit(n[k], n);
  };
  if (ast) visit(ast.body, null);
  return out;
}

function missing(file) {
  const isScript = file.endsWith('.js');
  const html = read(file);
  const { window } = new JSDOM(isScript ? '' : html);
  const lineOf = (needle) => { const i = html.indexOf(needle); return i < 0 ? 0 : html.slice(0, i).split('\n').length; };
  const found = new Map();
  const lines = html.split('\n');
  const judge = (raw, line) => {
    if (/\/\/ stays Turkish$/.test(lines[line - 1])) return;
    const variants = ['7', 'Berlin', ''].map((x) => tidy(raw.replaceAll(GAP, x)));
    if (!variants[2] || variants.slice(0, 2).some(known) || !isTurkish(tidy(raw.replaceAll(GAP, ' ')))) return;
    const key = tidy(raw.replaceAll(GAP, '{n}'));
    if (!found.has(key)) found.set(key, line);
  };
  textsOf(window.document.documentElement, window).forEach((t) => judge(t, lineOf(t.trim().slice(0, 60))));
  const scripts = [...window.document.querySelectorAll('script:not([src])')].filter((s) => !/json|importmap/.test(s.type)).map((s) => s.textContent);
  for (const code of isScript ? [html] : scripts) {
    const start = isScript ? 1 : lineOf(code.slice(0, 200)) || 1;
    for (const [line, text] of stringsOf(code)) {
      const parts = /<[a-z!/]/i.test(text) ? textsOf(new JSDOM(`<template>${text}</template>`).window.document.querySelector('template').content, window) : [text];
      parts.forEach((t) => judge(t, start + line - 1));
    }
  }
  window.close();
  return [...found];
}

const [file, how] = process.argv.slice(2);
const pages = file ? [file] : fs.readdirSync(root).filter((f) => (f.endsWith('.html') && read(f).includes('"lang.js"')) || (f.endsWith('.js') && !/^(lang.*|supabase|sw)\.js$/.test(f))).sort();
for (const f of pages) {
  const list = missing(f);
  if (!file) { if (list.length) console.log(`${f}: ${list.length}`); continue; }
  if (how === '--json') console.log(JSON.stringify(Object.fromEntries(list.map(([t]) => [t, ''])), null, 1));
  else { list.forEach(([t, line]) => console.log(`${line}: ${t}`)); console.log(`${f}: ${list.length} metnin Almancası yok`); }
}
