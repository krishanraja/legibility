-- A downstream report is one account's observation of a delivered answer.
-- Leave historical unverified rows unchanged. Usage may be retained for less
-- time than outcomes, so the reference is a provenance stamp, not a cascade.
alter table public.outcome_reports add column usage_id bigint;
create unique index outcome_report_once on public.outcome_reports(user_id,request_id)
  where usage_id is not null;
create index usage_report_by_request on public.usage_events(user_id,request_id)
  where request_id is not null;
create index usage_report_by_product on public.usage_events using gin (meta jsonb_path_ops)
  where meta <> '{}'::jsonb;

-- The existing owner INSERT policy and the service path share this check.
-- The shared trust predicate is service-only. Bind the JWT subject before
-- consulting it, including for direct writes that will later meet RLS.
create function public.bind_read_outcome() returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
declare
  answer record;
  prior public.outcome_reports%rowtype;
begin
  if (current_setting('role',true) in ('anon','authenticated') and auth.uid() is distinct from new.user_id)
     or (auth.uid() is not null and auth.uid() <> new.user_id)
     or (new.request_id is null and new.legibility_id is null)
     or new.request_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'
     or new.legibility_id !~ '^(lg|pl)_[A-Za-z0-9_-]{1,96}$' then
    raise exception 'Unmatched read' using errcode = 'PT422';
  end if;
  if (new.observed_price is null) <> (new.observed_currency is null)
     or new.observed_price not between 0 and 900719925474.0991
     or new.observed_currency !~ '^[A-Z]{3}$'
     or length(new.note)>500
     or new.note ~* '(@|https?://|lgk_|[[:cntrl:]])' then
    raise exception 'Invalid observation' using errcode = 'PT400';
  end if;

  begin
    -- The comparison's representative stamp appears again among its
    -- individual reads. UNION collapses it only within the same receipt.
    -- An opaque product ID alone cannot choose between two observations.
    select u.id, fact.req, fact.lg into strict answer
    from public.usage_events u
    join public.api_keys k on k.id=u.api_key_id and k.user_id=u.user_id
    cross join lateral (
      select u.request_id as req,u.meta->>'legibility_id' as lg
      union
      select item->>'request_id', item->>'legibility_id'
        from jsonb_array_elements(case when u.endpoint='/api/v1/compare_products'
                                       and jsonb_typeof(u.meta->'reads')='array'
                                  then u.meta->'reads' else '[]'::jsonb end) item
    ) fact
    where u.user_id=new.user_id and u.status=200 and u.created_at<=now()
      and (u.delivery_id is null or u.billable)
      and public.is_trusted_read(u.endpoint,u.product_returned,u.confidence,u.calibration_version)
      and (u.request_id=new.request_id or (
        u.meta <> '{}'::jsonb and (
           u.meta @> jsonb_build_object('legibility_id',new.legibility_id)
           or u.meta @> jsonb_build_object('reads',jsonb_build_array(
                case when new.request_id is not null then jsonb_build_object('request_id',new.request_id)
                     else jsonb_build_object('legibility_id',new.legibility_id) end)))))
      and fact.req ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'
      and (new.request_id is null or fact.req=new.request_id)
      and (new.legibility_id is null or fact.lg=new.legibility_id)
    limit 2;
  exception when no_data_found or too_many_rows then
    raise exception 'Unmatched read' using errcode = 'PT422';
  end;

  new.request_id := answer.req;
  new.legibility_id := answer.lg;
  new.usage_id := answer.id;
  new.created_at := now();
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text||':'||new.request_id,382));
  select * into prior from public.outcome_reports
    where user_id=new.user_id and request_id=new.request_id and usage_id is not null;
  if found then
    if prior.usage_id=new.usage_id and prior.legibility_id is not distinct from new.legibility_id
       and prior.outcome=new.outcome and prior.note is not distinct from new.note
       and prior.observed_price is not distinct from new.observed_price
       and prior.observed_currency is not distinct from new.observed_currency then
      raise exception 'Outcome already recorded' using errcode = 'PT409';
    end if;
    raise exception 'Conflicting observation' using errcode = 'PT412';
  end if;
  return new;
end;
$$;
revoke execute on function public.bind_read_outcome() from public,anon,authenticated;
create trigger bind_read_outcome before insert on public.outcome_reports
  for each row execute function public.bind_read_outcome();

-- Collapse an identical HTTP retry to the same receipt. Only the original
-- key has to have owned the read. The current key must still be active.
create function public.record_read_outcome(
 _user_id uuid,_key_id uuid,_request_id text,_legibility_id text,_outcome text,
 _observed_price numeric,_observed_currency text,_note text
) returns text language plpgsql volatile security invoker set search_path=''
as $$
begin
  perform 1 from public.api_keys where user_id=_user_id and id=_key_id and revoked_at is null for share;
  if not found then return 'revoked'; end if;
  insert into public.outcome_reports(user_id,request_id,legibility_id,outcome,observed_price,observed_currency,note)
    values (_user_id,_request_id,_legibility_id,_outcome,_observed_price,_observed_currency,_note);
  return 'received';
exception
  when sqlstate 'PT422' then return 'unmatched';
  when sqlstate 'PT409' then return 'received';
  when sqlstate 'PT412' then return 'conflict';
  when sqlstate 'PT400' then return 'invalid';
end;
$$;
revoke execute on function public.record_read_outcome(uuid,uuid,text,text,text,numeric,text,text) from public,anon,authenticated;
grant execute on function public.record_read_outcome(uuid,uuid,text,text,text,numeric,text,text) to service_role;
