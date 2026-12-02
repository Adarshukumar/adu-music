# Deploying adu to Vercel

## Live now

| | |
| --- | --- |
| Production URL | **https://adu-music-six.vercel.app** |
| Project | `adu-music` (`prj_eJPTZUjX32RnqxrnQMTUSGAVUGXg`, team `team_CdzU7g7ZJ7CJjoeQgzHolDpC`) |
| Deployment | `dpl_9B5rKbCxbrVHee28ffkTJgmXKYrj` — READY, promoted to production |
| Source | GitHub `Adarshukumar/adu-music`, branch `arena/56d53f94-adu-music`, commit `fcb6d87` |

The project is Git-linked, so **every push to that branch produces a new
production deployment automatically** with no manual step.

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
