-- A workflow concurrency group does not cover a supervised run from a
-- terminal. A delayed insert from such a writer could change domain_latest
-- after a newer sweep verified the same number of readable sites.
-- Serialise only these short write transactions, never the network checks.
CREATE FUNCTION public.guard_sweep_writer()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  latest public.sweep_runs%ROWTYPE;
  -- Keep this in step with the job deadline and index-freshness.ts.
  budget CONSTANT interval := interval '20 minutes';
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtextextended('cohort_sweep', 384)) THEN
    RAISE EXCEPTION 'Another sweep is recording results' USING ERRCODE = '55P03';
  END IF;

  SELECT * INTO latest FROM public.sweep_runs ORDER BY started_at DESC LIMIT 1;

  IF TG_TABLE_NAME = 'observations' THEN
    IF latest.id IS DISTINCT FROM NEW.run_id OR latest.status <> 'running'
      OR NEW.observed_at IS DISTINCT FROM latest.started_at THEN
      RAISE EXCEPTION 'Observation does not belong to the open sweep' USING ERRCODE = '55000';
    END IF;
  ELSIF TG_OP = 'INSERT' THEN
    -- Never rewrite an abandoned run. A supervisor may start a new sweep
    -- after the deadline. Any later writes from the old one are refused.
    IF NEW.status <> 'running' OR NEW.finished_at IS NOT NULL
      OR NEW.started_at <= latest.started_at
      OR NEW.started_at < latest.finished_at
      OR (latest.status = 'running' AND NEW.started_at - latest.started_at < budget) THEN
      RAISE EXCEPTION 'Sweep start overlaps the previous run' USING ERRCODE = '55000';
    END IF;
  ELSE
    IF latest.id IS DISTINCT FROM NEW.id OR latest.status <> 'running'
      OR NEW.finished_at IS NULL OR NEW.finished_at < latest.started_at
      OR (NEW.status = 'ok' AND NEW.finished_at - latest.started_at > budget) THEN
      RAISE EXCEPTION 'Sweep cannot be closed by this writer' USING ERRCODE = '55000';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER guard_sweep_run
BEFORE INSERT OR UPDATE OF status ON public.sweep_runs
FOR EACH ROW EXECUTE FUNCTION public.guard_sweep_writer();

CREATE TRIGGER guard_sweep_observation
BEFORE INSERT ON public.observations
FOR EACH ROW EXECUTE FUNCTION public.guard_sweep_writer();
