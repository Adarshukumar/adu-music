/**
 * Typed errors shared by the serverless API.
 *
 * Handlers historically returned a bare 500 for every failure. These helpers
 * let the API distinguish "the deployment is not configured yet" (503) from a
 * real upstream failure (502) and from a bad client request (400), while always
 * answering with JSON the browser can display.
 */

export class ApiError extends Error {
  constructor(message, { status = 500, code = 'INTERNAL_ERROR', cause } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    if (cause) this.cause = cause;
  }
}

export class ConfigError extends ApiError {
  constructor(message = 'The music backend is not configured yet. Add the Supabase environment variables and redeploy.') {
    super(message, { status: 503, code: 'BACKEND_NOT_CONFIGURED' });
    this.name = 'ConfigError';
  }
}

/** True when the Supabase credentials needed by the API are present. */
export function isDatabaseConfigured(env = process.env) {
  return Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

/** Send a consistent JSON error response from any handler. */
export function sendError(res, error, fallback = 'Something went wrong. Please try again.') {
  if (res.headersSent) return res.end();
  const status = Number(error?.status) || 500;
  const payload = {
    error: error?.message || fallback,
    code: error?.code || (status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_FAILED'),
  };
  return res.status(status).json(payload);
}