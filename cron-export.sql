-- BizdenBize — output the live project's cron jobs as a script
-- ============================================================
-- READ ONLY. Run in the LIVE project, then run the result (one cell) in the
-- SANDBOX project, AFTER the pg_cron extension is enabled there under
-- Database > Extensions and the schema script has run.
SELECT coalesce(
  string_agg(format('SELECT cron.schedule(%L, %L, %L);', jobname, schedule, command), E'\n' ORDER BY jobname),
  '-- No cron jobs found.') AS sandbox_cron
FROM cron.job;
