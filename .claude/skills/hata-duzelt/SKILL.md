---
name: hata-duzelt
description: Repair a bug on BizdenBize so that it does not come back - show it first, find the cause, look for the same mistake in the copied code of other pages, repair, prove it with a test. Use it when someone reports that something on the site does not work or looks wrong.
---
1. **Fresh branch** from the newest `origin/main` (`CLAUDE.md`, "Every task").
2. **Show the bug.** Write a test that fails because of it: a page or form in `tests/*.spec.mjs`, a calculation in `tools/*.test.mjs`. You cannot make it fail: say so and ask for page, steps, device and a screenshot instead of guessing.
3. **Cause, not symptom.** `node tools/harita.mjs <page> <word>`, read only those lines. When did it start? `git log --oneline -8 -- <page>`: more than once a page came back because someone uploaded an old copy. Then bring back the newer version instead of writing it again.
4. **Same mistake elsewhere?** The code is copied between pages. Search for the line. Repair every copy or name the ones that are left.
5. **Smallest repair.** The test turns green, all others stay green. If `tests/known-failures.json` knows the problem, delete its line.
6. If the reason lies in the database or in a server function, stop and use the agent `db-manager`: hiding it in the page is not a repair.
7. Finish with the skill `is-bitir`. In the text for the person: what was wrong, since when, who noticed it, what is different now.
