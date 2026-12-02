/**
 * Zero-configuration store.
 * -------------------------
 * adu is a personal music space, not a multi-tenant SaaS. Deployments without
 * Supabase credentials must still browse, search, play, like, build playlists
 * and keep history — so this module emulates exactly the slice of the Supabase
 * client the API uses.
 *
 * Two layers, on purpose:
 *
 *  1. An in-memory Map that is always the source of truth for the running
 *     instance. It never throws, never needs a writable filesystem, and is
 *     fully populated at import time.
 *  2. Optional disk persistence in `DATA_DIR`, best effort. Serverless
 *     filesystems are read-only apart from /tmp and can be cold, so a failed
 *     write must never break a request. On Vercel we deliberately run
 *     memory-only: instances are short-lived and a shared file would be stale.
 *
 * Contract: `{ data, error, count }` shapes identical to
 * @supabase/supabase-js, including chained filters and single/maybeSingle.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import catalogDocument from '../data/catalog.json' with { type: 'json' };

/** Tables emulated by the in-process store. */
const TABLES = ['lf_tracks', 'lf_listeners', 'lf_playlists', 'lf_media', 'lf_feed_cache'];

/** Starter catalogue, replaced in place by the shipped JSON document. */
const seedDocument = { tracks: [], playlists: [] };

function hydrateSeed(document) {
  if (!document || !Array.isArray(document.tracks)) return;
  if (Array.isArray(document.tracks)) seedDocument.tracks = document.tracks;
  if (Array.isArray(document.playlists)) seedDocument.playlists = document.playlists;
}

function seedTracks() {
  return seedDocument.tracks.map((track) => ({ ...track }));
}

function seedPlaylists() {
  return seedDocument.playlists.map((playlist) => ({ ...playlist }));
}

hydrateSeed(catalogDocument);

/* --------------------------------------------------------- memory + disk */

/**
 * Memory is authoritative. Vercel functions have a read-only bundle and
 * ephemeral /tmp, so we never rely on disk there.
 */
const memory = new Map();
const diskEnabled = !process.env.VERCEL && !process.env.AWS_LAMBDA_FUNCTION_NAME;
const dataDir = () => process.env.DATA_DIR || join(process.cwd(), '.data');

function storageFile(name) {
  return join(dataDir(), `${name}.json`);
}

/** Best-effort persistence; a failure must never break a request. */
function persist(name, rows) {
  if (!diskEnabled) return;
  try {
    mkdirSync(dataDir(), { recursive: true });
    writeFileSync(storageFile(name), JSON.stringify(rows));
  } catch {
    /* read-only or cold filesystem — memory still holds the data */
  }
}

function load(name) {
  if (memory.has(name)) return memory.get(name);
  let rows = [];
  if (diskEnabled) {
    try {
      const parsed = JSON.parse(readFileSync(storageFile(name), 'utf8'));
      if (Array.isArray(parsed)) rows = parsed;
    } catch {
      /* no file yet, or unreadable — fall through to the seed */
    }
  }
  memory.set(name, rows);
  return rows;
}

function save(name, rows) {
  memory.set(name, rows);
  persist(name, rows);
}

function seed() {
  if (!load('lf_tracks').length) save('lf_tracks', seedTracks());
  if (!load('lf_playlists').length) save('lf_playlists', seedPlaylists());
  for (const name of TABLES) load(name);
}

seed();

/* -------------------------------------------------------------- querying */

let chain = Promise.resolve();
function mutate(fn) {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
}

function matches(row, filters) {
  return filters.every(({ column, op, value }) => {
    const current = row[column];
    if (op === 'eq') return current === value;
    if (op === 'in') return Array.isArray(value) && value.includes(current);
    if (op === 'like') {
      const pattern = `^${String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*')}$`;
      return typeof current === 'string' && new RegExp(pattern, 'i').test(current);
    }
    return true;
  });
}

class Query {
  constructor(table) {
    this.table = table;
    this.filters = [];
    this.orders = [];
    this.max = null;
    this.action = 'select';
    this.payload = null;
    this.columns = '*';
    this.countOnly = false;

  }

