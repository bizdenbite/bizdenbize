// Old-file alarm: does a change throw away work that somebody else put into main shortly before?
// That happens when a file is downloaded, edited for days and uploaded again: git sees a normal edit,
// but everything added in the meantime is gone.
//
// Usage: node stale-upload.mjs <base> <head> [days]     exit code 1 = suspicious
// It needs the full history (in GitHub Actions: fetch-depth: 0).
import { execFileSync } from 'node:child_process';

const [base, head, days = '45'] = process.argv.slice(2);
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
const useful = (line) => line.trim().length > 12; // braces and empty lines say nothing
const linesOf = (rev, file) => { try { return new Set(git('show', `${rev}:${file}`).split('\n').map((l) => l.trim()).filter(useful)); } catch { return null; } };

const start = git('merge-base', base, head).trim();
const until = git('log', '-1', '--format=%cI', start).trim();
const since = new Date(new Date(until) - Number(days) * 864e5).toISOString();
const files = git('diff', '--name-only', '--diff-filter=M', `${start}..${head}`).split('\n').filter((f) => /\.(html|js|mjs|ts|sql|css|json)$/.test(f));

const alarms = [];
for (const file of files) {
  const before = linesOf(start, file);
  const after = linesOf(head, file);
  if (!before || !after) continue;
  for (const commit of git('log', '--first-parent', '--format=%H', `--since=${since}`, start, '--', file).split('\n').filter(Boolean)) {
    let patch = '';
    try { patch = git('diff', '-U0', `${commit}^1`, commit, '--', file); } catch { continue; } // first commit of the file
    const added = new Set(patch.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).map((l) => l.slice(1).trim()).filter(useful));
    const alive = [...added].filter((l) => before.has(l)); // still there in main
    if (alive.length < 4) continue; // too little to judge
    const gone = alive.filter((l) => !after.has(l));
    if (gone.length / alive.length < 0.8) continue;
    const [date, subject] = git('log', '-1', '--format=%cs%x09%s', commit).trim().split('\t');
    alarms.push({ file, date, subject, gone: gone.length, example: gone.sort((a, b) => b.length - a.length)[0].slice(0, 100) });
  }
}

if (!alarms.length) {
  console.log(`TAMAM: ${files.length} değişen dosyada, son ${days} günün işini silen bir şey yok.`);
  process.exit(0);
}
console.log('DİKKAT: Bu değişiklik, yakın zamanda eklenmiş bir işi siliyor. Dosya eski bir kopyadan hazırlanmış olabilir.\n');
for (const a of alarms) console.log(`- ${a.file}: ${a.date} tarihli "${a.subject}" değişikliğinin ${a.gone} satırı kayboluyor.\n    örnek: ${a.example}`);
console.log('\nBilerek silindiyse: pull request\'e "eski-dosya-tamam" etiketini ekle.');
console.log('Bilerek değilse: dosyanın en yeni hâlini main\'den al, değişikliği onun üstünde yeniden yap.');
process.exit(1);
