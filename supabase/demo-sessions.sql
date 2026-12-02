-- Apply only to the project selected for demo storage.
create table if not exists public.fisionova_demo_sessions (
  id text primary key,
  appointments jsonb not null default '[]'::jsonb,
  email_events jsonb not null default '[]'::jsonb,
  revision integer not null default 0,
  expires_at timestamptz not null
);

alter table public.fisionova_demo_sessions
  add column if not exists email_events jsonb not null default '[]'::jsonb;

create index if not exists fisionova_demo_sessions_expiry_idx
  on public.fisionova_demo_sessions (expires_at);

alter table public.fisionova_demo_sessions enable row level security;
revoke all on public.fisionova_demo_sessions from anon, authenticated;
grant select, insert, update, delete on public.fisionova_demo_sessions to service_role;
