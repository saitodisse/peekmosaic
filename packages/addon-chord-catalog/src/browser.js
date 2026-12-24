import { chartVersionIdentity, chartVersionRecord, preferVersion, principalCharts } from './chart-versions.js';
import { manifest } from './manifest.js';
import { ARTIST_ANALYSIS_ACTION, ARTIST_EXPORT_ACTIONS, artistAnalysisExport, artistExport, FAVORITE_CHARTS_SERVICE } from './artist-export.js';
import { ARTIST_SIMILARITY_FILE, MAX_ARTIST_SIMILARITY_BYTES, parseArtistSimilarity } from './artist-similarity.js';
import { CATALOGS } from './data/catalogs.js';
import { categorizeListing, listCatalog, maximumChartViews, searchMetadataIndex, paginate } from './catalog.js';
import { artistPortraitUrl, chartAlbumCover, contentPath, toMeta, toContentJson, toTextOption } from './payloads-core.js';
import { createLibraryStore } from './library-store.js';
import { MAX_ARCHIVE_BYTES } from './zip-source.js';
import { sha256, sourceLines, updateSources, importArchive, importScraperFiles } from './source-import.js';

export { manifest };
const SETTINGS_KEY = 'addons:state:chord-catalog:settings:v1';
const SEARCH_ORDER_KEY = 'addons:state:chord-catalog:search-order:v1';
const SEARCH_ORDER_OPTIONS = [
  { id: 'allTimeViews', label: 'Most viewed' },
  { id: 'listAppearances', label: 'Most list appearances' },
  { id: 'versionCount', label: 'Most versions' },
];
const LOCAL_IMPORT = 'Local archives';
const ARCHIVE_FILE = /\.(zip|tar\.zst|tzst|enc)$/i;
const SCRAPER_FILE = /(?:\.txt|\.source\.json)$/i;
const MAX_SCRAPER_FILE_BYTES = 32 * 1024 * 1024;
const ARTIST_SIMILARITY = 'Artist similarity';
const REMOTE_IMPORT = 'Import from address';
const LIBRARY = 'Library';
const FIELDS = [
  { id: 'archives', label: 'Archives or chart files (.zip, .tar.zst, .tzst, .txt, .source.json)', type: 'file', accept: '.zip,.tar.zst,.tzst,application/zip,application/zstd,.txt,.json', group: LOCAL_IMPORT, sensitive: true, fileAction: 'import-local', fileDirectories: true },
  { id: 'artistRelations', label: `Similarity dataset (${ARTIST_SIMILARITY_FILE})`, type: 'file', accept: '.json,application/json', group: ARTIST_SIMILARITY, sensitive: true, fileAction: 'import-artist-relations', fileMultiple: false },
  { id: 'sources', label: 'Source catalogue URLs (one per line)', type: 'textarea', group: REMOTE_IMPORT, placeholder: 'https://example.com/source-catalog/\nhttps://example.com/downloads.tar.zst.enc#token=…' },
  { id: 'deleteSource', label: 'Downloaded source to delete (URL)', type: 'url', group: LIBRARY, placeholder: 'https://example.com/downloads.tar.zst.enc' },
  { id: 'certificate', label: 'Local private certificate (.cvcert)', type: 'file', accept: '.cvcert,.json,application/json', group: REMOTE_IMPORT, sensitive: true },
  { id: 'certificatePassphrase', label: 'Certificate passphrase', type: 'text', group: REMOTE_IMPORT, sensitive: true },
];
const ACTIONS = [
  { id: 'import-local', label: 'Import local catalogue files', group: LOCAL_IMPORT, receives: ['archives'] },
  { id: 'import-artist-relations', label: 'Import artist similarity', group: ARTIST_SIMILARITY, receives: ['artistRelations'] },
  { id: 'update', label: 'Update catalogue', group: REMOTE_IMPORT, receives: ['sources', 'certificate', 'certificatePassphrase'] },
  { id: 'delete', label: 'Delete downloaded source', variant: 'danger', group: LIBRARY, receives: ['deleteSource'] },
  ...ARTIST_EXPORT_ACTIONS.map(({ id, label }) => ({ id, label, group: LIBRARY, variant: 'secondary', receives: [] })),
  { id: ARTIST_ANALYSIS_ACTION.id, label: ARTIST_ANALYSIS_ACTION.label, group: LIBRARY, variant: 'secondary', receives: [] },
];
let library;
let baseUrl;
let hostOrigin;
let chartSnapshot;
let searchIndex;
const resultCache = new Map();

