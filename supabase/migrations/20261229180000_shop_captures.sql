-- Sealed captures of a shop page, kept so a later reader can prove what the page and the
-- agent-readable data said, and when. Additive: nothing here changes an existing table.
--
-- shop_captures  one capture: the exact statement that was fingerprinted, the page fingerprint,
--                and the outside clock's reply. A capture is never changed.
-- evidence_plans one signed-in account's evidence subscription, written only by the billing
--                webhook. Checkout itself stays behind configuration.

CREATE TABLE public.shop_captures (
  id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{22}$'),
  page text NOT NULL,
  shop text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('product', 'terms', 'returns', 'delivery', 'homepage')),
  statement text NOT NULL,
  sha256 text NOT NULL CHECK (sha256 = encode(sha256(convert_to(statement, 'UTF8')), 'hex')),
  page_sha256 text NOT NULL CHECK (page_sha256 ~ '^[0-9a-f]{64}$'),
  stamp text NOT NULL,
  stamped_at timestamptz NOT NULL,
  source text NOT NULL CHECK (source IN ('check', 'daily', 'account')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shop_captures_page ON public.shop_captures (page, stamped_at DESC);
CREATE INDEX shop_captures_shop ON public.shop_captures (shop, stamped_at DESC);
CREATE INDEX shop_captures_source ON public.shop_captures (source, created_at DESC);

CREATE TABLE public.evidence_plans (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  stripe_customer_id text,
  stripe_subscription_id text,
  status text NOT NULL CHECK (status IN ('incomplete', 'active', 'past_due', 'canceled')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['shop_captures', 'evidence_plans'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', t);
  END LOOP;
END $$;

CREATE TRIGGER shop_captures_fixed BEFORE UPDATE ON public.shop_captures
  FOR EACH ROW EXECUTE FUNCTION public.never_changed();
CREATE TRIGGER shop_captures_kept BEFORE DELETE ON public.shop_captures
  FOR EACH ROW EXECUTE FUNCTION public.never_changed();
