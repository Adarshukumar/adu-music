/**
 * adu production server
 * --------------------
 * Serves the built Vite app (./dist) and mounts the Vercel-style serverless
 * functions from ./api on the same origin. This is what "deploy on our server"
 * means for adu: one Node process, one port, UI + API together.
 *
 *   npm run build
 *   npm run serve          # defaults to PORT=3000
 *
 * Environment variables (see .env.example):
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *   FULLSTACK_PROJECT_REF / FULLSTACK_RESTORE_API_URL (optional)
 */
import http from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(root, 'dist');
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const handlerCache = new Map();
async function loadHandler(route) {
  if (handlerCache.has(route)) return handlerCache.get(route);
  const file = path.join(root, 'api', `${route}.js`);
  if (!existsSync(file)) return null;
  const mod = await import(pathToFileURL(file).href);
  const handler = typeof mod.default === 'function' ? mod.default : null;
  handlerCache.set(route, handler);
  return handler;
}

function sendJson(res, status, payload) {
  if (res.headersSent) return res.end();
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

async function handleApi(req, res, url) {
  const route = url.pathname.slice('/api/'.length).replace(/\/+$/, '');
  if (!/^[a-z0-9-]+$/i.test(route)) return sendJson(res, 404, { error: 'Not found' });
  let handler;
  try {
    handler = await loadHandler(route);
  } catch (error) {
    return sendJson(res, 500, {
      error: `API route /api/${route} failed to initialise: ${error?.message || error}. Check your environment variables (see .env.example).`,
    });
  }
  if (!handler) return sendJson(res, 404, { error: 'Not found' });

  const chunks = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  const raw = Buffer.concat(chunks).toString('utf8');
  let body;
  if (raw) {
    try {
      body = JSON.parse(raw);
    } catch {
      body = raw;
    }
  }
  const query = {};
  url.searchParams.forEach((value, key) => {
    query[key] = value;
  });

  const vercelReq = Object.assign(req, { query, body });
  const vercelRes = Object.assign(res, {
    status(code) {
      res.statusCode = code;
      return vercelRes;
    },
    json(payload) {
      sendJson(res, res.statusCode || 200, payload);
      return vercelRes;
    },
  });
  await handler(vercelReq, vercelRes);
}

function serveFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const immutable = filePath.includes(`${path.sep}assets${path.sep}`);
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);

    if (!existsSync(dist)) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('adu is not built yet. Run: npm run build');
    }

    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Bad request');
    }
    // Resolve inside dist and refuse anything that escapes it.
    const filePath = path.resolve(dist, `.${path.sep}${path.normalize(pathname)}`);
    const insideDist = filePath === dist || filePath.startsWith(dist + path.sep);
    if (insideDist && existsSync(filePath) && statSync(filePath).isFile()) {
      return serveFile(res, filePath);
    }
    // SPA fallback: every unknown route renders the app shell.
    return serveFile(res, path.join(dist, 'index.html'));
  } catch (error) {
    if (!res.headersSent) sendJson(res, 500, { error: error?.message || 'Server error' });
    else res.end();
  }
});

server.listen(port, host, () => {
  console.log(`adu is live on http://${host}:${port}`);
});