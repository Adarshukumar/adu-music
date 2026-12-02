import type { Plugin } from 'vite';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * Local development adapter that mounts the Vercel-style serverless functions
 * in /api on the Vite dev server, so the whole product (UI + API) runs on a
 * single port during development and in the Arena preview.
 *
 * It only emulates the small slice of the Vercel request/response contract the
 * handlers use: req.query, req.body, res.status(), res.json().
 */
export function vercelApiPlugin(): Plugin {
  return {
    name: 'adu-local-vercel-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url || '/', 'http://local.dev');
        if (!url.pathname.startsWith('/api/')) return next();

        const route = url.pathname.slice('/api/'.length).replace(/\/+$/, '');
        if (!/^[a-z0-9-]+$/i.test(route)) return next();

        const file = path.join(process.cwd(), 'api', `${route}.js`);
        if (!existsSync(file)) return next();
        let handler: (req: unknown, res: unknown) => unknown;
        try {
          const mod = await import(pathToFileURL(file).href);
          handler = mod.default;
          if (typeof handler !== 'function') return next();
        } catch (error) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(
            JSON.stringify({
              error: `API route /api/${route} failed to initialise: ${(error as Error)?.message || error}. Check your environment variables (see .env.example).`,
            })
          );
          return;
        }

        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(Buffer.from(chunk));
          const raw = Buffer.concat(chunks).toString('utf8');
          let body: unknown;
          if (raw) {
            try {
              body = JSON.parse(raw);
            } catch {
              body = raw;
            }
          }

          const query: Record<string, string> = {};
          url.searchParams.forEach((value, key) => {
            query[key] = value;
          });

          const vercelReq = Object.assign(req, { query, body });
          const vercelRes = Object.assign(res, {
            status(code: number) {
              res.statusCode = code;
              return vercelRes;
            },
            json(payload: unknown) {
              if (!res.headersSent) res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(JSON.stringify(payload));
              return vercelRes;
            },
          });

          await handler(vercelReq, vercelRes);
        } catch (error) {
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
          }
          res.end(JSON.stringify({ error: (error as Error)?.message || 'Local API adapter failure' }));
        }
      });
    },
  };
}