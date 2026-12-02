begin;

-- Keep the credential and the application data separate from other apps.
create schema fisionova_private;
revoke all on schema fisionova_private from public, anon, authenticated;

create table fisionova_private.demo_access (
  digest text primary key check (digest ~ '^[0-9a-f]{64}$')
);

create function public.fisionova_demo_session(
  operation text,
  session_id text,
  access_key text,
  body jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  response jsonb;
begin
  if access_key is null or access_key !~ '^[0-9a-f]{64}$' or
     not exists (
       select 1 from fisionova_private.demo_access
       where digest = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(access_key, 'UTF8')), 'hex')
     ) then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  if session_id is null or session_id !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid session' using errcode = '22023';
  end if;

  if operation = 'load' then
    select pg_catalog.to_jsonb(s) - 'id' into response
      from public.fisionova_demo_sessions as s
      where s.id = session_id and s.expires_at > pg_catalog.now();
    return response;
  end if;

  if body is null or pg_catalog.octet_length(body::text) > 524288
    or pg_catalog.jsonb_typeof(body->'appointments') is distinct from 'array'
    or pg_catalog.jsonb_typeof(body->'email_events') is distinct from 'array' then
    raise exception 'Invalid session data' using errcode = '22023';
  end if;

  if operation = 'create' then
    insert into public.fisionova_demo_sessions (id, appointments, email_events, expires_at)
    values (session_id, body->'appointments', body->'email_events', pg_catalog.now() + interval '24 hours');
    return 'true'::jsonb;
  elsif operation = 'save' then
    update public.fisionova_demo_sessions
    set appointments = body->'appointments',
        email_events = body->'email_events',
        revision = revision + 1
    where id = session_id
      and revision = (body->>'revision')::integer
      and expires_at > pg_catalog.now();
    return pg_catalog.to_jsonb(found);
  end if;

  raise exception 'Invalid operation' using errcode = '22023';
end;
$$;

revoke all on function public.fisionova_demo_session(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.fisionova_demo_session(text, text, text, jsonb) to anon;

commit;
