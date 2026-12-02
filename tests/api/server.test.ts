import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ChildProcess } from 'node:child_process';
import { describe, expect, it, beforeAll, afterAll } from 'vitest';

/**
 * Boots the self-hosted production server against the existing dist/ build and
 * checks the deployment contract: SPA shell, static assets, API 404/503 JSON.
 */
const PORT = 4319;
let server: ChildProcess | undefined;
const base = `http://127.0.0.1:${PORT}`;

async function waitForServer(url: string, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status) return res;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw new Error('server did not start in time');
}

beforeAll(async () => {
  server = spawn(process.execPath, ['server.mjs'], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(PORT), DATA_DIR: mkdtempSync(join(tmpdir(), 'adu-server-')) },
    stdio: 'ignore',
  });
  await waitForServer(`${base}/`);
}, 30000);

afterAll(() => {
  server?.kill('SIGTERM');
});

describe('self-hosted production server', () => {
  it('serves the SPA shell with a 200 and the app root', async () => {
    const res = await fetch(`${base}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    const html = await res.text();
    expect(html).toContain('<div id="root">');
    expect(html).toContain('adu');
  });

  it('serves hashed JS assets with immutable caching', async () => {
    const shell = await (await fetch(`${base}/`)).text();
    const asset = shell.match(/\/assets\/[^"']+\.js/)?.[0];
    expect(asset).toBeTruthy();
    const res = await fetch(base + asset);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('javascript');
    expect(res.headers.get('cache-control')).toContain('immutable');
  });

  it('falls back to the SPA shell for client-side routes', async () => {
    const res = await fetch(`${base}/liked`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<div id="root">');
  });

  it('answers unknown API routes with JSON 404, never HTML', async () => {
    const res = await fetch(`${base}/api/does-not-exist`);
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toHaveProperty('error');
  });

  it('serves a working zero-configuration library over HTTP', async () => {
    const res = await fetch(`${base}/api/library`, {
      headers: { 'X-Listener-Id': '3f0c1a7e-9b2d-4c5e-8f1a-2b3c4d5e6f70' },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.owner).toBe('3f0c1a7e-9b2d-4c5e-8f1a-2b3c4d5e6f70');
    expect(Array.isArray(body.likes)).toBe(true);
  });

  it('serves the seeded catalogue over HTTP without any configuration', async () => {
    const res = await fetch(`${base}/api/catalog?cached=1&language=English`);
    expect(res.status).toBe(200);
    const rows = await res.json();
    expect(Array.isArray(rows)).toBe(true);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row: { language: string }) => row.language === 'English')).toBe(true);
  });

  it('serves an SVG favicon from /public', async () => {
    const res = await fetch(`${base}/favicon.svg`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('svg');
  });

  it('blocks path traversal attempts', async () => {
    const res = await fetch(`${base}/../package.json`, { redirect: 'manual' });
    expect([200, 400, 403, 404]).toContain(res.status);
    const body = await res.text();
    expect(body).not.toContain('"vite-react-ts-fullstack"');
  });
});
