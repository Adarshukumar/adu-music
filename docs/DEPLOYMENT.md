# Deploying adu to Vercel

Everything in the repository is deployment-ready. Vercel has already been given an
`adu-music` project (`prj_eJPTZUjX32RnqxrnQMTUSGAVUGXg`, team
`team_CdzU7g7ZJ7CJjoeQgzHolDpC`), but the automated deploy is blocked by one
Vercel-side requirement: the **Vercel GitHub App must be installed** before a Git
repository can be linked to a project (Vercel rejects the link with
*"To link a GitHub repository, you need to install the GitHub integration first."*).
The agent cannot install a GitHub App because that requires the account owner to
authorise it.

## One-time, 60-second connect (recommended)

1. Open **https://vercel.com/new**.
2. Pick the repo **`Adarshukumar/adu-music`** and click **Import**.
   - Vercel reads `vercel.json` automatically: framework **Vite**,
     build `npm run build`, output `dist`, functions in `api/`.
   - If Vercel shows a *"Install GitHub App"* prompt, approve access to the repo.
3. Add environment variables (Project → Settings → Environment Variables), both
   optional for a first look, required for persistent multi-user data:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   Then run `supabase/schema.sql` in the Supabase SQL editor.
4. **Deploy**. Result: `https://adu-music-<team-slug>.vercel.app`.

Every push to the production branch then redeploys automatically.

## Command-line alternative

```bash
npm i -g vercel
vercel login                 # interactive, account owner only
vercel link                  # choose the existing adu-music project
vercel --prod                # build + deploy from this checkout
```

`vercel login` is the only step that cannot be automated here: it needs the
account owner to approve the device in Vercel's UI.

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
curl -sS https://<deployment>/                      # 200 + <div id="root">
curl -sS https://<deployment>/api/catalog?cached=1  # 200 + JSON array
curl -sS https://<deployment>/api/diagnostics       # 200 + driver information
```

`npm run qa` reproduces the full local evidence set (lint, tests, coverage,
`reports/QA_REPORT.md`).
