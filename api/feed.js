import supabase from './db-client.js';
import { route } from './_lib/handler.js';
import { ApiError } from './_lib/errors.js';
import { browseClient, musicSearch, songFromItem, isJunkTrack, officialRank, resizeThumb, withBudget } from './_lib/innertube.js';
import { saveDiscovered } from './_lib/catalog-store.js';
import { LANGUAGES } from './_lib/languages.js';

const active = new Map();
/** Last enrichment attempt per language, to avoid hammering a failing upstream. */
const lastAttempt = new Map();

export function playlistFromItem(item) {
  const flat = String(item.source_url || '').match(/[?&]list=([\w-]+)/)?.[1];
  const remoteId = String(item.id || item.remote_id || flat || item.endpoint?.payload?.browseId || '');
  const name = String(item.title?.text || item.title || '').trim();
  if (!/^(?:VL)?(?:PL|RD|OL|UU)[\w-]{8,}$/.test(remoteId) || !name) return null;
  const rawImg =
    item.image ||
    item.thumbnail?.contents?.[0]?.url ||
    item.thumbnail?.[0]?.url ||
    item.thumbnails?.[0]?.url ||
    '';
  return {
    remote_id: remoteId,
    name,
    description:
      'YouTube Music · ' +
      String(item.subtitle?.text || item.subtitle || item.author?.name || item.channel?.name || 'Curated music discovery'),
    image: resizeThumb(rawImg, 544),
  };
}

