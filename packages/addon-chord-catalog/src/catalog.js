import { chartVersionRecord } from './chart-versions.js';
/**
 * Pure rules of the chord-chart catalogue: listing, searching, and paging.
 *
 * The module holds no HTTP code and no global state, so the handlers and the
 * tests share exactly the same behaviour.
 */

/** Characters per page used when the request does not ask for a size. */
export const DEFAULT_PAGE_SIZE = 10;
/** Hard cap for one page, matching the host's own limit range. */
export const MAX_PAGE_SIZE = 500;

/**
 * Folds text for comparison: lower case, no accents, single spaces.
 * A query typed without accents still finds an accented title.
 */
export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Section titles declared between brackets, in reading order. */
export function chartSections(text) {
  return String(text ?? '')
    .split('\n')
    .map((line, index) => ({ title: line.trim(), index }))
    .filter(({ title }) => /^\[[^\]]{1,40}\]$/.test(title))
    .map(({ title, index }) => ({ title: title.slice(1, -1).trim(), line: index }));
}

const chordToken = /^[A-G](?:[#♯b♭])?(?:(?:m|min|maj|M|dim|aug|sus|add|°|ø|\+|-)|\d|[#b]|[(),])*?(?:\/[A-G][#♯b♭]?)?$/u;

export function lyricsPreview(text) {
  const lines = [];
  let length = 0;
  for (const raw of String(text ?? '').split(/\r?\n/u)) {
    const line = raw.replace(/\[[^\]]*\]/gu, '').trim();
    if (line && (line.split(/\s+/u).every((token) => chordToken.test(token))
      || /^(?:[eEADGB]\s*)?\|[-\d|xhpb~\/\\\s]+\|?$/u.test(line))) continue;
    if (!line && (!lines.length || lines.at(-1) === '')) continue;
    lines.push(line);
    length += [...line].length + 1;
    if (length > 100) break;
  }
  return [...lines.join('\n').trim()].slice(0, 100).join('').trimEnd();
}

const normalizedFields = new WeakMap();

/** Text fields a query can match, with the weight each one carries. */
function fieldsOf(chart) {
  if (normalizedFields.has(chart)) return normalizedFields.get(chart);
  const fields = {
    title: normalizeText(chart.title),
    artist: normalizeText(chart.artist?.name),
    artistSlug: normalizeText(chart.artist?.slug),
    composers: normalizeText((chart.composers ?? []).join(' ')),
    key: normalizeText(chart.key),
    tags: normalizeText((chart.tags ?? []).join(' ')),
    chords: (chart.chords ?? []).map((chord) => normalizeText(chord)),
    lyrics: normalizeText(String(chart.text ?? '').replace(/\[[^\]]*\]/g, ' ')),
  };
  normalizedFields.set(chart, fields);
  return fields;
}

function scoreField(value, term, exactScore, partialScore) {
  if (!value) return 0;
  if (value === term) return exactScore;
  if (value.startsWith(term)) return Math.round(exactScore * 0.8);
  if (value.includes(term)) return partialScore;
  return 0;
}

/**
 * Scores one chart against the query terms.
 *
 * Every term must match somewhere; a chart that misses one term is discarded.
 * The order of the weights is the order a musician would expect: title, artist,
 * chord symbols, tags, and finally the lyrics.
 */
export function scoreChart(chart, terms) {
  const fields = fieldsOf(chart);
  let total = 0;

  for (const term of terms) {
    let best = 0;
    best = Math.max(best, scoreField(fields.title, term, 100, 60));
    best = Math.max(best, scoreField(fields.artist, term, 50, 35), scoreField(fields.artistSlug, term, 50, 35));
    best = Math.max(best, scoreField(fields.composers, term, 30, 20));
    best = Math.max(best, scoreField(fields.key, term, 25, 15));
    best = Math.max(best, scoreField(fields.tags, term, 20, 12));
    best = Math.max(best, scoreField(fields.lyrics, term, 14, 8));
    if (fields.chords.includes(term)) best = Math.max(best, 40);
    if (best === 0) return 0;
    total += best;
  }

  return total;
}

/**
 * Searches charts by title, artist, composer, key, tag, chord, or lyric word.
 * The result is deterministic: score first, then visits, then title.
 */
export function searchCharts(charts, query) {
  const terms = normalizeText(query).split(' ').filter(Boolean);
  if (terms.length === 0) return [];

  return charts
    .map((chart) => ({ chart, score: scoreChart(chart, terms) }))
    .filter((entry) => entry.score > 0)
    .sort((left, right) =>
      right.score - left.score ||
      (right.chart.visits ?? 0) - (left.chart.visits ?? 0) ||
      left.chart.title.localeCompare(right.chart.title))
    .map((entry) => entry.chart);
}

export function chartCategory(chart) {
  const genre = typeof chart.genre === 'string' ? chart.genre : chart.genre?.name;
  return typeof genre === 'string' ? genre.trim() : '';
}

