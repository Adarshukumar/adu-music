import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createReq, createRes } from '../helpers/mock-vercel';

/**
 * Regression tests for the production bug where `/api/feed` answered 503 and
 * the UI showed "Live discovery is temporarily unavailable" on a healthy
 * deployment. The feed must always be able to answer from the shipped
 * catalogue, with no network and no credentials.
 */
const saved = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL,
  key: process.env.SUPABASE_SERVICE_ROLE_KEY,
  dataDir: process.env.DATA_DIR,
};

beforeEach(() => {
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'adu-feed-'));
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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function callFeed(query: Record<string, string>) {
  const mod = await import('../../api/feed.js');
  const req = createReq('/api/feed', { query });
  const res = createRes();
  await mod.default(req, res);
  return res;
}

describe('/api/feed with no network and no credentials', () => {
  beforeEach(() => {
    // Simulate a deployment that cannot reach YouTube at all.
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('fetch failed'))));
  });

  it.each(['English', 'Hindi', 'Telugu', 'Tamil'])('serves the saved %s catalogue with 200', async (language) => {
    const res = await callFeed({ language });
    expect(res.statusCode).toBe(200);
    const body = res.body as { tracks: unknown[]; playlists: unknown[]; track_ids: number[]; provider: string };
    expect(Array.isArray(body.tracks)).toBe(true);
    expect(body.tracks.length).toBeGreaterThan(0);
    expect(body.playlists.length).toBeGreaterThan(0);
    expect(body.track_ids).toEqual((body.tracks as { id: number }[]).map((track) => track.id));
    expect(body.provider).toBe('Saved catalogue');
  });

  it('answers immediately instead of waiting on discovery', async () => {
    const started = Date.now();
    await callFeed({ language: 'Hindi' });
    expect(Date.now() - started).toBeLessThan(1500);
  });

  it('never returns 503 for a supported language', async () => {
    for (const language of ['English', 'Hindi', 'Telugu', 'Tamil']) {
      const res = await callFeed({ language });
      expect(res.statusCode).not.toBe(503);
    }
  });

  it('falls back to English for an unsupported language', async () => {
    const res = await callFeed({ language: 'Klingon' });
    expect(res.statusCode).toBe(200);
    expect((res.body as { language: string }).language).toBe('English');
  });
});

describe('cold starts', () => {
  it('a fresh module instance still has the catalogue (no writable disk needed)', async () => {
    // No network either, exactly like a cold serverless instance behind a
    // restricted egress policy.
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('fetch failed'))));
    // Point DATA_DIR inside a regular file, so every write fails with ENOTDIR
    // (a stand-in for the read-only filesystem of a serverless bundle).
    const blocker = join(mkdtempSync(join(tmpdir(), 'adu-ro-')), 'not-a-directory');
    writeFileSync(blocker, '');
    process.env.DATA_DIR = join(blocker, 'data');
    vi.resetModules();
    const res = await callFeed({ language: 'Hindi' });
    expect(res.statusCode).toBe(200);
    expect((res.body as { tracks: unknown[] }).tracks.length).toBeGreaterThan(0);
  });
});

describe('shipped catalogue integrity', () => {
  it('every seed track points at a distinct, well-formed YouTube video', async () => {
    const { readFileSync } = await import('node:fs');
    const doc = JSON.parse(readFileSync(new URL('../../api/data/catalog.json', import.meta.url), 'utf8')) as {
      tracks: { title: string; artist: string; source_url: string; image: string; language: string }[];
      playlists: { track_ids: number[] }[];
    };
    const ids = doc.tracks.map((track) => new URL(track.source_url).searchParams.get('v'));
    expect(ids).toHaveLength(doc.tracks.length);
    expect(new Set(ids).size).toBe(doc.tracks.length);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{11}$/);
    for (const track of doc.tracks) {
      expect(track.title.length).toBeGreaterThan(1);
      expect(track.artist.length).toBeGreaterThan(1);
      expect(track.image).toContain(new URL(track.source_url).searchParams.get('v'));
    }
    // The catalogue must cover all four curated languages out of the box.
    expect(new Set(doc.tracks.map((track) => track.language))).toEqual(
      new Set(['English', 'Hindi', 'Telugu', 'Tamil'])
    );
    expect(doc.playlists.length).toBeGreaterThanOrEqual(4);
  });
});

describe('playlist discovery parsing', () => {
  it('reads playlist ids from every shape YouTube Music returns', async () => {
    const { playlistFromItem } = await import('../../api/feed.js');
    const rich = playlistFromItem({
      id: 'PLabc123456',
      title: { text: 'Hindi Hits' },
      thumbnail: { contents: [{ url: 'https://i.ytimg.com/vi/x/hqdefault.jpg' }] },
    });
    const flat = playlistFromItem({ id: 'PLxyz987654', title: 'Tamil Mass', image: 'https://i.ytimg.com/vi/y/hqdefault.jpg' });
    const fromUrl = playlistFromItem({ source_url: 'https://music.youtube.com/playlist?list=PLqwe123456', title: 'Punjabi' });
    expect(rich).toMatchObject({ remote_id: 'PLabc123456', name: 'Hindi Hits' });
    expect(flat).toMatchObject({ remote_id: 'PLxyz987654', name: 'Tamil Mass' });
    expect(fromUrl).toMatchObject({ remote_id: 'PLqwe123456', name: 'Punjabi' });
    expect(playlistFromItem({ id: 'not-a-playlist', title: 'Nope' })).toBeNull();
  });
});