async function refreshFeed(language, known = {}) {
  const [stored, existing] = await Promise.all([
    supabase.from('lf_tracks').select('*').order('id').limit(1000),
    supabase.from('lf_playlists').select('*').eq('owner', 'editorial').order('id'),
  ]);
  if (stored.error || existing.error) throw stored.error || existing.error;

  let candidates = [];
  // Primary path: search YouTube Music directly. It is one bounded call, so a
  // broken home feed or playlist browse cannot strand the refresh the way it
  // used to (that path needed two sequential network round-trips to succeed).
  try {
    const search = await withBudget(
      musicSearch(language + ' official songs', { type: 'playlist' }),
      10000,
      'Playlist search'
    );
    candidates = search.map(playlistFromItem).filter(Boolean);
  } catch (error) {
    console.warn('Playlist search:', error.message);
  }

  // Optional extra: the home feed mixes in fresher editorial playlists.
  if (candidates.length < 2) {
    try {
      const client = await browseClient();
      const home = await withBudget(client.music.getHomeFeed(), 8000, 'Music home');
      candidates = candidates.concat(
        (home.sections || []).flatMap((section) => section.contents || []).map(playlistFromItem).filter(Boolean)
      );
    } catch (error) {
      console.warn('Music home:', error.message);
    }
  }

  if (!candidates.length) return [];
  const client = await browseClient();

  candidates = [...new Map(candidates.map((item) => [item.remote_id, item])).values()].slice(0, 3);
  const remote = await Promise.all(
    candidates.map(async (playlist) => {
      try {
        const page = await withBudget(client.music.getPlaylist(playlist.remote_id), 10000, 'Playlist items');
        const raw = (page.items || page.contents || []).map((item) => songFromItem(item)).filter(Boolean);
        const clean = raw.filter((item) => !isJunkTrack(item));
        const songs = (clean.length ? clean : raw)
          .sort((a, b) => officialRank(b) - officialRank(a))
          .map(({ _hasArtistChannel: _ac, _hasAlbum: _al, _channel: _ch, ...rest }) => rest)
          .slice(0, 20);
        return songs.length ? { ...playlist, songs } : null;
      } catch (error) {
        console.warn('Playlist items:', error.message);
        return null;
      }
    })
  );

  const lists = remote.filter(Boolean);
  let items = lists.flatMap((list) => list.songs);
  if (!items.length) items = await musicSearch(language + ' official songs');
  if (!items.length) throw new Error('No live feed items were returned');

  const tracks = await saveDiscovered(
    [...new Map(items.map((item) => [item.video_id, item])).values()],
    language,
    stored.data || []
  );
  const trackMap = new Map(tracks.map((track) => [track.source_url, track]));
  const playlists = [];
  const priorIds = new Map((known.playlists || []).filter((item) => item.remote_id).map((item) => [item.remote_id, item.id]));
  for (const list of lists) {
    const ids = list.songs.map((song) => trackMap.get(song.source_url)?.id).filter(Boolean);
    if (!ids.length) continue;
    const prior = (existing.data || []).find((row) => row.id === priorIds.get(list.remote_id));
    const values = { name: list.name, description: list.description, image: list.image, owner: 'editorial', track_ids: ids };
    const operation = prior
      ? supabase.from('lf_playlists').update(values).eq('id', prior.id)
      : supabase.from('lf_playlists').insert(values);
    const { data, error } = await operation.select('*').single();
    if (error) throw error;
    playlists.push({ ...data, remote_id: list.remote_id });
  }

  const payload = {
    tracks,
    playlists,
    track_ids: tracks.map((track) => track.id),
    provider: 'YouTube Music',
    language,
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase
    .from('lf_feed_cache')
    .upsert({ language, payload, fetched_at: payload.updated_at })
    .select('*');
  if (error) throw error;
  return payload;
}

/**
 * Serve the saved catalogue for a language.
 *
 * This is the always-available answer: it needs no network, no credentials and
 * no writable storage. Discovery enrichment happens separately and can never
 * take this away from the listener.
 */
async function savedFeed(language) {
  const [tracks, playlists] = await Promise.all([
    supabase.from('lf_tracks').select('*').eq('language', language).order('id').limit(60),
    supabase.from('lf_playlists').select('*').eq('owner', 'editorial').order('id').limit(6),
  ]);
  const rows = Array.isArray(tracks.data) ? tracks.data : [];
  if (!rows.length && tracks.error) throw tracks.error;
  return {
    tracks: rows,
    playlists: Array.isArray(playlists.data) ? playlists.data : [],
    track_ids: rows.map((track) => track.id),
    provider: 'Saved catalogue',
    language,
    cached: true,
  };
}

export default route({
  async GET(req, res) {
    const language = LANGUAGES.includes(req.query.language) ? req.query.language : 'English';
    const allowRefresh = req.query.refresh === '1';

    // 1. Fresh discovery cache (1h) — instant and free.
    let previous = null;
    try {
      const cached = await supabase.from('lf_feed_cache').select('*').eq('language', language).maybeSingle();
      if (cached.error) throw cached.error;
      previous = cached.data || null;
      if (previous && !allowRefresh && Date.now() - new Date(previous.fetched_at).getTime() < 3600000) {
        return res.status(200).json({ ...previous.payload, cached: true });
      }
    } catch {
      /* cache is an optimisation, never a dependency */
    }

    // 2. Saved catalogue — the guaranteed answer. Serve it immediately while
    //    discovery (which needs the public internet) refreshes in the
    //    background, so the UI never waits on or depends on YouTube.
    const saved = await savedFeed(language);
    if (saved.tracks.length) {
      res.setHeader('X-Feed-Source', 'saved-catalogue');
      // Only attempt enrichment if the last try was a while ago, so a broken
      // upstream is not contacted on every request (and never holds the process
      // open with pointless retries).
      const last = lastAttempt.get(language) || 0;
      if (!active.has(language) && Date.now() - last > 60000) {
        lastAttempt.set(language, Date.now());
        active.set(
          language,
          refreshFeed(language, previous?.payload)
            .catch((error) => console.warn('Feed refresh skipped:', error.message))
            .finally(() => active.delete(language))
        );
      }
      return res.status(200).json(saved);
    }

    // 3. Nothing saved for this language yet: discovery is the only source.
    try {
      if (!active.has(language)) {
        active.set(
          language,
          refreshFeed(language, previous?.payload).finally(() => active.delete(language))
        );
      }
      const payload = await active.get(language);
      res.setHeader('X-Feed-Source', 'discovery');
      return res.status(200).json(payload);
    } catch (error) {
      console.warn('Feed:', error.message);
      if (previous?.payload) return res.status(200).json({ ...previous.payload, cached: true, stale: true });
      throw new ApiError('Discovery is temporarily unavailable. Your saved library has not changed.', {
        status: 503,
        code: 'DISCOVERY_UNAVAILABLE',
        cause: error,
      });
    }
  },
});
