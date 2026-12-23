-- Keep the account series separate from the per-key measure. Count every
-- external caller, including callers with no billable reads in the week.
-- CREATE OR REPLACE preserves the existing owners, signatures and grants.
CREATE OR REPLACE FUNCTION public.northstar_weekly(_since TIMESTAMPTZ DEFAULT now() - interval '8 weeks')
RETURNS TABLE(user_id UUID, week DATE, trusted_reads BIGINT, total_calls BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT ue.user_id,
         date_trunc('week', ue.created_at AT TIME ZONE 'UTC')::date AS week,
         COUNT(*) FILTER (WHERE ue.billable) AS trusted_reads,
         COUNT(*) AS total_calls
  FROM public.usage_events ue
  WHERE ue.created_at BETWEEN _since AND now()
    AND NOT EXISTS (SELECT 1 FROM public.internal_accounts ia WHERE ia.account_id = ue.user_id)
  GROUP BY 1, 2
  ORDER BY week DESC, trusted_reads DESC;
$$;

-- Monthly warnings include internal calls. Keep the legacy wire name for
-- the input mix. The meter records URL hosts, GTIN or name markers, or NULL.
CREATE OR REPLACE FUNCTION public.kill_dashboard()
RETURNS TABLE(signal TEXT, value NUMERIC, red_threshold TEXT, status TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH w AS (
    SELECT COUNT(*) c, COUNT(*) FILTER (WHERE billable) t,
           COUNT(DISTINCT user_id) accts,
           COUNT(*) FILTER (WHERE domain NOT IN ('gtin:', 'name:')) url_calls
    FROM public.usage_events
    WHERE created_at BETWEEN now() - interval '672 hours' AND now()
  )
  SELECT 'live_trust_rate'::text, ROUND(t::numeric / NULLIF(c, 0), 4),
         'Review below 0.60'::text,
         CASE WHEN c = 0 THEN 'no-data' WHEN t::numeric/NULLIF(c, 0) < 0.60 THEN 'RED' ELSE 'ok' END
  FROM w
  UNION ALL
  SELECT 'active_accounts_28d', accts, 'Review if no accounts called',
         CASE WHEN accts = 0 THEN 'watch' ELSE 'ok' END FROM w
  UNION ALL
  SELECT 'outcome_reports_30d', COUNT(*), 'Review near-zero volume for two months after the first design partner', 'watch'
  FROM public.outcome_reports
  WHERE created_at BETWEEN now() - interval '720 hours' AND now()
  UNION ALL
  SELECT 'hard_domain_share', ROUND(url_calls::numeric / NULLIF(c, 0), 4),
         'URL inputs among all calls', 'info' FROM w;
$$;

-- The cron call and a supervised replay must cover the same closed UTC
-- day. A default argument is evaluated in the caller's zone, before entry.
CREATE OR REPLACE FUNCTION public.compute_ops_daily(
  _day date DEFAULT (now() AT TIME ZONE 'UTC')::date - 1
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF _day IS NULL OR _day >= (now() AT TIME ZONE 'UTC')::date OR NOT isfinite(_day) THEN
    RAISE EXCEPTION 'Select a completed UTC day' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.ops_daily (
    day, total_calls, trusted_reads, trust_rate, error_calls, avg_latency_ms,
    total_cost_usd, active_accounts, computed_at
  )
  SELECT _day,
         count(*),
         count(*) FILTER (WHERE billable),
         round(count(*) FILTER (WHERE billable)::numeric / nullif(count(*), 0), 4),
         count(*) FILTER (WHERE status >= 500 OR status = 0),
         round(avg(latency_ms), 1),
         round(coalesce(sum(cost_usd), 0), 4),
         count(DISTINCT user_id),
         now()
  FROM public.usage_events
  WHERE created_at >= (_day::timestamp AT TIME ZONE 'UTC')
    AND created_at < ((_day + 1)::timestamp AT TIME ZONE 'UTC')
  ON CONFLICT (day) DO UPDATE SET
    total_calls = excluded.total_calls,
    trusted_reads = excluded.trusted_reads,
    trust_rate = excluded.trust_rate,
    error_calls = excluded.error_calls,
    avg_latency_ms = excluded.avg_latency_ms,
    total_cost_usd = excluded.total_cost_usd,
    active_accounts = excluded.active_accounts,
    computed_at = excluded.computed_at;
END;
$$;