function invalidateCatalogue() {
  chartSnapshot = undefined;
  searchIndex = undefined;
  resultCache.clear();
}

function loadCharts() {
  return chartSnapshot ??= library.list()
    .then((sources) => principalCharts(sources.flatMap((source) => source.charts), (chart) => chartVersionRecord(chart)))
    .catch((error) => { chartSnapshot = undefined; throw error; });
}

async function prepareSearchIndex() {
  return searchIndex ??= library.searchEntries()
    .then((entries) => {
      const artistPortraits = new Map();
      const artistAlbumCovers = new Map();
      for (const { chart, genre } of entries) {
        // Older IndexedDB entries stored the genre alongside the compact chart.
        chart.genre ??= genre;
        const slug = chart.artist?.slug;
        if (!slug || artistPortraits.has(slug)) continue;
        const portrait = artistPortraitUrl(chart, baseUrl);
        if (portrait) artistPortraits.set(slug, portrait);
        else if (!artistAlbumCovers.has(slug)) {
          const cover = chartAlbumCover(chart);
          if (cover) artistAlbumCovers.set(slug, cover);
        }
      }
      return { entries: principalCharts(entries, (entry) => entry.version), catalogueMaxViews: maximumChartViews(entries),
        artistPortraits, artistAlbumCovers };
    })
    .catch((error) => { searchIndex = undefined; throw error; });
}

async function copyArtists(orderByViews, favorites) {
  const clipboard = navigator.clipboard;
  if (!clipboard) throw new Error('Clipboard access is unavailable in this browser.');
  const report = Promise.all([library.searchEntries(), favorites?.listUrls({ baseUrl }) ?? []])
    .then(([entries, urls]) => artistExport(entries, orderByViews, baseUrl, new Set(urls)));
  const copy = async () => {
    if (typeof ClipboardItem === 'function' && clipboard.write) {
      // Start the clipboard write during the click while IndexedDB loads.
      await clipboard.write([new ClipboardItem({
        'text/plain': report.then(({ tsv }) => new Blob([tsv], { type: 'text/plain' })),
      })]);
    } else {
      await clipboard.writeText((await report).tsv);
    }
  };
  const [result] = await Promise.all([report, copy().catch(() => {
    throw new Error('Could not copy the artists. Check this site’s clipboard permission and try again.');
  })]);
  return { status: 'success', body: `${result.count} artists copied to the clipboard.` };
}

function settings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}');
    return { sources: typeof saved.sources === 'string' ? saved.sources : '' };
  } catch { return { sources: '' }; }
}

function getSearchOrder() {
  const saved = globalThis.localStorage?.getItem(SEARCH_ORDER_KEY);
  return SEARCH_ORDER_OPTIONS.find(({ id }) => id === saved)?.id ?? '';
}

function setSearchOrder(order) {
  if (order === '') localStorage.removeItem(SEARCH_ORDER_KEY);
  else if (SEARCH_ORDER_OPTIONS.some(({ id }) => id === order)) localStorage.setItem(SEARCH_ORDER_KEY, order);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('addons:state-change', { detail: SEARCH_ORDER_KEY }));
}

export async function setup(host) {
  library = createLibraryStore();
  invalidateCatalogue();
  baseUrl = new URL('.', import.meta.url).href;
  hostOrigin = location.origin;
  host.registerService('host.resource-client', { request });
  host.registerService('peekmosaic.search-order', {
    options: () => SEARCH_ORDER_OPTIONS,
    get: getSearchOrder,
    set: setSearchOrder,
  });
  host.registerService('peekmosaic.artist-recommendations', {
    directory: library.listSimilarityArtists,
    profile: async (slug) => addArtistPortraits(await library.getArtistSimilarity(slug), { includeAlbumCovers: true }),
  });
}

