import { describe, expect, it, vi } from 'vitest';
import { clock, parseLrc } from '../../src/lib/media';
import { isLetterboxedYtimg, renderGeneratedCover, upgradeArtworkUrl, COVER_STYLES } from '../../src/lib/artwork';

describe('clock formatting', () => {
  it('formats seconds as m:ss', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(9)).toBe('0:09');
    expect(clock(65)).toBe('1:05');
    expect(clock(3599)).toBe('59:59');
  });

  it('handles missing values', () => {
    expect(clock(undefined as unknown as number)).toBe('0:00');
    expect(clock(NaN)).toBe('0:00');
  });
});

describe('parseLrc', () => {
  it('parses timestamps, milliseconds and ordering', () => {
    const lines = parseLrc('[00:12.50] Second\n[00:03.00] First\n[00:03.00] First too');
    expect(lines.map((line) => line.text)).toEqual(['First', 'First too', 'Second']);
    expect(lines[0].time).toBeCloseTo(3);
    expect(lines[2].time).toBeCloseTo(12.5);
  });

  it('applies the [offset:] tag', () => {
    const [line] = parseLrc('[offset:-500]\n[00:10.00] Words');
    expect(line.time).toBeCloseTo(9.5);
  });

  it('supports enhanced (word-level) LRC without leaking tags into text', () => {
    const [line] = parseLrc('[00:01.00]<00:01.00>Hello <00:01.50>world');
    expect(line.text).toBe('Hello world');
  });

  it('uses a music glyph for instrumental lines', () => {
    const [line] = parseLrc('[00:04.00]');
    expect(line.text).toBe('♪');
  });

  it('never returns negative times', () => {
    const [line] = parseLrc('[00:00.20]Intro\n[offset:-1000]');
    expect(line.time).toBeGreaterThanOrEqual(0);
  });

  it('returns an empty list for plain text', () => {
    expect(parseLrc('just lyrics\nwith no stamps')).toEqual([]);
  });
});

describe('artwork helpers', () => {
  it('upgrades googleusercontent sizes', () => {
    expect(upgradeArtworkUrl('https://lh3.googleusercontent.com/abc=w60-h60-l90-rj')).toBe(
      'https://lh3.googleusercontent.com/abc=w544-h544-p-l90-rj'
    );
    expect(upgradeArtworkUrl('https://lh3.googleusercontent.com/abc')).toBe(
      'https://lh3.googleusercontent.com/abc=w544-h544-p-l90-rj'
    );
  });

  it('upgrades yt3 sizes', () => {
    expect(upgradeArtworkUrl('https://yt3.ggpht.com/xyz=s60', 120)).toBe('https://yt3.ggpht.com/xyz=s120');
  });

  it('leaves ordinary artwork untouched', () => {
    expect(upgradeArtworkUrl('https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg')).toBe(
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg'
    );
    expect(upgradeArtworkUrl('')).toBe('');
    expect(upgradeArtworkUrl(undefined as unknown as string)).toBe('');
  });

  it('detects letterboxed ytimg thumbnails', () => {
    expect(isLetterboxedYtimg('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg')).toBe(true);
    expect(isLetterboxedYtimg('https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg')).toBe(false);
    expect(isLetterboxedYtimg(undefined as unknown as string)).toBe(false);
  });

  it('renders covers that embed the playlist title', () => {
    // jsdom ships no canvas backend; give the renderer a recording 2D context.
    const drawn: string[] = [];
    const gradient = { addColorStop: () => {} };
    const context = {
      createLinearGradient: () => gradient,
      createRadialGradient: () => gradient,
      fillRect: () => {},
      beginPath: () => {},
      arc: () => {},
      stroke: () => {},
      fillText: (text: string) => drawn.push(text),
      measureText: () => ({ width: 100 }),
      set fillStyle(_value: string) {},
      set strokeStyle(_value: string) {},
      set lineWidth(_value: number) {},
      set font(_value: string) {},
      set textAlign(_value: string) {},
      set textBaseline(_value: string) {},
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(() => 'data:image/png;base64,cover');

    const cover = renderGeneratedCover(COVER_STYLES[0], 'Midnight Drive');
    expect(cover).toBe('data:image/png;base64,cover');
    expect(drawn.join(' ')).toContain('Midnight Drive');

    drawn.length = 0;
    renderGeneratedCover(COVER_STYLES[0], '   ');
    expect(drawn.join(' ')).toContain('Untitled Mix');
  });
});
