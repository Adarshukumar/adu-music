# adu — Complete Application Blueprint

> A deep, end-to-end technical blueprint of **adu**, a no-login music player for the browser.
> Generated from a full source audit on 2026-12-02. Every section maps to real files in this repo.

---

## 0. One-page summary

| Question | Answer |
| :--- | :--- |
| What is it? | A dark, calm music player that streams **full-length songs**, music videos and synced lyrics with **no account** |
| Who is it for? | A listener who wants a personal space without sign-up friction |
| Frontend | React 19 + TypeScript 5.9 + Vite 7 + Tailwind 4 + Framer Motion + GSAP |
| Backend | Vercel-style serverless functions in `/api` (plain Node ESM, framework-free) |
| Database | Supabase Postgres, 5 tables prefixed `lf_` |
| Music source | YouTube Music / InnerTube via `youtubei.js`, with a raw YouTube HTML fallback |
| Identity model | Random UUID per browser in `localStorage['lf-visitor']`, sent as `X-Listener-Id` |
| Playback | Verified direct media bytes (`/api/stream`, range requests) with a YouTube IFrame fallback |
| Lyrics | LRCLIB primary, SimpMusic fallback, cached in `lf_media` |
| Deployment | Vercel (native), any Node server (`server.mjs`), or Docker |

**The core product bet:** replace "accounts" with a durable browser-scoped identity, and replace "a licensed catalog" with on-demand discovery + caching from YouTube Music, so the whole product can run with one database and zero user management.

---

## 1. Repository map

```text
adu-music/
├── index.html              # HTML shell. NOTE: contains Arena recording/picker scripts
├── vite.config.ts          # Build, env exposure, local /api adapter, preview hosts
├── server.mjs              # Self-hosted production server (static dist + /api)
├── dev/vercel-api-plugin.ts# Vite plugin: mounts /api/*.js during `npm run dev`
├── api/                    # Serverless backend (see §5)
│   ├── _lib/               # Shared server helpers
│   ├── catalog.js feed.js video.js stream.js lyrics.js
│   ├── library.js playlists.js diagnostics.js
│   └── db-client.js db-wake.js
├── src/
│   ├── main.tsx            # React root, MotionConfig, mounts App + ExperienceMotion
│   ├── App.tsx             # ALL application state and playback orchestration
│   ├── lib/                # Types, LRC parser, artwork/canvas processing, flock engine
│   ├── components/         # UI (Studio is the shell, TrackExperience is Now Playing)
│   └── *.css               # base, studio, player, layout-refresh, preferences, brand
├── public/                 # logo, fonts (Allura), licenses, group.png
├── supabase/schema.sql     # Full DB schema (added in this deployment)
└── uploads/                # Stray uploaded asset; not used by the app
```

**Size reality check.** The entire first-party source is ~2,750 lines: `App.tsx` (205), `Studio.tsx` (113, very long lines), `TrackExperience.tsx` (101), `artwork.ts` (285), plus ~600 lines of API code and CSS. This is a small, dense codebase, not a large one.

---

## 2. Architecture

```text
┌───────────────────────────── Browser ─────────────────────────────┐
│  React SPA (Vite build)                                           │
│  App.tsx ── state + playback state machine                        │
│    ├── Studio.tsx        (shell: rail, home, search, library)     │
│    ├── FullTrackPlayer   (audio engine + video stage)             │
│    │     ├── NativeMedia  (<video> → /api/stream, verified bytes) │
│    │     └── YouTubeVideo (IFrame API fallback)                   │
│    └── TrackExperience   (Now Playing: lyrics / music video)      │
│  localStorage: lf-visitor, lf-language, lf-ambient,               │
│                lf-lyric-timing:<track>:<video>, adu-opening-v5    │
└───────────────────────────────┬───────────────────────────────────┘
                                 │ fetch('/api/*', X-Listener-Id)
┌───────────────────────────────▼───────────────────────────────────┐
│ Serverless API (Vercel functions / server.mjs / Vite plugin)      │
│  catalog · feed · video · stream · lyrics · library · playlists   │
│  _lib/innertube.js  → youtubei.js (music search, browse, player)  │
│  _lib/media.js      → normalization, similarity, LRCLIB fetch     │
│  _lib/identity.js   → validates X-Listener-Id + CORS              │
│  _lib/catalog-store → upserts discovered tracks into lf_tracks    │
└───────────────┬───────────────────────────────┬───────────────────┘
                │                               │
        ┌───────▼────────┐             ┌────────▼─────────┐
        │ Supabase PG    │             │ YouTube / YT Music│
        │ lf_tracks      │             │ + LRCLIB          │
        │ lf_listeners   │             │ + SimpMusic       │
        │ lf_playlists   │             └──────────────────┘
        │ lf_media       │
        │ lf_feed_cache  │
        └────────────────┘
```

