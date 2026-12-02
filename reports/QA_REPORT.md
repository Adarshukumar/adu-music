# adu QA report

Generated: 2026-12-02T14:50:50.921Z
Commit: local working tree
Node: v22.22.3

## 1. Static analysis (`npm run lint`)

- Files scanned: **50**
- Errors: **0**
- Warnings: **0**
- Result: ✅ clean

## 2. Automated tests (`npm test`)

| Test file | Tests | Passed | Failed | Duration |
| --- | --- | --- | --- | --- |
| `api/contract.test.ts` | 22 | 22 | 0 | 213 ms |
| `api/lib.test.ts` | 18 | 18 | 0 | 8 ms |
| `api/resolver.test.ts` | 19 | 19 | 0 | 13 ms |
| `api/server.test.ts` | 8 | 8 | 0 | 88 ms |
| `ui/app.test.tsx` | 7 | 7 | 0 | 3403 ms |
| `ui/components.test.tsx` | 3 | 3 | 0 | 84 ms |
| `ui/lib.test.ts` | 13 | 13 | 0 | 11 ms |
| **Total** | **90** | **90** | **0** | — |

## 3. Coverage (`npm run test:coverage`)

| Scope | Lines | Functions | Branches | Statements |
| --- | --- | --- | --- | --- |
| total | 55.02% | 73.26% | 69.97% | 55.02% |
| api/catalog.js | 59.37% | 100% | 73.91% | 59.37% |
| api/feed.js | 16.33% | 33.33% | 52.94% | 16.33% |
| api/playlists.js | 97.61% | 100% | 59.37% | 97.61% |
| api/video.js | 27.86% | 50% | 60.34% | 27.86% |
| api/_lib/catalog-store.js | 23.52% | 0% | 100% | 23.52% |
| api/_lib/errors.js | 100% | 100% | 63.63% | 100% |
| api/_lib/handler.js | 100% | 100% | 70% | 100% |
| api/_lib/identity.js | 100% | 100% | 100% | 100% |
| api/_lib/innertube.js | 30.55% | 20% | 32.35% | 30.55% |
| api/_lib/local-store.js | 95.14% | 87.5% | 75.23% | 95.14% |
| api/_lib/media.js | 100% | 100% | 56.25% | 100% |
| api/_lib/validation.js | 97.22% | 100% | 92.85% | 97.22% |
| src/lib/artwork.ts | 27.46% | 60% | 85.71% | 27.46% |
| src/lib/media.ts | 100% | 100% | 90.9% | 100% |

## 4. Manual verification

| Check | Command | Expected |
| --- | --- | --- |
| TypeScript project build | `npm run build` | exit 0, `dist/` emitted |
| Dev server + mounted API | `npm run dev` | UI 200, `/api/*` JSON |
| Self-hosted production server | `npm run serve` | assets + SPA fallback + JSON API |
| Zero-config datastore | `GET /api/library` | 200 with a listener record |

## 5. Deployment

| | |
| --- | --- |
| Production URL | https://adu-music-six.vercel.app |
| Vercel project | `adu-music` (`prj_eJPTZUjX32RnqxrnQMTUSGAVUGXg`) |
| Deployment | `dpl_9B5rKbCxbrVHee28ffkTJgmXKYrj` — READY, promoted to production |
| Source | GitHub `Adarshukumar/adu-music`, branch `arena/56d53f94-adu-music` |
| Details | `docs/DEPLOYMENT.md` |

## 6. Zero-configuration behaviour

The API falls back to `api/_lib/local-store.js` when Supabase credentials are
absent, so catalog, search, likes, history and playlists work out of the box on a
fresh clone or preview deployment. Adding `NEXT_PUBLIC_SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` (after applying `supabase/schema.sql`) switches the
same handlers to durable Supabase storage. Discovery, full-track playback and
synced lyrics call YouTube Music / LRCLIB at request time and are verified against
the live internet, not in unit tests.
