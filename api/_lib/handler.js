import { cors } from './identity.js';
import { sendError } from './errors.js';

/**
 * Wrap a route implementation with the shared HTTP contract:
 *   • CORS preflight handling
 *   • JSON error responses (ConfigError → 503, ApiError → its status, else 500)
 *   • no caching of API responses by default
 *
 * Usage:
 *   export default route({
 *     GET: async (req, res) => res.status(200).json(await doWork(req)),
 *   });
 */
export function route(methods) {
  return async function handler(req, res) {
    if (cors(req, res)) return res.status(204).end();
    const method = String(req.method || 'GET').toUpperCase();
    const action = methods[method];
    if (!action) {
      res.setHeader('Allow', Object.keys(methods).join(', '));
      return res.status(405).json({ error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' });
    }
    if (!res.getHeader('Cache-Control')) res.setHeader('Cache-Control', 'no-store');
    try {
      return await action(req, res);
    } catch (error) {
      console.error(`${req.url || 'api'}:`, error?.message || error);
      return sendError(res, error);
    }
  };
}