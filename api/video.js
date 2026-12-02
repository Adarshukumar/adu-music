import { route } from './_lib/handler.js';
import { ApiError } from './_lib/errors.js';
import { loadTrack, cachedMedia, cacheMedia, cleanTitle, cleanArtist, similarity, normalize } from './_lib/media.js';
import { musicSearch, extractFullStream } from './_lib/innertube.js';

const version = 7;

export function recordingId(value) {
  try {
    const url = new URL(value);
    if (!/^(?:www\.|music\.|m\.)?youtube\.com$/.test(url.hostname) && url.hostname !== 'youtu.be') return null;
    const id =
      url.hostname === 'youtu.be'
        ? url.pathname.slice(1).split('/')[0]
        : url.searchParams.get('v') || url.pathname.match(/\/(?:embed|shorts)\/([\w-]{11})/)?.[1];
    return /^[\w-]{11}$/.test(id || '') ? id : null;
  } catch {
    return null;
  }
}

function recording(item, kind = 'audio') {
  return {
    status: 'found',
    provider: 'youtube',
    video_id: item.video_id,
    title: item.title,
    artist: item.artist,
    thumbnail: item.image || `https://i.ytimg.com/vi/${item.video_id}/hqdefault.jpg`,
    watch_url: `https://www.youtube.com/watch?v=${item.video_id}`,
    video_duration: item.duration,
    full_length: true,
    media_kind: kind,
    resolver_version: version,
  };
}

function splitArtists(raw = '') {
  return String(raw || '')
    .split(/\s*(?:,|&|×|\band\b|\bx\b|\bfeat\.?|\bft\.?|\bfeaturing\b|\bwith\b)\s*/i)
    .map((s) => normalize(s))
    .filter(Boolean);
}

function cleanSongBase(title = '') {
  return normalize(
    cleanTitle(title)
      .replace(/\s*[([][^)\]]*(?:from\b|version|film|audio|video|official|lyric|full|song)[^)\]]*[\])]/gi, '')
      .replace(/["'“”‘’]/g, '')
  );
}

export function scoreVideoCandidate(item, track) {
  const trackBase = cleanSongBase(track.title);
  const candRaw = normalize(item.title);
  const candBase = cleanSongBase(item.title);
  const titleContain =
    (trackBase.length >= 3 && candRaw.includes(trackBase)) || (candBase.length >= 3 && trackBase.includes(candBase));
  const titleScore = titleContain ? 1 : Math.max(similarity(candBase, trackBase), similarity(candRaw, trackBase));
  const trackArtists = splitArtists(track.artist);
  const candArtists = splitArtists(item.artist);
  const artistHit = trackArtists.some(
    (a) => a.length >= 2 && (candArtists.some((c) => c.includes(a) || a.includes(c)) || candRaw.includes(a))
  );
  const artistScore = artistHit
    ? 1
    : Math.max(...trackArtists.map((a) => Math.max(...(candArtists.length ? candArtists : ['']).map((c) => similarity(a, c)))), 0);
  const lower = String(item.title || '').toLowerCase();
  const officialBonus = /\bofficial\s*(?:music\s*)?video\b|\bvideo\s*song\b|\bfull\s*video\b|\bfilm\s*version\b/.test(lower)
    ? 3.5
    : /\bvideo\b/.test(lower)
      ? 1.2
      : 0;
  const badPenalty = /\b(?:karaoke|reaction|8d\s*audio|sped\s*up|slowed|reverb|cover|tutorial|piano\s*cover|instrumental|teaser|trailer|shorts|mashup|jukebox|1\s*hour)\b/.test(lower)
    ? 8
    : 0;
  const lyricPenalty = /\b(?:lyrics?|lyrical|audio\s*only)\b/.test(lower) && !/\bvideo\b/.test(lower) ? 2.2 : 0;
  const durDiff = Math.abs((item.duration || track.duration) - track.duration);
  const durPenalty = durDiff > 240 ? 6 : Math.min(2.5, durDiff / 40);
  return { item, titleScore, artistScore, score: titleScore * 6 + artistScore * 5 + officialBonus - badPenalty - lyricPenalty - durPenalty };
}

