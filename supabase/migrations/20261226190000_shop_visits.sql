-- What our own AI shopper found at each shop it visited (legibility-worker, docs/SHOPPER.md).
-- One row a shop a visit. Nothing reads or writes it but the service role, through three functions.
-- Not applied yet: Krish says yes to each database change first.

CREATE TABLE public.shop_visits (
  shop text NOT NULL CHECK (length(shop) BETWEEN 4 AND 253),
  at timestamptz NOT NULL,
  visit jsonb NOT NULL,
  kept_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shop, at)
);

ALTER TABLE public.shop_visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.shop_visits FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.shop_visits TO service_role;

-- The latest visit to one shop. A shop that asked to be left out gets one row that says so and no visit,
-- so that the answer can say "we do not answer about this shop" and not the untrue "we have not visited".
CREATE FUNCTION public.shop_visit(_shop text)
RETURNS TABLE (visit jsonb, hidden boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT NULL::jsonb, true
  WHERE EXISTS (SELECT 1 FROM public.hidden_shops h WHERE h.shop = _shop)
  UNION ALL
  (SELECT v.visit, false
   FROM public.shop_visits v
   WHERE v.shop = _shop
     AND NOT EXISTS (SELECT 1 FROM public.hidden_shops h WHERE h.shop = _shop)
   ORDER BY v.at DESC
   LIMIT 1);
$$;

-- The latest visit to every shop that has not asked to be left out, for the front page.
CREATE FUNCTION public.shop_visits_latest()
RETURNS TABLE (visit jsonb)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT DISTINCT ON (v.shop) v.visit
  FROM public.shop_visits v
  WHERE NOT EXISTS (SELECT 1 FROM public.hidden_shops h WHERE h.shop = v.shop)
  ORDER BY v.shop, v.at DESC
  LIMIT 600;
$$;

-- Keeps a batch of visits whole. A visit sent again replaces the one held for that shop and time, so a
-- verdict that a better rule corrects does not stay wrong. Returns how many were kept.
CREATE FUNCTION public.keep_shop_visits(_rows jsonb)
RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  kept integer;
BEGIN
  INSERT INTO public.shop_visits (shop, at, visit)
  SELECT r->>'shop', (r->>'at')::timestamptz, r->'visit'
  FROM jsonb_array_elements(_rows) AS r
  ON CONFLICT (shop, at) DO UPDATE SET visit = EXCLUDED.visit, kept_at = now();
  GET DIAGNOSTICS kept = ROW_COUNT;
  RETURN kept;
END;
$$;

REVOKE ALL ON FUNCTION public.shop_visit(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.keep_shop_visits(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.shop_visits_latest() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.shop_visit(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.keep_shop_visits(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.shop_visits_latest() TO service_role;
