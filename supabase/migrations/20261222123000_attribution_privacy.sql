-- Exclude private identifiers from new attribution events without deleting
-- past data. The export boundary separately rechecks historical values.
create or replace function public.attribution_has_ip(_value text)
returns boolean language sql immutable set search_path = ''
as $$
 select coalesce(_value ~* '(^|[^0-9])[0-9]{1,3}(\.[0-9]{1,3}){3}($|[^0-9])|::|([a-f0-9]{1,4}:){7}[a-f0-9]{1,4}',false);
$$;

create function public.private_attribution(_value text)
returns boolean language sql immutable set search_path=''
as $$
 select public.attribution_has_ip(_value)
   or coalesce(_value ~* '(lgk|plk|sk_live|sk_test|rk_live|rk_test)_|eyJ[[:alnum:]_-]{8,}\.[[:alnum:]_-]+\.|https?://|@',false);
$$;
revoke execute on function public.private_attribution(text) from public,anon,authenticated;
grant execute on function public.private_attribution(text) to service_role;

create or replace function public.attribution_invitation(_value text)
returns text language sql immutable set search_path=''
as $$
 select case when length(_value)<=120 and _value ~ '^legibility:[A-Za-z0-9:._-]+$'
    and not public.private_attribution(_value) then _value end;
$$;
create or replace function public.attribution_utm(_value text)
returns text language sql immutable set search_path=''
as $$
 select case when lower(btrim(_value)) ~ '^[a-z0-9][a-z0-9._:-]{0,99}$'
    and not public.private_attribution(_value) then lower(btrim(_value)) end;
$$;
create or replace function public.attribution_host(_value text)
returns text language sql immutable set search_path=''
as $$
 select case when lower(_value) ~ '^[a-z0-9.-]{1,253}$'
    and not public.private_attribution(_value) then lower(_value) end;
$$;

alter table public.attribution_touches add constraint attribution_client_no_private_fields
  check (not public.private_attribution(client)) not valid;

create or replace function public.record_key_client(_key_id uuid,_client text)
returns boolean language plpgsql security definer set search_path=''
as $$
begin
 if _client is null or _client !~ '^[A-Za-z0-9][A-Za-z0-9 ._:/-]{0,99}$'
    or public.private_attribution(_client) then return false; end if;
 update public.attribution_touches
    set client=_client
  where key_id=_key_id and kind='key_creation' and client is null
    and not public.private_attribution(invitation_id)
    and not public.private_attribution(utm_source)
    and not public.private_attribution(utm_medium)
    and not public.private_attribution(utm_campaign);
 return found;
end;
$$;