async function addArtistPortraits(record, { includeAlbumCovers = false } = {}) {
  if (!record || !record.related.length) return record;
  const index = await prepareSearchIndex().catch(() => undefined);
  if (!index) return record;
  const related = record.related.map((artist) => ({
    ...artist,
    image: index.artistPortraits.get(artist.slug) ?? artist.image
      ?? (includeAlbumCovers ? index.artistAlbumCovers.get(artist.slug) : undefined),
  }));
  return { ...record, related };
}

async function contentPayload(chart) {
  const views = chart.statistics?.allTimeViews;
  const artistSlug = chart.artist?.slug;
  const hasViews = Number.isSafeInteger(views) && views >= 0;
  const needsPortrait = artistSlug && !artistPortraitUrl(chart, baseUrl);
  const index = hasViews || needsPortrait ? await prepareSearchIndex().catch(() => undefined) : undefined;
  const payload = toContentJson(chart, {
    baseUrl,
    checksum: chart.checksum,
    catalogueMaxViews: hasViews ? index?.catalogueMaxViews : undefined,
    artistImage: needsPortrait ? index?.artistPortraits.get(artistSlug) : undefined,
  });
  payload.localChartRecordUrl = new URL(contentPath(chart, 'indexeddb.json'), baseUrl).href;
  const current = chartVersionRecord(chart, chart.sourceRoot);
  if (current) {
    const alternatives = new Map();
    for (const version of await library.getChartVersions(current.work)) {
      if (version.version === current.version) continue;
      const previous = alternatives.get(version.version);
      if (!previous || preferVersion(version, previous)) alternatives.set(version.version, version);
    }
    if (alternatives.size) {
      const versions = [current, ...alternatives.values()];
      versions.sort((a, b) => Number(b.principal) - Number(a.principal) || a.label.localeCompare(b.label, 'pt-BR'));
      payload.contentVersions = versions.map((version) => ({
        label: version.label,
        url: new URL(contentPath(version, 'txt'), baseUrl).href,
        current: version.id === chart.id,
      }));
    }
  }
  if (chart.sourceId === 'artist-portal-scraper' && artistSlug && await library.hasArtistRelations(artistSlug)) {
    payload.artistRelationsUrl = new URL(`artist-relations/${encodeURIComponent(artistSlug)}.json`, baseUrl).href;
  }
  if (chart.sourceRoot) {
    if (chart.tuningId !== 'guitar-standard') delete payload.notation.tuning;
    if (chart.tuning) payload.notation.tuning = chart.tuning;
    payload.playableVersion.label = chart.versionLabel ?? 'Imported version';
    payload.chordChart.instrumentId = chart.instrumentId;
    payload.chordChart.tuningId = chart.tuningId;
    if (chart.collectedAt) payload.observability.collectedAt = chart.collectedAt;
  }
  return payload;
}

async function findChart(id) {
  const [exact] = await library.getChartsByIds([id]);
  if (exact) return exact;

  // Saved links can point at a source root that changed when the chart was reimported.
  const match = /^source:[^:]+:scraper:([^:]+)$/.exec(id);
  if (!match) return undefined;
  let sourceUrl;
  try { sourceUrl = decodeURIComponent(match[1]); }
  catch { return undefined; }
  const identity = chartVersionIdentity({ sourceId: 'artist-portal-scraper', sourceUrl });
  if (!identity) return undefined;

  let best;
  for (const candidate of await library.getChartVersions(identity.work)) {
    if (candidate.version === identity.version && (!best || preferVersion(candidate, best))) best = candidate;
  }
  return best ? (await library.getChartsByIds([best.id]))[0] : undefined;
}

