-- Private, read-only operator check after migration 20261222234000.
-- The latest closed week has no completed follow-up week yet. No return
-- rate is available when the earlier week has no external callers.
WITH bounds AS (
  SELECT date_trunc('week', now() AT TIME ZONE 'UTC')::date AS monday
), weeks AS (
  SELECT monday - 7 * n AS week, monday
  FROM bounds CROSS JOIN generate_series(1, 8) AS weeks_ago(n)
), activity AS (
  SELECT a.user_id, a.week, a.trusted_reads
  FROM bounds b
  CROSS JOIN LATERAL public.northstar_weekly((b.monday - 56)::timestamp AT TIME ZONE 'UTC') a
  WHERE a.week < b.monday
)
SELECT w.week, COUNT(a.user_id)::int AS active,
       percentile_cont(0.5) WITHIN GROUP (ORDER BY a.trusted_reads) AS median_billable,
       CASE WHEN w.week + 7 < w.monday THEN COUNT(b.user_id)::int END AS returning,
       CASE WHEN w.week + 7 < w.monday
         THEN COUNT(b.user_id)::numeric / NULLIF(COUNT(a.user_id), 0)
       END AS return_share
FROM weeks w
LEFT JOIN activity a ON a.week = w.week
LEFT JOIN activity b ON b.week = w.week + 7 AND b.user_id = a.user_id
GROUP BY w.week, w.monday
ORDER BY w.week;
