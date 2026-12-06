import { normalizeText } from './catalog.js';
import { principalCharts } from './chart-versions.js';
import { artistPortraitUrl, contentPath } from './payloads-core.js';
import { publicUrl } from './source-page.js';

export const FAVORITE_CHARTS_SERVICE = 'peekmosaic.favorite-charts';
export const ARTIST_ANALYSIS_ACTION = {
  id: 'export-artist-analysis',
  label: 'Download artists, songs and similarity (JSON)',
  description: 'Downloads the local catalogue with views and lyric previews, artist portraits where available, and up to ten scored similarity links per artist as JSON.',
};

export const ARTIST_EXPORT_ACTIONS = [
  { id: 'copy-artists-alphabetical', label: 'Copy artists (A–Z)', description: 'Copies artist slugs, song and version counts, views, and local favorite status as tab-separated text in alphabetical order.' },
  { id: 'copy-artists-by-views', label: 'Copy artists by total views', description: 'Copies artist slugs, song and version counts, views, and local favorite status as tab-separated text ranked by total views.' },
];

const alphabetic = new Intl.Collator('pt-BR', { sensitivity: 'base' });
const SIMILARITY_LIMIT = 10;

function analysisArtistId({ artist, chart }) {
  const name = artist.trim();
  return chart.artist?.slug || (name ? `name:${normalizeText(name) || name}` : null);
}

function exportPortrait(value, baseUrl) {
  const href = publicUrl(value, baseUrl);
  if (!href) return null;
  const { hostname } = new URL(href);
  if (!hostname.includes('.') || /^[\d.]+$/u.test(hostname)
    || /\.(?:localhost|local|invalid|test)\.?$/iu.test(hostname)) return null;
  return href;
}

function mergeSongDetails(previous, next) {
  return {
    allTimeViews: Math.max(previous?.allTimeViews ?? -1, next.allTimeViews ?? -1),
    lyricsPreview: previous?.lyricsPreview || next.lyricsPreview,
  };
}

function songDetailsByTitle(songs) {
  return Object.fromEntries([...songs.values()]
    .filter(({ details }) => details.allTimeViews >= 0 || details.lyricsPreview)
    .map(({ title, details }) => [title, {
      ...(details.allTimeViews >= 0 ? { allTimeViews: details.allTimeViews } : {}),
      ...(details.lyricsPreview ? { lyricsPreview: details.lyricsPreview } : {}),
    }]));
}

export function artistAnalysisExport(entries, profiles, baseUrl, previews = new Map()) {
  const artists = new Map();
  const uncreditedSongTitles = new Map();
  for (const { slug, name, imageUrl, related } of profiles) {
    artists.set(slug, {
      id: slug, slug, name, imageUrl: exportPortrait(imageUrl), songTitles: new Map(),
      related: [...related]
        .sort((a, b) => b.similarity - a.similarity || a.slug.localeCompare(b.slug, 'en'))
        .slice(0, SIMILARITY_LIMIT)
        .map(({ slug, similarity }, index) => ({ artistId: slug, rank: index + 1, similarity })),
    });
  }

  for (const entry of entries) {
    const id = analysisArtistId(entry);
    if (!id) continue;
    const slug = entry.chart.artist?.slug || null;
    if (!artists.has(id)) {
      artists.set(id, { id, slug, name: entry.artist.trim() || slug, imageUrl: null, songTitles: new Map(), related: [] });
    }
    const artist = artists.get(id);
    const { chart } = entry;
    artist.imageUrl ??= exportPortrait(chart.artist?.image, baseUrl) ?? exportPortrait(artistPortraitUrl({
      sourceId: chart.sourceId, imageUrl: chart.imageUrl,
    }, baseUrl));
  }

  const workDetails = new Map();
  for (const { version, id, statistics } of entries) {
    if (!version) continue;
    const views = statistics?.allTimeViews;
    workDetails.set(version.work, mergeSongDetails(workDetails.get(version.work), {
      allTimeViews: Number.isSafeInteger(views) && views >= 0 ? views : undefined,
      lyricsPreview: previews.get(id),
    }));
  }

  for (const entry of principalCharts(entries, (entry) => entry.version)) {
    const title = entry.title.trim();
    if (!title) continue;
    const key = title.normalize('NFC').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ');
    const songTitles = artists.get(analysisArtistId(entry))?.songTitles ?? uncreditedSongTitles;
    const previous = songTitles.get(key);
    const views = entry.statistics?.allTimeViews;
    const details = mergeSongDetails({
      ...workDetails.get(entry.version?.work),
      lyricsPreview: previews.get(entry.id) || workDetails.get(entry.version?.work)?.lyricsPreview,
    }, { allTimeViews: Number.isSafeInteger(views) && views >= 0 ? views : undefined });
    songTitles.set(key, {
      title: previous?.title ?? title,
      details: mergeSongDetails(previous?.details, details),
    });
  }

  return {
    schemaVersion: 1,
    kind: 'peekmosaic-artist-analysis',
    similarityLimit: SIMILARITY_LIMIT,
    uncreditedSongTitles: [...uncreditedSongTitles.values()].map(({ title }) => title).sort(alphabetic.compare),
    uncreditedSongDetails: songDetailsByTitle(uncreditedSongTitles),
    artists: [...artists.values()]
      .sort((a, b) => alphabetic.compare(a.name, b.name) || a.id.localeCompare(b.id, 'en'))
      .map(({ songTitles, related, ...artist }) => ({
        ...artist,
        songTitles: [...songTitles.values()].map(({ title }) => title).sort(alphabetic.compare),
        songDetails: songDetailsByTitle(songTitles),
        related: related.map((link) => ({ ...link, imageUrl: artists.get(link.artistId)?.imageUrl ?? null })),
      })),
  };
}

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
