-- The REST row limit applies after SQL. Count the canonical per-key set
-- in Postgres so crossing that limit cannot turn adoption into an outage.
-- Return one dated row even for a true zero. Never send identifiers here.
CREATE OR REPLACE FUNCTION public.admin_read_totals(_actor uuid)
RETURNS TABLE(
  week_start date, iso_week text, external_keys bigint, trusted_reads bigint,
  active_accounts bigint, billable_reads bigint
)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  monday date := date_trunc('week', now() AT TIME ZONE 'UTC')::date;
BEGIN
  IF public.has_role(_actor,'admin') IS NOT TRUE THEN
    RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT monday, to_char(monday, 'IYYY-"W"IW'), k.keys, k.reads, a.accounts, a.billable
      FROM (
        SELECT count(*) AS keys, coalesce(sum(w.trusted_reads),0)::bigint AS reads
          FROM public.northstar_weekly_keys(monday) w
      ) k
      CROSS JOIN (
        SELECT count(distinct ue.user_id) AS accounts,
               count(*) FILTER (WHERE ue.billable) AS billable
          FROM public.usage_events ue
         WHERE ue.created_at BETWEEN now() - interval '1344 hours' AND now()
           AND NOT EXISTS (SELECT 1 FROM public.internal_accounts ia WHERE ia.account_id=ue.user_id)
      ) a;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_read_totals(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_read_totals(uuid) TO service_role;

-- The method column was added after the original report. URL hosts describe
-- inputs, not extraction methods. Preserve the existing gate-pass denominator.
CREATE OR REPLACE FUNCTION public.trust_rate_by_method(_since timestamptz DEFAULT now() - interval '720 hours')
RETURNS TABLE(method text, calls bigint, gate_pass bigint, gate_pass_rate numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT coalesce(nullif(btrim(ue.method),''), 'unknown'),
         count(*),
         count(*) FILTER (WHERE ue.billable),
         round(count(*) FILTER (WHERE ue.billable)::numeric / nullif(count(*),0), 4)
    FROM public.usage_events ue
   WHERE ue.created_at >= _since AND ue.created_at <= now() AND ue.confidence IS NOT NULL
   GROUP BY 1 ORDER BY 2 DESC, 1;
$$;
