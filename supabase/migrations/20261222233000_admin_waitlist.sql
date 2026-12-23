-- The operator reviewed a particular status and site finding. A second
-- operator or a new visitor capture can change either while the page is open.
-- Record one deliberate decision and reject a stale view. No email, trial,
-- key or access entitlement is issued by this status change.
CREATE OR REPLACE FUNCTION public.admin_waitlist_status(
  _actor uuid, _id uuid, _expected text, _expected_check uuid,
  _expected_approval timestamptz, _status text
)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  current_row public.waitlist%ROWTYPE;
BEGIN
  IF public.has_role(_actor,'admin') IS NOT TRUE THEN
    RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501';
  END IF;
  IF _status IS NULL OR _status NOT IN ('pending','approved','rejected') THEN
    RAISE EXCEPTION 'Invalid status' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO current_row FROM public.waitlist WHERE id=_id FOR UPDATE;
  IF NOT FOUND OR current_row.check_id IS DISTINCT FROM _expected_check THEN
    RAISE EXCEPTION 'admin_stale_record' USING ERRCODE = '22023';
  END IF;
  IF current_row.status=_status THEN RETURN false; END IF;
  IF current_row.status IS DISTINCT FROM _expected
    OR current_row.approved_at IS DISTINCT FROM _expected_approval THEN
    RAISE EXCEPTION 'admin_stale_record' USING ERRCODE = '22023';
  END IF;
  UPDATE public.waitlist SET status=_status,
    approved_at=CASE WHEN _status='approved' THEN now() END,
    approved_by=CASE WHEN _status='approved' THEN _actor END
    WHERE id=_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'admin_stale_record' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.audit_log(actor,action,target,meta)
    VALUES(_actor,'waitlist.'||_status,_id::text,jsonb_build_object('previous',_expected));
  IF NOT FOUND THEN RAISE EXCEPTION 'Audit unavailable'; END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_waitlist_status(uuid,uuid,text,uuid,timestamptz,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_waitlist_status(uuid,uuid,text,uuid,timestamptz,text)
  TO service_role;
