---
name: is-bitir
description: Finish a task on BizdenBize - run the checks, push the branch, open the pull request and tell the person in simple Turkish what to look at and what to click. Use it when the work is done or when someone says bitir, yükle, gönder, yayınla, canlıya al, push, PR aç.
---
The person may never have seen git. You do the technical part; they look at the preview and press one button.

1. **Newest version.** `git fetch origin && git merge origin/main`. Conflict: keep both intentions. If you cannot tell what the other change wanted, ask.
2. **Checks.** All three commands from `CLAUDE.md`. Red means: repair it, do not push.
3. **Look at the diff.** `git diff origin/main --stat`: only files that belong to the task. No key, no member data, no description of an open security problem (the repo is public).
4. **Push the branch,** never `main`: `git push -u origin HEAD`.
5. **Pull request.** In a cloud session the person presses **Create PR**, or use
   `gh api repos/bizdenbite/bizdenbize/pulls -f title="..." -f head="<branch>" -f base=main -f body="..."`.
   Title and text in Turkish, following `.github/pull_request_template.md`.
6. **Wait for the check `kontrol`** (about 10 minutes; its line appears only when `dosyalar` and the four `testler` are done):
   `gh api repos/bizdenbite/bizdenbize/commits/<sha>/check-runs --jq '.check_runs[]|[.name,.status,.conclusion]|@tsv'`.
   - "Eski dosya alarmı" is red: a file brings back an old version. Start again from the newest `origin/main` and move only your change over. Only if the return is wanted: a person adds the label `eski-dosya-tamam`.
   - Tests are red: read the failing lines, repair, push again. Never delete a test or add a line to `known-failures.json` to get green.
7. **Tell the person** in at most six lines: what changed, the address of the pull request, two or three things to try in the preview (the page with the red SANDBOX bar), what you did not test, and: "Uygunsa **Merge pull request** düğmesine bas; yaklaşık bir dakika sonra canlıda."
8. **After the merge:** `git fetch origin && git switch --detach origin/main && node tests/live-smoke.mjs`. It says whether the live site really has the new files. Something is wrong: press **Revert** in the pull request first, search for the reason afterwards.
