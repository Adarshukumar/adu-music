import { Readable } from 'node:stream';
import { route } from './_lib/handler.js';
import { ApiError } from './_lib/errors.js';
import { loadTrack, cachedMedia } from './_lib/media.js';
import { extractFullStream } from './_lib/innertube.js';

async function handleStream(req, res) {
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
  const track = await loadTrack(req.query.id);
  if (!track) throw new ApiError('Song not found', { status: 404, code: 'SONG_NOT_FOUND' });
  const media = await cachedMedia(track.id);
  const videoId = String(req.query.video || media?.video?.video_id || '');
  const allowed = [media?.video, ...(media?.video?.alternatives || [])].filter(Boolean).map((item) => item.video_id);
  const direct = track.source_url?.match(/[?&]v=([\w-]{11})/)?.[1];
  if (direct) allowed.push(direct);
  if (!allowed.includes(videoId)) {
    throw new ApiError('This recording does not belong to the selected song.', { status: 400, code: 'RECORDING_MISMATCH' });
  }
  const stream = await extractFullStream(videoId);
  let start = 0;
  let end = Math.min(stream.total - 1, 1048575);
  const requested = String(req.headers.range || '').match(/^bytes=(\d+)-(\d*)$/);
  if (req.headers.range && !requested) {
    res.setHeader('Content-Range', `bytes */${stream.total}`);
    return res.status(416).end();
  }
  if (requested) {
    start = Number(requested[1]);
    end = Math.min(requested[2] ? Number(requested[2]) : start + 1048575, start + 1048575, stream.total - 1);
  }
  if (start >= stream.total || end < start) {
    res.setHeader('Content-Range', `bytes */${stream.total}`);
    return res.status(416).end();
  }
  const upstream = await fetch(stream.url, {
    headers: { ...stream.headers, Range: `bytes=${start}-${end}` },
    signal: AbortSignal.timeout(20000),
  });
  if (upstream.status !== 206 || !upstream.body) {
    await upstream.body?.cancel();
    throw new ApiError('The source refused this media range. Retry the recording.', {
      status: 502,
      code: 'STREAM_BYTES_REJECTED',
    });
  }
  res.setHeader('Content-Type', stream.mime);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Range', upstream.headers.get('content-range'));
  res.setHeader('Content-Length', upstream.headers.get('content-length') || String(end - start + 1));
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(206);
  if (req.method === 'HEAD') {
    await upstream.body.cancel();
    return res.end();
  }
  const body = Readable.fromWeb(upstream.body);
  res.on('close', () => body.destroy());
  body.on('error', () => res.destroy()).pipe(res);
}

export default route({
  GET: handleStream,
  HEAD: handleStream,
});