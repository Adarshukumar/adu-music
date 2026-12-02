#!/usr/bin/env node
/**
 * Grow `api/data/catalog.json` from live YouTube Music discovery.
 *
 *   npm run catalog:pull              # every language, default queries
 *   npm run catalog:pull -- Hindi     # one language
 *   npm run catalog:pull -- Hindi "Arijit Singh" "Pritam"
 *
 * Why this exists: serverless instances are short-lived and their filesystem is
 * read-only, so the catalog they serve has to ship with the code. This script
 * asks YouTube Music for real, currently-playable recordings, de-duplicates
 * them against the existing file, and saves the enriched catalog so the next
 * deployment serves genuinely discovered music rather than only the seed.
 *
 * Requires outbound access to music.youtube.com. Run from a normal machine or
 * CI runner, not from a restricted sandbox.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const file = join(process.cwd(), 'api', 'data', 'catalog.json');
const document = JSON.parse(readFileSync(file, 'utf8'));

const [onlyLanguage, ...extraQueries] = process.argv.slice(2);
const DEFAULT_QUERIES = {
  English: ['Ed Sheeran official songs', 'The Weeknd official songs', 'Dua Lipa official songs'],
  Hindi: ['Arijit Singh official songs', 'Bollywood 2024 hit songs', 'Pritam official songs'],
  Telugu: ['Telugu latest hit songs', 'Sid Sriram Telugu songs', 'Anirudh Telugu songs'],
  Tamil: ['Tamil latest hit songs', 'Anirudh Ravichander songs', 'A. R. Rahman Tamil songs'],
};

const { musicSearch } = await import('../api/_lib/innertube.js');

const signature = (track) =>
  `${String(track.title).toLowerCase().replace(/[^a-z0-9 ]/g, '').trim()}|${String(track.artist)
    .toLowerCase()
    .split(/,|&|feat|ft\./)[0]
    .replace(/[^a-z0-9 ]/g, '')
    .trim()}`;

const byUrl = new Map(document.tracks.map((track) => [track.source_url, track]));
const bySong = new Map(document.tracks.map((track) => [signature(track), track]));
const nextId = () => document.tracks.reduce((max, track) => Math.max(max, Number(track.id) || 0), 0) + 1;

const languages = onlyLanguage ? [onlyLanguage] : Object.keys(DEFAULT_QUERIES);
let added = 0;
let refreshed = 0;

for (const language of languages) {
  const queries = extraQueries.length ? extraQueries : DEFAULT_QUERIES[language] || [language + ' hit songs'];
  for (const query of queries) {
    process.stdout.write(`\n${language} · ${query} … `);
    let results = [];
    try {
      results = await musicSearch(query, { type: 'song' });
    } catch (error) {
      console.log(`failed (${error.message})`);
      continue;
    }
    let local = 0;
    for (const item of results) {
      if (!item.source_url || !item.title || !item.artist || !Number.isFinite(item.duration) || item.duration < 1) continue;
      const existing = byUrl.get(item.source_url) || bySong.get(signature(item));
      const row = {
        title: item.title,
        artist: item.artist,
        album: item.album || '',
        duration: Math.round(item.duration),
        language: existing?.language || language,
        image: item.image,
        source_url: item.source_url,
        audio: '',
      };
      if (existing) {
        Object.assign(existing, row);
        refreshed += 1;
      } else {
        const created = { id: nextId(), ...row };
        document.tracks.push(created);
        byUrl.set(created.source_url, created);
        bySong.set(signature(created), created);
        added += 1;
        local += 1;
      }
    }
    console.log(`${results.length} found, ${local} new`);
  }
}

// Keep editorial playlists pointing at tracks that still exist, and top them up
// with the newest additions so every playlist stays playable.
const byLanguage = new Map();
for (const track of document.tracks) {
  if (!byLanguage.has(track.language)) byLanguage.set(track.language, []);
  byLanguage.get(track.language).push(track.id);
}
for (const playlist of document.playlists) {
  const valid = new Set(document.tracks.map((track) => track.id));
  playlist.track_ids = (playlist.track_ids || []).filter((id) => valid.has(id));
  if (playlist.track_ids.length < 8) {
    const pool = byLanguage.get(playlist.track_ids.length ? document.tracks.find((t) => t.id === playlist.track_ids[0]).language : 'English') || [];
    for (const id of pool) {
      if (playlist.track_ids.length >= 8) break;
      if (!playlist.track_ids.includes(id)) playlist.track_ids.push(id);
    }
  }
}

// Nothing came back (offline sandbox, CI without egress, YouTube hiccup): exit
// without touching the file so a bad run can never shrink the catalogue.
if (!added && !refreshed) {
  console.error('\nNo results from YouTube Music. The catalogue was left unchanged.');
  process.exit(1);
}

document.generated_at = new Date().toISOString();
document.source = 'YouTube Music discovery + curated seed';
writeFileSync(file, JSON.stringify(document, null, 1) + '\n');

console.log(
  `\nSaved ${document.tracks.length} tracks (${added} new, ${refreshed} refreshed) and ${document.playlists.length} playlists to ${file}`
);