/** Serves the same resource routes from the device, without consulting HTTP. */
export async function request({ url }) {
  const parsed = new URL(url);
  const base = new URL(baseUrl);
  if (parsed.origin !== base.origin || !parsed.pathname.startsWith(base.pathname)) return undefined;
  const path = parsed.pathname.slice(base.pathname.length);
  const artistMatch = /^artist-relations\/([a-z0-9-]{1,160})\.json$/u.exec(path);
  if (artistMatch) {
    const record = await addArtistPortraits(await library.getArtistRelations(artistMatch[1]));
    if (!record) return { status: 404, contentType: 'application/json',
      body: JSON.stringify({ error: 'Artist relationships not found' }) };
    return { status: 200, contentType: 'application/json', body: JSON.stringify(record) };
  }
  const match = /^(text)\/chart\/([^/]+)\/content\.(json|txt|indexeddb\.json)$/.exec(path) ?? /^(catalog|search|text)\/chart\/([^/]+)\.json$/.exec(path);
  if (!match) return undefined;
  const [, resource, encodedId, extension] = match;
  const id = decodeURIComponent(encodedId);
  const charts = resource === 'catalog' ? await loadCharts() : undefined;
  let body;
  let contentType = 'application/json';
  if (resource === 'search' || resource === 'catalog') {
    const order = resource === 'search' || id === CATALOGS[0].id ? getSearchOrder() : '';
    const searchIndex = resource === 'search' ? await prepareSearchIndex() : undefined;
    const categories = parsed.searchParams.getAll('category');
    const cacheKey = JSON.stringify([resource, id, order, categories]);
    let matches = resultCache.get(cacheKey);
    if (!matches) {
      matches = searchIndex
        ? categorizeListing(searchMetadataIndex(searchIndex.entries, id, order), categories, (entry) => entry.chart)
        : categorizeListing(listCatalog(charts, id, order), categories);
      if (resultCache.size >= 20) resultCache.delete(resultCache.keys().next().value);
      resultCache.set(cacheKey, matches);
    }
    const { items, pagination } = paginate(matches.items, {
      limit: parsed.searchParams.get('limit') ? Number(parsed.searchParams.get('limit')) : undefined,
      cursor: parsed.searchParams.get('cursor') ?? undefined,
    });
    if (resource === 'search') {
      body = JSON.stringify({ metas: items.map((entry) => toMeta(entry.chart, baseUrl, entry.versionCount)), pagination, categories: matches.categories });
    } else {
      body = JSON.stringify({ metas: items.map((chart) => toMeta(chart, baseUrl)), pagination, categories: matches.categories });
    }
  } else {
    const chart = await findChart(id);
    if (!chart) return { status: 404, contentType, body: JSON.stringify({ error: 'Chart not found' }) };
    if (extension === 'txt') { body = chart.text; contentType = 'text/plain'; }
    else if (extension === 'indexeddb.json') body = JSON.stringify(chart, null, 2);
    else body = JSON.stringify(extension === 'json' ? await contentPayload(chart) : { texts: [toTextOption(chart, baseUrl)] });
  }
  return { status: 200, contentType, body };
}

