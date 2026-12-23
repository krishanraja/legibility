-- One private review per signed Stripe event. NULL preserves all other
-- alert sources. Replays must not reopen an acknowledged review.
ALTER TABLE public.ops_alerts ADD COLUMN stripe_event_id text UNIQUE
  CHECK (stripe_event_id ~ '^evt_[A-Za-z0-9_]{1,250}$');