/** Keeps the category choices available even when the selected filters return no rows. */
export function categorizeListing(items, selected = [], chartOf = (item) => item) {
  const labels = new Map();
  const selectedKeys = new Set(selected.map(normalizeText).filter(Boolean));
  const filtered = selectedKeys.size ? [] : items;
  for (const item of items) {
    const label = chartCategory(chartOf(item));
    const key = normalizeText(label);
    if (key && !labels.has(key)) labels.set(key, label);
    if (selectedKeys.has(key)) filtered.push(item);
  }
  return { items: filtered, categories: [...labels.values()].sort((a, b) => a.localeCompare(b, 'pt-BR')) };
}

/** Builds the small in-memory search cache used by the browser catalogue. */
export function createMetadataSearchEntry(chart) {
  const artist = chart.artist;
  const category = chartCategory(chart);
  const genre = category || chart.tags?.join(' ') || '';
  const version = chartVersionRecord(chart);
  return {
    ...(version ? { version } : {}),
    id: chart.id,
    title: chart.title ?? '',
    artist: chart.artist?.name ?? '',
    genre,
    statistics: chart.statistics,
    chart: {
      id: chart.id, title: chart.title, album: chart.album, genre: category,
      artist: artist ? { name: artist.name, slug: artist.slug, image: artist.image } : undefined,
      key: chart.key, capo: chart.capo, tempo: chart.tempo,
      ...(chart.imageUrl ? { imageUrl: chart.imageUrl, sourceId: chart.sourceId } : {}),
    },
  };
}

export function createMetadataSearchIndex(charts) {
  return charts.map(createMetadataSearchEntry);
}

/** Highest recorded view count across charts or their metadata entries. */
export function maximumChartViews(charts) {
  let max = 0;
  for (const { statistics } of charts) {
    const views = statistics?.allTimeViews;
    if (Number.isSafeInteger(views) && views > max) max = views;
  }
  return max;
}

function compareByOrder(left, right, order) {
  if (order === 'versionCount') return (right.versionCount ?? 1) - (left.versionCount ?? 1);
  return order ? (right.statistics?.[order] ?? -Infinity) - (left.statistics?.[order] ?? -Infinity) : 0;
}

/** Searches only titles, artist names, and genres without retaining chart bodies. */
export function searchMetadataIndex(index, query, order = '') {
  const terms = normalizeText(query).split(' ').filter(Boolean);
  if (terms.length === 0) return [];

  return index
    .map((entry) => {
      const fields = [
        [normalizeText(entry.title), 100, 60],
        [normalizeText(entry.artist), 50, 35],
        [normalizeText(entry.genre), 20, 12],
      ];
      let score = 0;
      for (const term of terms) {
        let best = 0;
        for (const [value, exactScore, partialScore] of fields) {
          if (value === term) best = Math.max(best, exactScore);
          else if (value.startsWith(term)) best = Math.max(best, Math.round(exactScore * 0.8));
          else if (value.includes(term)) best = Math.max(best, partialScore);
        }
        if (best === 0) return { entry, score: 0 };
        score += best;
      }
      return { entry, score };
    })
    .filter((match) => match.score > 0)
    .sort((left, right) =>
      compareByOrder(left.entry, right.entry, order) ||
      right.score - left.score || left.entry.title.localeCompare(right.entry.title))
    .map((match) => match.entry);
}

/** Named views over the same data set. An unknown identifier returns nothing. */
export function listCatalog(charts, catalogId, order = '') {
  const ordered = [...charts];
  switch (catalogId) {
    case 'recent':
      return ordered.sort((left, right) =>
        compareByOrder(left, right, order) || String(right.updatedAt).localeCompare(String(left.updatedAt)));
    case 'popular':
      return ordered.sort((left, right) => (right.visits ?? 0) - (left.visits ?? 0));
    case 'beginner':
      return ordered
        .filter((chart) => (chart.difficulty ?? 5) <= 2)
        .sort((left, right) => (left.difficulty ?? 5) - (right.difficulty ?? 5) || left.title.localeCompare(right.title));
    case 'alphabetical':
      return ordered.sort((left, right) => left.title.localeCompare(right.title));
    default:
      return [];
  }
}

function parseCursor(cursor) {
  if (cursor === undefined || cursor === null || cursor === '') return 0;
  const value = Number(cursor);
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function resolveLimit(limit) {
  if (typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit < 1) return DEFAULT_PAGE_SIZE;
  return Math.min(MAX_PAGE_SIZE, limit);
}

/**
 * Slices one page and reports an opaque cursor for the next one.
 * The cursor is the offset itself, which keeps the server stateless.
 */
export function paginate(items, page = {}) {
  const limit = resolveLimit(page.limit);
  const offset = parseCursor(page.cursor);
  const slice = items.slice(offset, offset + limit);
  const nextOffset = offset + slice.length;
  return {
    items: slice,
    pagination: {
      limit,
      total: items.length,
      ...(nextOffset < items.length ? { next: String(nextOffset) } : {}),
    },
  };
}

export function findChart(charts, id) {
  return charts.find((chart) => chart.id === id);
}
