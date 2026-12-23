-- Each API invocation gets its own delivery ID. Only an explicit retry
-- header joins calls. A cache key or a worker request ID is not a retry key.
alter table public.usage_events
  add column delivery_id uuid,
  add column retry_hash text check (retry_hash ~ '^[0-9a-f]{64}$'),
  add column input_hash text check (input_hash ~ '^[0-9a-f]{64}$');

create unique index usage_delivery_once on public.usage_events (delivery_id)
  where delivery_id is not null;
create unique index usage_client_retry_once on public.usage_events (user_id, retry_hash)
  where retry_hash is not null;

-- A lease is a place in the queue. It is never a charge or a trusted read.
-- Ninety seconds covers the bounded worker deadline and receipt retries.
create table public.read_reservations (
  delivery_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  api_key_id uuid not null references public.api_keys(id) on delete cascade,
  retry_hash text check (retry_hash ~ '^[0-9a-f]{64}$'),
  input_hash text check (input_hash ~ '^[0-9a-f]{64}$'),
  potential_cents integer not null check (potential_cents between 100 and 500),
  expires_at timestamptz not null,
  unique(user_id,retry_hash),
  check ((retry_hash is null) = (input_hash is null))
);
create index read_reservations_expire on public.read_reservations (expires_at);
alter table public.read_reservations enable row level security;
revoke all on public.read_reservations from public, anon, authenticated;
grant select, insert, delete, update (expires_at) on public.read_reservations to service_role;

create function public.reserve_product_read(
  _user_id uuid, _key_id uuid, _delivery_id uuid,
  _retry_hash text, _input_hash text, _fanout integer
) returns jsonb language plpgsql volatile security invoker
set search_path = '' set timezone = 'UTC'
as $$
declare
  committed public.usage_events%rowtype;
  pending public.read_reservations%rowtype;
  n integer;
  potential integer;
  fuse numeric;
  r record;
  ent record;
begin
  if (_delivery_id is null and _retry_hash is null) or _user_id is null or _key_id is null or
     _fanout is null or _fanout not between 1 and 5 then
    raise exception 'Invalid reservation';
  end if;
  -- Serialise admission and confirmation per account, including across key
  -- replacements. No database lock is held while waiting on another service.
  perform pg_advisory_xact_lock(hashtextextended(_user_id::text, 381));
  if not exists (select 1 from public.api_keys where id = _key_id and
                 user_id = _user_id and revoked_at is null) then
    return jsonb_build_object('state','revoked');
  end if;
  delete from public.read_reservations where user_id = _user_id and expires_at <= clock_timestamp();
  -- Clear a bounded number of abandoned leases even for accounts that never return.
  delete from public.read_reservations where delivery_id in (
    select rr.delivery_id from public.read_reservations rr where rr.expires_at <= now()
    order by rr.expires_at limit 32 for update skip locked
  );
  if _retry_hash is not null then
    select * into committed from public.usage_events
     where user_id = _user_id and retry_hash = _retry_hash;
    if found then
      if committed.input_hash is distinct from _input_hash then
        return jsonb_build_object('state','conflict');
      end if;
      return jsonb_build_object('state','recorded','request_id',committed.request_id,
                                'billable',committed.billable,'status',committed.status);
    end if;
    select * into pending from public.read_reservations
     where user_id = _user_id and retry_hash = _retry_hash;
    if found then
      return jsonb_build_object('state',case when pending.input_hash is distinct from _input_hash
                                               then 'conflict' else 'pending' end);
    end if;
  end if;

  -- A retry can arrive after the prior call exhausted its allowance. NULL
  -- is a receipt inquiry. Never reserve if the preflight refused new work.
  if _delivery_id is null then return jsonb_build_object('state','busy'); end if;

  -- Recheck all gates under the same lock. Count each active reservation as
  -- one possible billable call even when a comparison reads five URLs.
  select count(*),coalesce(sum(potential_cents),0) into n,potential
    from public.read_reservations where user_id = _user_id;
  select * into strict r from public.rate_check(_user_id);
  if r.allowed is not true or r.used + n >= r.lim then
    return jsonb_build_object('state','busy');
  end if;
  select * into strict ent from public.entitlement_check(_user_id);
  if ent.allowed is not true or ent.plan_id is null then
    return jsonb_build_object('state','busy');
  end if;
  if ent.plan_id in ('free','trial') then
    if ent.plan_id = 'trial' then
      select cost_fuse_cents into strict fuse from public.trial_grants
        where account_id = _user_id and starts_at <= now() and ends_at > now() and ended_at is null;
    else
      fuse := 3000;
    end if;
    -- Limit parallel spend close to the existing safety fuse. One read may
    -- cross it, as before. The exact cost is unknown until extraction.
    if ent.used_billable + n >= ent.included_calls or ent.cost_spent_cents + potential >= fuse then
      return jsonb_build_object('state','busy');
    end if;
  end if;
  insert into public.read_reservations
    (delivery_id,user_id,api_key_id,retry_hash,input_hash,potential_cents,expires_at)
    values (_delivery_id,_user_id,_key_id,_retry_hash,_input_hash,_fanout*100,
            clock_timestamp()+interval '90 seconds');
  return jsonb_build_object('state','reserved','delivery_id',_delivery_id);
end;
$$;
revoke execute on function public.reserve_product_read(uuid,uuid,uuid,text,text,integer)
  from public, anon, authenticated;
grant execute on function public.reserve_product_read(uuid,uuid,uuid,text,text,integer) to service_role;

create function public.confirm_product_read() returns trigger
language plpgsql volatile security invoker set search_path = '' set timezone = 'UTC'
as $$
declare
  reservation public.read_reservations%rowtype;
  ent record;
begin
  if new.delivery_id is null then
    -- Historical ingestion has no invocation receipt. It must not be able to
    -- reserve a retry hash belonging to a new read.
    if new.retry_hash is not null or new.input_hash is not null then
      raise exception 'Missing delivery ID';
    end if;
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 381));
  delete from public.read_reservations where delivery_id = new.delivery_id
    and user_id = new.user_id and api_key_id = new.api_key_id and expires_at > clock_timestamp()
    returning * into reservation;
  if not found then raise exception 'No open reservation' using errcode = 'P0101'; end if;
  -- A key can be revoked while a worker is in flight.
  perform 1 from public.api_keys where id = new.api_key_id and user_id = new.user_id
    and revoked_at is null for share;
  if not found then raise exception 'Key revoked' using errcode = 'P0102'; end if;
  new.retry_hash := reservation.retry_hash;
  new.input_hash := reservation.input_hash;
  if new.billable is distinct from (new.status = 200 and public.is_trusted_read(
        new.endpoint, new.product_returned, new.confidence, new.calibration_version))
     or (new.status <> 200 and new.product_returned is not null)
     or new.cost_usd < 0 or new.cost_usd * 100 > reservation.potential_cents then
    raise exception 'Inconsistent read receipt' using errcode = 'P0103';
  end if;
  if new.billable then
    select * into strict ent from public.entitlement_check(new.user_id);
    if ent.allowed is not true or ent.plan_id is null then
      raise exception 'Allowance changed' using errcode = 'P0104';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.confirm_product_read() from public, anon, authenticated;
grant execute on function public.confirm_product_read() to service_role;
create trigger confirm_product_read before insert on public.usage_events
  for each row execute function public.confirm_product_read();
