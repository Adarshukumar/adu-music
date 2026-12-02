import { createClient } from '@supabase/supabase-js';
import { triggerRestore } from './db-wake.js';
import { ConfigError, isDatabaseConfigured } from './_lib/errors.js';

let client;

function getClient() {
  if (client) return client;
  if (!isDatabaseConfigured()) {
    throw new ConfigError();
  }
  client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    {
      global: {
        fetch: async (url, options) => {
          const res = await fetch(url, options);
          if (!res.ok && res.status >= 500) triggerRestore();
          return res;
        },
      },
    }
  );
  return client;
}

/**
 * Lazy Supabase client.
 *
 * createClient() throws synchronously when the URL/key are missing, which used
 * to crash every serverless function at import time and return an opaque 500.
 * The proxy defers that work until the first query, so handlers can catch the
 * ConfigError and respond with a clear 503 JSON message instead.
 */
const supabase = new Proxy(
  {},
  {
    get(_target, property) {
      const instance = getClient();
      const value = instance[property];
      return typeof value === 'function' ? value.bind(instance) : value;
    },
  }
);

export { isDatabaseConfigured };
export default supabase;