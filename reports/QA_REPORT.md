# adu QA report

Generated: 2026-12-02T15:37:01.429Z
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
| `api/contract.test.ts` | 24 | 24 | 0 | 318 ms |
| **Total** | **24** | **24** | **0** | — |

## 3. Coverage (`npm run test:coverage`)

| Scope | Lines | Functions | Branches | Statements |
| --- | --- | --- | --- | --- |
| total | 59.22% | 78.5% | 72.94% | 59.22% |
| api/catalog.js | 52% | 80% | 80.95% | 52% |
| api/feed.js | 59.9% | 100% | 61.4% | 59.9% |
| api/playlists.js | 97.61% | 100% | 70.58% | 97.61% |
| api/video.js | 27.86% | 50% | 60.34% | 27.86% |
| api/_lib/catalog-store.js | 23.52% | 0% | 100% | 23.52% |
| api/_lib/errors.js | 100% | 100% | 63.63% | 100% |
| api/_lib/handler.js | 100% | 100% | 70% | 100% |
| api/_lib/identity.js | 100% | 100% | 100% | 100% |
| api/_lib/innertube.js | 41.49% | 47.05% | 54% | 41.49% |
| api/_lib/languages.js | 100% | 100% | 100% | 100% |
| api/_lib/local-store.js | 93.26% | 88.23% | 79.62% | 93.26% |
| api/_lib/media.js | 100% | 100% | 56.25% | 100% |
| api/_lib/validation.js | 97.22% | 100% | 94.64% | 97.22% |
| src/lib/artwork.ts | 27.46% | 60% | 85.71% | 27.46% |
| src/lib/media.ts | 100% | 100% | 90.9% | 100% |

## 4. Manual verification

| Check | Command | Expected |
| --- | --- | --- |
| TypeScript project build | `npm run build` | exit 0, `dist/` emitted |
| Dev server + mounted API | `npm run dev` | UI 200, `/api/*` JSON |
| Self-hosted production server | `npm run serve` | assets + SPA fallback + JSON API |
| Zero-config datastore | `GET /api/library` | 200 with a listener record |
| Library merge (no data loss) | PUT likes, then recent, then settings | all three retained |
| Playlist ownership | PUT another listener's playlist | 404, unchanged |

### Verified against the production deployment

Checked directly on `https://adu-music-six.vercel.app`:

| Endpoint | Result |
| --- | --- |
| `GET /` | 200, full homepage with artwork, playlists and tracks |
| `GET /api/feed?language=Hindi` | 200, 10 tracks + 5 playlists, `provider: Saved catalogue` |
| `GET /api/feed?language=Tamil` | 200, 8 tracks |
| `GET /api/catalog?language=Telugu&cached=1` | 200, 8 Telugu tracks |
| `GET /api/video?id=1` | 200, resolves Kesariya to `BddP6PYo2gs` |
| `GET /api/lyrics?id=1` | 200, real synced Hindi lyrics from LRCLIB |
| `GET /api/diagnostics` | 200, 33 tracks / 5 playlists, memory-only persistence |
| `GET /api/diagnostics?discovery=1` | `discovery.status: ok, results: 20` (live YouTube Music search) |

Playback: server-side stream extraction is refused by YouTube from datacenter
IPs (`SOURCE_VERIFICATION_REQUIRED`), which is expected and handled — the app
plays through the browser YouTube client with alternative-release fallback and an
"Open source" link.

## 5. Deployment

| | |
| --- | --- |
| Production URL | https://adu-music-six.vercel.app |
| Vercel project | `adu-music` (`prj_eJPTZUjX32RnqxrnQMTUSGAVUGXg`) |
| Deployment | `dpl_8Kd3pukVGyUFRcupHYU9v79vDjMk` — READY, promoted to production |
| Source | GitHub `Adarshukumar/adu-music`, branch `arena/56d53f94-adu-music`, commit `1aa89ba` |
| Details | `docs/DEPLOYMENT.md` |

## 6. Zero-configuration behaviour

The API falls back to `api/_lib/local-store.js` when Supabase credentials are
absent, so catalog, search, likes, history and playlists work out of the box on a
fresh clone or preview deployment. The shipped `api/data/catalog.json` (33
verified recordings, 5 editorial playlists) is compiled into the function bundle,
so the feed never depends on a writable filesystem or a reachable network. Adding
`NEXT_PUBLIC_SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` (after applying `supabase/schema.sql`) switches the
same handlers to durable Supabase storage. Discovery, full-track playback and
synced lyrics call YouTube Music / LRCLIB at request time and are verified against
the live internet, not in unit tests.
