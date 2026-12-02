import { route } from './_lib/handler.js';
import { ApiError } from './_lib/errors.js';
import { loadTrack, cachedMedia, cacheMedia, cleanTitle, cleanArtist, similarity, jsonFetch } from './_lib/media.js';

export function cleanSongTitle(raw = '') {
  return (
    cleanTitle(raw)
      .replace(/\s*[([][^)\]]*(?:from\b|film\s*version|version|audio|video|official|lyric)[^)\]]*[\])]/gi, '')
      .replace(/["'“”‘’]/g, '')
      .trim() || cleanTitle(raw)
  );
}

export async function fetchSimpMusic(videoId, duration) {
  if (!/^[\w-]{11}$/.test(videoId || '')) return null;
  for (const base of ['https://api-lyrics.simpmusic.org/v1/', 'https://musicfy-yt-music-server.onrender.com/v1/']) {
    try {
      const res = await fetch(base + videoId, {
        headers: { 'User-Agent': 'SimpMusicLyrics/1.0', Accept: 'application/json' },
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) continue;
      const json = await res.json();
      const items = Array.isArray(json?.data) ? json.data : [];
      if (!items.length) continue;
      const sorted = [...items].sort((a, b) => {
        const aSync = a.syncedLyrics || a.richSyncLyrics ? 1 : 0;
        const bSync = b.syncedLyrics || b.richSyncLyrics ? 1 : 0;
        if (bSync !== aSync) return bSync - aSync;
        return (
          Math.abs((Number(a.durationSeconds || a.duration) || duration) - duration) -
          Math.abs((Number(b.durationSeconds || b.duration) || duration) - duration)
        );
      });
      const best = sorted.find((t) => t.syncedLyrics || t.plainLyric || t.plainLyrics);
      if (best) {
        return {
          status: 'found',
          synced: best.syncedLyrics || '',
          plain: best.plainLyric || best.plainLyrics || '',
          instrumental: false,
          source: 'SimpMusic',
          source_url: 'https://simpmusic.org',
          duration: Number(best.durationSeconds || best.duration || duration),
          track_name: best.songTitle || '',
          artist_name: best.artistName || '',
        };
      }
    } catch {
      // try next provider
    }
  }
  return null;
}

export default route({
  async GET(req, res) {
    const track = await loadTrack(req.query.id);
    if (!track) throw new ApiError('Song not found', { status: 404, code: 'SONG_NOT_FOUND' });
    const cached = await cachedMedia(track.id);
    const age = Date.now() - new Date(cached?.lyrics_fetched_at || 0).getTime();
    if (cached?.lyrics && age < (cached.lyrics.status === 'found' ? 7 * 86400000 : 3600000)) {
      return res.status(200).json(cached.lyrics);
    }
    const title = cleanSongTitle(track.title);
    const artist = cleanArtist(track.artist);
    let exact = await jsonFetch('https://lrclib.net/api/get?' + new URLSearchParams({ track_name: title, artist_name: artist, duration: String(track.duration) })).catch(() => null);
    let candidates = exact ? [exact] : [];
    if (!candidates.length) {
      const found = await jsonFetch('https://lrclib.net/api/search?' + new URLSearchParams({ track_name: title, artist_name: artist })).catch(() => null);
      candidates = Array.isArray(found) ? found : [];
    }
    if (!candidates.length) {
      const found = await jsonFetch('https://lrclib.net/api/search?' + new URLSearchParams({ q: title + ' ' + artist })).catch(() => null);
      candidates = Array.isArray(found) ? found : [];
    }
    const ranked = candidates
      .filter((t) => (t.syncedLyrics || t.plainLyrics || t.instrumental) && similarity(title, t.trackName) >= 0.5 && similarity(artist, t.artistName) >= 0.35)
      .map((t) => ({
        track: t,
        score: similarity(title, t.trackName) * 5 + similarity(artist, t.artistName) * 4 + (Math.abs(Number(t.duration) - track.duration) <= 8 ? 3 : 0) + (t.syncedLyrics?.length ? 2 : 0),
      }))
      .sort((a, b) => b.score - a.score);
    const best = ranked[0]?.track;
    let lyrics = best
      ? {
          status: 'found',
          synced: best.syncedLyrics || '',
          plain: best.plainLyrics || '',
          instrumental: !!best.instrumental,
          source: 'LRCLIB',
          source_url: 'https://lrclib.net',
          duration: Number(best.duration),
          track_name: best.trackName,
          artist_name: best.artistName,
        }
      : null;
    const videoId = track.source_url?.match(/[?&]v=([\w-]{11})/)?.[1] || cached?.video?.video_id;
    if ((!lyrics || (!lyrics.synced && !lyrics.instrumental)) && videoId) {
      const simp = await fetchSimpMusic(videoId, track.duration);
      if (simp && (simp.synced || !lyrics)) lyrics = simp;
    }
    const finalLyrics = lyrics || { status: 'not_found', synced: '', plain: '', instrumental: false, source: 'LRCLIB', source_url: 'https://lrclib.net' };
    await cacheMedia(track.id, { lyrics: finalLyrics, lyrics_fetched_at: new Date().toISOString() });
    return res.status(200).json(finalLyrics);
  },
});