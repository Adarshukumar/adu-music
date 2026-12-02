import supabase from './db-client.js';
import { route } from './_lib/handler.js';
import { identity } from './_lib/identity.js';
import { idList, settings } from './_lib/validation.js';

const DEFAULT_SETTINGS = { quality: 'Auto', crossfade: false };

export async function readListener(owner) {
  const { data, error } = await supabase
    .from('lf_listeners')
    .select('*')
    .eq('owner', owner)
    .maybeSingle();
  if (error) throw error;
  if (data) return data;
  const created = await supabase
    .from('lf_listeners')
    .upsert({ owner, likes: [], recent: [], settings: DEFAULT_SETTINGS })
    .select('*')
    .single();
  if (created.error) throw created.error;
  return created.data;
}

export default route({
  async GET(req, res) {
    const owner = await identity(req);
    return res.status(200).json(await readListener(owner));
  },

  async PUT(req, res) {
    const owner = await identity(req);
    const body = req.body || {};
    const likes = idList(body.likes, { max: 2000 });
    const recent = idList(body.recent, { max: 100 });
    const nextSettings = settings(body.settings);

    const changes = { owner, updated_at: new Date().toISOString() };
    if (likes !== undefined) changes.likes = likes;
    if (recent !== undefined) changes.recent = recent;
    if (nextSettings !== undefined) changes.settings = nextSettings;

    const { data, error } = await supabase.from('lf_listeners').upsert(changes).select('*').single();
    if (error) throw error;
    return res.status(200).json(data);
  },
});