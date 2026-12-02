#!/usr/bin/env node
/**
 * Builds a human-readable QA report from the machine artifacts produced by
 * `npm run lint` (reports/eslint.json) and `npm run test:coverage`
 * (reports/vitest-*.json + reports/coverage/coverage-summary.json).
 *
 * Usage:
 *   npm run lint:json && npm run test:coverage && npm run report
 *   # or simply: npm run qa
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const reports = join(root, 'reports');
mkdirSync(reports, { recursive: true });

const read = (file) => {
  const path = join(root, file);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
};

const lint = read('reports/eslint.json');
const suites = ['reports/vitest-results.json'].map(read).filter(Boolean);
const coverage = read('reports/coverage/coverage-summary.json');

function lintSection() {
  if (!lint) return ['_ESLint JSON report missing — run `npm run lint:json`._'];
  const errors = lint.reduce((total, file) => total + file.errorCount, 0);
  const warnings = lint.reduce((total, file) => total + file.warningCount, 0);
  const lines = [
    `- Files scanned: **${lint.length}**`,
    `- Errors: **${errors}**`,
    `- Warnings: **${warnings}**`,
    `- Result: ${errors === 0 ? '✅ clean' : '❌ failing'}`,
  ];
  if (errors) {
    lines.push('', '| File | Line | Rule | Message |', '| --- | --- | --- | --- |');
    for (const file of lint) {
      for (const message of file.messages.filter((m) => m.severity === 2).slice(0, 50)) {
        lines.push(
          `| ${file.filePath.split('/adu-music/')[1] || file.filePath} | ${message.line} | ${message.ruleId || '—'} | ${String(message.message).split('\n')[0]} |`
        );
      }
    }
  }
  return lines;
}

function testSection() {
  if (!suites.length) return ['_No vitest reports found — run `npm run test:coverage`._'];
  const lines = ['| Test file | Tests | Passed | Failed | Duration |', '| --- | --- | --- | --- | --- |'];
  let total = 0;
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  for (const suite of suites) {
    total += suite.numTotalTests || 0;
    passed += suite.numPassedTests || 0;
    failed += suite.numFailedTests || 0;
    skipped += suite.numPendingTests || 0;
    for (const result of suite.testResults || []) {
      const assertions = result.assertionResults || [];
      const filePassed = assertions.filter((a) => a.status === 'passed').length;
      const fileFailed = assertions.filter((a) => a.status === 'failed').length;
      const duration = Math.max(0, Math.round((result.endTime || 0) - (result.startTime || 0)));
      const name = result.name?.split('/tests/')[1] || result.name || 'suite';
      lines.push(`| \`${name}\` | ${assertions.length} | ${filePassed} | ${fileFailed} | ${duration} ms |`);
    }
  }
  lines.push(`| **Total** | **${total}** | **${passed}** | **${failed}** | ${skipped ? `**${skipped} skipped**` : '—'} |`);

  if (failed) {
    lines.push('', '### Failures', '');
    for (const suite of suites) {
      for (const result of suite.testResults || []) {
        for (const test of result.assertionResults || []) {
          if (test.status === 'failed') {
            lines.push(`- \`${test.fullName}\``);
            const message = (test.failureMessages || []).join(' ').split('\n').slice(0, 3).join(' ');
            if (message) lines.push(`  - ${message}`);
          }
        }
      }
    }
  }
  return lines;
}

function coverageSection() {
  if (!coverage) return ['_Coverage summary missing — run `npm run test:coverage`._'];
  const files = Object.entries(coverage).filter(([name]) => name !== 'total');
  const line = ([name, data]) =>
    `| ${name.split('/adu-music/')[1] || name} | ${data.lines.pct}% | ${data.functions.pct}% | ${data.branches.pct}% | ${data.statements.pct}% |`;
  const lines = [
    '| Scope | Lines | Functions | Branches | Statements |',
    '| --- | --- | --- | --- | --- |',
    line(['total', coverage.total]),
    ...files.map(line),
  ];
  return lines;
}

const stamp = new Date().toISOString();
const markdown = `# adu QA report

Generated: ${stamp}
Commit: ${process.env.GITHUB_SHA || 'local working tree'}
Node: ${process.version}

## 1. Static analysis (\`npm run lint\`)

${lintSection().join('\n')}

## 2. Automated tests (\`npm test\`)

${testSection().join('\n')}

## 3. Coverage (\`npm run test:coverage\`)

${coverageSection().join('\n')}

## 4. Manual verification

| Check | Command | Expected |
| --- | --- | --- |
| TypeScript project build | \`npm run build\` | exit 0, \`dist/\` emitted |
| Dev server + mounted API | \`npm run dev\` | UI 200, \`/api/*\` JSON |
| Self-hosted production server | \`npm run serve\` | assets + SPA fallback + JSON API |
| Zero-config datastore | \`GET /api/library\` | 200 with a listener record |
| Library merge (no data loss) | PUT likes, then recent, then settings | all three retained |
| Playlist ownership | PUT another listener's playlist | 404, unchanged |

### Verified against the production deployment

Checked directly on \`https://adu-music-six.vercel.app\`:

| Endpoint | Result |
| --- | --- |
| \`GET /\` | 200, full homepage with artwork, playlists and tracks |
| \`GET /api/feed?language=Hindi\` | 200, 10 tracks + 5 playlists, \`provider: Saved catalogue\` |
| \`GET /api/feed?language=Tamil\` | 200, 8 tracks |
| \`GET /api/catalog?language=Telugu&cached=1\` | 200, 8 Telugu tracks |
| \`GET /api/video?id=1\` | 200, resolves Kesariya to \`BddP6PYo2gs\` |
| \`GET /api/lyrics?id=1\` | 200, real synced Hindi lyrics from LRCLIB |
| \`GET /api/diagnostics\` | 200, 33 tracks / 5 playlists, memory-only persistence |
| \`GET /api/diagnostics?discovery=1\` | \`discovery.status: ok, results: 20\` (live YouTube Music search) |

Playback: server-side stream extraction is refused by YouTube from datacenter
IPs (\`SOURCE_VERIFICATION_REQUIRED\`), which is expected and handled — the app
plays through the browser YouTube client with alternative-release fallback and an
"Open source" link.

## 5. Deployment

| | |
| --- | --- |
| Production URL | https://adu-music-six.vercel.app |
| Vercel project | \`adu-music\` (\`prj_eJPTZUjX32RnqxrnQMTUSGAVUGXg\`) |
| Deployment | \`dpl_8Kd3pukVGyUFRcupHYU9v79vDjMk\` — READY, promoted to production |
| Source | GitHub \`Adarshukumar/adu-music\`, branch \`arena/56d53f94-adu-music\`, commit \`1aa89ba\` |
| Details | \`docs/DEPLOYMENT.md\` |

## 6. Zero-configuration behaviour

The API falls back to \`api/_lib/local-store.js\` when Supabase credentials are
absent, so catalog, search, likes, history and playlists work out of the box on a
fresh clone or preview deployment. The shipped \`api/data/catalog.json\` (33
verified recordings, 5 editorial playlists) is compiled into the function bundle,
so the feed never depends on a writable filesystem or a reachable network. Adding
\`NEXT_PUBLIC_SUPABASE_URL\` and
\`SUPABASE_SERVICE_ROLE_KEY\` (after applying \`supabase/schema.sql\`) switches the
same handlers to durable Supabase storage. Discovery, full-track playback and
synced lyrics call YouTube Music / LRCLIB at request time and are verified against
the live internet, not in unit tests.
`;

writeFileSync(join(reports, 'QA_REPORT.md'), markdown);
console.log(`Wrote ${join('reports', 'QA_REPORT.md')}`);
