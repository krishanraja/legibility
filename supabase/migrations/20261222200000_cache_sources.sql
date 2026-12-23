-- The worker replaces its citations with one cache timestamp on a hit. Bind
-- the final, cleaned citation from the validated miss to that exact row. No
-- user identifiers, raw response, redirects inferred from a URL or request log.
CREATE TABLE IF NOT EXISTS legibility_cache_private.url_sources (
  cache_id uuid PRIMARY KEY REFERENCES public.product_cache(id) ON DELETE CASCADE,
  fetched_at timestamptz NOT NULL,
  source_url text NOT NULL,
  conflicting boolean NOT NULL DEFAULT false
);
ALTER TABLE legibility_cache_private.url_sources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON legibility_cache_private.url_sources FROM PUBLIC, anon, authenticated, service_role;

-- Retain only an equality check for the last confirmed redirect after a
-- quote is purged. This survives a later withdrawal without storing the URL.
CREATE TABLE IF NOT EXISTS legibility_cache_private.url_redirects (
  key_digest bytea PRIMARY KEY REFERENCES legibility_cache_private.identities(key_digest),
  destination_digest bytea NOT NULL CHECK (octet_length(destination_digest) = 32)
);
ALTER TABLE legibility_cache_private.url_redirects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON legibility_cache_private.url_redirects FROM PUBLIC, anon, authenticated, service_role;
CREATE INDEX IF NOT EXISTS product_cache_withdrawn_keys
  ON public.product_cache(cache_key) WHERE takedown;

CREATE OR REPLACE FUNCTION legibility_cache_private.forget_source()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  DELETE FROM legibility_cache_private.url_sources WHERE cache_id = OLD.id;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION legibility_cache_private.forget_source()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE TRIGGER product_cache_forget_source
  AFTER UPDATE ON public.product_cache FOR EACH ROW WHEN (
    (OLD.cache_key, OLD.url, OLD.gtin, OLD.product, OLD.confidence, OLD.method,
      OLD.fetched_at, OLD.field_confidence, OLD.calibration_version, OLD.legibility_id, OLD.takedown)
    IS DISTINCT FROM
    (NEW.cache_key, NEW.url, NEW.gtin, NEW.product, NEW.confidence, NEW.method,
      NEW.fetched_at, NEW.field_confidence, NEW.calibration_version, NEW.legibility_id, NEW.takedown)
  ) EXECUTE FUNCTION legibility_cache_private.forget_source();

