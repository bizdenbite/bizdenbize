# BizdenBize sandbox: one-time setup and daily use

A sandbox is a second copy of the platform for testing. It has its own website address and its own empty database, so a mistake there cannot touch real members.

```
 your change ──► branch "sandbox" ──► GitHub Action: checks + makes a sandbox copy
                                               │
                                               ▼
                       branch "sandbox-deploy" ──► Vercel preview (red SANDBOX bar)
                                                        │ talks only to
                                                        ▼
                                              sandbox Supabase project (test data)

 tested and OK ──► pull request "sandbox" → "main" ──► live site
```

**What is safe by design**
- The sandbox copy is made by a script that replaces the live project ID and key. If any trace of the live project remains in the copy, the script stops and nothing is published (tested).
- `sandbox-deploy` is overwritten on every run and must never be merged into `main`.
- Mail and AI keys are NOT copied. Until you add sandbox-only keys, those features show an error in the sandbox. That is intended: it cannot email real people or spend real money.

**What the sandbox cannot show you**
Google, Resend and Brevo behave slightly differently in test mode, and the sandbox has no real members' behaviour. Keep the short smoke test on the live site after every release.

---

## Part 1: One-time setup (about 1 to 1.5 hours)

### 1. Create the sandbox Supabase project
1. supabase.com → New project. Name `bizdenbize-sandbox`, region Frankfurt (same as live).
2. Save the database password in your password manager.
3. Write down two values from Project Settings → API: the **Project ref** (20 lowercase letters/digits, also in the project URL) and the **publishable key** (starts with `sb_publishable_`). Do **not** use any secret or service_role key.

### 2. Copy the structure (no data)
1. Open the **live** project → SQL Editor → paste the content of `sandbox/schema-export.sql` → Run. This only reads.
2. The result is one cell named `sandbox_setup`. Copy the whole cell value. If the editor cuts it off, use the cell's copy option or download the result as CSV and copy the cell from there.
3. Open the **sandbox** project → SQL Editor → new empty query → paste → Run.
4. Expected last result: `N tables, N functions, N policies checked, 0 errors.` with the same numbers as in live.
5. If it stops with an error, nothing was changed (the script runs as one transaction). Typical cause: an extension. In the sandbox go to Database → Extensions, switch it on, run again. Send me the exact message if it is anything else.
6. If it says "Aborted: schema public is not empty", you are in the wrong project. Stop.

### 3. Copy the scheduled jobs
1. In the sandbox: Database → Extensions → switch on `pg_cron`.
2. Live SQL Editor: run `sandbox/cron-export.sql`, copy the cell.
3. Sandbox SQL Editor: paste → Run.

### 4. Copy the Edge Functions
For each of: `abibot-chat`, `abibot-verify`, `notify-user`, `estimate-price`, `rapid-task` (the handout function: it is shown as "handout-download" in the Supabase list, but its URL name, the slug, is `rapid-task`, and the site calls it by the slug; create it in the sandbox with the slug `rapid-task`):
1. Live → Edge Functions → open it → copy the source.
2. Sandbox → Edge Functions → create a function with the **same name** → paste → deploy.
3. Set "Verify JWT" to the same value as in live.

Do **not** copy secrets. Leave the Resend, Brevo, Anthropic and Gemini secrets empty for now.

### 5. Sign-in settings and test accounts
1. Sandbox → Authentication → URL Configuration. Set Site URL and one redirect URL to the sandbox address (you get it in step 9; come back and fill it in).
2. Authentication → Users → Add user → Create new user, tick **Auto Confirm User**. Make at least two test members and one test admin. Use invented names and `@example.com` addresses. Never copy real member data into the sandbox.

### 6. Put the files into GitHub
Work on the `main` branch for this one time.
1. Upload the folders `tools` and `sandbox` (drag the folders into GitHub → Add file → Upload files). First open `sandbox/config.json` and fill in `sandbox.ref` and `sandbox.anonKey` from step 1. Leave `mapsKey` empty for now. The live values in the file are public already; never put a secret in this file.
2. Add file → Create new file. In the name field type `.github/workflows/sandbox.yml` (typing the slashes creates the folders), paste the content of the workflow file, commit.
3. Settings → Actions → General → Workflow permissions: choose "Read and write permissions" if it is not already selected.

