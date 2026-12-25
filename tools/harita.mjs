// Map of a page: which function is on which lines and which tables it uses.
// The pages are up to 3,000 lines long. Look here first, then read only the lines you need.
//
//   node tools/harita.mjs mahallem.html            all functions of the page
//   node tools/harita.mjs mahallem.html yorum      only functions whose name, tables or text contain "yorum"
//   node tools/harita.mjs --tablo profiles         every function of the site that uses this table or database function
//   node tools/harita.mjs --site                   one line per page: size, title, tables
import fs from 'node:fs';
import { parse } from 'acorn';
import { full } from 'acorn-walk';

const [arg, filter = ''] = process.argv.slice(2);
if (!arg) { console.log('node tools/harita.mjs <sayfa.html | --tablo ad | --site> [kelime]'); process.exit(1); }
const SKIP = new Set(['supabase.js', 'lang-de.js']);
// The pages reach the database in several ways: fetch('…/rest/v1/x'), .from('x'), sbGet('x'), REST + 'x', get('x?select=…')
const CALL = /(?:\/rest\/v1\/(?:rpc\/)?|\/functions\/v1\/|\.(?:from|rpc)\(\s*['"`]|rpc\/|\bREST\s*\+\s*['"`]|\b(?:sb|api)\w*\(\s*(?:'(?:GET|POST|PATCH|DELETE)',\s*)?['"`]\/?)([a-z][a-z0-9_-]{2,})|['"`]([a-z][a-z0-9_]{2,})\?[a-z_]+=/g;
const calls = (code) => [...new Set([...code.matchAll(CALL)].map((m) => m[1] || m[2]).filter((t) => t !== 'rpc' && t !== 'rest'))];

function functions(file) {
  const text = fs.readFileSync(file, 'utf8');
  const lineAt = (i) => { let n = 1; for (let k = text.indexOf('\n'); k >= 0 && k < i; k = text.indexOf('\n', k + 1)) n++; return n; };
  const blocks = file.endsWith('.js') ? [{ code: text, at: 0 }]
    : [...text.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*json)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => ({ code: m[1], at: m.index + m[0].indexOf('>') + 1 }));
  const found = [];
  for (const { code, at } of blocks) {
    let tree;
    const first = lineAt(at);
    const read = (sourceType) => parse(code, { ecmaVersion: 'latest', locations: true, sourceType });
    try { tree = read('script'); } catch { try { tree = read('module'); } catch (e) { console.error(`${file}: ${first}. satırda başlayan kod okunamadı: ${e.message}`); continue; } }
    const add = (name, node) => { if (name && node) found.push({ name, from: first + node.loc.start.line - 1, to: first + node.loc.end.line - 1, code: code.slice(node.start, node.end) }); };
    const isFn = (n) => n && /Function/.test(n.type);
    full(tree, (n) => {
      if (n.type === 'FunctionDeclaration') add(n.id?.name, n);
      if (n.type === 'VariableDeclarator' && isFn(n.init)) add(n.id.name, n.init);
      if (n.type === 'AssignmentExpression' && isFn(n.right)) add(n.left.property?.name || n.left.name, n.right);
    });
  }
  return { text, list: found.filter((f, i) => found.findIndex((g) => g.name === f.name && g.from === f.from) === i).sort((a, b) => a.from - b.from) };
}
const row = (f) => `${f.from}-${f.to} ${f.name}${calls(f.code).length ? '  [' + calls(f.code).join(', ') + ']' : ''}`;
const files = () => fs.readdirSync('.').filter((f) => /\.(html|js)$/.test(f) && !SKIP.has(f));

if (arg === '--site') {
  for (const f of files().filter((f) => f.endsWith('.html'))) {
    const { text } = functions(f);
    const title = (text.match(/<title>([^<]*)/i) || [])[1] || '';
    console.log(`${f} | ${text.split('\n').length} | ${title.trim()} | ${calls(text).join(', ')}`);
  }
} else if (arg === '--tablo') {
  for (const f of files()) {
    const hits = functions(f).list.filter((x) => calls(x.code).includes(filter));
    if (hits.length) console.log(`${f}\n${hits.map((x) => '  ' + row(x)).join('\n')}`);
  }
} else {
  const { text, list } = functions(arg);
  const want = filter.toLowerCase();
  const shown = list.filter((f) => !want || f.name.toLowerCase().includes(want) || f.code.toLowerCase().includes(want));
  console.log(`${arg}: ${text.split('\n').length} satır, ${list.length} fonksiyon${want ? `, "${filter}" geçen ${shown.length}` : ''}`);
  console.log(shown.map(row).join('\n'));
}
