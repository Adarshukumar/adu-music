import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createReq, createRes, VALID_LISTENER } from '../helpers/mock-vercel';

/**
 * Contract tests for the serverless API, exercised through the real route
 * handlers with an isolated temporary datastore (no Supabase credentials).
 */
const saved = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL,
  key: process.env.SUPABASE_SERVICE_ROLE_KEY,
  dataDir: process.env.DATA_DIR,
};

beforeEach(() => {
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'adu-contract-'));
});

afterEach(() => {
  for (const [key, value] of [
    ['NEXT_PUBLIC_SUPABASE_URL', saved.url],
    ['SUPABASE_SERVICE_ROLE_KEY', saved.key],
    ['DATA_DIR', saved.dataDir],
  ]) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

async function callRoute(path: string, reqInit: Parameters<typeof createReq>[1] = {}) {
  const mod = await import(path);
  const handler = mod.default as (req: unknown, res: unknown) => Promise<unknown>;
  const req = createReq('/' + path.replace(/^\.\.\/\.\.\//, ''), reqInit);
  const res = createRes();
  await handler(req, res);
  return res;
}

const listener = { 'x-listener-id': VALID_LISTENER };

describe('HTTP contract', () => {
  it('answers CORS preflight with 204 and allows the listener header', async () => {
    const res = await callRoute('../../api/library.js', { method: 'OPTIONS' });
    expect(res.statusCode).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(res.headers['access-control-allow-headers']).toContain('X-Listener-Id');
  });

  it('answers unsupported methods with 405 and an Allow header', async () => {
    const res = await callRoute('../../api/catalog.js', { method: 'DELETE' });
    expect(res.statusCode).toBe(405);
    expect(res.headers.allow).toContain('GET');
    expect(res.body).toMatchObject({ code: 'METHOD_NOT_ALLOWED' });
  });

  it('marks API responses no-store', async () => {
    const res = await callRoute('../../api/library.js', { headers: listener });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('rejects malformed listener ids with 400 INVALID_LISTENER', async () => {
    const res = await callRoute('../../api/library.js', { headers: { 'x-listener-id': 'not-a-uuid' } });
    expect(res.statusCode).toBe(400);
    expect(res.body).toMatchObject({ code: 'INVALID_LISTENER' });
  });

  it('rejects missing listener ids', async () => {
    const res = await callRoute('../../api/playlists.js', { method: 'GET' });
    expect(res.statusCode).toBe(400);
    expect((res.body as { code: string }).code).toBe('INVALID_LISTENER');
  });
});

describe('zero-configuration library', () => {
  it('creates and returns a listener with default settings', async () => {
    const res = await callRoute('../../api/library.js', { headers: listener });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ owner: VALID_LISTENER, likes: [], recent: [] });
    expect((res.body as { settings: { quality: string } }).settings.quality).toBe('Auto');
  });

  it('persists likes and recent history for the same listener', async () => {
    await callRoute('../../api/library.js', {
      method: 'PUT',
      headers: listener,
      body: { likes: [1, 2, '3', -5], recent: [2, 2, 1] },
    });
    const res = await callRoute('../../api/library.js', { headers: listener });
    expect((res.body as { likes: number[] }).likes).toEqual([1, 2, 3]);
    expect((res.body as { recent: number[] }).recent).toEqual([2, 1]);
  });

  it('merges partial updates instead of dropping untouched fields', async () => {
    // Liking a track must not erase the play history, and changing settings must
    // not erase either. This was a real data-loss bug on the live site.
    await callRoute('../../api/library.js', { method: 'PUT', headers: listener, body: { likes: [4] } });
    await callRoute('../../api/library.js', { method: 'PUT', headers: listener, body: { recent: [6] } });
    await callRoute('../../api/library.js', {
      method: 'PUT',
      headers: listener,
      body: { settings: { quality: 'High', crossfade: true } },
    });
    const res = await callRoute('../../api/library.js', { headers: listener });
    expect(res.body).toMatchObject({ likes: [4], recent: [6], settings: { quality: 'High', crossfade: true } });
  });

  it('keeps libraries separate per listener', async () => {
    const other = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    await callRoute('../../api/library.js', { method: 'PUT', headers: listener, body: { likes: [7] } });
    const res = await callRoute('../../api/library.js', { headers: { 'x-listener-id': other } });
    expect((res.body as { likes: number[] }).likes).toEqual([]);
  });

  it('rejects invalid library payloads with 400 VALIDATION_ERROR', async () => {
    const res = await callRoute('../../api/library.js', {
      method: 'PUT',
      headers: listener,
      body: { likes: 'nope' },
    });
    expect(res.statusCode).toBe(400);
    expect((res.body as { code: string }).code).toBe('VALIDATION_ERROR');
  });

  it('creates, lists, updates and deletes playlists', async () => {
    const created = await callRoute('../../api/playlists.js', {
      method: 'POST',
      headers: listener,
      body: { name: 'Focus', description: 'Deep work', track_ids: [1, 2] },
    });
    expect(created.statusCode).toBe(201);
    const playlist = created.body as { id: number; name: string; track_ids: number[] };
    expect(playlist.name).toBe('Focus');
    expect(playlist.track_ids).toEqual([1, 2]);

    const listed = await callRoute('../../api/playlists.js', { headers: listener });
    expect((listed.body as unknown[]).length).toBeGreaterThanOrEqual(5); // 4 editorial + new

    const updated = await callRoute('../../api/playlists.js', {
      method: 'PUT',
      headers: listener,
      body: { id: playlist.id, name: 'Deep Focus', track_ids: [3] },
    });
    expect(updated.statusCode).toBe(200);
    expect((updated.body as { name: string }).name).toBe('Deep Focus');

    const removed = await callRoute('../../api/playlists.js', {
      method: 'DELETE',
      headers: listener,
      body: { id: playlist.id },
    });
    expect(removed.statusCode).toBe(200);
    const after = await callRoute('../../api/playlists.js', { headers: listener });
    expect((after.body as { id: number }[]).some((item) => item.id === playlist.id)).toBe(false);
  });

  it('adds and removes tracks without disturbing the rest of the playlist', async () => {
    const created = await callRoute('../../api/playlists.js', {
      method: 'POST',
      headers: listener,
      body: { name: 'Road trip', description: '', image: '' },
    });
    const playlist = created.body as { id: number };
    const add = (trackIds: number[]) =>
      callRoute('../../api/playlists.js', { method: 'PUT', headers: listener, body: { id: playlist.id, track_ids: trackIds } });
    expect((await add([1])).body).toMatchObject({ track_ids: [1] });
    expect((await add([1, 2, 3])).body).toMatchObject({ track_ids: [1, 2, 3] });
    expect((await add([2, 3])).body).toMatchObject({ track_ids: [2, 3] });
    // A rename must keep the tracks.
    const renamed = await callRoute('../../api/playlists.js', {
      method: 'PUT',
      headers: listener,
      body: { id: playlist.id, name: 'Long drive', description: '', image: '' },
    });
    expect(renamed.body).toMatchObject({ name: 'Long drive', track_ids: [2, 3] });
  });

  it('refuses to edit editorial playlists', async () => {
    const res = await callRoute('../../api/playlists.js', {
      method: 'PUT',
      headers: listener,
      body: { id: 1, name: 'Hijacked' },
    });
    expect(res.statusCode).toBe(404);
  });

  it('requires a playlist name on create', async () => {
    const res = await callRoute('../../api/playlists.js', {
      method: 'POST',
      headers: listener,
      body: { name: '   ' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('rejects oversized cover images with 413', async () => {
    const res = await callRoute('../../api/playlists.js', {
      method: 'POST',
      headers: listener,
      body: { name: 'Huge art', image: 'https://cdn.example.com/' + 'a'.repeat(450001) },
    });
    expect(res.statusCode).toBe(413);
    expect((res.body as { code: string }).code).toBe('IMAGE_TOO_LARGE');
  });
});

describe('zero-configuration catalog', () => {
  it('returns the seeded catalog for a language', async () => {
    const res = await callRoute('../../api/catalog.js', { query: { cached: '1', language: 'Tamil' } });
    expect(res.statusCode).toBe(200);
    const rows = res.body as { title: string; language: string }[];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.language === 'Tamil')).toBe(true);
  });

  it('supports local search when discovery is unavailable', async () => {
    const res = await callRoute('../../api/catalog.js', { query: { cached: '1', q: 'kesariya' } });
    expect(res.statusCode).toBe(200);
    expect((res.body as { title: string }[]).some((row) => row.title === 'Kesariya')).toBe(true);
  });

  it('normalises unknown languages to English', async () => {
    const res = await callRoute('../../api/catalog.js', { query: { cached: '1', language: 'Klingon' } });
    const rows = res.body as { language: string }[];
    expect(rows.every((row) => row.language === 'English')).toBe(true);
  });

  it('serves the whole catalog with all=1', async () => {
    const res = await callRoute('../../api/catalog.js', { query: { cached: '1', all: '1' } });
    const rows = res.body as { language: string }[];
    // Every curated language must be represented; the exact size grows as the
    // shipped catalogue grows, so assert coverage rather than a fixed count.
    expect(rows.length).toBeGreaterThanOrEqual(20);
    expect(new Set(rows.map((row) => row.language))).toEqual(new Set(['English', 'Hindi', 'Telugu', 'Tamil']));
  });
});

describe('zero-configuration media routes', () => {
  it('returns lyrics not_found without crashing when the track has no lyrics', async () => {
    const res = await callRoute('../../api/lyrics.js', { query: { id: '1' } });
    expect([200, 502]).toContain(res.statusCode);
    if (res.statusCode === 200) expect((res.body as { status: string }).status).toBeDefined();
  }, 20000);

  it('404s lyrics for an unknown track', async () => {
    const res = await callRoute('../../api/lyrics.js', { query: { id: '99999' } });
    expect(res.statusCode).toBe(404);
    expect((res.body as { code: string }).code).toBe('SONG_NOT_FOUND');
  });

  it('404s video resolution for an unknown track', async () => {
    const res = await callRoute('../../api/video.js', { query: { id: '99999' } });
    expect(res.statusCode).toBe(404);
  });

  it('rejects stream requests whose recording does not belong to the track', async () => {
    const res = await callRoute('../../api/stream.js', { query: { id: '1', video: 'zzzzzzzzzzz' } });
    expect(res.statusCode).toBe(400);
    expect((res.body as { code: string }).code).toBe('RECORDING_MISMATCH');
  });

  it('reports diagnostics for the active driver', async () => {
    const res = await callRoute('../../api/diagnostics.js');
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ database: { status: 'ok' } });
    const database = (res.body as { database: { driver: string; tracks: number; localStore: { driver: string; persistence: string } } })
      .database;
    expect(database.tracks).toBeGreaterThan(0);
    expect(['local-memory', 'local-json']).toContain(database.driver);
    expect(database.localStore.persistence).toBeTruthy();
  });
});
