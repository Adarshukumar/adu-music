-- adu · Supabase setup
-- Run this whole file once in Supabase Dashboard → SQL Editor.
-- Safe to re-run: catalog rows and editorial playlists are inserted only once.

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

-- Curated starter catalog. It gives the app usable saved tracks immediately;
-- live search can add more later. Source IDs were checked with YouTube.
INSERT INTO public.lf_tracks (title, artist, image, audio, duration, source_url, language)
VALUES
  ('Kesariya', 'Arijit Singh', 'https://i.ytimg.com/vi/BddP6PYo2gs/hqdefault.jpg', '', 268, 'https://www.youtube.com/watch?v=BddP6PYo2gs', 'Hindi'),
  ('Tum Hi Ho', 'Arijit Singh', 'https://i.ytimg.com/vi/Umqb9KENgmk/hqdefault.jpg', '', 262, 'https://www.youtube.com/watch?v=Umqb9KENgmk', 'Hindi'),
  ('Channa Mereya', 'Arijit Singh', 'https://i.ytimg.com/vi/284Ov7ysmfA/hqdefault.jpg', '', 289, 'https://www.youtube.com/watch?v=284Ov7ysmfA', 'Hindi'),
  ('Apna Bana Le', 'Arijit Singh', 'https://i.ytimg.com/vi/ElZfdU54Cp8/hqdefault.jpg', '', 261, 'https://www.youtube.com/watch?v=ElZfdU54Cp8', 'Hindi'),
  ('Raataan Lambiyan', 'Jubin Nautiyal', 'https://i.ytimg.com/vi/gvyUuxdRdR4/hqdefault.jpg', '', 230, 'https://www.youtube.com/watch?v=gvyUuxdRdR4', 'Hindi'),
  ('Kun Faya Kun', 'A. R. Rahman', 'https://i.ytimg.com/vi/T94PHkuydcw/hqdefault.jpg', '', 471, 'https://www.youtube.com/watch?v=T94PHkuydcw', 'Hindi'),
  ('Tera Hone Laga Hoon', 'Atif Aslam', 'https://i.ytimg.com/vi/rTuxUAuJRyY/hqdefault.jpg', '', 299, 'https://www.youtube.com/watch?v=rTuxUAuJRyY', 'Hindi'),
  ('Tujh Mein Rab Dikhta Hai', 'Roop Kumar Rathod', 'https://i.ytimg.com/vi/qoq8B8ThgEM/hqdefault.jpg', '', 282, 'https://www.youtube.com/watch?v=qoq8B8ThgEM', 'Hindi'),
  ('Dil Jhoom', 'Arijit Singh', 'https://i.ytimg.com/vi/BsqrmY91nUQ/hqdefault.jpg', '', 321, 'https://www.youtube.com/watch?v=BsqrmY91nUQ', 'Hindi'),
  ('Aavan Jaavan', 'Arijit Singh', 'https://i.ytimg.com/vi/enjkcCdAlXc/hqdefault.jpg', '', 240, 'https://www.youtube.com/watch?v=enjkcCdAlXc', 'Hindi'),
  ('Butta Bomma', 'Armaan Malik', 'https://i.ytimg.com/vi/zXWJLEE7LeI/hqdefault.jpg', '', 194, 'https://www.youtube.com/watch?v=zXWJLEE7LeI', 'Telugu'),
  ('Kurchi Madathapetti', 'Sri Krishna', 'https://i.ytimg.com/vi/gh3FyLT7WVg/hqdefault.jpg', '', 283, 'https://www.youtube.com/watch?v=gh3FyLT7WVg', 'Telugu'),
  ('Neno Butterfly', 'G. V. Prakash Kumar', 'https://i.ytimg.com/vi/9dV6Hl2u3vM/hqdefault.jpg', '', 246, 'https://www.youtube.com/watch?v=9dV6Hl2u3vM', 'Telugu'),
  ('Ranu Bombai Ki Ranu', 'Ramu Rathod', 'https://i.ytimg.com/vi/2voCBpYfFI4/hqdefault.jpg', '', 272, 'https://www.youtube.com/watch?v=2voCBpYfFI4', 'Telugu'),
  ('Anuvanuvuu', 'Arijit Singh', 'https://i.ytimg.com/vi/E7ww8Xowydc/hqdefault.jpg', '', 212, 'https://www.youtube.com/watch?v=E7ww8Xowydc', 'Telugu'),
  ('Nijame Ne Chebutunna', 'Sid Sriram', 'https://i.ytimg.com/vi/8FOG4vhc8q8/hqdefault.jpg', '', 214, 'https://www.youtube.com/watch?v=8FOG4vhc8q8', 'Telugu'),
  ('Samajavaragamana', 'Sid Sriram', 'https://i.ytimg.com/vi/Gt8bAt3F0OQ/hqdefault.jpg', '', 232, 'https://www.youtube.com/watch?v=Gt8bAt3F0OQ', 'Telugu'),
  ('Naatu Naatu', 'Rahul Sipligunj', 'https://i.ytimg.com/vi/OsU0CGZoV8E/hqdefault.jpg', '', 214, 'https://www.youtube.com/watch?v=OsU0CGZoV8E', 'Telugu'),
  ('Ala Bolelo', 'Anirudh Ravichander', 'https://i.ytimg.com/vi/BDLqVhpPYTw/hqdefault.jpg', '', 241, 'https://www.youtube.com/watch?v=BDLqVhpPYTw', 'Tamil'),
  ('Pavazha Malli', 'Sai Abhyankkar', 'https://i.ytimg.com/vi/b68HETiNO98/hqdefault.jpg', '', 309, 'https://www.youtube.com/watch?v=b68HETiNO98', 'Tamil'),
  ('Mayile', 'A. R. Rahman', 'https://i.ytimg.com/vi/6BbMethJZKo/hqdefault.jpg', '', 273, 'https://www.youtube.com/watch?v=6BbMethJZKo', 'Tamil'),
  ('Vibe Venuma', 'Hiphop Tamizha', 'https://i.ytimg.com/vi/jA0gY6P-qmw/hqdefault.jpg', '', 168, 'https://www.youtube.com/watch?v=jA0gY6P-qmw', 'Tamil'),
  ('Raga of Revenge', 'Anirudh Ravichander', 'https://i.ytimg.com/vi/5_ndZJp-HJg/hqdefault.jpg', '', 132, 'https://www.youtube.com/watch?v=5_ndZJp-HJg', 'Tamil'),
  ('Rowdy Baby', 'Dhee', 'https://i.ytimg.com/vi/x6-8Ml6BhKU/hqdefault.jpg', '', 253, 'https://www.youtube.com/watch?v=x6-8Ml6BhKU', 'Tamil'),
  ('Why This Kolaveri Di', 'Dhanush', 'https://i.ytimg.com/vi/YR12dY1Lk2g/hqdefault.jpg', '', 260, 'https://www.youtube.com/watch?v=YR12dY1Lk2g', 'Tamil'),
  ('Arabic Kuthu', 'Anirudh Ravichander', 'https://i.ytimg.com/vi/KUN5Uf9mObQ/hqdefault.jpg', '', 220, 'https://www.youtube.com/watch?v=KUN5Uf9mObQ', 'Tamil'),
  ('Perfect', 'Ed Sheeran', 'https://i.ytimg.com/vi/2Vv-BfVoq4g/hqdefault.jpg', '', 263, 'https://www.youtube.com/watch?v=2Vv-BfVoq4g', 'English'),
  ('Blinding Lights', 'The Weeknd', 'https://i.ytimg.com/vi/4NRXx6U8ABQ/hqdefault.jpg', '', 200, 'https://www.youtube.com/watch?v=4NRXx6U8ABQ', 'English'),
  ('Levitating', 'Dua Lipa', 'https://i.ytimg.com/vi/TUVcZfQe-Kw/hqdefault.jpg', '', 203, 'https://www.youtube.com/watch?v=TUVcZfQe-Kw', 'English'),
  ('As It Was', 'Harry Styles', 'https://i.ytimg.com/vi/H5v3kku4y6Q/hqdefault.jpg', '', 167, 'https://www.youtube.com/watch?v=H5v3kku4y6Q', 'English'),
  ('Shape of You', 'Ed Sheeran', 'https://i.ytimg.com/vi/JGwWNGJdvx8/hqdefault.jpg', '', 233, 'https://www.youtube.com/watch?v=JGwWNGJdvx8', 'English'),
  ('Flowers', 'Miley Cyrus', 'https://i.ytimg.com/vi/G7KNmW9a75Y/hqdefault.jpg', '', 200, 'https://www.youtube.com/watch?v=G7KNmW9a75Y', 'English'),
  ('Manchild', 'Sabrina Carpenter', 'https://i.ytimg.com/vi/aSugSGCC12I/hqdefault.jpg', '', 237, 'https://www.youtube.com/watch?v=aSugSGCC12I', 'English')
