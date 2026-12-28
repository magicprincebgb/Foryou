-- ForYou: 24-hour ephemeral ASCII art creations table
create table if not exists public.ascii_creations (
  id text primary key,
  media_type text not null check (media_type in ('image', 'video')),
  phrase text not null,
  language_preset text not null,
  config jsonb not null,
  compressed_frame_data text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

-- Index for fast expiration sweeps and lookups
create index if not exists idx_ascii_creations_expires_at
  on public.ascii_creations (expires_at);

-- Lock down direct public access; only the server-side service role client reads/writes
alter table public.ascii_creations enable row level security;
