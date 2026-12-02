# Deploying adu to Vercel

## Live now

| | |
| --- | --- |
| Production URL | **https://adu-music-six.vercel.app** |
| Project | `adu-music` (`prj_eJPTZUjX32RnqxrnQMTUSGAVUGXg`, team `team_CdzU7g7ZJ7CJjoeQgzHolDpC`) |
| Deployment | `dpl_8Kd3pukVGyUFRcupHYU9v79vDjMk` — READY, promoted to production |
| Source | GitHub `Adarshukumar/adu-music`, branch `arena/56d53f94-adu-music`, commit `1aa89ba` |

The project is Git-linked, but automatic deployments are **disabled** on this
project (`gitProviderOptions.createDeployments`), so a push alone does *not*
publish anything. Ship with an explicit deployment of the pushed commit:

```bash
# via the Vercel connector / API
create_deployment --git-source '{"type":"github","repoId":"1477840411",
  "ref":"arena/56d53f94-adu-music","sha":"<pushed sha>"}' --target production
```

Confirm the new deployment reaches `READY` with `readySubstate: PROMOTED` before
calling it live.

## What ships in the box

A fresh deployment needs **no** environment variables and serves a working app
immediately:

- `api/data/catalog.json` holds 33 real recordings across Hindi, Telugu, Tamil
  and English plus five editorial playlists. It is compiled into the function
  bundle at build time, so it is available even when the filesystem is
  read-only and the network is blocked.
- `/api/feed` answers from that catalogue in a few milliseconds and refreshes
  from YouTube Music in the background.
- Likes, playlists and history live in the instance memory (or Supabase when
  configured); they are per-instance and ephemeral without Supabase.

### Growing the catalogue

```bash
npm run catalog:pull                 # all languages
npm run catalog:pull -- Hindi        # one language
```

Run it on a machine with outbound access to `music.youtube.com` (not a locked-
down CI sandbox). It verifies each recording, de-duplicates, tops up the
editorial playlists and rewrites `api/data/catalog.json`. If a run discovers
nothing it exits non-zero and leaves the file untouched. Commit the result and
deploy to publish it.

## Optional: durable storage

The deployment is fully usable with no environment variables. For durable,
multi-instance storage:

1. Create a Supabase project and run `supabase/schema.sql` in the SQL editor.
2. Project → Settings → Environment Variables, add for **Production + Preview**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
3. Redeploy (Deployments → ⋯ → Redeploy). `GET /api/diagnostics` then reports
   `"driver": "supabase"`.

## Command-line deploys

```bash
npm i -g vercel
vercel login                 # interactive, account owner only
vercel link                  # choose the existing adu-music project
vercel --prod                # build + deploy from this checkout
```

Useful when you want to ship an uncommitted change without creating a commit.

## What works with zero configuration

The app intentionally runs **without Supabase**. `api/_lib/local-store.js`
provides the same query surface the handlers use, seeded with a starter catalog,
so a fresh deployment can browse, search, like, build playlists and read history
immediately. State lives in `/tmp` on Vercel (per instance, ephemeral) and on
disk locally (durable). Add the Supabase variables at any time to switch to
durable, multi-instance storage — no code change needed.

## Self-hosting instead of Vercel

```bash
npm ci
npm run build
PORT=3000 npm run serve     # one Node process: UI + API on the same origin
```

Or `npm start` to build and serve in one step. Health check:
`GET /api/diagnostics`.

## Verifying a deployment

```bash
curl -sS https://adu-music-six.vercel.app/                      # 200 + <div id="root">
curl -sS 'https://adu-music-six.vercel.app/api/catalog?cached=1' # 200 + JSON array
curl -sS https://adu-music-six.vercel.app/api/diagnostics        # 200 + driver info
```

`npm run qa` reproduces the full local evidence set (lint, tests, coverage,
`reports/QA_REPORT.md`).
