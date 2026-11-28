import { normalizeText } from './catalog.js';
import { contentPath } from './payloads-core.js';

export const FAVORITE_CHARTS_SERVICE = 'peekmosaic.favorite-charts';

export const ARTIST_EXPORT_ACTIONS = [
  { id: 'copy-artists-alphabetical', label: 'Copy artists (A–Z)', description: 'Copies artist slugs, song and version counts, views, and local favorite status as tab-separated text in alphabetical order.' },
  { id: 'copy-artists-by-views', label: 'Copy artists by total views', description: 'Copies artist slugs, song and version counts, views, and local favorite status as tab-separated text ranked by total views.' },
];

const alphabetic = new Intl.Collator('pt-BR', { sensitivity: 'base' });

function spreadsheetName(name) {
  const cell = name.replace(/[\t\r\n]+/g, ' ').trim();
  return /^[=+@"-]/u.test(cell) ? "'" + cell : cell;
}

export function artistExport(entries, orderByViews, baseUrl, favoriteUrls) {
  const artists = new Map();
  for (const entry of entries) {
    const name = entry.artist.trim();
    if (!name) continue;
    const slug = entry.chart.artist?.slug ?? '';
    const id = slug || normalizeText(name);
    let artist = artists.get(id);
    if (!artist) {
      artist = { name, slug, songs: new Map(), versions: new Set(), favorite: false };
      artists.set(id, artist);
    }
    if (slug) artist.slug = slug;
    const song = entry.title.normalize('NFC').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim();
    const views = entry.statistics?.allTimeViews ?? 0;
    artist.songs.set(song, Math.max(artist.songs.get(song) ?? 0, views));
    const version = entry.version;
    artist.versions.add(version ? JSON.stringify([version.work, version.version]) : entry.id ?? song);
    if (!artist.favorite && favoriteUrls.size && entry.id) {
      artist.favorite = favoriteUrls.has(new URL(contentPath(entry, 'txt'), baseUrl).href);
    }
  }

  const rows = Array.from(artists.values(), ({ name, slug, songs, versions, favorite }) => ({
    name, slug, versions: versions.size, favorite,
    count: songs.size,
    views: Array.from(songs.values()).reduce((sum, views) => sum + views, 0),
  }));
  rows.sort((left, right) =>
    (orderByViews ? right.views - left.views : 0) || alphabetic.compare(left.name, right.name));
  const lines = ['Artist\tSongs\tTotal views\tOriginal slug\tVersions\tFavorited'];
  for (const row of rows) {
    lines.push([spreadsheetName(row.name), row.count, row.views, spreadsheetName(row.slug), row.versions, row.favorite].join('\t'));
  }
  return { count: rows.length, tsv: lines.join('\n') };
}
