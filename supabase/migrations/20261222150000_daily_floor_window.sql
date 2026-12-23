-- Future calls must neither create nor hide a floor alert. Keep the same
-- seven-day window, minimum volume, rounding, daily check and function ACL.
CREATE OR REPLACE FUNCTION public.check_kill_floor()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_calls BIGINT;
  v_trusted BIGINT;
  v_rate NUMERIC;
  today DATE := now()::date;
BEGIN
  -- A delayed scheduled call can overlap a manual recovery in the same day.
  PERFORM pg_advisory_xact_lock(hashtextextended('trust_floor:' || today::text, 383));
  SELECT COUNT(*), COUNT(*) FILTER (WHERE billable)
    INTO v_calls, v_trusted
  FROM public.usage_events
  WHERE created_at >= now() - interval '7 days' AND created_at <= now();

  IF v_calls >= 10 THEN
    v_rate := ROUND(v_trusted::numeric / v_calls, 4);
    IF v_rate < 0.60 AND NOT EXISTS (
      SELECT 1 FROM public.ops_alerts WHERE kind = 'trust_floor' AND day = today
    ) THEN
      INSERT INTO public.ops_alerts (kind, day, value, detail)
      VALUES ('trust_floor', today, v_rate,
        format('7-day trust rate %s below the 0.60 kill floor over %s calls', v_rate, v_calls));
    END IF;
  END IF;
END;
$$;