export async function resolveRecording(track, previous, mode = 'audio') {
  const known = recordingId(track.source_url);
  if (known && mode === 'audio') {
    const main = recording(
      { video_id: known, title: track.title, artist: track.artist, image: track.image, duration: track.duration },
      'audio'
    );
    const alternatives = [previous, ...(previous?.alternatives || [])]
      .filter((item) => item?.video_id && item.video_id !== known)
      .map((item) => ({ ...item, resolver_version: version }));
    return { ...main, alternatives };
  }
  if (mode === 'video') {
    const baseTitle = cleanTitle(track.title).replace(/\s*\(From\s+[^)]+\)/gi, '').trim() || track.title;
    const primaryArtist = cleanArtist(track.artist);
    let pool = [];
    try {
      const [ytmVids, ytmOfficial] = await Promise.all([
        musicSearch(`${baseTitle} ${primaryArtist}`, { type: 'video' }).catch(() => []),
        musicSearch(`${primaryArtist} ${baseTitle} official music video`, { type: 'video' }).catch(() => []),
      ]);
      pool = [...ytmVids, ...ytmOfficial];
    } catch (error) {
      console.warn('YouTube Music video lookup:', error.message);
    }
    const uniquePool = [...new Map(pool.map((i) => [i.video_id, i])).values()];
    let ranked = uniquePool
      .map((item) => scoreVideoCandidate(item, track))
      .filter((r) => r.titleScore >= 0.45 && (r.artistScore >= 0.35 || r.titleScore >= 0.85))
      .sort((a, b) => b.score - a.score);
    if (ranked.length < 2) {
      const ytFallback = await findYouTube(track).catch(() => null);
      if (ytFallback) {
        const ytItems = [ytFallback, ...(ytFallback.alternatives || [])].map((v) => ({
          video_id: v.video_id,
          title: v.title,
          artist: v.artist,
          image: v.thumbnail,
          duration: v.video_duration || track.duration,
        }));
        const merged = [...new Map([...ranked.map((r) => r.item), ...ytItems].map((i) => [i.video_id, i])).values()];
        ranked = merged.map((item) => scoreVideoCandidate(item, track)).sort((a, b) => b.score - a.score);
      }
    }
    const matches = ranked.map((r) => r.item);
    if (matches.length) {
      const sources = matches.map((item) => recording(item, 'video'));
      if (known && !sources.some((s) => s.video_id === known)) {
        sources.push(
          recording(
            { video_id: known, title: track.title + ' (Track Video)', artist: track.artist, image: track.image, duration: track.duration },
            'video'
          )
        );
      }
      return { ...sources[0], alternatives: sources.slice(1, 6) };
    }
    if (known) {
      return {
        ...recording(
          { video_id: known, title: track.title, artist: track.artist, image: track.image, duration: track.duration },
          'video'
        ),
        alternatives: [],
      };
    }
  }
  try {
    const found = await musicSearch(cleanArtist(track.artist) + ' ' + cleanTitle(track.title), { type: 'song' });
    const ranked = found
      .map((item) => scoreVideoCandidate(item, track))
      .filter((r) => r.titleScore >= 0.45 && r.artistScore >= 0.35)
      .sort((a, b) => b.score - a.score);
    if (ranked.length) {
      const sources = ranked.map((r) => recording(r.item, 'audio'));
      return { ...sources[0], alternatives: sources.slice(1, 5) };
    }
  } catch (error) {
    console.warn('YouTube Music lookup:', error.message);
  }
  if (previous?.provider === 'youtube' && /^[\w-]{11}$/.test(previous.video_id || ''))
    return { ...previous, resolver_version: version, media_kind: mode === 'video' ? 'video' : previous.media_kind || 'audio' };
  const video = await findYouTube(track);
  return video
    ? { ...video, resolver_version: version, media_kind: 'video', alternatives: (video.alternatives || []).map((item) => ({ ...item, resolver_version: version, media_kind: 'video' })) }
    : null;
}

async function addExtraction(source, track, req, mode) {
  if (req.query.extract !== '1' || source?.status !== 'found') return source;
  try {
    const media = await extractFullStream(source.video_id, { refresh: req.query.refresh === '1', requireVideo: mode === 'video' });
    return {
      ...source,
      stream_url: `/api/stream?id=${track.id}&video=${source.video_id}`,
      stream_type: media.mime,
      extraction: {
        status: 'verified',
        code: 'VERIFIED_MEDIA_BYTES',
        message: 'The start and middle of the full recording served media bytes.',
      },
    };
  } catch (error) {
    return {
      ...source,
      extraction: { status: 'unavailable', code: error.code || 'SOURCE_UNAVAILABLE', message: error.message },
    };
  }
}

function renderers(node, found = []) {
  if (!node || typeof node !== 'object') return found;
  if (node.videoRenderer) found.push(node.videoRenderer);
  if (node.compactVideoRenderer) found.push(node.compactVideoRenderer);
  const modern = node.lockupViewModel;
  if (modern && /^[\w-]{11}$/.test(modern.contentId || '')) {
    const metadata = modern.metadata?.lockupMetadataViewModel;
    const byline =
      metadata?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.map((part) => part.text?.content || '').join(' ') || '';
    const duration = JSON.stringify(modern.contentImage || {}).match(/"text":"((?:\d+:)?\d+:\d{2})"/)?.[1] || '';
    found.push({
      videoId: modern.contentId,
      title: { simpleText: metadata?.title?.content || '' },
      ownerText: { simpleText: byline },
      lengthText: { simpleText: duration },
    });
  }
  for (const [key, value] of Object.entries(node)) {
    if (['videoRenderer', 'compactVideoRenderer', 'lockupViewModel'].includes(key)) continue;
    if (Array.isArray(value)) value.forEach((item) => renderers(item, found));
    else if (value && typeof value === 'object') renderers(value, found);
  }
  return found;
}

