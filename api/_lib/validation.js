import { ApiError } from './errors.js';

/** Small, dependency-free validation helpers shared by API routes. */

export function text(value, { field = 'value', max = 200, required = false, fallback } = {}) {
  if (value === undefined || value === null) {
    if (required) throw new ApiError(`${field} is required.`, { status: 400, code: 'VALIDATION_ERROR' });
    return fallback;
  }
  if (typeof value !== 'string') {
    throw new ApiError(`${field} must be text.`, { status: 400, code: 'VALIDATION_ERROR' });
  }
  const clean = value.trim();
  if (required && !clean) throw new ApiError(`${field} is required.`, { status: 400, code: 'VALIDATION_ERROR' });
  return clean.slice(0, max) || fallback;
}

export function intId(value, { field = 'id' } = {}) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new ApiError(`${field} must be a positive integer.`, { status: 400, code: 'VALIDATION_ERROR' });
  }
  return id;
}

export function idList(value, { max = 2000 } = {}) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    throw new ApiError('Expected a list of song ids.', { status: 400, code: 'VALIDATION_ERROR' });
  }
  const unique = [];
  const seen = new Set();
  for (const item of value) {
    const id = Number(item);
    if (!Number.isSafeInteger(id) || id < 1) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    unique.push(id);
    if (unique.length >= max) break;
  }
  return unique;
}

export function settings(value) {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError('Settings must be an object.', { status: 400, code: 'VALIDATION_ERROR' });
  }
  const allowed = {};
  if (typeof value.quality === 'string') allowed.quality = value.quality.slice(0, 24);
  if (typeof value.crossfade === 'boolean') allowed.crossfade = value.crossfade;
  if (typeof value.ambient === 'boolean') allowed.ambient = value.ambient;
  if (typeof value.videoAutoPlay === 'boolean') allowed.videoAutoPlay = value.videoAutoPlay;
  return allowed;
}

/** Accepts http(s) URLs or data:image payloads up to ~450 KB. */
export function imageUrl(value) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw new ApiError('Cover image must be a URL or image data.', { status: 400, code: 'VALIDATION_ERROR' });
  }
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length > 450000) {
    throw new ApiError('Cover image is too large. Choose an image under 450 KB.', {
      status: 413,
      code: 'IMAGE_TOO_LARGE',
    });
  }
  if (/^https?:\/\//i.test(trimmed) || /^data:image\/(?:jpeg|jpg|png|webp|svg\+xml);base64,/i.test(trimmed)) {
    return trimmed;
  }
  throw new ApiError('Cover image must be an http(s) URL or a JPG, PNG, WebP or SVG data URL.', {
    status: 400,
    code: 'VALIDATION_ERROR',
  });
}