  select(columns = '*', options = {}) {
    this.columns = columns;
    if (options.count) this.countOnly = true;
    if (options.head === false) this.countOnly = false;
    return this;
  }
  eq(column, value) {
    this.filters.push({ column, op: 'eq', value });
    return this;
  }
  in(column, value) {
    this.filters.push({ column, op: 'in', value });
    return this;
  }
  like(column, value) {
    this.filters.push({ column, op: 'like', value });
    return this;
  }
  or(expression) {
    this.filters.push({ column: '__or', op: 'or', value: expression });
    return this;
  }
  order(column, { ascending = true } = {}) {
    this.orders = [{ column, ascending }];
    return this;
  }
  limit(max) {
    this.max = max;
    return this;
  }
  maybeSingle() {
    this.mode = 'maybe';
    return this;
  }
  single() {
    this.mode = 'one';
    return this;
  }
  insert(payload) {
    this.action = 'insert';
    this.payload = payload;
    return this;
  }
  update(payload) {
    this.action = 'update';
    this.payload = payload;
    return this;
  }
  upsert(payload) {
    this.action = 'upsert';
    this.payload = payload;
    return this;
  }
  delete() {
    this.action = 'delete';
    return this;
  }

  rows() {
    const plain = this.filters.filter((filter) => filter.column !== '__or');
    const or = this.filters.find((filter) => filter.column === '__or');
    return load(this.table).filter((row) => {
      if (!matches(row, plain)) return false;
      if (!or) return true;
      return or.value.split(',').some((clause) => {
        const [column, , value] = clause.split('.');
        return String(row[column]) === value;
      });
    });
  }

  async run() {
    if (this.action === 'select') {
      let rows = this.rows();
      for (const { column, ascending } of this.orders) {
        rows = [...rows].sort((a, b) => (a[column] > b[column] ? 1 : a[column] < b[column] ? -1 : 0) * (ascending ? 1 : -1));
      }
      if (this.max) rows = rows.slice(0, this.max);
      const count = rows.length;
      if (this.countOnly) return { data: null, error: null, count };
      if (this.mode === 'one' && !rows.length) {
        return { data: null, error: { message: 'No rows returned', code: 'PGRST116' }, count };
      }
      if (this.mode) return { data: rows[0] || null, error: null, count };
      return { data: rows, error: null, count };
    }

    return mutate(() => {
      const current = load(this.table);
      const nextId = () => current.reduce((max, row) => Math.max(max, Number(row.id) || 0), 0) + 1;
      const plain = this.filters.filter((filter) => filter.column !== '__or');
      let result = null;

      if (this.action === 'insert') {
        const incoming = Array.isArray(this.payload) ? this.payload : [this.payload];
        const created = incoming.map((row) => ({ id: row.id ?? nextId(), ...row }));
        save(this.table, [...current, ...created]);
        result = Array.isArray(this.payload) ? created : created[0];
      }

      if (this.action === 'update') {
        const updated = [];
        const rows = current.map((row) => {
          if (!matches(row, plain)) return row;
          const merged = { ...row, ...this.payload };
          updated.push(merged);
          return merged;
        });
        save(this.table, rows);
        result = Array.isArray(this.payload) ? updated : updated[0] || null;
      }

      if (this.action === 'upsert') {
        const incoming = Array.isArray(this.payload) ? this.payload : [this.payload];
        const key =
          this.table === 'lf_media' ? 'track_id' : this.table === 'lf_listeners' ? 'owner' : this.table === 'lf_feed_cache' ? 'language' : 'id';
        const rows = [...current];
        const written = [];
        for (const patch of incoming) {
          const index = rows.findIndex((row) => row[key] === patch[key]);
          if (index >= 0) {
            rows[index] = { ...rows[index], ...patch };
            written.push(rows[index]);
          } else {
            const created = { id: patch.id ?? nextId(), ...patch };
            rows.push(created);
            written.push(created);
          }
        }
        save(this.table, rows);
        result = Array.isArray(this.payload) ? written : written[0];
      }

      if (this.action === 'delete') {
        save(this.table, current.filter((row) => !matches(row, plain)));
        result = null;
      }

      if (this.mode === 'one' && !result) {
        return { data: null, error: { message: 'No rows returned', code: 'PGRST116' }, count: 0 };
      }
      if (this.mode) return { data: Array.isArray(result) ? result[0] || null : result, error: null };
      return {
        data: Array.isArray(result) ? result : result ? [result] : null,
        error: null,
        count: Array.isArray(result) ? result.length : result ? 1 : 0,
      };
    });
  }

  then(resolve, reject) {
    return this.run().then(resolve, reject);
  }
}

export function createLocalClient() {
  seed();
  return {
    from: (table) => new Query(table),
    rpc: async () => ({ data: null, error: { message: 'rpc is not supported by the local store' } }),
  };
}

/** Introspection used by /api/diagnostics. */
export function localStoreInfo() {
  seed();
  return {
    driver: 'local-memory',
    tracks: load('lf_tracks').length,
    playlists: load('lf_playlists').length,
    persistence: diskEnabled ? 'memory + disk backup' : 'memory only (serverless)',
  };
}

/** Used by tests to prove cold starts never lose configuration. */
export function resetLocalStore() {
  memory.clear();
  seed();
}
