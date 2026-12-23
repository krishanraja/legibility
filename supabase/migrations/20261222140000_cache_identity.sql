-- A quote expires. The opaque ID of its exact worker cache key survives.
-- Keep this mapping out of the public API. It contains no URL, barcode, product,
-- owner, request or time series. The digest supports equality, not anonymity.
CREATE SCHEMA IF NOT EXISTS legibility_cache_private;
REVOKE ALL ON SCHEMA legibility_cache_private FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS legibility_cache_private.identities (
  key_digest bytea PRIMARY KEY CHECK (octet_length(key_digest) = 32),
  legibility_id text NOT NULL UNIQUE CHECK (legibility_id ~ '^(lg|pl)_[A-Za-z0-9_-]{27}$')
);
ALTER TABLE legibility_cache_private.identities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON legibility_cache_private.identities FROM PUBLIC, anon, authenticated, service_role;

-- On a cold race PostgreSQL serializes the conflicting UPSERTs on the existing
-- unique cache_key. The UPDATE branch receives the winning row in OLD. After
-- a purge the INSERT branch finds the first ID via the digest instead.
CREATE OR REPLACE FUNCTION legibility_cache_private.preserve_identity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  remembered text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.cache_key IS DISTINCT FROM OLD.cache_key THEN
      RAISE EXCEPTION 'A cache key cannot be reassigned' USING ERRCODE = '23514';
    END IF;
    -- An extraction may finish after a marker was placed. Neither a late
    -- UPSERT nor a refresh can restore the payload or clear the marker.
    IF OLD.takedown THEN
      NEW := OLD;
    ELSIF NOT NEW.takedown AND NEW.fetched_at < OLD.fetched_at
        AND OLD.fetched_at <= clock_timestamp() AND OLD.expires_at > clock_timestamp() THEN
      RETURN OLD;
    END IF;
    NEW.legibility_id := coalesce(OLD.legibility_id, NEW.legibility_id);
  END IF;

  IF NEW.takedown THEN
    NEW.product := '{}'::jsonb;
    NEW.field_confidence := '{}'::jsonb;
    NEW.confidence := 0;
  ELSIF NEW.legibility_id IS NOT NULL THEN
    SELECT i.legibility_id INTO remembered
      FROM legibility_cache_private.identities i
     WHERE i.key_digest = sha256(convert_to(NEW.cache_key, 'UTF8'));
    IF FOUND THEN NEW.legibility_id := remembered; END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION legibility_cache_private.preserve_identity()
  FROM PUBLIC, anon, authenticated, service_role;

-- Record only a successful insert or the first attachment of an ID. A BEFORE
-- INSERT trigger alone could otherwise remember an attempted but skipped write.
CREATE OR REPLACE FUNCTION legibility_cache_private.remember_identity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  fingerprint bytea := sha256(convert_to(NEW.cache_key, 'UTF8'));
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.legibility_id IS NOT NULL THEN RETURN NULL; END IF;
  INSERT INTO legibility_cache_private.identities (key_digest, legibility_id)
    VALUES (fingerprint, NEW.legibility_id) ON CONFLICT (key_digest) DO NOTHING;
  IF NOT EXISTS (
    SELECT 1 FROM legibility_cache_private.identities i
     WHERE i.key_digest = fingerprint AND i.legibility_id = NEW.legibility_id
  ) THEN
    RAISE EXCEPTION 'Contradictory cache identity' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION legibility_cache_private.remember_identity()
  FROM PUBLIC, anon, authenticated, service_role;

-- Do not intercept the independent created_by foreign key's ON DELETE SET NULL.
CREATE OR REPLACE TRIGGER product_cache_preserve_identity
  BEFORE INSERT OR UPDATE OF cache_key, url, gtin, product, confidence, method,
    fetched_at, expires_at, takedown, field_confidence, calibration_version, legibility_id
  ON public.product_cache
  FOR EACH ROW EXECUTE FUNCTION legibility_cache_private.preserve_identity();
CREATE OR REPLACE TRIGGER product_cache_remember_identity
  AFTER INSERT OR UPDATE OF legibility_id ON public.product_cache
  FOR EACH ROW WHEN (NOT NEW.takedown AND NEW.legibility_id ~ '^(lg|pl)_[A-Za-z0-9_-]{27}$')
  EXECUTE FUNCTION legibility_cache_private.remember_identity();

-- Existing opaque identifiers keep their value. Leave legacy unrecognised
-- rows in place and refuse to vouch for them. No change to purge or schedule.
INSERT INTO legibility_cache_private.identities (key_digest, legibility_id)
  SELECT sha256(convert_to(cache_key, 'UTF8')), legibility_id
    FROM public.product_cache
   WHERE NOT takedown AND legibility_id ~ '^(lg|pl)_[A-Za-z0-9_-]{27}$'
  ON CONFLICT (key_digest) DO NOTHING;

