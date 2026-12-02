import { ApiError } from './errors.js';

/**
 * Listener identity = the browser's random UUID from localStorage `lf-visitor`.
 *
 * It is an identifier, not a credential: there are no accounts in adu. We still
 * enforce a strict canonical UUID shape so malformed headers cannot be used to
 * probe or pollute the database, and we normalise case so a listener does not
 * accidentally fork their library by changing letter casing.
 */
const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export function normalizeListenerId(value) {
  if (typeof value !== 'string') return null;
  const id = value.trim().toLowerCase();
  return UUID_RE.test(id) ? id : null;
}

export async function identity(req) {
  const id = normalizeListenerId(req.headers['x-listener-id']);
  if (!id) {
    throw new ApiError('Invalid listener session. Reload the app to start a new listening space.', {
      status: 400,
      code: 'INVALID_LISTENER',
    });
  }
  return id;
}

export function cors(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Listener-Id');
  res.setHeader('Access-Control-Max-Age', '86400');
  return req.method === 'OPTIONS';
}