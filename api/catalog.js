import supabase from './db-client.js';
import { route } from './_lib/handler.js';
import { ApiError } from './_lib/errors.js';
import { musicSearch, isJunkTrack, officialRank } from './_lib/innertube.js';
import { normalize } from './_lib/media.js';
import { saveDiscovered } from './_lib/catalog-store.js';

export const LANGUAGES = ['English', 'Hindi', 'Telugu', 'Tamil'];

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

    if (query.length >= 2 || !inLanguage.length) {
      try {
        const discovered = await musicSearch(query.length >= 2 ? query : `${selected} official songs`);
        if (discovered.length) {
          const saved = await saveDiscovered(discovered, selected, cached);
          if (query.length >= 2) return res.status(200).json(saved);
          const refreshed = await supabase.from('lf_tracks').select('*').order('id').limit(1000);
          if (refreshed.error) throw refreshed.error;
          const rows = Array.isArray(refreshed.data) ? refreshed.data : [];
          return res
            .status(200)
            .json(req.query.all === '1' ? rankClean(rows) : rankClean(rows.filter((track) => track.language === selected)));
        }
        if (query.length >= 2) return res.status(200).json(matches.slice(0, 30));
      } catch (error) {
        const fallback = localAnswer();
        if (fallback.length) {
          res.setHeader('X-ListenFree-Notice', 'Live discovery is temporarily unavailable. Your saved catalog is still available.');
          return res.status(200).json(fallback);
        }
        throw new ApiError('YouTube Music discovery is unavailable right now. Please retry shortly.', {
          status: 503,
          code: 'DISCOVERY_UNAVAILABLE',
          cause: error,
        });
      }
    }

    return res.status(200).json(query.length >= 2 ? matches.slice(0, 30) : req.query.all === '1' ? rankClean(cached) : inLanguage);
  },
});