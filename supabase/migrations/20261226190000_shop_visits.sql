-- What our own AI shopper found at each shop it visited (legibility-worker, docs/SHOPPER.md).
-- One row a shop a visit. Nothing reads or writes it but the service role, through two functions.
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

-- The latest visit to one shop, unless the shop asked to be left out.
CREATE FUNCTION public.shop_visit(_shop text)
RETURNS TABLE (visit jsonb)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT v.visit
  FROM public.shop_visits v
  WHERE v.shop = _shop
    AND NOT EXISTS (SELECT 1 FROM public.hidden_shops h WHERE h.shop = _shop)
  ORDER BY v.at DESC
  LIMIT 1;
$$;

-- Keeps a batch of visits whole. A visit already held is left as it is. Returns how many were new.
CREATE FUNCTION public.keep_shop_visits(_rows jsonb)
RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  added integer;
BEGIN
  INSERT INTO public.shop_visits (shop, at, visit)
  SELECT r->>'shop', (r->>'at')::timestamptz, r->'visit'
  FROM jsonb_array_elements(_rows) AS r
  ON CONFLICT (shop, at) DO NOTHING;
  GET DIAGNOSTICS added = ROW_COUNT;
  RETURN added;
END;
$$;

REVOKE ALL ON FUNCTION public.shop_visit(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.keep_shop_visits(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.shop_visit(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.keep_shop_visits(jsonb) TO service_role;