export function createTab(host) {
  return {
    title: manifest.contract.ui.title, body: manifest.contract.ui.body,
    fields: FIELDS, actions: ACTIONS, settingsGroups: [LOCAL_IMPORT, ARTIST_SIMILARITY, REMOTE_IMPORT, LIBRARY],
    persistence: {
      load: async () => ({ values: settings() }),
      save: async ({ values }) => localStorage.setItem(SETTINGS_KEY, JSON.stringify(values)),
    },
    getSnapshot: async () => {
      const sources = await library.summaries();
      const total = sources.reduce((count, source) => count + source.count, 0);
      return { status: 'info', body: `${total} downloaded charts` };
    },
    async run(actionId, values, reportProgress) {
      if (actionId === ARTIST_ANALYSIS_ACTION.id) {
        reportProgress?.({ label: 'Reading the catalogue…' });
        const [entries, profiles] = await Promise.all([
          library.searchEntries(), library.listSimilarityProfiles(),
        ]);
        const principalIds = new Set(principalCharts(entries, (entry) => entry.version)
          .filter(({ version }) => !version || version.principal)
          .map(({ id }) => id));
        reportProgress?.({ label: 'Extracting lyrics…', value: 0 });
        let lastProgress = 0;
        const previews = await library.songAnalysisPreviews(principalIds, (processed) => {
          const now = performance.now();
          if (!reportProgress || now - lastProgress < 80) return;
          lastProgress = now;
          reportProgress({
            label: `Extracting lyrics · ${processed.toLocaleString()} charts processed`,
            value: principalIds.size ? Math.min(processed / principalIds.size, 1) : undefined,
          });
        });
        reportProgress?.({ label: 'Preparing the JSON…', value: 1 });
        const report = artistAnalysisExport(entries, profiles, baseUrl, previews);
        const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
        try {
          const link = document.createElement('a');
          link.href = url;
          link.download = 'peekmosaic-artist-analysis.v1.json';
          link.click();
        } finally {
          setTimeout(() => URL.revokeObjectURL(url), 0);
        }
        const withPortrait = report.artists.filter(({ imageUrl }) => imageUrl).length;
        return { status: 'success', body: `JSON prepared for ${report.artists.length} artists. ${withPortrait} with portrait URLs.` };
      }
      if (ARTIST_EXPORT_ACTIONS.some(({ id }) => id === actionId)) {
        const favorites = host?.services.use({ id: FAVORITE_CHARTS_SERVICE, methods: [{ id: 'listUrls' }] });
        return copyArtists(actionId === 'copy-artists-by-views', favorites);
      }
      if (actionId === 'delete') {
        const candidates = sourceLines(values.deleteSource ?? '');
        if (candidates.length !== 1 || candidates[0].error) throw new Error('Enter one valid downloaded source URL to delete.');
        await library.remove(candidates[0].root);
        invalidateCatalogue();
        return { status: 'success', body: `Downloaded charts deleted: ${candidates[0].root}` };
      }
      if (actionId === 'import-local') return importLocalFiles(values.archives);
      if (actionId === 'import-artist-relations') return importLocalArtistSimilarity(values.artistRelations);
      if (actionId !== 'update') throw new Error('Unknown catalogue action.');
      // Save the list before downloading, even if every source fails.
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...settings(), sources: values.sources ?? '' }));
      const results = await updateSources(values.sources ?? '', library, fetch, {
        certificate: values.certificate,
        passphrase: values.certificatePassphrase,
      }).finally(invalidateCatalogue);
      return importReport(results);
    },
  };
}

async function readLocalFile(file, maximum, sizeError) {
  if (typeof file?.url !== 'string' || !file.url.startsWith('blob:')) throw new Error('Select a local file.');
  const response = await fetch(file.url);
  if (!response.ok) throw new Error('Could not read the selected file.');
  const blob = await response.blob();
  if (blob.size > maximum) throw new Error(sizeError);
  return new Uint8Array(await blob.arrayBuffer());
}

async function importLocalArtistSimilarity(value) {
  const files = JSON.parse(value ?? '[]');
  if (!Array.isArray(files) || files.length !== 1) throw new Error('Select one artist similarity JSON file.');
  const [file] = files;
  const name = typeof file?.name === 'string' ? file.name : 'Artist similarity file';
  try {
    const bytes = await readLocalFile(file, MAX_ARTIST_SIMILARITY_BYTES, 'Artist similarity file exceeds 128 MiB.');
    const { profiles, scoredPairs } = parseArtistSimilarity(bytes);
    await library.putArtistSimilarity(profiles);
    return { status: 'success', body: `${name}: ${profiles.length} artists and ${scoredPairs} scored pairs imported.` };
  } catch (error) {
    return { status: 'error', body: `${name}: failed (${error.message}); previous similarity data kept.` };
  }
}

