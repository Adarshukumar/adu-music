# adu QA report

Generated: 2026-12-02T14:38:33.454Z
Commit: local working tree
Node: v22.22.3

## 1. Static analysis (`npm run lint`)

- Files scanned: **48**
- Errors: **0**
- Warnings: **0**
- Result: ✅ clean

## 2. Automated tests (`npm test`)

| Test file | Tests | Passed | Failed | Duration |
| --- | --- | --- | --- | --- |
| `api/contract.test.ts` | 12 | 12 | 0 | 180 ms |
| `api/lib.test.ts` | 18 | 18 | 0 | 9 ms |
| `api/resolver.test.ts` | 19 | 19 | 0 | 13 ms |
| `api/server.test.ts` | 7 | 7 | 0 | 98 ms |
| `ui/components.test.tsx` | 3 | 3 | 0 | 94 ms |
| `ui/lib.test.ts` | 13 | 13 | 0 | 11 ms |
| **Total** | **72** | **72** | **0** | — |

## 3. Coverage (`npm run test:coverage`)

| Scope | Lines | Functions | Branches | Statements |
| --- | --- | --- | --- | --- |
| total | 39.69% | 54.41% | 68.08% | 39.69% |
| api/catalog.js | 54.83% | 100% | 54.54% | 54.83% |
| api/feed.js | 24.83% | 66.66% | 40% | 24.83% |
| api/playlists.js | 36.14% | 33.33% | 66.66% | 36.14% |
| api/video.js | 27.54% | 50% | 60.34% | 27.54% |
| api/_lib/catalog-store.js | 23.52% | 0% | 100% | 23.52% |
| api/_lib/errors.js | 100% | 100% | 63.63% | 100% |
| api/_lib/handler.js | 100% | 100% | 66.66% | 100% |
| api/_lib/identity.js | 100% | 100% | 100% | 100% |
| api/_lib/innertube.js | 19.44% | 13.33% | 31.25% | 19.44% |
| api/_lib/media.js | 100% | 50% | 55.55% | 100% |
| api/_lib/validation.js | 97.22% | 100% | 91.83% | 97.22% |
| src/lib/artwork.ts | 27.46% | 60% | 85.71% | 27.46% |
| src/lib/media.ts | 100% | 100% | 90.9% | 100% |

## 4. Manual verification

| Check | Command | Expected |
| --- | --- | --- |
| TypeScript project build | `npm run build` | exit 0, `dist/` emitted |
| Dev server + mounted API | `npm run dev` | UI 200, `/api/*` JSON |
| Self-hosted production server | `npm run serve` | assets + SPA fallback + JSON API |
| Unconfigured database | `GET /api/library` | 503 `BACKEND_NOT_CONFIGURED` |

## 5. Known external dependency

Live catalog, discovery feed, playback and lyrics require a Supabase project with
`supabase/schema.sql` applied plus `NEXT_PUBLIC_SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY`. Without them every route intentionally answers
`503 BACKEND_NOT_CONFIGURED` and the UI shows a friendly "music is temporarily
unavailable" notice instead of crashing.
