import { createClient } from '@supabase/supabase-js';
import { triggerRestore } from './db-wake.js';
import { isDatabaseConfigured } from './_lib/errors.js';
import { createLocalClient } from './_lib/local-store.js';

let client;
let clientKey;

/**
 * Data client.
 *
 * When Supabase credentials are configured we use Supabase (durable,
 * multi-instance). Otherwise we fall back to the zero-configuration local
 * store so a fresh clone or a preview deployment is fully usable: discovery,
 * playback, likes, history and playlists all work without any setup.
 *
 * The Supabase client is created lazily so a missing/invalid URL surfaces as a
 * handled query error instead of crashing the serverless function at import.
 */
function getClient() {
  // Re-create the client when the backing configuration changes (different
  // credentials or a different local data directory), so long-lived processes
  // and test suites never read through a stale cache.
  const key = isDatabaseConfigured()
    ? `supabase:${process.env.NEXT_PUBLIC_SUPABASE_URL}`
    : `local:${process.env.DATA_DIR || ''}`;
  if (client && clientKey === key) return client;
  clientKey = key;
  if (!isDatabaseConfigured()) {
    client = createLocalClient();
    return client;
  }
  client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    global: {
      fetch: async (url, options) => {
        const res = await fetch(url, options);
        if (!res.ok && res.status >= 500) triggerRestore();
        return res;
      },
    },
  });
  return client;
}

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
