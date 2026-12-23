-- The old checker counted tags without validating their contents. Keep the
-- original evidence intact, including the absence of an email receipt.
ALTER TABLE public.domain_checks ADD COLUMN checker_version smallint
  CHECK (checker_version = 2);
COMMENT ON COLUMN public.domain_checks.checker_version IS
  'NULL for historical checks. Version 2 inspects the contents of markup.';

-- Current captures only ever insert or read. Retire the previous direct
-- upsert, including when an obsolete server is accidentally put back online.
REVOKE UPDATE ON TABLE public.domain_checks FROM service_role;

CREATE OR REPLACE FUNCTION public.save_domain_check(_email text, _check jsonb)
RETURNS TABLE(capture_id uuid, emailed boolean, created boolean)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  v_id uuid;
  v_capture uuid;
  v_sent boolean;
  v_created boolean;
BEGIN
  IF _check->'checker_version' IS DISTINCT FROM '2'::jsonb THEN
    RAISE EXCEPTION 'Run a new homepage check' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.domain_checks (
    host, checked_at, readable, failure_reason, method, detail, http_status, envelope_hash, checker_version
  ) VALUES (
    _check->>'host', (_check->>'checked_at')::timestamptz, (_check->>'readable')::boolean,
    _check->>'failure_reason', _check->>'method', _check->>'detail',
    (_check->>'http_status')::integer, _check->>'envelope_hash', 2
  )
  ON CONFLICT (host, envelope_hash) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    SELECT c.id INTO STRICT v_id FROM public.domain_checks c
    WHERE c.host = _check->>'host' AND c.envelope_hash = _check->>'envelope_hash'
      AND c.checker_version = 2;
  END IF;

  INSERT INTO public.check_captures (email, check_id)
  VALUES (_email, v_id) ON CONFLICT (email, check_id) DO NOTHING
  RETURNING id INTO v_capture;
  v_created := v_capture IS NOT NULL;

  IF v_created THEN
    INSERT INTO public.waitlist (email, company, use_case, source, check_id)
    VALUES (_email, _check->>'host', 'domain check', 'checker', v_id)
    ON CONFLICT (email) DO UPDATE SET
      company = EXCLUDED.company, use_case = EXCLUDED.use_case,
      source = EXCLUDED.source, check_id = EXCLUDED.check_id;
    v_sent := false;
  ELSE
    SELECT c.id, c.email_accepted_at IS NOT NULL INTO STRICT v_capture, v_sent
    FROM public.check_captures c WHERE c.email = _email AND c.check_id = v_id;
  END IF;
  RETURN QUERY SELECT v_capture, v_sent, v_created;
END;
$$;
REVOKE ALL ON FUNCTION public.save_domain_check(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_domain_check(text, jsonb) TO service_role;
