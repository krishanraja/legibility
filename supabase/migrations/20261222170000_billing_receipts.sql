-- Stripe can deliver the same notification repeatedly or send two changes
-- in either order within the same second. Never order them by event.created.
-- Keep only the reference needed for reconciliation, never the signed body.
CREATE TABLE public.billing_receipts (
  position bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id text NOT NULL UNIQUE,
  kind text NOT NULL,
  resource_id text NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  customer_id text NOT NULL,
  subscription_id text,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX billing_receipts_owner ON public.billing_receipts (user_id, position);
CREATE INDEX billing_receipts_customer ON public.billing_receipts (customer_id);
CREATE INDEX billing_receipts_subscription ON public.billing_receipts (subscription_id);

ALTER TABLE public.billing_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_receipts FROM anon, authenticated, PUBLIC;
GRANT SELECT, INSERT ON public.billing_receipts TO service_role;

-- Probe for an existing receipt before the provider read. Submit its cursor
-- with the current Stripe state after the read. A concurrent commit for this
-- account requires another read, even if this worker started first.
CREATE FUNCTION public.reconcile_billing(
  _event_id text, _kind text, _resource_id text, _cursor bigint, _snapshot jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  seen public.billing_receipts%ROWTYPE;
  prior public.subscriptions%ROWTYPE;
  owner_id uuid := (_snapshot->>'user_id')::uuid;
  customer text := _snapshot->>'customer';
  sub_id text := _snapshot->>'subscription';
  state text := _snapshot->>'status';
  invoice jsonb := _snapshot->'invoice';
  tier text;
  apply_subscription boolean := sub_id IS NOT NULL;
  latest bigint;
BEGIN
  IF _event_id IS NULL OR _event_id !~ '^evt_[A-Za-z0-9_]{1,250}$'
    OR _kind IS NULL OR _kind !~ '^(invoice|checkout\.session|customer\.subscription)\.[a-z_]{1,60}$'
    OR _resource_id IS NULL OR _resource_id !~ '^(cs|sub|in)_[A-Za-z0-9_]{1,250}$' THEN
    RAISE EXCEPTION 'Invalid billing receipt';
  END IF;

  -- A single short critical section also protects an invoice or customer
  -- mapped to competing owners. The network is never inside this lock.
  IF _cursor IS NOT NULL THEN
    IF NOT pg_try_advisory_xact_lock(hashtextextended('billing_receipts', 385)) THEN
      RETURN jsonb_build_object('state', 'retry');
    END IF;
  END IF;
  SELECT * INTO seen FROM public.billing_receipts WHERE event_id = _event_id;
  IF FOUND THEN
    IF seen.kind <> _kind OR seen.resource_id <> _resource_id THEN
      RAISE EXCEPTION 'Conflicting billing receipt';
    END IF;
    RETURN jsonb_build_object('state','recorded');
  END IF;
  SELECT coalesce(max(position), 0) INTO latest FROM public.billing_receipts;
  IF _cursor IS NULL AND _snapshot IS NULL THEN
    RETURN jsonb_build_object('state','fetch','cursor',latest);
  END IF;
  IF _cursor IS NULL OR _cursor < 0 OR _cursor > latest OR customer IS NULL
     OR customer !~ '^cus_[A-Za-z0-9_]{1,250}$' THEN
    RAISE EXCEPTION 'Invalid billing snapshot';
  END IF;

  IF (_kind LIKE 'invoice.%' AND _resource_id !~ '^in_') OR
     (_kind LIKE 'checkout.%' AND (_resource_id !~ '^cs_' OR sub_id IS NULL)) OR
     (_kind LIKE 'customer.%' AND _resource_id IS DISTINCT FROM sub_id) THEN
    RAISE EXCEPTION 'Billing resource mismatch';
  END IF;

  IF sub_id IS NULL THEN
    -- One-off invoices have no subscription metadata. Only an already
    -- linked customer can receive such an invoice.
    SELECT s.user_id INTO STRICT owner_id FROM public.subscriptions s
      WHERE s.stripe_customer_id = customer;
  ELSIF owner_id IS NULL OR sub_id !~ '^sub_[A-Za-z0-9_]{1,250}$'
      OR state IS NULL OR state NOT IN ('active','trialing','canceled','incomplete','past_due') THEN
    RAISE EXCEPTION 'Unverified subscription';
  END IF;
  IF EXISTS (SELECT 1 FROM public.billing_receipts WHERE user_id = owner_id AND position > _cursor) THEN
    RETURN jsonb_build_object('state','retry');
  END IF;
  IF EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.user_id <> owner_id
    AND (s.stripe_customer_id = customer OR s.stripe_subscription_id = sub_id))
    OR EXISTS (SELECT 1 FROM public.billing_receipts r WHERE r.user_id <> owner_id
    AND (r.customer_id = customer OR r.subscription_id = sub_id)) THEN
    RAISE EXCEPTION 'Billing owner mismatch';
  END IF;

  SELECT * INTO prior FROM public.subscriptions WHERE user_id = owner_id FOR UPDATE;
  IF FOUND AND apply_subscription THEN
    IF prior.stripe_subscription_id = sub_id THEN
      IF prior.stripe_customer_id IS DISTINCT FROM customer THEN
        RAISE EXCEPTION 'Subscription customer changed';
      END IF;
      -- A canceled Stripe subscription is terminal. Resubscribing gives
      -- the account a new subscription ID.
      IF prior.status = 'canceled' THEN apply_subscription := false; END IF;
    ELSIF prior.stripe_subscription_id IS NOT NULL THEN
      IF state = 'canceled' THEN
        apply_subscription := false;
      ELSIF prior.status <> 'canceled' THEN
        RAISE EXCEPTION 'Conflicting live subscriptions';
      END IF;
    END IF;
  END IF;
  IF apply_subscription THEN
    IF state <> 'canceled' AND
       (((_snapshot->>'period_end')::timestamptz > (_snapshot->>'period_start')::timestamptz) IS NOT TRUE) THEN
      RAISE EXCEPTION 'Missing billing period';
    END IF;
    tier := (SELECT id FROM public.plans WHERE stripe_price_id = _snapshot->>'price');
    IF tier IS NULL AND state = 'canceled' THEN tier := 'free'; END IF;
    IF tier IS NULL OR (tier = 'free' AND state <> 'canceled') THEN
      RAISE EXCEPTION 'Unrecognised billing price';
    END IF;
    INSERT INTO public.subscriptions
      (user_id, plan_id, status, stripe_customer_id, stripe_subscription_id,
       current_period_start, current_period_end, cancel_at_period_end)
    VALUES (owner_id, tier, state, customer, sub_id,
      (_snapshot->>'period_start')::timestamptz, (_snapshot->>'period_end')::timestamptz,
      (_snapshot->>'cancel_at_period_end')::boolean)
    ON CONFLICT (user_id) DO UPDATE SET
      plan_id = excluded.plan_id, status = excluded.status,
      stripe_customer_id = excluded.stripe_customer_id,
      stripe_subscription_id = excluded.stripe_subscription_id,
      current_period_start = excluded.current_period_start,
      current_period_end = excluded.current_period_end,
      cancel_at_period_end = excluded.cancel_at_period_end;
  END IF;

  IF _kind LIKE 'invoice.%' THEN
    IF invoice->>'id' IS DISTINCT FROM _resource_id
       OR (invoice->>'amount_cents')::int < 0 THEN
      RAISE EXCEPTION 'Invalid invoice';
    END IF;
    INSERT INTO public.invoices AS bill
      (user_id, stripe_invoice_id, amount_cents, currency, status, hosted_url, pdf_url,
       period_start, period_end, created_at)
    VALUES (owner_id, _resource_id, (invoice->>'amount_cents')::int,
      invoice->>'currency', invoice->>'status', invoice->>'hosted_url', invoice->>'pdf_url',
      (invoice->>'period_start')::timestamptz, (invoice->>'period_end')::timestamptz,
      (invoice->>'created_at')::timestamptz)
    ON CONFLICT (stripe_invoice_id) DO UPDATE SET
      amount_cents = excluded.amount_cents, currency = excluded.currency,
      status = excluded.status, hosted_url = excluded.hosted_url, pdf_url = excluded.pdf_url,
      period_start = excluded.period_start, period_end = excluded.period_end
    WHERE bill.user_id = owner_id AND (bill.status <> 'paid' OR excluded.status = 'paid');
    IF NOT FOUND THEN RAISE EXCEPTION 'Conflicting invoice'; END IF;
  END IF;

  INSERT INTO public.billing_receipts(event_id, kind, resource_id, user_id, customer_id, subscription_id)
  VALUES (_event_id, _kind, _resource_id, owner_id, customer, sub_id);
  RETURN jsonb_build_object('state','recorded');
END
$$;

REVOKE ALL ON FUNCTION public.reconcile_billing(text,text,text,bigint,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_billing(text,text,text,bigint,jsonb) TO service_role;
