import supabase from './db-client.js';
import { route } from './_lib/handler.js';
import { identity } from './_lib/identity.js';
import { ApiError } from './_lib/errors.js';
import { idList, imageUrl, intId, text } from './_lib/validation.js';

/** Kept as a named export for backwards compatibility and tests. */
export function sanitizeImage(value) {
  try {
    return imageUrl(value);
  } catch (error) {
    if (error instanceof ApiError && error.code === 'IMAGE_TOO_LARGE') throw error;
    return undefined;
  }
}

function playlistFields(body, { partial = false } = {}) {
  const fields = {};
  const name = text(body.name, { field: 'Playlist name', max: 80, required: !partial });
  if (name !== undefined) {
    if (!name) throw new ApiError('Enter a playlist name (1–80 characters).', { status: 400, code: 'VALIDATION_ERROR' });
    fields.name = name;
  }
  const description = text(body.description, { field: 'Description', max: 240 });
  if (description !== undefined) fields.description = description || 'Your music. Your way.';
  const image = imageUrl(body.image);
  if (image !== undefined) fields.image = image;
  const trackIds = idList(body.track_ids);
  if (trackIds !== undefined) fields.track_ids = trackIds;
  return fields;
}

export default route({
  async GET(req, res) {
    const owner = await identity(req);
    const { data, error } = await supabase
      .from('lf_playlists')
      .select('*')
      .or(`owner.eq.${owner},owner.eq.editorial`)
      .order('id');
    if (error) throw error;
    return res.status(200).json(data);
  },

  async POST(req, res) {
    const owner = await identity(req);
    const fields = playlistFields(req.body || {});
    const { data, error } = await supabase
      .from('lf_playlists')
      .insert({
        name: fields.name,
        owner,
        description: fields.description || 'Your music. Your way.',
        track_ids: fields.track_ids || [],
        image: fields.image || '',
      })
      .select('*')
      .single();
    if (error) throw error;
    return res.status(201).json(data);
  },

  async PUT(req, res) {
    const owner = await identity(req);
    const body = req.body || {};
    const id = intId(body.id);
    const fields = playlistFields(body, { partial: true });
    if (!Object.keys(fields).length) {
      throw new ApiError('Nothing to update.', { status: 400, code: 'VALIDATION_ERROR' });
    }
    const { data, error } = await supabase
      .from('lf_playlists')
      .update(fields)
      .eq('id', id)
      .eq('owner', owner)
      .select('*')
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new ApiError('Playlist not found.', { status: 404, code: 'PLAYLIST_NOT_FOUND' });
    return res.status(200).json(data);
  },

  async DELETE(req, res) {
    const owner = await identity(req);
    const id = intId(req.body?.id);
    const { error } = await supabase.from('lf_playlists').delete().eq('id', id).eq('owner', owner);
    if (error) throw error;
    return res.status(200).json({ ok: true });
  },
});