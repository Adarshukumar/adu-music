/**
 * Zero-configuration, in-process fallback store.
 * ----------------------------------------------
 * adu is a personal music space, not a multi-tenant SaaS. Deployments that do
 * not have Supabase credentials should still be able to browse, search, play,
 * like, build playlists and read history — so this module emulates exactly the
 * slice of the Supabase client the API uses, backed by files on disk.
 *
 * Design notes
 *  - Storage: one JSON document per table in `DATA_DIR` (default `.data/`).
 *    On Vercel the writable path is /tmp, so state is per-instance and
 *    ephemeral; that is intentional, and the moment real Supabase credentials
 *    are present this store is never constructed.
 *  - Concurrency: mutations are serialised through a single promise chain so
 *    concurrent requests cannot interleave read/modify/write cycles.
 *  - Contract: returns `{ data, error, count }` shapes identical to
 *    @supabase/supabase-js, including chained filters and single/maybeSingle.
 */
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const TABLES = ['lf_tracks', 'lf_listeners', 'lf_playlists', 'lf_media', 'lf_feed_cache'];

/** Default catalogue so a fresh deployment is never an empty page. */
function seedTracks() {
  const rows = [
    ['Kesariya', 'Arijit Singh', 'Brahmastra', 268, 'Hindi', 'dQw4w9WgXcQ'],
    ['Tum Hi Ho', 'Arijit Singh', 'Aashiqui 2', 262, 'Hindi', 'Umqb9KENgmk'],
    ['Channa Mereya', 'Arijit Singh', 'Ae Dil Hai Mushkil', 289, 'Hindi', '284Ov7ysmfA'],
    ['Apna Bana Le', 'Arijit Singh', 'Bhediya', 261, 'Hindi', 'ElZfdU54Cp8'],
    ['Raataan Lambiyan', 'Jubin Nautiyal', 'Shershaah', 230, 'Hindi', 'gvyUuxdRdR4'],
    ['Tera Hone Laga Hoon', 'Atif Aslam', 'Ajab Prem Ki Ghazab Kahani', 273, 'Hindi', 'rTuxQ4pJfBk'],
    ['Kun Faya Kun', 'A. R. Rahman', 'Rockstar', 471, 'Hindi', 'T94PHkuydcw'],
    ['Tujh Mein Rab Dikhta Hai', 'Roop Kumar Rathod', 'Rab Ne Bana Di Jodi', 270, 'Hindi', 'qoX6wLb2Mxs'],
    ['Butta Bomma', 'Armaan Malik', 'Ala Vaikunthapurramuloo', 217, 'Telugu', '2mDCeY6nQOI'],
    ['Samajavaragamana', 'Sid Sriram', 'Ala Vaikunthapurramuloo', 232, 'Telugu', 'Gt8bAt3F0OQ'],
    ['Naatu Naatu', 'Rahul Sipligunj', 'RRR', 214, 'Telugu', 'OsU0CGZoV8E'],
    ['Rowdy Baby', 'Dhee', 'Maari 2', 253, 'Tamil', 'x6-8Ml6BhKU'],
    ['Why This Kolaveri Di', 'Dhanush', '3', 260, 'Tamil', 'YR12dY1Lk2g'],
    ['Arabic Kuthu', 'Anirudh Ravichander', 'Beast', 220, 'Tamil', 'KUN5Uf9mObQ'],
    ['Perfect', 'Ed Sheeran', 'Divide', 263, 'English', '2Vv-BfVoq4g'],
    ['Blinding Lights', 'The Weeknd', 'After Hours', 200, 'English', '4NRXx6U8ABQ'],
    ['Levitating', 'Dua Lipa', 'Future Nostalgia', 203, 'English', 'TUVcZfQe-Kw'],
    ['As It Was', 'Harry Styles', "Harry's House", 167, 'English', 'H5v3kku4y6Q'],
    ['Shape of You', 'Ed Sheeran', 'Divide', 233, 'English', 'JGwWNGJdvx8'],
    ['Flowers', 'Miley Cyrus', 'Endless Summer Vacation', 200, 'English', 'G7KNmW9a75Y'],
  ];
  return rows.map(([title, artist, album, duration, language, video], index) => ({
    id: index + 1,
    title,
    artist,
    image: `https://i.ytimg.com/vi/${video}/hqdefault.jpg`,
    audio: '',
    duration,
    language,
    source_url: `https://www.youtube.com/watch?v=${video}`,
    album,
  }));
}

function seedPlaylists() {
  const picks = [
    ['Late Night Hindi', 'Mellow Hindi songs for quiet hours.', [1, 2, 3, 4]],
    ['South Indian Hits', 'Telugu and Tamil favourites.', [9, 10, 11, 12, 13, 14]],
    ['English Essentials', 'Pop anthems worth repeating.', [15, 16, 17, 18, 19, 20]],
    ['Arijit Singh Radio', 'The voice of modern Bollywood.', [1, 2, 3, 4, 5]],
  ];
  return picks.map(([name, description, trackIds], index) => ({
    id: index + 1,
    name,
    description,
    image: '',
    owner: 'editorial',
    remote_id: null,
    track_ids: trackIds,
  }));
}

