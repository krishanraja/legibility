-- The scheduled reader needs one snapshot for both Monday counts, distinct
-- builders and the cache share. Account and key ids never leave this query.
create or replace function public.production_readings(_as_of timestamptz)
returns table (
  as_of timestamptz,
  week_of date,
  previous_week_of date,
  current_keys bigint,
  previous_keys bigint,
  weekly_builders bigint,
  trusted_reads_30d bigint,
  cached_under_0_0005_30d bigint,
  internal_roster_sha256 text
)
language sql stable security invoker set search_path = ''
as $$
  with trusted as (
    select ue.user_id, ue.api_key_id, ue.cached, ue.cost_usd,
           -- A surviving cache hit can sit beside a lost estimate. Legacy
           -- comparisons have no per-call proof of completeness. An older
           -- successful single read has just its own estimate.
           coalesce(ue.meta->'worker_cost_complete' = 'true'::jsonb,
                    ue.endpoint <> '/api/v1/compare_products') as cost_complete,
           ue.created_at at time zone 'UTC' as read_at
    from public.usage_events ue
    join public.api_keys k on k.id = ue.api_key_id and k.user_id = ue.user_id
    -- Exactly 30 x 24 hours, including across daylight saving changes.
    where ue.created_at between _as_of - interval '720 hours' and _as_of
      and ue.status = 200
      and public.is_trusted_read(ue.endpoint, ue.product_returned, ue.confidence, ue.calibration_version)
      and not exists (select 1 from public.internal_accounts ia where ia.account_id = ue.user_id)
      and not exists (select 1 from public.internal_keys ik where ik.key_id = ue.api_key_id)
  ), bounds as (
    select date_trunc('week', _as_of at time zone 'UTC')::date as monday
    where isfinite(_as_of) and _as_of <= now()
  )
  select _as_of, b.monday, b.monday - 7, counts.*,
         -- Bind the exact account list to the same snapshot. Class changes
         -- on an internal account do not affect any of the counts.
         (select encode(sha256(convert_to(
           coalesce(string_agg(ia.account_id::text, E'\n' order by ia.account_id), ''),
           'UTF8'
         )), 'hex') from public.internal_accounts ia)
  from bounds b
  cross join lateral (
    select count(distinct t.api_key_id) filter (where t.read_at >= b.monday),
           count(distinct t.api_key_id) filter (where t.read_at >= b.monday - 7 and t.read_at < b.monday),
           count(distinct t.user_id) filter (where t.read_at >= b.monday),
           count(*),
           count(*) filter (where t.cached and t.cost_complete and t.cost_usd >= 0 and t.cost_usd < 0.0005)
    from trusted t
  ) counts;
$$;

revoke execute on function public.production_readings(timestamptz) from public, anon, authenticated;
grant execute on function public.production_readings(timestamptz) to service_role;