### Runtime modes

| Mode | Command | What serves the UI | What serves `/api` |
| :--- | :--- | :--- | :--- |
| Development | `npm run dev` | Vite dev server | `dev/vercel-api-plugin.ts` (same port) |
| Self-hosted prod | `npm run build && npm run serve` | `server.mjs` static `dist/` | `server.mjs` mounts `api/*.js` |
| Vercel | `git push` | Vercel static hosting | Each `api/*.js` becomes a function |

This is a real architectural strength: **the same `api/*.js` files run unchanged in all three environments.**

---

## 3. Data model (Supabase)

Full DDL lives in `supabase/schema.sql`. Summary:

| Table | Key | Purpose | Written by |
| :--- | :--- | :--- | :--- |
| `lf_tracks` | `id` identity | Global shared catalog; one row per unique YouTube recording | `catalog.js`, `feed.js` via `saveDiscovered` |
| `lf_listeners` | `owner` = listener UUID | `likes[]`, `recent[]`, `settings{}` per browser | `library.js` |
| `lf_playlists` | `id` identity | `owner` = listener UUID **or** `'editorial'` | `playlists.js`, `feed.js` |
| `lf_media` | `track_id` FK | Cache of resolved video + lyrics per track | `video.js`, `lyrics.js` |
| `lf_feed_cache` | `language` | Cached discovery payload (1 hour TTL) | `feed.js` |

Important properties:

- **The catalog is global, the library is personal.** `lf_tracks` is shared across all listeners and grows as people search. `lf_listeners` / `lf_playlists` are private per UUID.
- **Dedupe key is `source_url`** (the YouTube watch URL), with a secondary fuzzy key of `normalize(cleanTitle)|normalize(cleanArtist)` in `catalog-store.js`.
- **Editorial playlists are just rows with `owner='editorial'`**, refreshed from YouTube Music; they are read by everyone via the `.or(owner.eq.<id>,owner.eq.editorial)` filter in `playlists.js`.
- **The server uses the service-role key**, so RLS is bypassed. RLS is enabled in the schema as a defence-in-depth default-deny for the anon key.

---

## 4. Identity & privacy model

```ts
// src/App.tsx (module scope)
const visitor = localStorage.getItem('lf-visitor') || crypto.randomUUID();
localStorage.setItem('lf-visitor', visitor);
```

- A UUID is minted once per browser profile and sent on every API call as `X-Listener-Id`.
- `api/_lib/identity.js` rejects anything that is not a 36-char hex/dash UUID.
- Consequences (document these honestly to users):
  - No password, no email, no account recovery.
  - Clearing site data = losing the library.
  - A different browser/device = a different library.
  - Anyone who learns the UUID can read that library. It is an **identifier, not a credential**.

**Security note for production:** because the UUID is a bearer token stored in `localStorage`, any XSS on the origin can exfiltrate it. Keep third-party scripts out of `index.html` and consider adding a CSP.

---

## 5. API reference (deep)

All handlers share the same shape: `cors()` → method check → `identity()` if personal → Supabase work → JSON. All support `OPTIONS`.

### 5.1 `GET /api/catalog`
Search + browse the catalog, with live YouTube Music discovery.

| Param | Meaning |
| :--- | :--- |
| `language` | `English` \| `Hindi` \| `Telugu` \| `Tamil` (default English) |
| `q` | Search query, trimmed to 120 chars |
| `all=1` | Return every cached language |
| `cached=1` | Serve from DB only, no network discovery |

Flow:
1. Load up to 1000 cached tracks.
2. If `q.length >= 2` **or** the language has no cached rows → call `musicSearch()`.
3. Persist discovered tracks via `saveDiscovered()` and return them.
4. On discovery failure, fall back to cached matches and set `X-ListenFree-Notice`.

Ranking (`rankClean`): `isJunkTrack` filter → `officialRank` score → id.

### 5.2 `GET /api/feed?language=…`
Discovery home feed. TTL cache in `lf_feed_cache` (1 hour). Single-flight per language via the in-memory `active` map (per warm lambda only).

