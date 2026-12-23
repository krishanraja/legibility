-- Keep the measurement and the API's inclusive gate aligned. NUMERIC(5,4)
-- rounded 0.69999 up to 0.7000. Widening preserves the stored values, but
-- cannot recover lost historical precision. See the preflight in ops.md.
ALTER TABLE public.usage_events ALTER COLUMN confidence TYPE numeric;

-- Fail the migration before guessing which previously issued key to revoke.
-- A second issuance now has a database-level race guard.
CREATE UNIQUE INDEX api_keys_one_active_per_account
  ON public.api_keys (user_id) WHERE revoked_at IS NULL;

CREATE OR REPLACE FUNCTION public.read_interface(_endpoint text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT CASE
    WHEN _endpoint = '/api/mcp' THEN 'mcp'
    WHEN _endpoint IN ('/api/v1/read_product', '/api/v1/resolve_product',
                       '/api/v1/brief_product', '/api/v1/compare_products') THEN 'api'
    ELSE 'testbench'
  END;
$$;

CREATE OR REPLACE FUNCTION public.is_trusted_read(
  _endpoint text, _product_returned boolean, _confidence numeric, _calibration_version text
)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT public.read_interface(_endpoint) IN ('api', 'mcp')
    AND _product_returned IS TRUE
    AND coalesce(_confidence, 0) BETWEEN 0.7 AND 1
    AND coalesce(_calibration_version, '') ~ '^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,99}$';
$$;

-- Count delivered products on owned keys. Both direct labels and the
-- owning account are tested at read time, including for revoked keys.
CREATE OR REPLACE FUNCTION public.northstar_weekly_keys(
  _week_start date DEFAULT (date_trunc('week', (now() AT TIME ZONE 'UTC')))::date
)
RETURNS TABLE(iso_week text, week_start date, key_id uuid, trusted_reads integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH w AS (
    SELECT date_trunc('week', _week_start::timestamp)::date AS monday
  )
  SELECT to_char(w.monday, 'IYYY-"W"IW') AS iso_week,
         w.monday AS week_start,
         ue.api_key_id AS key_id,
         count(*)::integer AS trusted_reads
  FROM w
  JOIN public.usage_events ue
    ON ue.created_at >= (w.monday::timestamp AT TIME ZONE 'UTC')
   AND ue.created_at < ((w.monday + 7)::timestamp AT TIME ZONE 'UTC')
   AND ue.created_at <= now()
  JOIN public.api_keys k ON k.id = ue.api_key_id AND k.user_id = ue.user_id
  WHERE ue.status = 200
    AND public.is_trusted_read(ue.endpoint, ue.product_returned, ue.confidence, ue.calibration_version)
    AND NOT EXISTS (SELECT 1 FROM public.internal_accounts ia WHERE ia.account_id = ue.user_id)
    AND NOT EXISTS (SELECT 1 FROM public.internal_keys ik WHERE ik.key_id = ue.api_key_id)
  GROUP BY w.monday, ue.api_key_id
  ORDER BY trusted_reads DESC, key_id;
$$;
