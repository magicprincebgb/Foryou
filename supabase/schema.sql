-- ForYou: 24-hour ephemeral ASCII art creations table
create table if not exists public.ascii_creations (
  id text primary key,
  media_type text not null check (media_type in ('image', 'video')),
  phrase text not null default 'I LOVE YOU',
  language_preset text not null default 'english',
  config jsonb not null,
  frame_data jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

-- Index for fast expiration sweeps and lookups
create index if not exists idx_ascii_creations_expires_at
  on public.ascii_creations (expires_at);

-- Lock down direct public access; grant full access to the server-only service_role client
alter table public.ascii_creations enable row level security;

grant usage on schema public to service_role;
grant select, insert, update, delete on table public.ascii_creations to service_role;
