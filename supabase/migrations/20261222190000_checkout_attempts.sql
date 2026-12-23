-- A hosted link may still be payable after the browser's back button, a
-- cancellation URL or a lost HTTP reply. Keep one private reference per
-- account until Stripe confirms the old checkout can no longer be paid.
-- No emails, hosted URLs, payment instruments or response bodies are stored.
CREATE TABLE public.checkout_attempts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  id uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(),
  plan_id text NOT NULL REFERENCES public.plans(id) CHECK (plan_id IN ('starter','growth')),
  price_id text NOT NULL CHECK (price_id ~ '^price_[a-zA-Z0-9_]{1,250}$'),
  price_cents integer NOT NULL CHECK (price_cents > 0),
  -- Exact numeric terms agreed on both sides of the provider request.
  terms jsonb NOT NULL CHECK (jsonb_typeof(terms) = 'object'),
  session_id text UNIQUE CHECK (session_id ~ '^cs_[a-zA-Z0-9_]{1,250}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.checkout_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.checkout_attempts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.checkout_attempts TO service_role;

-- With no prior, get the one attempt to inspect. With a prior alone, rotate
-- that attempt AFTER the server verifies expiry or terminal cancellation.
-- With both references, compare and bind BEFORE sharing the link. All paths
-- recheck the subscription and the displayed quote under the receipt lock.
-- Never hold the database lock during a provider request.
CREATE FUNCTION public.checkout_attempt(
  _user_id uuid, _plan text, _amount integer, _terms jsonb, _prior uuid, _session text
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  attempt public.checkout_attempts%ROWTYPE;
  sub public.subscriptions%ROWTYPE;
  price text;
  same_offer boolean;
  fresh boolean;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('billing_receipts', 385));
  SELECT * INTO sub FROM public.subscriptions WHERE user_id = _user_id;
  IF FOUND AND sub.status <> 'canceled' AND
    (sub.plan_id <> 'free' OR sub.stripe_subscription_id IS NOT NULL) THEN
    RETURN jsonb_build_object('state','subscribed');
  END IF;

  -- The monthly price can stay the same while the buyer's allowance,
  -- overage or request budget changes. A previously opened tab cannot
  -- authorise that change. Use millionths of a dollar for partial cents.
  SELECT stripe_price_id INTO price FROM public.plans
   WHERE id = _plan AND active AND price_cents = _amount
     AND name = initcap(_plan)
     AND included_calls > 0 AND overage_cents_per_call > 0 AND rate_per_sec > 0
     AND _terms = jsonb_build_object(
       'included', included_calls,
       'overageMicros', overage_cents_per_call * 10000,
       'perMinute', rate_per_sec::bigint * 60
     ) FOR SHARE;
  IF _user_id IS NULL OR _plan NOT IN ('starter','growth') OR _amount <= 0
      OR price IS NULL OR price !~ '^price_[a-zA-Z0-9_]{1,250}$'
      OR (SELECT count(*) FROM public.plans WHERE stripe_price_id = price) <> 1 THEN
    RETURN jsonb_build_object('state','unavailable');
  END IF;

  SELECT * INTO attempt FROM public.checkout_attempts WHERE user_id = _user_id FOR UPDATE;
  same_offer := attempt.plan_id = _plan AND attempt.price_id = price AND attempt.price_cents = _amount
    AND attempt.terms = _terms;
  IF _session IS NOT NULL THEN
    IF _prior IS NULL OR attempt.id IS DISTINCT FROM _prior OR NOT same_offer
        OR _session !~ '^cs_[a-zA-Z0-9_]{1,250}$'
        OR (attempt.session_id IS NOT NULL AND attempt.session_id <> _session) THEN
      RETURN jsonb_build_object('state','changed');
    END IF;
    UPDATE public.checkout_attempts SET session_id = _session
      WHERE id = _prior AND session_id IS NULL;
    RETURN jsonb_build_object('state','saved');
  END IF;

  fresh := attempt.id IS NULL;
  IF _prior IS NOT NULL THEN
    IF attempt.id IS DISTINCT FROM _prior OR attempt.session_id IS NULL THEN
      RETURN jsonb_build_object('state','changed');
    END IF;
    fresh := true;
  ELSIF NOT fresh AND attempt.session_id IS NULL THEN
    -- No link was released. Retry the same Stripe key across tabs and
    -- clock boundaries. A failed, unpublished request must not prevent
    -- changing plan indefinitely. A late response cannot bind after rotation.
    IF NOT same_offer AND attempt.created_at > clock_timestamp() - interval '2 minutes' THEN
      RETURN jsonb_build_object('state','pending');
    END IF;
    fresh := NOT same_offer OR attempt.created_at <= clock_timestamp() - interval '23 hours';
  END IF;

  IF fresh THEN
    INSERT INTO public.checkout_attempts(user_id, plan_id, price_id, price_cents, terms)
      VALUES (_user_id, _plan, price, _amount, _terms)
    ON CONFLICT (user_id) DO UPDATE SET id=excluded.id, plan_id=excluded.plan_id,
      price_id=excluded.price_id, price_cents=excluded.price_cents, terms=excluded.terms,
      session_id=NULL, created_at=excluded.created_at
    RETURNING * INTO attempt;
    same_offer := true;
  END IF;
  RETURN jsonb_build_object('state','ready','id',attempt.id,'plan',attempt.plan_id,
    'price',attempt.price_id,'cents',attempt.price_cents,'session',attempt.session_id,
    'current',same_offer,'canceled',CASE WHEN sub.status='canceled' THEN sub.stripe_subscription_id END);
END
$$;
REVOKE ALL ON FUNCTION public.checkout_attempt(uuid,text,integer,jsonb,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.checkout_attempt(uuid,text,integer,jsonb,uuid,text) TO service_role;