-- After validating the worker response, bind it to the current persisted quote.
-- SQL NULL requests only a policy check (name search or an opt-in weak read).
-- Only 'ready' supplies a canonical ID. A failure to call this RPC must withhold
-- the result. The service must never substitute the worker's speculative ID.
CREATE OR REPLACE FUNCTION public.verify_product_cache(_cache_key text, _snapshot jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  refused constant jsonb := '{"state":"unconfirmed","legibility_id":null}';
  iso_time constant text := '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})$';
  c public.product_cache%ROWTYPE;
  checked_at timestamptz;
  observed timestamptz;
  offered_id text := _snapshot->>'legibility_id';
  from_cache boolean := _snapshot->'cached' = 'true'::jsonb;
BEGIN
  IF _cache_key IS NULL OR length(_cache_key) > 8192
     OR _cache_key !~ '^(url:https?://[^#[:space:]]+|gtin:[0-9]{8,14})$' THEN
    RETURN refused;
  END IF;

  -- Wait for a concurrent writer, then check expiry against the clock after the wait.
  SELECT * INTO c FROM public.product_cache WHERE cache_key = _cache_key FOR SHARE;
  IF c.takedown THEN
    RETURN '{"state":"takedown","legibility_id":null}'::jsonb;
  END IF;
  IF _snapshot IS NULL THEN
    RETURN '{"state":"clear","legibility_id":null}'::jsonb;
  END IF;

  checked_at := clock_timestamp();
  IF c.cache_key IS NULL OR NOT isfinite(c.expires_at) OR c.expires_at <= checked_at
     OR c.fetched_at > checked_at OR c.fetched_at <= checked_at - interval '168 hours'
     OR c.confidence NOT BETWEEN 0.7 AND 1
     OR coalesce(c.legibility_id, '') !~ '^lg_[A-Za-z0-9_-]{27}$'
     OR coalesce(offered_id, '') !~ '^lg_[A-Za-z0-9_-]{27}$'
     OR NOT EXISTS (
       SELECT 1 FROM legibility_cache_private.identities i
        WHERE i.key_digest = sha256(convert_to(c.cache_key, 'UTF8'))
          AND i.legibility_id = c.legibility_id
     ) THEN
    RETURN refused;
  END IF;

  -- The worker may mint a second ID after expiry or a concurrent miss. A hit
  -- must already carry the committed ID. Never borrow an ID from another key.
  IF offered_id <> c.legibility_id AND (from_cache OR EXISTS (
    SELECT 1 FROM legibility_cache_private.identities WHERE legibility_id = offered_id
  )) THEN
    RETURN refused;
  END IF;
  IF jsonb_typeof(_snapshot->'cached') IS DISTINCT FROM 'boolean'
     OR _snapshot->>'method' IS DISTINCT FROM (CASE WHEN from_cache THEN 'cache' ELSE c.method END)
     OR _snapshot->'confidence' IS DISTINCT FROM to_jsonb(c.confidence)
     OR coalesce(c.calibration_version, '') = ''
     OR _snapshot->>'calibration_version' IS DISTINCT FROM c.calibration_version
     OR _snapshot->'field_confidence' IS DISTINCT FROM c.field_confidence
     OR jsonb_typeof(c.product->'title') IS DISTINCT FROM 'string'
     OR btrim(c.product->>'title') = ''
     OR jsonb_typeof(_snapshot->'product') IS DISTINCT FROM 'object'
     OR coalesce(_snapshot->>'as_of', '') !~ iso_time THEN
    RETURN refused;
  END IF;

  observed := (_snapshot->>'as_of')::timestamptz;
  IF observed <= checked_at - interval '168 hours' OR observed > c.fetched_at
     OR (from_cache AND observed <> c.fetched_at) THEN
    RETURN refused;
  END IF;
  IF _cache_key LIKE 'gtin:%' AND
     (c.gtin IS DISTINCT FROM substr(_cache_key, 6) OR c.product->>'gtin' IS DISTINCT FROM c.gtin) THEN
    RETURN refused;
  END IF;

  -- Compare every product fact. The key already pins the requested variant.
  -- A cached URL may still carry another caller's discarded tracking suffix.
  -- Two fresh workers can observe identical facts a few milliseconds apart.
  IF jsonb_typeof(c.product->'price') = 'object' THEN
    IF coalesce(c.product #>> '{price,as_of}', '') !~ iso_time
       OR coalesce(_snapshot #>> '{product,price,as_of}', '') !~ iso_time
       OR (c.product #>> '{price,as_of}')::timestamptz IS DISTINCT FROM c.fetched_at
       OR (_snapshot #>> '{product,price,as_of}')::timestamptz IS DISTINCT FROM observed THEN
      RETURN refused;
    END IF;
  ELSIF c.product->'price' IS DISTINCT FROM 'null'::jsonb THEN
    RETURN refused;
  END IF;
  IF ((c.product - 'url') #- '{price,as_of}') IS DISTINCT FROM
     (((_snapshot->'product') - 'url') #- '{price,as_of}') THEN
    RETURN refused;
  END IF;
  RETURN jsonb_build_object('state', 'ready', 'legibility_id', c.legibility_id);
EXCEPTION WHEN data_exception THEN
  -- A malformed timestamp or JSON value can never authorize a response.
  RETURN refused;
END;
$$;
REVOKE ALL ON FUNCTION public.verify_product_cache(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_product_cache(text, jsonb) TO service_role;
