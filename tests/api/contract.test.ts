import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createReq, createRes, VALID_LISTENER } from '../helpers/mock-vercel';

/**
 * Contract tests for the shared serverless API layer.
 * These run with NO Supabase credentials present, which must produce a clear
 * JSON 503 instead of an import-time crash or an opaque 500.
 */
const saved = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };

beforeEach(() => {
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
});

afterEach(() => {
  if (saved.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  else process.env.NEXT_PUBLIC_SUPABASE_URL = saved.url;
  if (saved.key === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = saved.key;
});

async function callRoute(path: string, reqInit: Parameters<typeof createReq>[1] = {}) {
  const mod = await import(path);
  const handler = mod.default as (req: unknown, res: unknown) => Promise<unknown>;
  const req = createReq('/api/' + path, reqInit);
  const res = createRes();
  await handler(req, res);
  return res;
}

const databaseBackedRoutes = [
  '../../api/catalog.js',
  '../../api/feed.js',
  '../../api/library.js',
  '../../api/playlists.js',
  '../../api/diagnostics.js',
];

describe('API contract: unconfigured database', () => {
  for (const routePath of databaseBackedRoutes) {
    it(`${routePath.split('/').pop()} answers 503 BACKEND_NOT_CONFIGURED with JSON`, async () => {
      const res = await callRoute(routePath, { headers: { 'x-listener-id': VALID_LISTENER } });
      expect(res.statusCode).toBe(503);
      expect(res.headers['content-type']).toBeUndefined(); // set by the platform adapter
      expect(res.body).toMatchObject({ code: 'BACKEND_NOT_CONFIGURED' });
      expect(typeof (res.body as { error: string }).error).toBe('string');
    });
  }

  it('CORS preflight is answered with 204 and the listener header allowed', async () => {
    const res = await callRoute('../../api/library.js', { method: 'OPTIONS' });
    expect(res.statusCode).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(res.headers['access-control-allow-headers']).toContain('X-Listener-Id');
  });

  it('unsupported methods get 405 with an Allow header', async () => {
    const res = await callRoute('../../api/catalog.js', { method: 'DELETE' });
    expect(res.statusCode).toBe(405);
    expect(res.headers.allow).toContain('GET');
    expect(res.body).toMatchObject({ code: 'METHOD_NOT_ALLOWED' });
  });

  it('invalid listener ids fail fast with 400 before touching the database', async () => {
    const res = await callRoute('../../api/library.js', { headers: { 'x-listener-id': 'not-a-uuid' } });
    expect(res.statusCode).toBe(400);
    expect(res.body).toMatchObject({ code: 'INVALID_LISTENER' });
  });

  it('missing listener ids are rejected as well', async () => {
    const res = await callRoute('../../api/playlists.js', { method: 'GET' });
    expect(res.statusCode).toBe(400);
    expect((res.body as { code: string }).code).toBe('INVALID_LISTENER');
  });

  it('API responses are marked no-store', async () => {
    const res = await callRoute('../../api/library.js', { headers: { 'x-listener-id': VALID_LISTENER } });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('video route validates the track lookup against the database first', async () => {
    const res = await callRoute('../../api/video.js', { query: { id: '1' } });
    expect(res.statusCode).toBe(503);
    expect((res.body as { code: string }).code).toBe('BACKEND_NOT_CONFIGURED');
  });

  it('lyrics route requires a database-backed track', async () => {
    const res = await callRoute('../../api/lyrics.js', { query: { id: '1' } });
    expect(res.statusCode).toBe(503);
  });
});
