-- A single settlement may outlive the HTTP reply. Keep its reservation
-- until there is evidence either way, even across restarts. The reservation
-- contains no wallet, signed payload, transaction or product data.
CREATE TABLE public.x402_pending (
  id uuid PRIMARY KEY,
  payment_id text UNIQUE NOT NULL CHECK (payment_id ~ '^[0-9a-f]{64}$'),
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  network text NOT NULL CHECK (network IN ('base-sepolia','base-mainnet')),
  amount_usd numeric(14,6) NOT NULL CHECK (amount_usd > 0),
  tool text NOT NULL CHECK (tool IN ('read_product','resolve_product')),
  usd_rate numeric NOT NULL CHECK (usd_rate > 0),
  rate_as_of date NOT NULL
);
ALTER TABLE public.x402_pending ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.x402_pending FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.x402_pending TO service_role;

CREATE FUNCTION public.begin_x402_settlement(
  _attempt_id uuid, _payment_id text, _network text, _amount_usd numeric,
  _usd_rate numeric, _rate_as_of date, _tool text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(_payment_id, 402));
  IF EXISTS (SELECT 1 FROM public.x402_settlements
             WHERE payment_id = _payment_id AND status = 'settled') THEN
    RETURN jsonb_build_object('state','settled');
  END IF;
  IF EXISTS (SELECT 1 FROM public.x402_pending WHERE payment_id = _payment_id) THEN
    RETURN jsonb_build_object('state','pending');
  END IF;
  INSERT INTO public.x402_pending
    (id,payment_id,network,amount_usd,usd_rate,rate_as_of,tool)
  VALUES (_attempt_id,_payment_id,_network,_amount_usd,_usd_rate,_rate_as_of,_tool);
  RETURN jsonb_build_object('state','reserved','id',_attempt_id);
END;
$$;

-- Only the matching dispatch can close a reservation. An unrelated
-- rejection during verification must never mark an in-flight payment failed.
CREATE FUNCTION public.record_x402_settlement(
  _payment_id text, _network text, _status text, _amount_usd numeric,
  _usd_rate numeric, _rate_as_of date, _tool text, _failure_reason text,
  _attempt_id uuid
)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  dispatched_at timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(_payment_id, 402));
  IF EXISTS (SELECT 1 FROM public.x402_settlements
             WHERE payment_id = _payment_id AND status = 'settled') THEN
    RETURN 'settled';
  END IF;
  IF _attempt_id IS NOT NULL THEN
    DELETE FROM public.x402_pending
    WHERE payment_id = _payment_id AND id = _attempt_id
      AND network = _network AND amount_usd = _amount_usd AND tool = _tool
      AND usd_rate = _usd_rate AND rate_as_of = _rate_as_of
    RETURNING started_at INTO dispatched_at;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Unmatched payment receipt' USING ERRCODE = '55000';
    END IF;
  ELSIF EXISTS (SELECT 1 FROM public.x402_pending WHERE payment_id = _payment_id) THEN
    RETURN 'pending';
  END IF;

  INSERT INTO public.x402_settlements
    (payment_id,network,status,payer,amount_usd,usd_rate,rate_as_of,tool,failure_reason,occurred_at)
  VALUES (_payment_id,_network,_status,'agent',_amount_usd,_usd_rate,_rate_as_of,_tool,
          CASE WHEN _status = 'failed' THEN left(_failure_reason,200) END,
          coalesce(dispatched_at,now()))
  ON CONFLICT (payment_id) DO UPDATE
    SET status = EXCLUDED.status, occurred_at = EXCLUDED.occurred_at, tool = EXCLUDED.tool,
        amount_usd = EXCLUDED.amount_usd, usd_rate = EXCLUDED.usd_rate,
        rate_as_of = EXCLUDED.rate_as_of, failure_reason = EXCLUDED.failure_reason
    WHERE public.x402_settlements.status = 'failed' AND EXCLUDED.status = 'settled';
  RETURN 'recorded';
END;
$$;

-- Keep the existing eight-argument interface during a rollback. It can
-- never clear a dispatch belonging to another app instance.
CREATE OR REPLACE FUNCTION public.record_x402_settlement(
  _payment_id text, _network text, _status text, _amount_usd numeric,
  _usd_rate numeric, _rate_as_of date, _tool text, _failure_reason text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.record_x402_settlement(_payment_id,_network,_status,_amount_usd,
    _usd_rate,_rate_as_of,_tool,_failure_reason,NULL::uuid);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.begin_x402_settlement(uuid,text,text,numeric,numeric,date,text),
  public.record_x402_settlement(text,text,text,numeric,numeric,date,text,text,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_x402_settlement(uuid,text,text,numeric,numeric,date,text),
  public.record_x402_settlement(text,text,text,numeric,numeric,date,text,text,uuid)
  TO service_role;

-- Keep the export contract. An unresolved dispatch cannot certify that
-- the period had no settlements. Re-run the export after reconciliation.
CREATE OR REPLACE FUNCTION public.growth_export_counts(
  _start timestamptz, _end timestamptz, _captured_at timestamptz
)
RETURNS TABLE(accounts bigint, reads bigint, events bigint, settlements bigint, settlements_since text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.x402_pending
             WHERE started_at >= _start AND started_at < _end) THEN
    RAISE EXCEPTION 'Settlement confirmation pending' USING ERRCODE = '55000';
  END IF;
  RETURN QUERY SELECT
    (SELECT count(*) FROM auth.users u WHERE u.created_at <= _captured_at),
    (SELECT count(*) FROM public.usage_events ue WHERE ue.created_at >= _start AND ue.created_at < _end),
    (SELECT count(*) FROM public.growth_events ge WHERE ge.occurred_at >= _start AND ge.occurred_at < _end),
    (SELECT count(*) FROM public.x402_settlements x WHERE x.occurred_at >= _start AND x.occurred_at < _end),
    (SELECT public.export_instant(c.captured_since) FROM public.capture_sources c WHERE c.section = 'settlements');
END;
$$;