ON CONFLICT (source_url) DO NOTHING;

INSERT INTO public.lf_playlists (name, description, image, owner, track_ids)
SELECT 'Late Night Hindi', 'Mellow Hindi songs for quiet hours.', '', 'editorial', COALESCE((
  SELECT jsonb_agg(track.id ORDER BY seed.position)
  FROM (VALUES
    ('https://www.youtube.com/watch?v=BddP6PYo2gs', 1),
    ('https://www.youtube.com/watch?v=Umqb9KENgmk', 2),
    ('https://www.youtube.com/watch?v=284Ov7ysmfA', 3),
    ('https://www.youtube.com/watch?v=ElZfdU54Cp8', 4),
    ('https://www.youtube.com/watch?v=gvyUuxdRdR4', 5),
    ('https://www.youtube.com/watch?v=rTuxUAuJRyY', 6),
    ('https://www.youtube.com/watch?v=qoq8B8ThgEM', 7),
    ('https://www.youtube.com/watch?v=BsqrmY91nUQ', 8),
    ('https://www.youtube.com/watch?v=enjkcCdAlXc', 9)
  ) AS seed(source_url, position)
  JOIN public.lf_tracks AS track USING (source_url)
), '[]'::jsonb)
WHERE NOT EXISTS (
  SELECT 1 FROM public.lf_playlists existing
  WHERE existing.owner = 'editorial' AND existing.name = 'Late Night Hindi'
);