- English: `client.music.getHomeFeed()` → `playlistFromItem`.
- Other languages: `music.search('<language> official hits', {type:'playlist'})`.
- Takes up to 3 playlists, fetches each playlist's tracks, cleans with `isJunkTrack`, sorts with `officialRank`, keeps 20 per playlist.
- Upserts editorial playlists in `lf_playlists` and caches the payload.
- Failure ladder: fresh cache → stale cache → DB fallback (`provider:'Saved catalog'`) → 503.

### 5.3 `GET /api/video?id=<trackId>&mode=audio|video&extract=1&refresh=1`
The resolver. `resolver_version = 7`; cached in `lf_media.video` for 7 days.

Resolution strategy:
- **Audio mode** with a known `source_url` video id → returns it directly (no search).
- **Video mode** → runs two YouTube Music video searches, pools and dedupes, scores with `scoreVideoCandidate` (title similarity ×6 + artist ×5 + official bonus − penalties − duration penalty), falls back to `findYouTube()` which scrapes `youtube.com/results` `ytInitialData`.
- **Audio mode without a known id** → `musicSearch(..., {type:'song'})`, then fallback to `findYouTube`.
- `extract=1` attempts `extractFullStream` and attaches `stream_url` + `extraction.status`. Failure is non-fatal: the response still returns the YouTube id so the IFrame player can be used.

