-- Sealed pages and the daily record's days. Additive: nothing here changes an existing table.
--
-- page_seals  one sealed statement: a page a person kept with the browser button, or a product
--             read. The statement is stored as the exact text that was fingerprinted. The page
--             itself never reaches Legibility: the button sends fingerprints, not files.
-- seal_lists  a list of read fingerprints that one outside clock stamp covers.
-- kept_days   a day of the daily record, with its seal exactly as the worker sealed it.
-- kept_rows   what one page said on one day, as the exact line that was fingerprinted.
-- kept_words  words a line refers to by fingerprint, kept once.
-- hidden_shops a shop that asked us to stop. Its days are never shown or sold.
-- asked_pages pages somebody asked about that the record does not read yet.
-- sale_checks one line for each sale answer given, so outside agents can be counted.
-- sealed_orders one order for a sealed page: one day, or every day we hold of that page.

CREATE TABLE public.seal_lists (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  list text NOT NULL,
  stamp text NOT NULL,
  stamped_at timestamptz NOT NULL
);

CREATE TABLE public.page_seals (
  id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{22}$'),
  kind text NOT NULL CHECK (kind IN ('page', 'read')),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  page text NOT NULL,
  statement text NOT NULL,
  sha256 text NOT NULL CHECK (sha256 = encode(sha256(convert_to(statement, 'UTF8')), 'hex')),
  stamp text,
  stamped_at timestamptz,
  list_id bigint REFERENCES public.seal_lists(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((stamp IS NULL) = (stamped_at IS NULL))
);
CREATE INDEX page_seals_open ON public.page_seals (created_at, id)
  WHERE stamp IS NULL AND list_id IS NULL;
CREATE INDEX page_seals_made ON public.page_seals (user_id, created_at) WHERE kind = 'page';

CREATE TABLE public.kept_days (
  day date PRIMARY KEY,
  seal text NOT NULL,
  row_list text,
  stamp text,
  stamped_at timestamptz,
  received_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((stamp IS NULL) = (stamped_at IS NULL))
);

-- line is the exact text that was fingerprinted. What the queries need from it stands beside it,
-- because a line can hold text that the database will not read as JSON.
CREATE TABLE public.kept_rows (
  day date NOT NULL REFERENCES public.kept_days(day),
  n integer NOT NULL CHECK (n >= 0),
  page text NOT NULL,
  shop text NOT NULL,
  kind text NOT NULL,
  status integer,
  claims text,
  said text,
  line text NOT NULL,
  PRIMARY KEY (day, n)
);
CREATE INDEX kept_rows_page ON public.kept_rows (page, day);

CREATE TABLE public.kept_words (
  id text PRIMARY KEY CHECK (id = encode(sha256(convert_to(words, 'UTF8')), 'hex')),
  words text NOT NULL
);

CREATE TABLE public.hidden_shops (
  shop text PRIMARY KEY,
  why text NOT NULL,
  hidden_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.asked_pages (
  page text PRIMARY KEY,
  url text NOT NULL,
  times integer NOT NULL DEFAULT 1,
  first_asked timestamptz NOT NULL DEFAULT now(),
  last_asked timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.sale_checks (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  asked_at timestamptz NOT NULL DEFAULT now(),
  page text NOT NULL,
  days_held integer NOT NULL,
  route text NOT NULL CHECK (route IN ('rest', 'mcp', 'page')),
  client text,
  caller text
);
CREATE INDEX sale_checks_when ON public.sale_checks (asked_at);
CREATE INDEX sale_checks_caller ON public.sale_checks (caller, asked_at);

CREATE TABLE public.sealed_orders (
  id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{32}$'),
  page text NOT NULL,
  url text NOT NULL,
  day date REFERENCES public.kept_days(day),
  cents integer NOT NULL CHECK (cents > 0),
  session text UNIQUE,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['seal_lists', 'page_seals', 'kept_days', 'kept_rows', 'kept_words',
                           'hidden_shops', 'asked_pages', 'sale_checks', 'sealed_orders'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', t);
  END LOOP;
END $$;

-- A sealed statement, a list and a kept day are never changed.
CREATE FUNCTION public.never_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'A sealed record is never changed' USING ERRCODE = '23001';
END;
$$;

-- A page seal changes in two ways only: a waiting one joins its stamped list once, and the link
-- to an account is cleared when that account is deleted.
CREATE FUNCTION public.keep_page_seal() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
  IF (OLD.stamp IS NULL AND OLD.list_id IS NULL
      AND to_jsonb(NEW) - 'list_id' = to_jsonb(OLD) - 'list_id')
     OR (NEW.user_id IS NULL AND to_jsonb(NEW) - 'user_id' = to_jsonb(OLD) - 'user_id') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'A sealed record is never changed' USING ERRCODE = '23001';
END;
$$;
CREATE TRIGGER page_seals_fixed BEFORE UPDATE ON public.page_seals
  FOR EACH ROW EXECUTE FUNCTION public.keep_page_seal();
CREATE TRIGGER seal_lists_fixed BEFORE UPDATE ON public.seal_lists
  FOR EACH ROW EXECUTE FUNCTION public.never_changed();
CREATE TRIGGER kept_days_fixed BEFORE UPDATE ON public.kept_days
  FOR EACH ROW EXECUTE FUNCTION public.never_changed();
CREATE TRIGGER kept_rows_fixed BEFORE UPDATE ON public.kept_rows
  FOR EACH ROW EXECUTE FUNCTION public.never_changed();

-- Keeps one whole day or nothing. Each day must follow the seal of the day before it, so a day
-- can be neither replaced nor slipped in later.
CREATE FUNCTION public.keep_day(
  _day date, _seal text, _before text, _row_list text, _stamp text, _stamped_at timestamptz,
  _rows jsonb, _words jsonb
) RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  last_day date;
  last_seal text;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('keep_day'));
  IF EXISTS (SELECT 1 FROM public.kept_days d WHERE d.day = _day AND d.seal = _seal) THEN
    RETURN 'already';
  END IF;
  SELECT d.day, encode(sha256(convert_to(d.seal, 'UTF8')), 'hex') INTO last_day, last_seal
  FROM public.kept_days d ORDER BY d.day DESC LIMIT 1;
  IF last_day >= _day OR last_seal IS DISTINCT FROM _before THEN
    RETURN 'out_of_order';
  END IF;
  INSERT INTO public.kept_days (day, seal, row_list, stamp, stamped_at)
  VALUES (_day, _seal, _row_list, _stamp, _stamped_at);
  INSERT INTO public.kept_words (id, words)
  SELECT w.id, w.words FROM jsonb_to_recordset(_words) AS w(id text, words text)
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.kept_rows (day, n, page, shop, kind, status, claims, said, line)
  SELECT _day, r.n, r.page, r.shop, r.kind, r.status, r.claims, r.said, r.line
  FROM jsonb_to_recordset(_rows) AS r(n integer, page text, shop text, kind text, status integer,
                                      claims text, said text, line text);
  DELETE FROM public.asked_pages a USING public.kept_rows k WHERE k.day = _day AND k.page = a.page;
  DELETE FROM public.asked_pages a WHERE a.last_asked < now() - interval '30 days';
  DELETE FROM public.sale_checks c WHERE c.asked_at < now() - interval '90 days';
  RETURN 'kept';
END;
$$;

-- What the record holds for one page: its product lines, oldest first, one a day. A day the shop
-- did not answer is not a day we hold.
CREATE FUNCTION public.kept_page(_page text)
RETURNS TABLE (day date, n integer, shop text, line text, sale text, sealed boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT DISTINCT ON (r.day) r.day, r.n, r.shop, r.line, w.words,
    d.row_list IS NOT NULL AND d.stamp IS NOT NULL
  FROM public.kept_rows r JOIN public.kept_days d ON d.day = r.day
  LEFT JOIN public.kept_words w ON w.id = r.claims
  WHERE r.page = _page AND r.kind = 'product' AND r.status = 200
    AND NOT EXISTS (SELECT 1 FROM public.hidden_shops h WHERE h.shop = r.shop)
  ORDER BY r.day, r.n
$$;

-- The proof for one page: each day's line and words, the sealed list it stands in, the day's
-- seal and the outside clock's stamp over that seal. One day, or every day when _day is null,
-- twenty days at a time after _after, because each day's list is about 85 KB.
-- A day with no list of pages or no outside stamp can be read about but not proved on its own.
CREATE FUNCTION public.kept_proof(_page text, _day date, _after date)
RETURNS TABLE (day date, n integer, shop text, line text, words jsonb, row_list text, seal text,
               stamp text, stamped_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT DISTINCT ON (r.day) r.day, r.n, r.shop, r.line,
    (SELECT coalesce(jsonb_agg(w.words ORDER BY w.id), '[]'::jsonb) FROM public.kept_words w
     WHERE w.id IN (r.claims, r.said)),
    d.row_list, d.seal, d.stamp, d.stamped_at
  FROM public.kept_rows r JOIN public.kept_days d ON d.day = r.day
  WHERE r.page = _page AND r.kind = 'product' AND r.status = 200
    AND (_day IS NULL OR r.day = _day) AND (_after IS NULL OR r.day > _after)
    AND d.row_list IS NOT NULL AND d.stamp IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.hidden_shops h WHERE h.shop = r.shop)
  ORDER BY r.day, r.n
  LIMIT 20
$$;

-- One answer given. A page we do not hold, at a shop the record already reads, joins the waiting
-- list in the same step. Anybody can ask, so one caller writes at most a thousand lines a day.
CREATE FUNCTION public.note_sale_check(
  _page text, _url text, _days integer, _route text, _client text, _caller text
) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  asker text := coalesce(_caller, 'unknown');
BEGIN
  IF (SELECT count(*) FROM (SELECT 1 FROM public.sale_checks c WHERE c.caller = asker
      AND c.asked_at > now() - interval '1 day' LIMIT 1000) recent) >= 1000 THEN
    RETURN;
  END IF;
  INSERT INTO public.sale_checks (page, days_held, route, client, caller)
  VALUES (left(_page, 300), _days, _route, _client, asker);
  IF _days = 0 AND length(_url) <= 1000 AND EXISTS (
    SELECT 1 FROM public.kept_rows k
    WHERE k.day = (SELECT max(d.day) FROM public.kept_days d)
      AND k.shop = split_part(_page, '/', 1)
  ) THEN
    INSERT INTO public.asked_pages AS a (page, url) VALUES (_page, _url)
    ON CONFLICT (page) DO UPDATE SET times = a.times + 1, last_asked = now();
  END IF;
END;
$$;

-- The read fingerprints no outside clock has covered yet, one a line.
CREATE FUNCTION public.open_seal_list() RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT string_agg(s.sha256, E'\n' ORDER BY s.created_at, s.id) || E'\n'
  FROM (SELECT p.sha256, p.created_at, p.id FROM public.page_seals p
        WHERE p.stamp IS NULL AND p.list_id IS NULL
        ORDER BY p.created_at, p.id LIMIT 20000) s
$$;

CREATE FUNCTION public.close_seal_list(_list text, _stamp text, _stamped_at timestamptz)
RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  made bigint;
  covered integer;
BEGIN
  INSERT INTO public.seal_lists (list, stamp, stamped_at) VALUES (_list, _stamp, _stamped_at)
  RETURNING id INTO made;
  UPDATE public.page_seals p SET list_id = made
  WHERE p.stamp IS NULL AND p.list_id IS NULL
    AND p.sha256 = ANY (string_to_array(rtrim(_list, E'\n'), E'\n'));
  GET DIAGNOSTICS covered = ROW_COUNT;
  RETURN covered;
END;
$$;

REVOKE ALL ON FUNCTION public.never_changed() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.keep_page_seal() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.keep_day(date, text, text, text, text, timestamptz, jsonb, jsonb)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kept_page(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kept_proof(text, date, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.note_sale_check(text, text, integer, text, text, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.open_seal_list() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.close_seal_list(text, text, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.keep_day(date, text, text, text, text, timestamptz, jsonb, jsonb)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.kept_page(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.kept_proof(text, date, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.note_sale_check(text, text, integer, text, text, text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.open_seal_list() TO service_role;
GRANT EXECUTE ON FUNCTION public.close_seal_list(text, text, timestamptz) TO service_role;
