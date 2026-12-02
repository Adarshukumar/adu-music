import supabase from './db-client.js';
import { route } from './_lib/handler.js';
import { LANGUAGES } from './_lib/languages.js';
import { musicSearch, isJunkTrack, officialRank, withBudget } from './_lib/innertube.js';
import { normalize } from './_lib/media.js';
import { saveDiscovered } from './_lib/catalog-store.js';

export { LANGUAGES };

/** Background discovery tasks, keyed by language or search query. */
const inFlight = new Map();
/** Last successful enrichment, surfaced by /api/diagnostics. */
export const discovery = new Map();

export function language(value) {
  return LANGUAGES.includes(value) ? value : 'English';
}

export function rankClean(list, query = '') {
  const clean = list.filter((track) => !isJunkTrack(track, query));
  const pool = clean.length ? clean : list;
  return [...pool].sort((a, b) => officialRank(b, query) - officialRank(a, query) || a.id - b.id);
}

export default route({
  async GET(req, res) {
    const selected = language(req.query.language);
    const query = String(req.query.q || '').trim().slice(0, 120);
    const stored = await supabase.from('lf_tracks').select('*').order('id').limit(1000);
    if (stored.error) throw stored.error;

    const cached = Array.isArray(stored.data) ? stored.data : [];
    const words = normalize(query).split(' ').filter(Boolean);
    const matches = rankClean(
      cached.filter((track) => words.every((word) => normalize(track.title + ' ' + track.artist).includes(word))),
      query
    );
    const inLanguage = rankClean(cached.filter((track) => track.language === selected));
    const cachedOnly = req.query.cached === '1';
    res.setHeader('X-Catalog-Provider', 'YouTube Music / InnerTube');

    // Answering purely from the stored catalogue (search, filters, offline).
    const localAnswer = () =>
      query.length >= 2 ? matches.slice(0, 30) : req.query.all === '1' ? rankClean(cached) : inLanguage;

    if (cachedOnly) return res.status(200).json(localAnswer());

    // Grow the catalogue from live discovery in the background. The listener
    // never waits for the public internet: we answer from the saved catalogue
    // immediately and enrichment lands for the next request.
    const discover = () =>
      withBudget(musicSearch(query.length >= 2 ? query : `${selected} official songs`), 14000, 'Discovery')
        .then((discovered) => (discovered.length ? saveDiscovered(discovered, selected, cached) : []))
        .then((saved) => {
          if (saved.length) discovery.set(selected, { at: Date.now(), count: saved.length });
          return saved;
        })
        .catch((error) => {
          console.warn('Discovery skipped:', error.message);
          return [];
        });

    // A search needs its own results, so it gets one bounded attempt and then
    // falls back to whatever is stored.
    if (query.length >= 2) {
      if (inFlight.size < 3 && !inFlight.has(query)) {
        const task = discover().finally(() => inFlight.delete(query));
        inFlight.set(query, task);
        const saved = await task;
        if (saved.length) return res.status(200).json(saved);
      }
      if (matches.length) {
        res.setHeader('X-Catalog-Source', 'saved');
        return res.status(200).json(matches.slice(0, 30));
      }
    }

    // Feed the next page load in the background; never block this one.
    if (!inFlight.has(selected)) {
      const task = discover().finally(() => inFlight.delete(selected));
      inFlight.set(selected, task);
      task.catch(() => {});
    }

    res.setHeader('X-Catalog-Source', 'saved');
    return res.status(200).json(localAnswer());
  },
});