async function importLocalFiles(value) {
  const files = JSON.parse(value ?? '[]');
  if (!Array.isArray(files) || files.length === 0) throw new Error('Select catalogue files or folders.');
  const results = [];
  const scraperFiles = [];
  for (const archive of files) {
    const name = typeof archive?.name === 'string' ? archive.name : 'Local archive';
    if (SCRAPER_FILE.test(name)) {
      scraperFiles.push(archive);
      continue;
    }
    if (archive?.path && !ARCHIVE_FILE.test(name)) continue;
    try {
      const bytes = await readLocalFile(archive, MAX_ARCHIVE_BYTES, 'Archive exceeds the 128 MiB import limit.');
      const root = `https://local-upload.invalid/${await sha256(bytes)}/`;
      const snapshot = await importArchive(root, bytes);
      await library.put(snapshot);
      invalidateCatalogue();
      results.push({ name, count: snapshot.charts.length, artistCount: snapshot.artistRelations?.length, warnings: snapshot.warnings });
    } catch (error) {
      results.push({ name, error: error.message });
    }
  }
  if (scraperFiles.length) {
    try {
      const entries = new Map();
      let size = 0;
      for (const file of scraperFiles) {
        const path = file.path ?? file.name;
        if (typeof path !== 'string' || /[\\\0]/.test(path) || path.split('/').some((part) => !part || part === '.' || part === '..')
          || path.split('/').at(-1) !== file.name) throw new Error('Invalid relative file path.');
        if (entries.has(path)) throw new Error(`Duplicate chart file: ${path}`);
        const bytes = await readLocalFile(file, MAX_SCRAPER_FILE_BYTES, 'Chart file exceeds the 32 MiB import limit.');
        size += bytes.length;
        if (size > MAX_ARCHIVE_BYTES) throw new Error('Chart files exceed the 128 MiB import limit.');
        entries.set(path, bytes);
      }
      const { snapshots, warnings } = await importScraperFiles(entries);
      const report = { name: 'Chart files', count: 0, warnings };
      for (const snapshot of snapshots) {
        try {
          await library.put(snapshot);
          invalidateCatalogue();
          report.count += snapshot.charts.length;
        } catch (error) {
          results.push({ name: snapshot.name, error: error.message });
        }
      }
      if (report.count) results.push(report);
    } catch (error) {
      results.push({ name: 'Chart files', error: error.message });
    }
  }
  if (!results.length) return { status: 'error', body: 'No supported catalogue files found in the selection.' };
  return importReport(results);
}

async function importReport(results) {
  if (results.length === 0) return { status: 'error', body: 'No source URLs configured.' };
  let offline = '';
  if (results.some((result) => !result.error)) {
    try {
      const ready = await prepareOffline();
      offline = ready ? '\nOffline application ready on this device.' : '\nOffline application requires a production build; chart data is stored on this device.';
    } catch (error) { offline = `\nCharts saved, but offline application preparation failed: ${error.message}`; }
  }
  const lines = results.map(({ name, root, count, artistCount, error, warnings }) =>
    `${name ?? root}: ${error ? `failed (${error}); previous charts kept` : `${count} charts imported${artistCount ? ` · relationships for ${artistCount} artists` : ''}`}${warnings?.length ? `\n${warnings.join('\n')}` : ''}`);
  return { status: results.some((result) => result.error) ? 'error' : 'success', body: lines.join('\n') + offline };
}

async function prepareOffline() {
  if (!('serviceWorker' in navigator)) return false;
  const registration = await navigator.serviceWorker.getRegistration(`${hostOrigin}/`);
  const worker = registration?.active;
  if (!worker) return false;
  // Ask the generic host worker to retain all installed manifests and bundles,
  // including add-ons the person has not opened before going offline.
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => reject(new Error('Offline preparation timed out.')), 30000);
    channel.port1.onmessage = ({ data }) => { clearTimeout(timer); channel.port1.close(); data.error ? reject(new Error(data.error)) : resolve(true); };
    worker.postMessage({ type: 'prepare-installed-addons' }, [channel.port2]);
  });
}
