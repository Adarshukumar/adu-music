import { describe, expect, it } from 'vitest';
import { ApiError, ConfigError, isDatabaseConfigured, sendError } from '../../api/_lib/errors.js';
import { normalizeListenerId } from '../../api/_lib/identity.js';
import { idList, imageUrl, intId, settings, text } from '../../api/_lib/validation.js';
import { createRes } from '../helpers/mock-vercel';

describe('api/_lib/errors', () => {
  it('ConfigError is a 503 with a stable machine code', () => {
    const error = new ConfigError();
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(503);
    expect(error.code).toBe('BACKEND_NOT_CONFIGURED');
  });

  it('isDatabaseConfigured requires both values', () => {
    expect(isDatabaseConfigured({})).toBe(false);
    expect(isDatabaseConfigured({ NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co' })).toBe(false);
    expect(
      isDatabaseConfigured({ NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k' })
    ).toBe(true);
  });

  it('sendError renders JSON with status and code', () => {
    const res = createRes();
    sendError(res, new ApiError('Nope', { status: 418, code: 'TEAPOT' }));
    expect(res.statusCode).toBe(418);
    expect(res.body).toEqual({ error: 'Nope', code: 'TEAPOT' });
  });

  it('sendError defaults unknown failures to 500 INTERNAL_ERROR', () => {
    const res = createRes();
    sendError(res, new Error('boom'));
    expect(res.statusCode).toBe(500);
    expect((res.body as { code: string }).code).toBe('INTERNAL_ERROR');
  });
});

describe('api/_lib/identity', () => {
  it('accepts canonical UUIDs and lowercases them', () => {
    const upper = '3F0C1A7E-9B2D-4C5E-8F1A-2B3C4D5E6F70';
    expect(normalizeListenerId(upper)).toBe(upper.toLowerCase());
  });

  it('trims whitespace', () => {
    expect(normalizeListenerId('  3f0c1a7e-9b2d-4c5e-8f1a-2b3c4d5e6f70  ')).toBe(
      '3f0c1a7e-9b2d-4c5e-8f1a-2b3c4d5e6f70'
    );
  });

  it.each(['', 'abc', '3f0c1a7e9b2d4c5e8f1a2b3c4d5e6f70', '3f0c1a7e-9b2d-4c5e-8f1a-2b3c4d5e6f7', 'z'.repeat(36)])(
    'rejects malformed id %j',
    (value) => {
      expect(normalizeListenerId(value)).toBeNull();
    }
  );

  it('rejects non-strings', () => {
    expect(normalizeListenerId(undefined)).toBeNull();
    expect(normalizeListenerId(42)).toBeNull();
  });
});

describe('api/_lib/validation', () => {
  it('text trims, caps length and enforces required', () => {
    expect(text('  Hello World  ', { max: 5 })).toBe('Hello');
    expect(text(undefined)).toBeUndefined();
    expect(() => text(undefined, { field: 'Name', required: true })).toThrow(/Name is required/);
    expect(() => text('   ', { field: 'Name', required: true })).toThrow(/Name is required/);
    expect(() => text(123, { field: 'Name' })).toThrow(/must be text/);
  });

  it('intId accepts positive safe integers only', () => {
    expect(intId('42')).toBe(42);
    expect(() => intId('0')).toThrow(/positive integer/);
    expect(() => intId('abc')).toThrow(ApiError);
    expect(() => intId(2.5)).toThrow(ApiError);
  });

  it('idList dedupes, drops junk and caps the list', () => {
    expect(idList([3, '4', 3, -1, 'x', 5, 5])).toEqual([3, 4, 5]);
    expect(idList(undefined)).toBeUndefined();
    expect(() => idList('nope')).toThrow(/list of song ids/);
    expect(idList(Array.from({ length: 10 }, (_, i) => i + 1), { max: 4 })).toEqual([1, 2, 3, 4]);
  });

  it('settings keeps only known keys', () => {
    expect(settings({ quality: 'High', crossfade: true, evil: 'x' })).toEqual({ quality: 'High', crossfade: true });
    expect(settings(undefined)).toBeUndefined();
    expect(() => settings('bad')).toThrow(/must be an object/);
  });

  it('imageUrl allows http(s) and image data URLs', () => {
    expect(imageUrl('https://cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');
    expect(imageUrl('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
    expect(imageUrl('')).toBe('');
    expect(imageUrl(undefined)).toBeUndefined();
    expect(() => imageUrl('javascript:alert(1)')).toThrow(/http\(s\) URL/);
  });

  it('imageUrl rejects oversized covers with 413', () => {
    const huge = 'https://cdn.example.com/' + 'a'.repeat(450001);
    try {
      imageUrl(huge);
      throw new Error('expected imageUrl to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).status).toBe(413);
      expect((error as ApiError).code).toBe('IMAGE_TOO_LARGE');
    }
  });
});
