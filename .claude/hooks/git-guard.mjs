// Keeps every Claude session on a fresh branch and away from main (main = live site).
//   node git-guard.mjs start   at the start of a session: tells Claude how old the branch is
//   node git-guard.mjs check   before every command: stops a push or a commit to main
// This is a help, not a lock. The lock is the rule for "main" in the GitHub settings.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const git = (...args) => {
  try { return execFileSync('git', args, { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; }
};
const branch = git('branch', '--show-current');

if (process.argv[2] === 'start') {
  const online = git('fetch', '--quiet', 'origin', '+refs/heads/main:refs/remotes/origin/main') !== null;
  const behind = Number(git('rev-list', '--count', 'HEAD..origin/main') || 0);
  if (!online) console.log('Could not reach GitHub: this copy may be old. Say so before you change files.');
  if (behind) console.log(`This copy is ${behind} changes behind the live version (origin/main). Bring it up to date before you edit anything: on a new task "git switch -c is/<topic> origin/main", on a running task "git merge origin/main".`);
  if (branch === 'main') console.log('You are on main, the live site. Do not edit here. Start with "git switch -c is/<topic> origin/main".');
  process.exit(0);
}

let command = '';
try { command = JSON.parse(fs.readFileSync(0, 'utf8')).tool_input?.command || ''; } catch { process.exit(0); }
const deny = (reason) => {
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } }));
  process.exit(0);
};

let onMain = branch === 'main';
for (const part of command.split(/&&|\|\||[;|\n]/)) {
  const words = part.trim().split(/\s+/).map((w) => w.replace(/^["']|["']$/g, ''));
  while (/^\w+=/.test(words[0])) words.shift(); // NAME=value in front of the command
  if (words.shift() !== 'git') continue;
  while (words[0]?.startsWith('-')) words.splice(0, /^-[cC]$/.test(words[0]) ? 2 : 1); // git -C folder …
  const args = words;
  if (args[0] === 'switch' || args[0] === 'checkout') onMain = args.at(-1) === 'main';
  if (args[0] === 'commit' && onMain) deny('main is the live site. First: git switch -c is/<topic> origin/main');
  if (args[0] === 'push') {
    const [, ...targets] = args.slice(1).filter((a) => !a.startsWith('-')); // without the name of the remote
    const toMain = targets.length ? targets.some((t) => { const to = t.replace(/^\+/, '').split(':').pop().replace('refs/heads/', ''); return to === 'main' || (to === 'HEAD' && onMain); }) : onMain;
    if (toMain) deny('main is the live site: nobody pushes there directly. Push your branch and open a pull request (skill is-bitir).');
  }
}