export async function findYouTube(track) {
  const artist = cleanArtist(track.artist);
  const title = cleanTitle(track.title).replace(/\s*\(From\s+[^)]+\)/gi, '').trim() || cleanTitle(track.title);
  const deadline = Date.now() + 14000;
  for (const query of [artist + ' ' + title + ' official music video', title + ' ' + artist + ' official video']) {
    let response;
    try {
      response = await fetch('https://www.youtube.com/results?search_query=' + encodeURIComponent(query), {
        headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'en-US,en;q=0.9' },
        signal: AbortSignal.timeout(Math.max(1000, Math.min(8000, deadline - Date.now()))),
      });
    } catch {
      continue;
    }
    if (!response.ok) continue;
    const html = await response.text();
    const match = html.match(/(?:var\s+)?ytInitialData\s*=\s*({[\s\S]*?});\s*<\/script>/);
    if (!match) continue;
    const candidates = renderers(JSON.parse(match[1]))
      .map((r) => {
        const name = r.title?.simpleText || r.title?.runs?.map((x) => x.text).join('') || '';
        const byline = r.ownerText || r.shortBylineText || r.longBylineText;
        const author = byline?.simpleText || byline?.runs?.map((x) => x.text).join('') || '';
        const videoDuration = String(r.lengthText?.simpleText || '')
          .split(':')
          .reduce((total, part) => total * 60 + (Number(part) || 0), 0);
        const scored = scoreVideoCandidate(
          { video_id: r.videoId, title: name, artist: author, duration: videoDuration || track.duration },
          track
        );
        return { id: r.videoId, title: name, artist: author, score: scored.score, artistScore: scored.artistScore, titleScore: scored.titleScore, videoDuration };
      })
      .filter(
        (r) =>
          /^[\w-]{11}$/.test(r.id) &&
          r.titleScore >= 0.45 &&
          (r.artistScore >= 0.35 || r.titleScore >= 0.85) &&
          (!r.videoDuration || (r.videoDuration >= 45 && r.videoDuration <= track.duration * 2.2 + 60))
      )
      .sort((a, b) => b.score - a.score);
    const unique = [...new Map(candidates.map((r) => [r.id, r])).values()].slice(0, 5);
    const sources = unique.map((item) => ({
      status: 'found',
      provider: 'youtube',
      video_id: item.id,
      title: item.title,
      artist: item.artist,
      thumbnail: `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`,
      watch_url: `https://www.youtube.com/watch?v=${item.id}`,
      video_duration: item.videoDuration || track.duration,
      full_length: true,
      media_kind: 'video',
      resolver_version: version,
    }));
    if (sources.length) return { ...sources[0], alternatives: sources.slice(1) };
  }
  return null;
}

export default route({
  async GET(req, res) {
    const track = await loadTrack(req.query.id);
    if (!track) throw new ApiError('Song not found', { status: 404, code: 'SONG_NOT_FOUND' });
    const cached = await cachedMedia(track.id);
    const age = Date.now() - new Date(cached?.video_fetched_at || 0).getTime();
    const mode = req.query.mode === 'video' ? 'video' : 'audio';
    if (
      req.query.refresh !== '1' &&
      cached?.video?.resolver_version === version &&
      cached.video?.mode === mode &&
      cached.video?.provider === 'youtube' &&
      age < 7 * 86400000
    ) {
      return res.status(200).json(await addExtraction(cached.video, track, req, mode));
    }
    if (
      req.query.refresh !== '1' &&
      cached?.video?.resolver_version === version &&
      cached.video?.mode === mode &&
      cached.video?.status === 'not_found' &&
      !recordingId(track.source_url) &&
      age < 30000
    ) {
      return res.status(200).json(cached.video);
    }
    const youtube = await resolveRecording(track, cached?.video, mode);
    const video = youtube
      ? { ...youtube, mode }
      : {
          status: 'not_found',
          resolver_version: version,
          mode,
          message: 'This recording could not be resolved right now. Try another song or refresh the source.',
          code: 'RECORDING_NOT_RESOLVED',
        };
    await cacheMedia(track.id, { video, video_fetched_at: new Date().toISOString() });
    return res.status(200).json(await addExtraction(video, track, req, mode));
  },
});