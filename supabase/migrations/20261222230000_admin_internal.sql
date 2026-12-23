-- The dashboard reads a bounded number of accounts, including the masked
-- key history for each. The current sign-in address and all state below
-- describe one statement snapshot. No class or identifier is seeded here.
CREATE OR REPLACE FUNCTION public.admin_internal_page(_actor uuid, _page integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  page_size constant integer := 25;
  total bigint;
  page integer;
  items jsonb;
BEGIN
  IF public.has_role(_actor,'admin') IS NOT TRUE THEN
    RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501';
  END IF;
  IF _page IS NULL OR _page < 0 THEN
    RAISE EXCEPTION 'Invalid page' USING ERRCODE = '22023';
  END IF;
  SELECT count(*) INTO total FROM public.internal_accounts;
  page := least(_page, greatest(0, (total - 1) / page_size));
  WITH windowed AS MATERIALIZED (
    SELECT a.account_id, a.class, a.added_at FROM public.internal_accounts a
     ORDER BY a.added_at DESC, a.account_id
     LIMIT page_size OFFSET page::bigint * page_size
  ), details AS (
    SELECT a.*, u.email AS label, coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'key_id', k.id, 'prefix', k.prefix, 'last_four', k.last_four,
        'revoked', k.revoked_at IS NOT NULL, 'class', l.class
      ) ORDER BY k.created_at DESC, k.id)
      FROM public.api_keys k
      LEFT JOIN public.internal_keys l ON l.key_id=k.id
      WHERE k.user_id=a.account_id
    ), '[]'::jsonb) AS keys
    FROM windowed a JOIN auth.users u ON u.id=a.account_id
  )
  SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d.added_at DESC, d.account_id),'[]'::jsonb)
    INTO items FROM details d;
  RETURN jsonb_build_object('page',page,'page_size',page_size,'count',total,'accounts',items);
END;
$$;

-- A null class removes exactly the membership the operator reviewed.
-- The original cascade drops dependent key labels. Record the previous
-- classifications so an operator can reconstruct that decision.
CREATE OR REPLACE FUNCTION public.admin_internal_account(
  _actor uuid, _account_id uuid, _email text, _class text,
  _expected_class text, _expected_added_at timestamptz
)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  target_id uuid;
  prior jsonb;
  decision text;
  details jsonb;
BEGIN
  IF public.has_role(_actor,'admin') IS NOT TRUE THEN
    RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501';
  END IF;
  target_id := public.admin_target(_account_id,_email);
  IF _class IS NULL THEN
    PERFORM 1 FROM public.internal_accounts
      WHERE account_id=_account_id AND class=_expected_class AND added_at=_expected_added_at
      FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'admin_stale_record' USING ERRCODE='22023'; END IF;
    SELECT coalesce(jsonb_object_agg(l.key_id,l.class),'{}'::jsonb)
      INTO prior FROM public.internal_keys l
      JOIN public.api_keys k ON k.id=l.key_id WHERE k.user_id=target_id;
    DELETE FROM public.internal_accounts WHERE account_id=target_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'admin_stale_record' USING ERRCODE='22023'; END IF;
    decision := 'internal_account.removed';
    details := jsonb_build_object('class',_expected_class,'removed_key_classes',prior);
  ELSE
    INSERT INTO public.internal_accounts AS a(account_id,class,added_by)
      VALUES(target_id,_class,_actor)
      ON CONFLICT(account_id) DO UPDATE SET class=excluded.class, added_by=excluded.added_by
      WHERE a.class IS DISTINCT FROM excluded.class;
    IF NOT FOUND THEN RETURN false; END IF;
    decision := 'internal_account.added';
    details := jsonb_build_object('class',_class);
  END IF;
  INSERT INTO public.audit_log(actor,action,target,meta)
    VALUES(_actor,decision,target_id::text,details);
  IF NOT FOUND THEN RAISE EXCEPTION 'Audit unavailable'; END IF;
  RETURN true;
END;
$$;

-- Lock the parent before making a key decision. Concurrent account removal
-- either carries this change away with the other labels or wins and stops it.
CREATE OR REPLACE FUNCTION public.admin_internal_key(
  _actor uuid, _key_id uuid, _class text, _expected_class text
)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  prior text;
  decision text;
BEGIN
  IF public.has_role(_actor,'admin') IS NOT TRUE THEN
    RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.internal_accounts a JOIN public.api_keys k ON k.user_id=a.account_id
    WHERE k.id=_key_id FOR UPDATE OF a;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'internal_key_on_external_account' USING ERRCODE='23514';
  END IF;
  SELECT class INTO prior FROM public.internal_keys WHERE key_id=_key_id;
  IF prior IS NOT DISTINCT FROM _class THEN RETURN false; END IF;
  IF prior IS DISTINCT FROM _expected_class THEN
    RAISE EXCEPTION 'admin_stale_record' USING ERRCODE='22023';
  END IF;
  IF _class IS NULL THEN
    DELETE FROM public.internal_keys WHERE key_id=_key_id;
    decision := 'internal_key.removed';
  ELSE
    INSERT INTO public.internal_keys(key_id,class) VALUES(_key_id,_class)
      ON CONFLICT(key_id) DO UPDATE SET class=excluded.class;
    decision := 'internal_key.added';
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'admin_stale_record' USING ERRCODE='22023'; END IF;
  INSERT INTO public.audit_log(actor,action,target,meta)
    VALUES(_actor,decision,_key_id::text,jsonb_build_object('class',_class,'previous',prior));
  IF NOT FOUND THEN RAISE EXCEPTION 'Audit unavailable'; END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_internal_page(uuid,integer),
  public.admin_internal_account(uuid,uuid,text,text,text,timestamptz),
  public.admin_internal_key(uuid,uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_internal_page(uuid,integer),
  public.admin_internal_account(uuid,uuid,text,text,text,timestamptz),
  public.admin_internal_key(uuid,uuid,text,text) TO service_role;