### 7. Create the `sandbox` branch
GitHub → branch dropdown (top left) → type `sandbox` → "Create branch: sandbox from main".

### 8. Stop Vercel from deploying the raw `sandbox` branch
The raw `sandbox` branch still contains the **live** keys. A preview built from it would show real data. So switch it off:
Vercel → the project → Settings → Git → **Ignored Build Step** → Custom command:
```
[ "$VERCEL_GIT_COMMIT_REF" = "sandbox" ] && exit 0 || exit 1
```
Save. (Exit 0 means "skip this build".)
Other branches are safe: `vercel.json` (`git.deploymentEnabled`) lets Vercel build only `main` and `sandbox-deploy`. Keep these lines. Without them every extra branch gets a preview that talks to **live**.

### 9. First run
1. Switch to branch `sandbox`, change one harmless character in a text, commit directly to `sandbox`.
2. GitHub → Actions: the `sandbox` run should turn green (about 1 minute). Red means a message; see "If something fails" below.
3. Vercel → Deployments → filter by branch `sandbox-deploy` → open the preview. The red **SANDBOX** bar must be visible on every page.
4. Put this address into the sandbox's Authentication → URL Configuration (step 5.1).
5. Proof that it is separate: sign in with a test account, write a post. Then look in the **live** project's `posts` table: the post must not be there.

If step 5 shows the post in live, stop and tell me. Do not use the sandbox until that is cleared.

### 10. Optional later
- A separate Google Maps key restricted to the sandbox address (put it in `config.json` → `sandbox.mapsKey`).
- Sandbox-only keys for Resend, Brevo, Anthropic and Gemini, each with a low spending limit.

---

## Part 2: Every change

**The short way: one branch per change**
1. Start from the newest file: open it on GitHub in `main` → **Download raw file**. Do not continue with a copy from last week: it would throw away what others have added since.
2. Branch `main` → Add file → Upload files → drop the file → choose **Create a new branch for this commit and start a pull request** → Propose changes → Create pull request.
3. Wait for the green check `kontrol`. After it the sandbox preview shows this pull request (red SANDBOX bar).
4. Database change? Run the SQL in the **sandbox** first, test, then run the same file in live.
5. Test the preview on a phone. Good: **Merge pull request**. It is live about a minute later.
6. Smoke test on the live site.

Working with claude.ai/code? Claude does steps 1 and 2 by itself.

**The way over the branch `sandbox`** still works. See `RELEASE-CHECKLIST.md`. Short version:
1. Upload the change to the `sandbox` branch (switch the branch dropdown to `sandbox` before "Upload files").
2. Wait for the green Action, open the sandbox preview, test on a phone.
3. Database change? Run the SQL in the **sandbox** first, test, then run the same file in live.
4. Pull requests → New → base `main`, compare `sandbox` → Merge.
5. Smoke test on the live site.

**Never** merge `sandbox-deploy`. **Never** upload straight to `main`, except in an emergency; afterwards open a pull request from `main` into `sandbox` so the two do not drift apart.

## If something fails
| Message in the Action | Meaning |
| --- | --- |
| `sandbox.ref and sandbox.anonKey are still empty` | `config.json` not filled in yet. |
| `sandbox.ref equals live.ref` | Wrong ID pasted. This is the safety stop. |
| `Page check` step red | Your change has a real defect (dead button, duplicate ID, syntax error). The message names the page. |
| `Check legal texts TR/DE` step red | A Turkish block in `legal.html` has no German partner or the reverse. |
| `The result still contains the live project` | A file type the script did not rewrite contains the live ID. Send me the file name. |
| `Permission denied` when pushing `sandbox-deploy` | Step 6.3 (workflow permissions). |
