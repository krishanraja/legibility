-- A pre-receipt server can deliver the same retry twice. Refuse that
-- version at admission. Refusing a late usage insert alone would still
-- let the old server dispatch and return an unmetered product.
--
-- Preserve the trial, plan and fuse calculation exactly, including its
-- SQL contract. Only the public entry point can reach the calculation.
CREATE SCHEMA legibility_meter_private;
REVOKE ALL ON SCHEMA legibility_meter_private FROM PUBLIC, anon, authenticated, service_role;
ALTER FUNCTION public.entitlement_check(uuid) SET SCHEMA legibility_meter_private;
REVOKE EXECUTE ON FUNCTION legibility_meter_private.entitlement_check(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.entitlement_check(_user_id uuid)
RETURNS TABLE (
  allowed boolean, reason text, plan_id text, included_calls int,
  used_billable bigint, cost_spent_cents numeric
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  headers jsonb := nullif(current_setting('request.headers', true), '')::jsonb;
BEGIN
  -- This is a compatibility check, never an authentication credential.
  -- PostgREST sets request.method and request.headers on the transaction.
  -- Keep direct SQL available for reconciliation and historical workflows.
  IF (headers IS NOT NULL OR nullif(current_setting('request.method', true), '') IS NOT NULL
      OR session_user = 'authenticator')
     AND (headers->>'x-legibility-meter') IS DISTINCT FROM 'receipts-v1' THEN
    RAISE EXCEPTION 'Incompatible metering client' USING ERRCODE = 'P0105';
  END IF;
  RETURN QUERY SELECT * FROM legibility_meter_private.entitlement_check(_user_id);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.entitlement_check(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.entitlement_check(uuid) TO service_role;