-- The identity check holds a row lock to transaction end. The caller also
-- checks robots before dispatch and after discovery. A saved report can
-- confirm an existing binding but must never install one or expire a quote.
CREATE OR REPLACE FUNCTION public.verify_product_source(_cache_key text, _snapshot jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  refused constant jsonb := '{"state":"unconfirmed","legibility_id":null}';
  c public.product_cache%ROWTYPE;
  binding legibility_cache_private.url_sources%ROWTYPE;
  decision jsonb;
  destination jsonb;
  supplied text := _snapshot->>'source_url';
  target text;
  live_hit boolean := _snapshot->'cached' = 'true'::jsonb AND _snapshot->'history' = 'false'::jsonb;
  observed timestamptz;
  fingerprint bytea;
  last_redirect bytea;
BEGIN
  IF _cache_key IS NULL OR _cache_key NOT LIKE 'url:%' THEN RETURN refused; END IF;

  -- Serialize recovery for an unbound hit before taking a shared lock. A
  -- healthy repeat never writes, and two callers cannot both upgrade a lock.
  IF live_hit THEN
    PERFORM 1 FROM public.product_cache x
      WHERE x.cache_key = _cache_key AND NOT x.takedown
        AND NOT EXISTS (
          SELECT 1 FROM legibility_cache_private.url_sources s
           WHERE s.cache_id = x.id AND NOT s.conflicting
        ) FOR NO KEY UPDATE;
  END IF;
  decision := public.verify_product_cache(_cache_key, _snapshot);
  IF decision->>'state' NOT IN ('ready','clear') THEN RETURN decision; END IF;
  fingerprint := sha256(convert_to(_cache_key, 'UTF8'));
  SELECT destination_digest INTO last_redirect
    FROM legibility_cache_private.url_redirects WHERE key_digest = fingerprint;
  IF FOUND AND EXISTS (
    SELECT 1 FROM public.product_cache marker WHERE marker.takedown
      AND sha256(convert_to(marker.cache_key, 'UTF8')) = last_redirect
  ) THEN
    RETURN '{"state":"takedown","legibility_id":null}'::jsonb;
  END IF;
  SELECT * INTO c FROM public.product_cache WHERE cache_key = _cache_key FOR SHARE;
  IF NOT FOUND THEN RETURN decision; END IF;
  IF c.takedown THEN RETURN '{"state":"takedown","legibility_id":null}'::jsonb; END IF;
  SELECT * INTO binding FROM legibility_cache_private.url_sources
    WHERE cache_id = c.id AND fetched_at = c.fetched_at;

  IF _snapshot IS NULL THEN
    -- A known destination's withdrawal must stop dispatch through the alias.
    IF binding.cache_id IS NULL OR binding.conflicting THEN RETURN decision; END IF;
    target := binding.source_url;
  ELSE
    IF jsonb_typeof(_snapshot->'history') IS DISTINCT FROM 'boolean' THEN RETURN refused; END IF;
    observed := (_snapshot->>'as_of')::timestamptz;
    IF _snapshot->'cached' = 'true'::jsonb THEN
      IF _snapshot->'source_url' IS DISTINCT FROM 'null'::jsonb THEN RETURN refused; END IF;
    ELSIF jsonb_typeof(_snapshot->'source_url') IS DISTINCT FROM 'string'
       OR length(supplied) > 4096
       OR supplied !~ '^https?://[A-Za-z0-9.-]+/[^#[:space:]]*$' THEN
      RETURN refused;
    END IF;

    IF _snapshot->'history' = 'true'::jsonb OR live_hit THEN
      IF binding.cache_id IS NULL OR binding.conflicting THEN
        -- A lost worker reply can leave an unverified row. Allow time for
        -- the writer to finish. Then retire only that cache lifetime, without
        -- deleting the identity, charging, refetching or retrying here.
        IF live_hit AND c.fetched_at <= clock_timestamp() - interval '90 seconds' THEN
          UPDATE public.product_cache SET expires_at = clock_timestamp()
            WHERE id = c.id AND NOT takedown AND fetched_at = c.fetched_at;
        END IF;
        RETURN refused;
      END IF;
      IF observed <> c.fetched_at OR (supplied IS NOT NULL AND supplied <> binding.source_url)
        THEN RETURN refused; END IF;
      target := binding.source_url;
    ELSE
      -- Matching facts from a concurrent, older extraction can be returned
      -- with their own citation. They cannot certify another observation.
      IF observed = c.fetched_at THEN
        INSERT INTO legibility_cache_private.url_sources AS existing(cache_id, fetched_at, source_url)
          VALUES (c.id, observed, supplied)
        ON CONFLICT (cache_id) DO UPDATE
          SET conflicting = existing.conflicting OR existing.source_url <> excluded.source_url
              OR existing.fetched_at <> excluded.fetched_at
        RETURNING * INTO binding;
        IF binding.conflicting THEN RETURN refused; END IF;
        IF 'url:' || supplied <> _cache_key THEN
          INSERT INTO legibility_cache_private.url_redirects(key_digest, destination_digest)
            VALUES (fingerprint, sha256(convert_to('url:' || supplied,'UTF8')))
          ON CONFLICT (key_digest) DO UPDATE SET destination_digest = excluded.destination_digest;
        ELSIF last_redirect IS NOT NULL THEN
          DELETE FROM legibility_cache_private.url_redirects WHERE key_digest = fingerprint;
        END IF;
      END IF;
      target := supplied;
    END IF;
  END IF;

  IF 'url:' || target <> _cache_key THEN
    destination := public.verify_product_cache('url:' || target, NULL);
    IF destination->>'state' <> 'clear' THEN RETURN destination; END IF;
  END IF;
  RETURN decision || jsonb_build_object('source_url', target);
EXCEPTION WHEN data_exception THEN
  RETURN refused;
END;
$$;
REVOKE ALL ON FUNCTION public.verify_product_source(text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_product_source(text,jsonb) TO service_role;