INSERT INTO public.lf_playlists (name, description, image, owner, track_ids)
SELECT 'South Indian Hits', 'Telugu and Tamil favourites.', '', 'editorial', COALESCE((
  SELECT jsonb_agg(track.id ORDER BY seed.position)
  FROM (VALUES
    ('https://www.youtube.com/watch?v=zXWJLEE7LeI', 1),
    ('https://www.youtube.com/watch?v=gh3FyLT7WVg', 2),
    ('https://www.youtube.com/watch?v=9dV6Hl2u3vM', 3),
    ('https://www.youtube.com/watch?v=2voCBpYfFI4', 4),
    ('https://www.youtube.com/watch?v=E7ww8Xowydc', 5),
    ('https://www.youtube.com/watch?v=8FOG4vhc8q8', 6),
    ('https://www.youtube.com/watch?v=Gt8bAt3F0OQ', 7),
    ('https://www.youtube.com/watch?v=OsU0CGZoV8E', 8),
    ('https://www.youtube.com/watch?v=BDLqVhpPYTw', 9),
    ('https://www.youtube.com/watch?v=b68HETiNO98', 10),
    ('https://www.youtube.com/watch?v=6BbMethJZKo', 11),
    ('https://www.youtube.com/watch?v=jA0gY6P-qmw', 12),
    ('https://www.youtube.com/watch?v=5_ndZJp-HJg', 13),
    ('https://www.youtube.com/watch?v=x6-8Ml6BhKU', 14),
    ('https://www.youtube.com/watch?v=YR12dY1Lk2g', 15),
    ('https://www.youtube.com/watch?v=KUN5Uf9mObQ', 16)
  ) AS seed(source_url, position)
  JOIN public.lf_tracks AS track USING (source_url)
), '[]'::jsonb)
WHERE NOT EXISTS (
  SELECT 1 FROM public.lf_playlists existing
  WHERE existing.owner = 'editorial' AND existing.name = 'South Indian Hits'
);

