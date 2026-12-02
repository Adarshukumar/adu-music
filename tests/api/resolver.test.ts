import { describe, expect, it } from 'vitest';
import { recordingId, scoreVideoCandidate } from '../../api/video.js';
import { playlistFromItem } from '../../api/feed.js';
import { LANGUAGES, language, rankClean } from '../../api/catalog.js';
import { sanitizeImage } from '../../api/playlists.js';
import { cleanSongTitle } from '../../api/lyrics.js';

describe('video source matching', () => {
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RD', 'dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ?t=30', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/embed/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
  ])('extracts the video id from %s', (url, expected) => {
    expect(recordingId(url)).toBe(expected);
  });

  it.each([
    ['https://vimeo.com/123456', null],
    ['https://www.youtube.com/watch?v=short', null],
    ['', null],
    [undefined, null],
    ['not a url', null],
  ])('rejects %j', (value, expected) => {
    expect(recordingId(value as string)).toBe(expected);
  });

  const track = { id: 1, title: 'Kesariya', artist: 'Arijit Singh', duration: 268 };

  it('prefers the official music video over lyric/karaoke uploads', () => {
    const official = scoreVideoCandidate(
      {
        video_id: 'aaaaaaaaaaa',
        title: 'Kesariya – Official Music Video | Brahmastra | Arijit Singh',
        artist: 'Sony Music India',
        duration: 268,
      },
      track
    );
    const karaoke = scoreVideoCandidate(
      { video_id: 'bbbbbbbbbbb', title: 'Kesariya Karaoke Lyrics', artist: 'Karaoke India', duration: 268 },
      track
    );
    const lyric = scoreVideoCandidate(
      { video_id: 'ccccccccccc', title: 'Kesariya (Lyrics)', artist: 'Arijit Singh', duration: 268 },
      track
    );
    expect(official.score).toBeGreaterThan(karaoke.score);
    expect(official.score).toBeGreaterThan(lyric.score);
    expect(official.titleScore).toBeGreaterThanOrEqual(0.45);
    expect(official.artistScore).toBe(1);
  });

  it('penalises unrelated titles heavily', () => {
    const unrelated = scoreVideoCandidate(
      { video_id: 'ddddddddddd', title: 'Random Podcast Episode 82', artist: 'Unknown Show', duration: 3600 },
      track
    );
    expect(unrelated.titleScore).toBeLessThan(0.45);
    expect(unrelated.score).toBeLessThan(0);
  });

  it('matches a cover when nothing else is available but ranks it below the original', () => {
    const original = scoreVideoCandidate(
      { video_id: 'eeeeeeeeeee', title: 'Kesariya (Official Video) Arijit Singh', artist: 'Arijit Singh', duration: 268 },
      track
    );
    const cover = scoreVideoCandidate(
      { video_id: 'fffffffffff', title: 'Kesariya cover', artist: 'Arijit Singh fan', duration: 268 },
      track
    );
    expect(original.score).toBeGreaterThan(cover.score);
  });
});

describe('feed playlist mapping', () => {
  it('maps a YouTube Music playlist row', () => {
    const mapped = playlistFromItem({
      id: 'VLPLabc123456789',
      title: { text: 'Bollywood Top 50' },
      subtitle: { text: 'Trending Hindi songs' },
      thumbnail: [{ url: 'https://yt3.ggpht.com/abc=w60-h60-l90-rj' }],
    });
    expect(mapped).not.toBeNull();
    expect(mapped?.remote_id).toBe('VLPLabc123456789');
    expect(mapped?.name).toBe('Bollywood Top 50');
    expect(mapped?.description).toContain('YouTube Music');
    expect(mapped?.image).toBe('https://yt3.ggpht.com/abc=s544');
  });

  it('rejects junk ids and empty names', () => {
    expect(playlistFromItem({ id: 'abc' })).toBeNull();
    expect(playlistFromItem({ id: 'VLPLabc123456789', title: { text: '  ' } })).toBeNull();
  });
});

describe('catalog ranking', () => {
  it('normalises unsupported languages to English', () => {
    expect(LANGUAGES).toContain('Hindi');
    expect(language('Telugu')).toBe('Telugu');
    expect(language('Klingon')).toBe('English');
    expect(language(undefined)).toBe('English');
  });

  it('ranks clean official tracks ahead of noisy uploads', () => {
    const ranked = rankClean([
      { id: 2, title: 'Song slowed reverb', artist: 'Fan' },
      { id: 1, title: 'Song', artist: 'Artist' },
    ]);
    expect(ranked[0].id).toBe(1);
  });
});

describe('playlist cover sanitising', () => {
  it('drops unsafe protocols without throwing', () => {
    expect(sanitizeImage('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeImage('https://cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');
  });
});

describe('lyrics title cleaning', () => {
  it('strips film/version qualifiers before matching', () => {
    expect(cleanSongTitle('Kesariya (From "Brahmastra")')).toBe('Kesariya');
    expect(cleanSongTitle('Tum Hi Ho (Film Version)')).toBe('Tum Hi Ho');
    expect(cleanSongTitle('Some Song - Official Video')).toBe('Some Song');
  });
});
