-- Two repairs. Both are safe to apply twice, and nothing here drops a table or a column.
--
-- 1. A takedown has to outlive the purge.
--
-- legibility-cache-purge deleted a row as soon as it was flagged, so within 30 minutes nothing
-- was left to say the page must not be read again, and the next call re-read and re-cached it.
-- The worker honours the flag on the row (2026-12-22), so the row has to stay. The purge now
-- empties a flagged row and keeps it: the product goes, the key and the flag remain.
create or replace function public.purge_product_cache()
returns void
language sql security definer set search_path = public
as $$
  update public.product_cache
     set product = '{}'::jsonb, field_confidence = '{}'::jsonb, confidence = 0
   where takedown and (product <> '{}'::jsonb or field_confidence <> '{}'::jsonb or confidence <> 0);
  delete from public.product_cache where expires_at < now() and not takedown;
$$;
comment on function public.purge_product_cache() is
  'Reaps expired cache rows and empties taken-down ones. A taken-down row is kept as the marker that stops the page being read again. Service role only.';
revoke execute on function public.purge_product_cache() from public, anon, authenticated;
grant execute on function public.purge_product_cache() to service_role;

do $reschedule$
declare
  v_schedule text;
begin
  -- Keep whatever schedule is live, in case it was tuned in the console.
  select schedule into v_schedule from cron.job where jobname = 'legibility-cache-purge';
  if v_schedule is null then
    raise exception 'legibility-cache-purge is not scheduled';
  end if;
  perform cron.unschedule('legibility-cache-purge');
  perform cron.schedule('legibility-cache-purge', v_schedule, 'select public.purge_product_cache()');
end
$reschedule$;

-- 2. The two index views ran with their owner's rights.
--
-- A view without security_invoker reads its tables as the view's owner, so anon could select from
-- both with the public key although the tables under them are closed to it. Only the server reads
-- them (src/lib/api/index.functions.ts), as the service role, so the public roles lose the grant.
alter view public.domain_latest set (security_invoker = true);
alter view public.cohort_readability set (security_invoker = true);
revoke all on public.domain_latest from public, anon, authenticated;
revoke all on public.cohort_readability from public, anon, authenticated;
grant select on public.domain_latest to service_role;
grant select on public.cohort_readability to service_role;
