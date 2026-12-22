# Release checklist

Copy this into the pull request description for each release and tick it off. Fill in "not tested": most failures here have been silent ones.

**Change:** (one sentence)
**Type:** content / front end / database or function

## In the sandbox
- [ ] Uploaded to a branch of its own with a pull request, or to `sandbox` (not to `main`)
- [ ] GitHub Action is green
- [ ] Sandbox preview shows the red SANDBOX bar
- [ ] Opened the changed page on a phone and on a computer
- [ ] Tried the normal case and one wrong input
- [ ] For writes: checked in the table that a row really was written (no silent success)
- [ ] Database change: SQL file saved in the repo and run in the **sandbox** first
- [ ] Edge Function change: deployed to the sandbox function first
- [ ] Turkish text checked by a Turkish speaker

## Before going live
- [ ] Rollback ready: previous commit noted; for SQL a written reverse script
- [ ] Legal text changed? Lawyer informed
- [ ] Not tested (write it down): ______________________

## After going live (5 minutes)
- [ ] Sign in with a real account
- [ ] Open the changed page
- [ ] Write one post and delete it
- [ ] One AbiBOT question
- [ ] Handout form (if touched)
- [ ] Supabase dashboard: no new error spike in the logs in the first 15 minutes
- [ ] Anything wrong: revert the commit on GitHub first, investigate afterwards