INSERT INTO public.lf_playlists (name, description, image, owner, track_ids)
SELECT 'English Essentials', 'Pop anthems worth repeating.', '', 'editorial', COALESCE((
  SELECT jsonb_agg(track.id ORDER BY seed.position)
  FROM (VALUES
    ('https://www.youtube.com/watch?v=2Vv-BfVoq4g', 1),
    ('https://www.youtube.com/watch?v=4NRXx6U8ABQ', 2),
    ('https://www.youtube.com/watch?v=TUVcZfQe-Kw', 3),
    ('https://www.youtube.com/watch?v=H5v3kku4y6Q', 4),
    ('https://www.youtube.com/watch?v=JGwWNGJdvx8', 5),
    ('https://www.youtube.com/watch?v=G7KNmW9a75Y', 6),
    ('https://www.youtube.com/watch?v=aSugSGCC12I', 7)
  ) AS seed(source_url, position)
  JOIN public.lf_tracks AS track USING (source_url)
), '[]'::jsonb)
WHERE NOT EXISTS (
  SELECT 1 FROM public.lf_playlists existing
  WHERE existing.owner = 'editorial' AND existing.name = 'English Essentials'
);

INSERT INTO public.lf_playlists (name, description, image, owner, track_ids)
SELECT 'Arijit Singh Radio', 'The voice of modern Bollywood.', '', 'editorial', COALESCE((
  SELECT jsonb_agg(track.id ORDER BY seed.position)
  FROM (VALUES
    ('https://www.youtube.com/watch?v=BddP6PYo2gs', 1),
    ('https://www.youtube.com/watch?v=Umqb9KENgmk', 2),
    ('https://www.youtube.com/watch?v=284Ov7ysmfA', 3),
    ('https://www.youtube.com/watch?v=ElZfdU54Cp8', 4),
    ('https://www.youtube.com/watch?v=BsqrmY91nUQ', 5),
    ('https://www.youtube.com/watch?v=enjkcCdAlXc', 6),
    ('https://www.youtube.com/watch?v=E7ww8Xowydc', 7)
  ) AS seed(source_url, position)
  JOIN public.lf_tracks AS track USING (source_url)
), '[]'::jsonb)
WHERE NOT EXISTS (
  SELECT 1 FROM public.lf_playlists existing
  WHERE existing.owner = 'editorial' AND existing.name = 'Arijit Singh Radio'
);

INSERT INTO public.lf_playlists (name, description, image, owner, track_ids)
SELECT 'Anirudh & Tamil Mass', 'High-energy Tamil chartbusters.', '', 'editorial', COALESCE((
  SELECT jsonb_agg(track.id ORDER BY seed.position)
  FROM (VALUES
    ('https://www.youtube.com/watch?v=BDLqVhpPYTw', 1),
    ('https://www.youtube.com/watch?v=5_ndZJp-HJg', 2),
    ('https://www.youtube.com/watch?v=KUN5Uf9mObQ', 3),
    ('https://www.youtube.com/watch?v=b68HETiNO98', 4),
    ('https://www.youtube.com/watch?v=6BbMethJZKo', 5),
    ('https://www.youtube.com/watch?v=jA0gY6P-qmw', 6)
  ) AS seed(source_url, position)
  JOIN public.lf_tracks AS track USING (source_url)
), '[]'::jsonb)
WHERE NOT EXISTS (
  SELECT 1 FROM public.lf_playlists existing
  WHERE existing.owner = 'editorial' AND existing.name = 'Anirudh & Tamil Mass'
);

-- Explicit server-only permissions. RLS remains enabled with no public policies;
-- SUPABASE_SERVICE_ROLE_KEY bypasses RLS from the Vercel API functions.
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO service_role;
