-- Hold the largest estimate accepted by worker-result.ts before dispatch.
-- A pending row's zero is a placeholder. Keep it reserved until the
-- estimate is known. Admission is still limited to the run's UTC day.
CREATE OR REPLACE FUNCTION public.claim_founding_run(
  _ip_hash TEXT, _domain TEXT, _per_ip INTEGER, _per_domain INTEGER,
  _per_day INTEGER, _cost_ceiling_usd NUMERIC, _attempt_id UUID
)
RETURNS TABLE(allowed BOOLEAN, reason TEXT, run_id UUID)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_day DATE := (now() AT TIME ZONE 'UTC')::date;
  v_max_estimate CONSTANT NUMERIC := 1;
  v_cost NUMERIC;
  v_held INTEGER;
  v_total INTEGER;
  v_ip INTEGER;
  v_domain INTEGER;
  v_reason TEXT;
BEGIN
  IF _attempt_id IS NULL OR COALESCE(_per_day, 0) < 1 OR COALESCE(_per_ip, 0) < 1
    OR COALESCE(_per_domain, 0) < 1 OR COALESCE(_cost_ceiling_usd, 0) <= 0
    OR _cost_ceiling_usd >= 'Infinity'::numeric THEN
    RAISE EXCEPTION 'Invalid test limits or attempt';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('founding_runs'));

  SELECT COALESCE(SUM(cost_usd) FILTER (WHERE status <> 'pending'), 0),
         COUNT(*) FILTER (WHERE status = 'pending'),
         COUNT(*), COUNT(*) FILTER (WHERE ip_hash = _ip_hash),
         COUNT(*) FILTER (WHERE domain = _domain)
    INTO v_cost, v_held, v_total, v_ip, v_domain
    FROM public.founding_runs WHERE day = v_day;

  v_reason := CASE
    WHEN EXISTS (SELECT 1 FROM public.founding_runs WHERE id = _attempt_id) THEN 'duplicate'
    WHEN v_cost + v_max_estimate > _cost_ceiling_usd THEN 'cost_ceiling'
    WHEN v_total >= _per_day THEN 'daily_runs'
    WHEN v_ip >= _per_ip THEN 'ip_limit'
    WHEN v_domain >= _per_domain THEN 'domain_limit'
    WHEN v_cost + (v_held + 1) * v_max_estimate > _cost_ceiling_usd THEN 'busy'
  END;
  IF v_reason IS NOT NULL THEN
    RETURN QUERY SELECT false, v_reason, NULL::uuid;
    RETURN;
  END IF;

  INSERT INTO public.founding_runs (id, day, ip_hash, domain)
    VALUES (_attempt_id, v_day, _ip_hash, _domain);
  RETURN QUERY SELECT true, 'ok'::text, _attempt_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.claim_founding_run(text, text, integer, integer, integer, numeric, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_founding_run(text, text, integer, integer, integer, numeric, uuid)
  TO service_role;

-- Keep previous server versions on the same accounting and service-only grants.
CREATE OR REPLACE FUNCTION public.claim_founding_run(
  _ip_hash TEXT, _domain TEXT, _per_ip INTEGER, _per_domain INTEGER,
  _per_day INTEGER, _cost_ceiling_usd NUMERIC
)
RETURNS TABLE(allowed BOOLEAN, reason TEXT, run_id UUID)
LANGUAGE sql SECURITY DEFINER SET search_path = public
AS $$
  SELECT * FROM public.claim_founding_run(
    _ip_hash, _domain, _per_ip, _per_domain, _per_day, _cost_ceiling_usd, gen_random_uuid()
  );
$$;

-- Never infer a free attempt from a missing estimate. Round up to the
-- ledger's six decimal places, including for failures after dispatch.
CREATE OR REPLACE FUNCTION public.complete_founding_run(_run_id UUID, _status TEXT, _cost_usd NUMERIC)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF _run_id IS NULL OR _status IS NULL OR _status NOT IN ('done', 'failed')
    OR _cost_usd IS NULL OR _cost_usd < 0 OR _cost_usd >= 'Infinity'::numeric THEN
    RAISE EXCEPTION 'Invalid test receipt';
  END IF;
  UPDATE public.founding_runs
     SET status = _status, cost_usd = CEIL(_cost_usd * 1000000) / 1000000
   WHERE id = _run_id AND status = 'pending';
END;
$$;
