import { createClient } from '@supabase/supabase-js';
import { createLocalClient } from './local-store.js';
import { triggerRestore } from './db-wake.js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
let supabase = createLocalClient();
export let databaseDriver = 'local-memory';

function createRemoteClient() {
  return createClient(url, key, {
    global: {
      fetch: async (requestUrl, options = {}) => {
        const timeout = AbortSignal.timeout(8000);
        const signal = options.signal
          ? AbortSignal.any([options.signal, timeout])
          : timeout;
        const response = await fetch(requestUrl, { ...options, signal });
        if (!response.ok && response.status >= 500) triggerRestore();
        return response;
      },
    },
  });
}

// A catalog should still render when Supabase is not configured, paused, or
// missing its schema. Select Supabase only after confirming every table the API
// needs exists and is reachable; otherwise use the bundled, seeded store.
if (url && key) {
  try {
    const remote = createRemoteClient();
    const checks = await Promise.all([
      remote.from('lf_tracks').select('id').limit(1),
      remote.from('lf_listeners').select('owner').limit(1),
      remote.from('lf_playlists').select('id').limit(1),
      remote.from('lf_media').select('track_id').limit(1),
      remote.from('lf_feed_cache').select('language').limit(1),
    ]);
    if (checks.every(({ error }) => !error)) {
      supabase = remote;
      databaseDriver = 'supabase';
    } else {
      console.warn('Supabase schema is not ready; using the bundled local catalog.');
    }
  } catch (error) {
    console.warn('Supabase is unreachable; using the bundled local catalog:', error.message);
  }
}

export default supabase;