### 5.4 `GET|HEAD /api/stream?id=<trackId>&video=<videoId>`
Range-aware media proxy. Validates that `video` belongs to the track (must be in the cached video/alternatives or the track's own source URL) to prevent open-proxy abuse.

- Default window: 1 MiB (`1048576` bytes).
- Requires upstream `206 Partial Content`; otherwise returns `502 STREAM_BYTES_REJECTED`.
- Caps each response to ~1 MiB even if the client asks for more.
- `Cache-Control: private, no-store` — nothing is persisted.

### 5.5 `GET /api/lyrics?id=<trackId>`
- Cache: `lf_media.lyrics`, TTL 7 days when found, 1 hour when not found.
- Cleans title/artist (`cleanSongTitle`, `cleanArtist`).
- LRCLIB `/api/get` (exact) → `/api/search` by title+artist → `/api/search?q=…`.
- Ranks candidates: title similarity ×5 + artist similarity ×4 + duration-within-8s bonus + synced bonus.
- Fallback: SimpMusic (`api-lyrics.simpmusic.org`, then a Render mirror) by YouTube video id.
- Always responds 200 with `status: found | not_found`; 502 only on infrastructure failure.

### 5.6 `GET|PUT /api/library`
- `GET` auto-creates the `lf_listeners` row for a new UUID (upsert).
- `PUT` accepts `likes` (capped 2000), `recent` (capped 100), `settings` (object).

### 5.7 `GET|POST|PUT|DELETE /api/playlists`
- `GET`: own playlists + all `editorial` rows.
- `POST`: validates name 1–80 chars, description ≤240, image ≤450 KB (http(s) or data-image base64).
- `PUT` / `DELETE`: always scoped with `.eq('owner', owner)` — a listener can never mutate another listener's playlist.

### 5.8 `GET /api/diagnostics[?probe=1&id=<trackId>]`
Health check: DB counts, discovery provider, and an optional real extraction probe. Returns 503 when the DB is unreachable.

### 5.9 `api/db-wake.js`
If `FULLSTACK_PROJECT_REF` + `FULLSTACK_RESTORE_API_URL` are set, a 5xx from Supabase triggers a one-shot POST to wake the project (60 s cooldown, in-memory flag).

---

## 6. Frontend architecture

### 6.1 State ownership
**All meaningful state lives in `App.tsx`** and is passed down as two big objects: `state` and `actions` (`StudioState` / `StudioActions` in `Studio.tsx`). There is no Redux, Zustand, React Query or context. This is a deliberate "one component owns the truth" design.

State groups in `App.tsx`:

| Group | Fields |
| :--- | :--- |
| Catalog | `allTracks`, `feedTrackIds`, `feedPlaylistIds`, `loading`, `language` |
| Library | `playlists`, `listener {likes, recent, settings}` |
| Navigation | `view`, `query`, `activePlaylist`, `modal`, `addTrack`, `playlistName`, `busy` |
| Playback | `current`, `playing`, `progress`, `duration`, `volume`, `shuffle`, `repeat`, `queue`, `queueOpen` |
| Resolver | `source`, `sourceError`, `playbackStatus`, `resolveAttempt`, `hasStarted` |
| Video UI | `videoRequested`, `videoFit` |
| Feedback | `error`, `notice`, `searchResults`, `searchBusy` |

Refs hold non-render state: `player` (VideoHandle), `playIntent`, `playerReady`, `pendingSeek`, `sourceChoices`, `attempted`, `forceRefresh`, `lastHistory`, `lastExtraction`, `lastMode`.

### 6.2 The playback state machine

```text
idle ──play(track)──▶ resolving ──/api/video──▶ ready ──play()──▶ buffering ──▶ playing
  ▲                     │  ▲                                        │            │
  │                     │  └──── retry (forceRefresh) ◀── error ◀───┘            │
  │                     ▼                                                        ▼
  └────────────── pause() ◀──────────────────────────────────────────────────────┘
```

`PlaybackStatus = 'idle' | 'resolving' | 'ready' | 'playing' | 'buffering' | 'blocked' | 'error'`

Key invariants implemented in `App.tsx`:
- `playIntent` is the **source of truth for "should be playing"**, separate from the `playing` flag reported by the media element. This is what lets pause/resume survive source re-resolution.
- `pendingSeek` carries the playhead across source switches (audio ↔ video, or fallback to an alternative video).
- `hasStarted` prevents any network resolution until the user explicitly presses play (no autoplay on load).
- `attempted` + `sourceChoices` implement **graceful degradation**: if the IFrame player errors, try the next alternative release before giving up.
- Mode switching (`audio` ↔ `video`) preserves position via `lastMode` + `pendingSeek`.

### 6.3 Playback engine selection (`FullTrackPlayer.tsx`)

```text
nativeSrc = stream_url starts with /api/stream
            AND extraction.status === 'verified'
            AND not previously failed
            AND NOT (video mode requested with an audio-only stream)
```

- If `nativeSrc` → `NativeMedia` (`<video>` element, direct bytes through `/api/stream`).
- Else if `source.video_id` → `YouTubeVideo` (IFrame API, `youtube-nocookie.com` embed).
- If the native stream errors at runtime → `onBeforeFallback` → `nativeFailed` → re-render with the IFrame player.

This is a **two-tier playback architecture**: direct verified bytes first (better quality/control, no ads), YouTube embed as the always-available fallback.

### 6.4 Lyrics engine (`TrackExperience.tsx` + `parseLrc`)

- `parseLrc` supports multiple timestamps per line, `[offset:±ms]`, and enhanced-LRC word tags.
- `position = progress + offset`; `activeIndex` is the last line with `time <= position`.
- Per-track, per-video offset persisted at `lf-lyric-timing:<trackId>:<videoId>`.
- Auto-follow scrolls the active line to 38% of the pane; manual scroll pauses follow for 4.5 s.
- Clicking a line seeks to `line.time - offset`.

### 6.5 Artwork pipeline (`artwork.ts` + `CleanThumb.tsx`)

Client-side canvas processing, cached in memory (250 entries) plus in-flight dedupe:

1. `upgradeArtworkUrl` rewrites Google/YouTube thumbnail URLs to 544px square.
2. `cropBlackCoverage` loads the image with CORS, scans edge rows/columns for ≥98.5% black (or flat colour) strips, and crops symmetric letterbox/pillarbox bars.
3. Output is a JPEG data URL at quality 0.9.
4. `renderGeneratedCover` produces Mochy-style gradient playlist covers.
5. `trimThumbnailBars` processes user-uploaded playlist covers at 512px.

This is why adu can use YouTube thumbnails as clean square album art without a server-side image service.

### 6.6 Motion system

- **GSAP** for entrance choreography (hero, cards, rows, dock, queue, experience).
- **Framer Motion** for layout/exit animations (`AnimatePresence`, `layoutId="rail-selection"`).
- **`ExperienceMotion`** is a separate, self-contained opening sequence: a "flock" of cursor agents builds the wordmark, docks it into the rail, then animates hero sections. Gated by `sessionStorage['adu-opening-v5']`, fully skipped for `prefers-reduced-motion`, and replayable via `MotionReplayButton`.
- `flock-core.js` is a third-party engine shipped with a license banner injected by the Vite build.

### 6.7 Views / routing

There is **no URL router** despite `react-router-dom` being a dependency. `view` is a string in state: `home | all | library | search | liked | recent | playlist`. `navigate()` resets query, search results and active playlist, and scrolls to top. Deep links and browser back/forward are **not** supported — see §10.

### 6.8 Keyboard & accessibility

| Shortcut | Action |
| :--- | :--- |
| `⌘/Ctrl + K` | Go to search and focus input |
| `Space` | Toggle play (unless focus is in a form control/link) |
| `Escape` | Close modal / queue / Now Playing |
| Media Session API | Title, artist and artwork exposed to OS controls |

ARIA roles/labels are used heavily (`role="dialog"`, `aria-modal`, `role="switch"`, labelled transport buttons).

---

## 7. External dependencies & failure modes

| Dependency | Used for | If it fails |
| :--- | :--- | :--- |
| Supabase | Everything persistent | App shows error banner; discovery 503; `db-wake` may retry |
| YouTube Music (InnerTube) | Search, feed, resolution | Cached catalog/feed still served with a notice |
| YouTube IFrame | Fallback playback | Alternative versions tried, then a clear error + "Open source" link |
| googlevideo.com | Direct media bytes | Verification fails → `extraction.unavailable` → IFrame used |
| LRCLIB | Synced lyrics | SimpMusic fallback → `not_found` state |
| SimpMusic | Fallback lyrics | Lyrics pane shows unavailable; music unaffected |

**Explicit non-goals in code:** no DRM/verification/geo/age bypass. `extractFullStream` validates host (`*.googlevideo.com` only), checks start/middle/end byte ranges, and refuses to proxy anything that is not a complete, browser-compatible, unencrypted stream. `diagnostics` states this policy plainly.

---

## 8. Deployment blueprint

### 8.1 Option A — Vercel (native, recommended)

1. Push to GitHub, import in Vercel with the **Vite** preset.
2. Add `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
3. Run `supabase/schema.sql` once in the Supabase SQL editor.
4. Deploy. Every file in `api/` becomes a function automatically.

Note: `vercel.json` is `{}` (empty). Defaults apply: Vite build, `dist` output, `api/*` as functions.

### 8.2 Option B — Self-hosted Node (our server)

```bash
npm ci
cp .env.example .env.local     # fill Supabase credentials
npm run build
npm run serve                  # PORT=3000 by default
```

`server.mjs` serves `dist/` with immutable caching for `/assets/*` and mounts every `api/*.js` handler on the same origin. Put it behind Nginx/Caddy for TLS:

```nginx
server {
  server_name adu.example.com;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header Range $http_range;
    proxy_buffering off;              # important for /api/stream
  }
}
```

Run it as a service:

```ini
# /etc/systemd/system/adu.service
[Service]
WorkingDirectory=/srv/adu-music
EnvironmentFile=/srv/adu-music/.env.local
ExecStart=/usr/bin/node server.mjs
Restart=always
User=www-data
```

### 8.3 Option C — Docker

```dockerfile
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/api ./api
COPY --from=build /app/package.json ./
COPY server.mjs ./
EXPOSE 3000
CMD ["node", "server.mjs"]
```

### 8.4 Deployment checklist

- [ ] `supabase/schema.sql` applied
- [ ] `NEXT_PUBLIC_SUPABASE_URL` set (build-time **and** runtime)
- [ ] `SUPABASE_SERVICE_ROLE_KEY` set, server-only, never committed
- [ ] `npm run build` passes
- [ ] `GET /api/diagnostics` returns `database.status: "ok"`
- [ ] `GET /api/diagnostics?probe=1&id=<id>` returns `probe.status: "verified"` (or a documented restriction)
- [ ] Reverse proxy has `proxy_buffering off` / no response buffering for `/api/stream`
- [ ] HTTPS enabled (required for `crypto.randomUUID`, clipboard, media)
- [ ] Arena recording/picker scripts removed from `index.html` (see §10)

---

## 9. Performance characteristics

| Area | Current behaviour | Note |
| :--- | :--- | :--- |
| Initial JS | ~523 KB (169 KB gzip) single chunk | Over Vite's 500 KB warning; code-split `TrackExperience`, `flock-core` |
| Catalog fetch | Up to 1000 rows on every catalog/feed call | Fine at small scale; paginate later |
| Feed | 1-hour DB cache, single-flight per warm instance | Cross-instance stampede possible |
| Media resolution | `lf_media` cache 7 days; in-memory stream cache 120 s | Good |
| Lyrics | 7-day / 1-hour cache | Good |
| Images | Client-side canvas crop, 250-entry LRU | CPU cost on low-end devices; consider precomputing |
| `/api/stream` | 1 MiB windows, no-store | Correct but chatty on seeks |

---

## 10. Known gaps & technical debt (honest audit)

1. **`index.html` ships third-party telemetry.** It contains Arena's rrweb session recorder, a DesignArena page-view beacon, and an element-picker script. These are preview-harness artefacts, not product code. Remove them before a public production deploy (they add ~30 KB, an external CDN dependency, and record user interactions).
2. **No URL routing.** `react-router-dom` is installed but unused. No deep links, no shareable playlist URLs, no back-button support.
3. **Lint is red** (19 errors, 5 warnings) — mostly `react-hooks/set-state-in-effect`, plus `@ts-ignore` in `vite.config.ts` and an empty `catch {}` in `YouTubeVideo.tsx`. Build passes because `tsc -b` doesn't run ESLint.
4. **No tests.** No unit, integration, or e2e coverage. The resolver scoring, LRC parser, and stream range logic are the highest-value test targets.
5. **No schema in repo originally.** `supabase/schema.sql` is added in this deployment; without it the project cannot be reproduced from scratch.
6. **CORS is `*`** on every API route. Acceptable for a public read API, but combined with a bearer-style listener id it means any site can call the API on a user's behalf if it knows the UUID.
7. **`uploads/1796033079029_hvw0x8zju.jpg`** is an orphan file not referenced by code. `public/group.png` is 1.1 MB — optimise it.
8. **Single-file mega-components.** `Studio.tsx` is one 113-line file with ~34 KB of JSX; splitting by view would improve maintainability.
9. **In-memory caches are per-instance** (`streams`, `failures`, `active`, `_restoreTriggered`). On serverless they are best-effort only; correctness does not depend on them.
10. **Listener id is not rotatable.** There is no "sign out / start fresh" control other than clearing site data.

---

## 11. Security model

| Asset | Protection |
| :--- | :--- |
| Supabase service key | Server-only env var; never exposed via `envPrefix` (only `VITE_` / `NEXT_PUBLIC_` reach the browser) |
| Listener library | UUID bearer id; all playlist mutations scoped by `owner` |
| Stream proxy | `video` must belong to the track; upstream host allow-listed to `*.googlevideo.com`; HTTPS only |
| Playlist images | Scheme allow-list (http/https or data:image) + 450 KB cap |
| Input sizes | Search ≤120 chars, name ≤80, description ≤240, likes ≤2000, recent ≤100 |
| RLS | Enabled on all tables; anon key has no policies (default deny) |
| Timeouts | Every outbound fetch has `AbortSignal.timeout(...)` (7–20 s) |

---

## 12. Roadmap (prioritised)

**P0 — ship-blockers for a public launch**
- Strip Arena harness scripts from `index.html`.
- Add CSP + `Referrer-Policy` headers.
- Add a minimal test suite for `parseLrc`, `isJunkTrack`, `officialRank`, `scoreVideoCandidate`, and stream range parsing.

**P1 — product completeness**
- Real routing (`react-router-dom` is already a dependency): `/playlist/:id`, `/search?q=`, `/liked`, with shareable links.
- "Export / import my library" as JSON — solves the no-account recovery problem.
- Paginate the catalog; add DB indexes for `lf_tracks(language, id)`.

**P2 — scale & polish**
- Move feed single-flight to a DB advisory lock or Supabase edge cache.
- Precompute cropped artwork server-side into Supabase Storage.
- Code-split `TrackExperience` and `flock-core`; target < 250 KB initial JS.
- Add a proper queue model (reorder, play-next) instead of a plain array.
- Crossfade (the `settings.crossfade` field exists but is not implemented in the audio engine).

---

## 13. Glossary

| Term | Meaning |
| :--- | :--- |
| Listener | A browser profile, identified by `lf-visitor` UUID |
| Track | A row in `lf_tracks`, i.e. one YouTube recording |
| Recording / source | The resolved YouTube video used for playback |
| Extraction | Server-side verification that full media bytes are reachable |
| Editorial playlist | A `lf_playlists` row with `owner='editorial'`, curated by the feed job |
| Discovery | Live YouTube Music search used to grow the catalog |
| Native playback | Direct `<video>` playback through `/api/stream` |
| Fallback playback | YouTube IFrame embed |
| Flock | The decorative cursor-agent animation engine |

---

*End of blueprint. Source of truth is the code; if this document and the code disagree, the code wins.*
