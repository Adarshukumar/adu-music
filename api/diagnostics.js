import supabase, { isDatabaseConfigured } from './db-client.js';
import { route } from './_lib/handler.js';
import { loadTrack, cachedMedia } from './_lib/media.js';
import { extractFullStream } from './_lib/innertube.js';
import { localStoreInfo } from './_lib/local-store.js';

export default route({
  async GET(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    const [catalog, cache] = await Promise.all([
      supabase.from('lf_tracks').select('id', { count: 'exact', head: true }),
      supabase.from('lf_media').select('track_id', { count: 'exact', head: true }),
    ]);
    if (catalog.error || cache.error) throw catalog.error || cache.error;
    let probe = { status: 'not_requested' };
    if (req.query.probe === '1') {
      const track = await loadTrack(req.query.id || 1);
      const media = track ? await cachedMedia(track.id) : null;
      const videoId = track?.source_url?.match(/[?&]v=([\w-]{11})/)?.[1] || media?.video?.video_id;
      if (!videoId) {
        probe = { status: 'not_resolved', message: 'Select a recording before probing its media source.' };
      } else {
        try {
          const stream = await extractFullStream(videoId);
          probe = { status: 'verified', mediaType: stream.mime, totalBytes: stream.total, duration: stream.duration };
        } catch (error) {
          probe = { status: 'blocked', code: error.code || 'SOURCE_UNAVAILABLE', message: error.message };
        }
      }
    }
    let discovery = { provider: 'YouTube Music / InnerTube', appleRequests: false, status: 'not_probed' };
    if (req.query.discovery === '1') {
      try {
        const { musicSearch } = await import('./_lib/innertube.js');
        const rows = await musicSearch('Arijit Singh', { type: 'song' });
        discovery = { ...discovery, status: rows.length ? 'ok' : 'empty', results: rows.length };
      } catch (error) {
        discovery = {
          ...discovery,
          status: error?.code === 'SOURCE_RATE_LIMITED' ? 'rate_limited' : 'unavailable',
          message: error?.message || 'Discovery probe failed',
        };
      }
    }
    return res.status(200).json({
      database: {
        status: 'ok',
        driver: isDatabaseConfigured() ? 'supabase' : localStoreInfo().driver,
        tracks: catalog.count || 0,
        cachedSources: cache.count || 0,
        ...(isDatabaseConfigured() ? {} : { localStore: localStoreInfo() }),
      },
      discovery,
      playback: {
        provider: 'YouTube',
        client: 'InnerTube VISIONOS',
        directStream: 'Only selected after start and middle byte-range checks pass',
        probe,
        restriction: 'Verification, geographic, age, and rights-holder restrictions are not bypassed',
      },
      checkedAt: new Date().toISOString(),
    });
  },
});