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

-- Global site statistics (persists even after 24-hour creations expire)
create table if not exists public.site_stats (
  id integer primary key default 1 check (id = 1),
  visit_count bigint not null default 100,
  links_generated bigint not null default 45,
  updated_at timestamptz not null default now()
);

insert into public.site_stats (id, visit_count, links_generated)
values (1, 100, 45)
on conflict (id) do nothing;

alter table public.site_stats enable row level security;
grant select, insert, update on table public.site_stats to service_role;

-- Atomic counter RPCs (prevents race conditions under concurrent traffic)
create or replace function public.increment_visit_count()
returns table (visit_count bigint, links_generated bigint)
language plpgsql
security definer
as $$
begin
  insert into public.site_stats (id, visit_count, links_generated)
  values (1, 100, 45)
  on conflict (id) do nothing;

  return query
  update public.site_stats s
  set
    visit_count = s.visit_count + 1,
    updated_at = now()
  where s.id = 1
  returning s.visit_count, s.links_generated;
end;
$$;

create or replace function public.increment_links_generated()
returns table (visit_count bigint, links_generated bigint)
language plpgsql
security definer
as $$
begin
  insert into public.site_stats (id, visit_count, links_generated)
  values (1, 100, 45)
  on conflict (id) do nothing;

  return query
  update public.site_stats s
  set
    links_generated = s.links_generated + 1,
    updated_at = now()
  where s.id = 1
  returning s.visit_count, s.links_generated;
end;
$$;

revoke all on function public.increment_visit_count() from public;
revoke all on function public.increment_links_generated() from public;
grant execute on function public.increment_visit_count() to service_role;
grant execute on function public.increment_links_generated() to service_role;
