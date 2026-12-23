-- One snapshot for the operator. Page the grants first so billing history
-- only needs to be examined for accounts that are actually on the screen.
-- Keep the existing allowance, time window, cost and paid-plan rules.
CREATE OR REPLACE FUNCTION public.admin_trial_page(_actor uuid, _page integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  page_size constant integer := 25;
  total bigint;
  cost jsonb;
  result jsonb;
  page integer;
BEGIN
  IF public.has_role(_actor, 'admin') IS NOT TRUE THEN
    RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501';
  END IF;
  IF _page IS NULL OR _page < 0 THEN
    RAISE EXCEPTION 'Invalid page' USING ERRCODE = '22023';
  END IF;
  SELECT count(*) INTO total FROM public.trial_grants;
  page := least(_page, greatest(0, (total - 1) / page_size));
  SELECT to_jsonb(m) INTO STRICT cost FROM public.trial_cost_per_call() m;
  WITH windowed AS MATERIALIZED (
    SELECT * FROM public.trial_grants
     ORDER BY starts_at DESC, account_id
     LIMIT page_size OFFSET page::bigint * page_size
  ), details AS (
    SELECT g.account_id, p.email AS label, g.starts_at, g.ends_at, g.ended_at,
           g.allowance, g.cost_fuse_cents, g.invitation_id, totals.used, totals.cost_cents,
           CASE
             WHEN g.ended_at IS NOT NULL THEN 'ended'
             WHEN g.starts_at > now() THEN 'scheduled'
             WHEN g.ends_at <= now() THEN 'expired'
             WHEN EXISTS (
               SELECT 1 FROM public.subscriptions s
                WHERE s.user_id=g.account_id AND s.status IN ('active','trialing')
                  AND s.plan_id <> 'free'
             ) THEN 'paid'
             WHEN totals.used >= g.allowance THEN 'allowance'
             WHEN totals.cost_cents >= g.cost_fuse_cents THEN 'cost'
             ELSE 'active'
           END AS state
      FROM windowed g
      JOIN auth.users p ON p.id=g.account_id
      CROSS JOIN LATERAL (
        SELECT count(*) FILTER (WHERE ue.billable) AS used,
               coalesce(sum(ue.cost_usd) * 100, 0) AS cost_cents
          FROM public.usage_events ue
         WHERE ue.user_id=g.account_id AND ue.created_at >= g.starts_at
           AND ue.created_at < least(g.ends_at, g.ended_at)
           AND ue.created_at <= now()
      ) totals
  )
  SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d.starts_at DESC, d.account_id), '[]'::jsonb)
    INTO result FROM details d;

  RETURN jsonb_build_object('page',page,'page_size',page_size,'count',total,
    'as_of',now(),'trials',result,'measurement',cost);
END;
$$;

-- profiles.email is a display value captured when the account was created.
-- Resolve the current sign-in identity at the moment of the decision. The row
-- lock keeps it stable through the audit write. Only the guarded wrappers call
-- this helper. It is not available as an address lookup through the API.
CREATE OR REPLACE FUNCTION public.admin_target(_account_id uuid, _email text)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  target_id uuid;
BEGIN
  IF num_nonnulls(_account_id, _email) <> 1 THEN
    RAISE EXCEPTION 'admin_unknown_account' USING ERRCODE = '22023';
  END IF;
  SELECT u.id INTO STRICT target_id
    FROM auth.users u
   WHERE u.id=_account_id OR lower(u.email)=lower(_email)
   LIMIT 2 FOR SHARE;
  RETURN target_id;
EXCEPTION WHEN no_data_found OR too_many_rows THEN
  RAISE EXCEPTION 'admin_unknown_account' USING ERRCODE = '22023';
END;
$$;
REVOKE ALL ON FUNCTION public.admin_target(uuid,text) FROM PUBLIC, anon, authenticated, service_role;

-- A manual decision and its audit record commit together. A second grant is
-- still refused by grant_trial. A second end cannot write a spurious event.
CREATE OR REPLACE FUNCTION public.admin_grant_trial(
  _actor uuid, _account_id uuid, _email text, _allowance integer, _days integer,
  _cost_fuse_cents numeric, _invitation_id text
)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  recorded numeric;
  target_id uuid;
BEGIN
  IF public.has_role(_actor, 'admin') IS NOT TRUE THEN
    RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501';
  END IF;
  target_id := public.admin_target(_account_id, _email);
  PERFORM public.grant_trial(target_id, _allowance, _days, _cost_fuse_cents, _invitation_id, _actor);
  SELECT cost_fuse_cents INTO STRICT recorded
    FROM public.trial_grants WHERE account_id = target_id AND granted_by = _actor;
  INSERT INTO public.audit_log(actor, action, target, meta)
    VALUES (_actor, 'trial.granted', target_id::text,
      jsonb_build_object('allowance',_allowance,'days',_days,'cost_fuse_cents',recorded));
  IF NOT FOUND THEN RAISE EXCEPTION 'Audit unavailable'; END IF;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_end_trial(_actor uuid, _account_id uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
  IF public.has_role(_actor, 'admin') IS NOT TRUE THEN
    RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501';
  END IF;
  IF public.end_trial(_account_id) IS NOT TRUE THEN RETURN false; END IF;
  INSERT INTO public.audit_log(actor, action, target, meta)
    VALUES (_actor, 'trial.ended', _account_id::text, '{}'::jsonb);
  IF NOT FOUND THEN RAISE EXCEPTION 'Audit unavailable'; END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_trial_page(uuid,integer),
  public.admin_grant_trial(uuid,uuid,text,integer,integer,numeric,text),
  public.admin_end_trial(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_trial_page(uuid,integer),
  public.admin_grant_trial(uuid,uuid,text,integer,integer,numeric,text),
  public.admin_end_trial(uuid,uuid) TO service_role;
