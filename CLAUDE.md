# BizdenBize

Community site for Turkish speakers in Germany. Plain HTML pages, no framework, no build step: each page carries its own CSS and JavaScript. Supabase holds the data, Vercel serves the files.

**`main` is the live site.** Whatever lands there is online about a minute later, and real members use it.

Answer in Turkish, in simple words. The people here may not know git: do the git work yourself and say in one sentence what happened.

## Every task
1. Start from the newest live version: `git fetch origin && git switch -c is/<topic> origin/main`. Never build on an older copy or on a file from a chat.
2. One task, one branch, one pull request. First look at the open ones: `gh api repos/bizdenbite/bizdenbize/pulls --jq '.[]|[.number,.title,.head.ref]|@tsv'`. If one of them changes the same page, finish that one first.
3. Before you write code, say what "done" means. Then test exactly that.
4. Finish with the skill `is-bitir`. Never push to `main`, never merge a pull request, never deploy: a person looks at the preview and presses Merge.

## Read little
Pages have up to 3,000 lines. Never read one as a whole.
- `node tools/harita.mjs mahallem.html [word]` lists the functions with their lines and tables. Then read only those lines.
- `node tools/harita.mjs --tablo profiles` shows who uses a table, `--site` gives one line per page.
- Needs `npm ci --prefix tools` once. Search in `lang-de.js`, don't read it. `supabase.js` is a library: leave it alone.

## Where things are
| What | Where |
| --- | --- |
| Feed, messages, groups | `mahallem.html`, `messages.html`, `gruppen.html`, `gruppe.html` |
| **My own** page / **another member's** page | `profile.html` / `profil.html` (mixed up before: check the name twice) |
| Listings | `emlak`, `classifieds`, `is-guc`, `ev-takasi`, `nachhilfe`, `saglik`, `business`, `events`, `webinar` |
| Experts | `uzmanlar.html` (list), `expert-profile.html` (one expert), `expert-panel.html` (their own work), `uzman-basvuru.html` (application) |
| AbiBOT and tax | `abibot.html`, `vergi-formu.html`, `paket-checkout.html`, `uzman-paket-fiyatlari.html`; shared by them: `tax-api.js` (requests, consent for the church questions, error sentences) |
| Blog and contact | `blog.html`, `blog-post.html` (one article), `gorus-gonder.html` (a member sends a text), `iletisim.html`, `newsletter-form.js`; shared by the blog pages: `blog-ortak.js`; `api/gorus.js` runs on Vercel and builds the preview of a shared article (`/gorus/<name>`) |
| Admin | `admin.html`, `blog-admin.html`, `admin-steuer.html` |
| Shared by all pages | `bb-ortak.js` (first script in `<head>`; its head comment lists all helpers): login, menu, photos, reports, windows |
| Shared by most pages with a list or a form (listings, profiles, blog, AbiBOT, admin) | `ilan-ortak.js` (own entries, saving, long lists, prices, photos, drafts, links; its head comment lists all helpers) |
| Menu | the entries stand in the page; "Keşfet" is built by `site-kesfet.js`, the picture and its menu by `bb-ortak.js` |
| Single topics | `bb-places.js` (city field), `charta.js` (role and consent texts in both languages), `verification-banner.js` (reminder for documents), `popular.js` + `kampanya.js` + `gundem-spotlight.js` (cards on Mahallem) |
| Shared by many pages | `lang.js` + `lang-de.js` (German), `auth-gate.js`, `site-footer.js`, `nav-msg-badge.js`, `legal-footer.js` |
| E-mails | `emails/*.html`: templates, pasted by hand into Supabase (01–04) and Brevo; not part of the site |
| Server functions | `supabase/functions/<name>/index.ts`, shared parts in `_shared/ortak.ts`, tests in `tests/functions.test.mjs`. Deployed by hand in Supabase: the live version can be newer, ask for it |
| Database | `db/<number>-<topic>.sql`, run in this order, each with its `-geri-al.sql` (the way back). The `*.sql` in the root are history. The live database can differ: ask for the result of `sandbox/schema-export.sql` |

## Code rules
- **What comes from the database or from a member is text, never HTML.** Use `textContent` or `escBB(...)`, for links and pictures `escBB(bbUrl(...))`. Never build an `onclick="..."` from it: use `data-` attributes and `addEventListener`; for an id alone `bbId(...)` is enough.
- **Hiding a button protects nothing.** What a member may do is decided by the database rules, never by the page.
- Use the helpers of `bb-ortak.js`: `bbNum` for typed numbers ("45.000"), `bbDate` for dates, `bbFold` for a search, `bbImage` before every photo upload, `bbLogout` to log out. An old login is renewed by itself.
- Text a member wrote gets `data-no-translate` on its element, otherwise German mode translates it.
- After every write look at `res.ok`; show success only then. On an error say what the person can do.
- Code that several pages need stands once, in a shared file. When you find a copy, fix all copies or move it into the shared file.
- Turkish text stands in the page, German comes from `lang-de.js`: a new text needs both. Every `<option>` needs a `value`.
- Prices, legal and privacy texts: a person has to check them. Say so.
- File names: lowercase, no spaces, no "(1)".

## Database, functions, keys
- Every database change is an SQL file in this repo, with a way back. First the sandbox project, then a person runs it in live. Use the agent `db-manager`.
- This repo is **public**. Never write a secret key, member data or the description of an open security problem into code, a commit or a pull request.
- A page opened locally talks to the **live** database. To try something out use the sandbox copy: `node sandbox/make-sandbox.mjs . _out && node tests/lib/server.mjs _out 8125`.

## Checks
```
node --test tests/files.test.mjs                                   # seconds: wrong file name, secret key, missing file
npm ci --prefix tools && node tools/seiten-pruefung.mjs .          # dead buttons, duplicate ids, syntax errors
node tools/almanca.mjs mahallem.html                               # texts without a German version
npm ci --prefix tests && cd tests && npx playwright test           # about 10 minutes, all pages; one page: add -g mahallem; like an iPhone: --browser=webkit
                                                                   # two runs at the same time: BB_PORT=8301 in front
```
The browser tests use invented data and never reach the internet. `tests/known-failures.json` lists old problems: when you fix one, delete its line.

## How much checking
| Size | What | How |
| --- | --- | --- |
| Small | text, style, a simple fix in one file | do it yourself, run the checks, open the page |
| Medium | new feature, logic in several files | agent `coder`, then `reviewer` and `tester` at the same time |
| Big | personal data, login, mail, payment, database, server functions, deleting | plan first (built-in Plan agent), then `coder` / `db-manager`, then `reviewer` and `tester` in depth |

When unsure, take the bigger size. Fix only what blocks the release, once. The rest goes on a list for the next small pull request.