const dataDir = () => process.env.DATA_DIR || join(process.cwd(), '.data');

function readTable(name) {
  const file = join(dataDir(), `${name}.json`);
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function writeTable(name, rows) {
  const dir = dataDir();
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${name}.json`);
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(rows));
  renameSync(temp, file);
}

function ensureSeeded() {
  const existing = readTable('lf_tracks');
  if (!existing) writeTable('lf_tracks', seedTracks());
  if (!readTable('lf_playlists')) writeTable('lf_playlists', seedPlaylists());
  for (const name of TABLES) {
    if (!readTable(name)) writeTable(name, []);
  }
}

ensureSeeded();

let chain = Promise.resolve();
function mutate(fn) {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
}

function matches(row, filters) {
  return filters.every(({ column, op, value }) => {
    const current = row[column];
    switch (op) {
      case 'eq':
        return current === value;
      case 'in':
        return Array.isArray(value) && value.includes(current);
      case 'like':
        return typeof current === 'string' && new RegExp(`^${String(value).replace(/%/g, '.*')}$`, 'i').test(current);
      default:
        return true;
    }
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
    this.options = {};
    this.columns = '*';
    this.returning = false;
    this.countOnly = false;
  }

  select(columns = '*', options = {}) {
    this.columns = columns;
    if (options.count) this.countOnly = true;
    if (options.head === false) this.countOnly = false;
    this.returning = true;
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
    // Supports the `a.eq.x,b.eq.y` form used for listener + editorial playlists.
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
  /** Alias used when a caller wants to skip the write (no-op payload). */
  noop() {
    return this;
  }
  upsert(payload, options = {}) {
    this.action = 'upsert';
    this.payload = payload;
    this.options = options;
    return this;
  }
  delete() {
    this.action = 'delete';
    return this;
  }

  rows() {
    const rows = readTable(this.table) || [];
    return rows.filter((row) => {
      const plain = this.filters.filter((filter) => filter.column !== '__or');
      if (!matches(row, plain)) return false;
      const or = this.filters.find((filter) => filter.column === '__or');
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
      if (this.mode) {
        if (!rows.length && this.mode === 'one') {
          return { data: null, error: { message: 'No rows returned', code: 'PGRST116' }, count };
        }
        return { data: rows[0] || null, error: null, count };
      }
      return { data: rows, error: null, count };
    }

    return mutate(() => {
      const current = readTable(this.table) || [];
      const nextId = () => current.reduce((max, row) => Math.max(max, Number(row.id) || 0), 0) + 1;
      let result = null;

      if (this.action === 'insert') {
        const incoming = Array.isArray(this.payload) ? this.payload : [this.payload];
        const created = incoming.map((row) => ({ id: row.id ?? nextId(), ...row }));
        writeTable(this.table, [...current, ...created]);
        result = Array.isArray(this.payload) ? created : created[0];
      }

      if (this.action === 'update') {
        const updated = [];
        const rows = current.map((row) => {
          if (!matches(row, this.filters.filter((f) => f.column !== '__or'))) return row;
          const merged = { ...row, ...this.payload };
          updated.push(merged);
          return merged;
        });
        writeTable(this.table, rows);
        result = Array.isArray(this.payload) ? updated : updated[0] || null;
      }

      if (this.action === 'upsert') {
        const incoming = Array.isArray(this.payload) ? this.payload : [this.payload];
        const rows = [...current];
        const written = [];
        for (const patch of incoming) {
          const key = this.table === 'lf_media' ? 'track_id' : this.table === 'lf_listeners' ? 'owner' : this.table === 'lf_feed_cache' ? 'language' : 'id';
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
        writeTable(this.table, rows);
        result = Array.isArray(this.payload) ? written : written[0];
      }

      if (this.action === 'delete') {
        const kept = current.filter((row) => !matches(row, this.filters.filter((f) => f.column !== '__or')));
        writeTable(this.table, kept);
        result = null;
      }

      if (this.mode) {
        if (!result && this.mode === 'one') return { data: null, error: { message: 'No rows returned', code: 'PGRST116' }, count: 0 };
        return { data: Array.isArray(result) ? result[0] || null : result, error: null };
      }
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

function localStorageClient() {
  return {
    from: (table) => new Query(table),
    rpc: async () => ({ data: null, error: { message: 'rpc is not supported by the local store' } }),
  };
}

export function createLocalClient() {
  ensureSeeded();
  return localStorageClient();
}

/** Introspection used by /api/diagnostics. */
export function localStoreInfo() {
  ensureSeeded();
  return {
    driver: 'local-json',
    directory: dataDir(),
    tracks: (readTable('lf_tracks') || []).length,
    playlists: (readTable('lf_playlists') || []).length,
    persisted: process.env.VERCEL ? 'ephemeral (/tmp per instance)' : 'durable (disk)',
  };
}
