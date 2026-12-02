-- adu · Supabase schema
-- Run once in the Supabase SQL editor (or `psql`) for a fresh project.
-- The app has no accounts: every row is keyed by a random per-browser
-- listener id supplied in the X-Listener-Id header.

create table if not exists public.lf_tracks (
  id          bigint generated always as identity primary key,
  title       text not null,
  artist      text not null,
  image       text default '',
  audio       text default '',
  duration    integer not null default 0,
  source_url  text not null unique,
  language    text not null default 'English',
  created_at  timestamptz not null default now()
);
create index if not exists lf_tracks_language_idx on public.lf_tracks (language);

create table if not exists public.lf_listeners (
  owner       text primary key,                 -- X-Listener-Id (uuid)
  likes       jsonb not null default '[]'::jsonb,
  recent      jsonb not null default '[]'::jsonb,
  settings    jsonb not null default '{"quality":"Auto","crossfade":false}'::jsonb,
  updated_at  timestamptz not null default now()
);

create table if not exists public.lf_playlists (
  id          bigint generated always as identity primary key,
  name        text not null,
  description text default '',
  image       text default '',
  owner       text not null,                    -- listener id, or 'editorial'
  track_ids   jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists lf_playlists_owner_idx on public.lf_playlists (owner);

create table if not exists public.lf_media (
  track_id          bigint primary key references public.lf_tracks (id) on delete cascade,
  video             jsonb,
  video_fetched_at  timestamptz,
  lyrics            jsonb,
  lyrics_fetched_at timestamptz
);

create table if not exists public.lf_feed_cache (
  language    text primary key,
  payload     jsonb not null,
  fetched_at  timestamptz not null default now()
);

-- The serverless API uses SUPABASE_SERVICE_ROLE_KEY, which bypasses RLS.
-- Keep RLS enabled (default deny for anon) so the public anon key cannot read
-- other listeners' libraries even if it is ever exposed to the browser.
alter table public.lf_tracks     enable row level security;
alter table public.lf_listeners  enable row level security;
alter table public.lf_playlists  enable row level security;
alter table public.lf_media      enable row level security;
alter table public.lf_feed_cache enable row level security;