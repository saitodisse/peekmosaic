import { chartVersionRecord, LOCAL_SCRAPER_ROOT } from './chart-versions.js';
import { createMetadataSearchEntry } from './catalog.js';
import { extractLyricsPreview } from '../../tab-renderer/core/extractLyricsPreview';
import { publicUrl, sourcePageMetadata, sourceVideos } from './source-page.js';

export const LIBRARY_DATABASE = 'addons:state:chord-catalog:v1';
const LIBRARY_DATABASE_VERSION = 12;
const SIMILARITY_DIRECTORY_KEY = ''; // Artist slugs are always nonempty.

function artistSummary({ slug, name, ratings, songs }) {
  const trackRatings = songs?.flatMap(({ ratings }) => ratings ? [ratings] : []);
  return { slug, name, ratings, ...(trackRatings?.length ? { trackRatings } : {}) };
}

function replaceArtistRelations(store, directory, records) {
  store.clear();
  directory.clear();
  for (const record of records) {
    store.put(record);
    directory.put(artistSummary(record));
  }
}

function selectedGenre(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const genre = {};
  if (Number.isSafeInteger(value.id)) genre.id = value.id;
  if (typeof value.name === 'string' && value.name.trim()) genre.name = value.name.trim();
  if (typeof value.slug === 'string' && value.slug.trim()) genre.slug = value.slug.trim();
  return Object.keys(genre).length ? genre : undefined;
}

function selectedStatistics(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const statistics = {};
  if (Number.isSafeInteger(value.allTimeViews)) statistics.allTimeViews = value.allTimeViews;
  if (Number.isSafeInteger(value.listAppearances)) statistics.listAppearances = value.listAppearances;
  return Object.keys(statistics).length ? statistics : undefined;
}

function compactLegacyChart(chart) {
  const source = chart?.scraperMetadata;
  if (!source) return false;
  delete chart.scraperMetadata;
  const sourceUrl = chart.sourceUrl ?? source.sourceUrl;
  const { canonicalUrl, imageUrl, ...page } = sourcePageMetadata(source.page, sourceUrl);
  if (canonicalUrl) chart.canonicalUrl = canonicalUrl;
  if (imageUrl) chart.imageUrl = imageUrl;
  if (Object.keys(page).length) chart.page = page;
  const videos = sourceVideos(chart.videos ?? source.chart?.videos);
  if (videos) chart.videos = videos;
  if (chart.artist) {
    const artistSourceUrl = publicUrl(source.artist?.sourceUrl, sourceUrl);
    if (artistSourceUrl) chart.artist.sourceUrl = artistSourceUrl;
    if (Number.isSafeInteger(source.artist?.id)) chart.artist.id = source.artist.id;
  }
  const genre = selectedGenre(chart.genre ?? source.artist?.genre);
  const statistics = selectedStatistics(chart.statistics ?? source.chart?.statistics);
  delete chart.chords;
  if (genre) {
    chart.genre = genre;
    chart.tags = genre.name ? [genre.name] : [];
  } else {
    delete chart.genre;
  }
  if (statistics) chart.statistics = statistics;
  else delete chart.statistics;
  chart.visits = statistics?.allTimeViews ?? chart.visits ?? 0;
  return true;
}

function chartLocations(root, index, charts) {
  return { root, index, ids: charts.map(chart => chart.id).filter(id => typeof id === 'string') };
}

/** One transaction replaces a source; small records avoid Chromium's per-value limit. */
export function createLibraryStore(indexedDB = globalThis.indexedDB) {
  let database;
  const open = () => database ??= new Promise((resolve, reject) => {
    if (!indexedDB) { reject(new Error('Persistent storage is unavailable in this browser.')); return; }
    const request = indexedDB.open(LIBRARY_DATABASE, LIBRARY_DATABASE_VERSION);
    request.onupgradeneeded = (event) => {
      const db = request.result;
      const transaction = request.transaction;
      if (!db.objectStoreNames.contains('artistRelations')) db.createObjectStore('artistRelations', { keyPath: 'slug' });
      if (!db.objectStoreNames.contains('artistSimilarity')) db.createObjectStore('artistSimilarity', { keyPath: 'slug' });
      if (!db.objectStoreNames.contains('artistDirectory')) {
        db.createObjectStore('artistDirectory', { keyPath: 'slug' });
      }
      if (event.oldVersion === 7 || event.oldVersion === 8) {
        const directory = transaction.objectStore('artistDirectory');
        const profiles = transaction.objectStore('artistRelations').openCursor();
        profiles.onsuccess = () => {
          const cursor = profiles.result;
          if (!cursor) return;
          directory.put(artistSummary(cursor.value));
          cursor.continue();
        };
      }
      const needsVersions = !db.objectStoreNames.contains('chartVersions');
      const versions = needsVersions ? db.createObjectStore('chartVersions', { keyPath: ['root', 'id'] }) : undefined;
      versions?.createIndex('work', 'work');
      versions?.createIndex('root', 'root');
      if (!db.objectStoreNames.contains('sources')) db.createObjectStore('sources', { keyPath: 'root' });
      if (!db.objectStoreNames.contains('chunks')) {
        const chunks = db.createObjectStore('chunks', { keyPath: ['root', 'index'] });
        chunks.createIndex('root', 'root');
      } else {
        const chunks = transaction.objectStore('chunks');
        if (!chunks.indexNames.contains('root')) chunks.createIndex('root', 'root');
      }
      if (!db.objectStoreNames.contains('search')) {
        const search = db.createObjectStore('search', { keyPath: ['root', 'index'] });
        search.createIndex('root', 'root');
      }
      const needsLocations = !db.objectStoreNames.contains('locations');
      if (needsLocations) {
        const locations = db.createObjectStore('locations', { keyPath: ['root', 'index'] });
        locations.createIndex('ids', 'ids', { multiEntry: true });
        locations.createIndex('root', 'root');
      }
      const search = transaction.objectStore('search');
      const locations = transaction.objectStore('locations');
      for (const name of ['sources', 'chunks']) {
        const cursorRequest = transaction.objectStore(name).openCursor();
        cursorRequest.onsuccess = () => {
          const cursor = cursorRequest.result;
          if (!cursor) return;
          const record = cursor.value;
          const { root, charts, index = -1 } = record;
          if (Array.isArray(charts)) {
            if (event.oldVersion < 3) {
              let changed = false;
              for (const chart of charts) if (compactLegacyChart(chart)) changed = true;
              if (changed) cursor.update(record);
            }
            const entries = charts.map(createMetadataSearchEntry);
            search.put({ root, index, entries });
            if (versions) for (const { version } of entries) if (version) versions.put({ ...version, root });
            if (needsLocations) locations.put(chartLocations(root, index, charts));
          }
          cursor.continue();
        };
      }
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); database = undefined; };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Close other catalogue tabs to open persistent storage.'));
  });

  async function execute(mode, operation) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const stores = ['sources', 'chunks', 'search', 'locations', 'artistRelations', 'artistDirectory', 'chartVersions', 'artistSimilarity'];
      const transaction = db.transaction(stores, mode);
      let result;
      transaction.oncomplete = () => { try { resolve(result?.()); } catch (error) { reject(error); } };
      transaction.onerror = () => reject(transaction.error ?? new Error('Library transaction failed.'));
      transaction.onabort = () => reject(transaction.error ?? new Error('Library write aborted.'));
      try { result = operation(...stores.map((name) => transaction.objectStore(name))); }
      catch (error) { transaction.abort(); reject(error); }
    });
  }

  function writeSnapshot(root, snapshot, [sources, chunks, search, locations, artistRelations, artistDirectory, versions]) {
    const parts = [];
    let charts = [];
    let size = 0;
    for (const chart of snapshot?.charts ?? []) {
      const bytes = JSON.stringify(chart).length * 2;
      if (charts.length && size + bytes > 8 * 1024 * 1024) { parts.push(charts); charts = []; size = 0; }
      charts.push(chart);
      size += bytes;
    }
    if (charts.length) parts.push(charts);
    if (snapshot?.artistRelations) replaceArtistRelations(artistRelations, artistDirectory, snapshot.artistRelations);
    const oldLocations = locations.index('root').openKeyCursor(root);
    oldLocations.onsuccess = () => {
      if (oldLocations.result) { locations.delete(oldLocations.result.primaryKey); oldLocations.result.continue(); return; }
      parts.forEach((charts, index) => locations.put(chartLocations(root, index, charts)));
    };
    const oldVersions = versions.index('root').openKeyCursor(root);
    oldVersions.onsuccess = () => {
      if (oldVersions.result) { versions.delete(oldVersions.result.primaryKey); oldVersions.result.continue(); return; }
      for (const chart of snapshot?.charts ?? []) {
        const version = chartVersionRecord(chart, root);
        if (version) versions.put(version);
      }
    };
    const cached = search.index('root').openKeyCursor(root);
    cached.onsuccess = () => {
      if (cached.result) { search.delete(cached.result.primaryKey); cached.result.continue(); return; }
      parts.forEach((charts, index) => search.put({ root, index, entries: charts.map(createMetadataSearchEntry) }));
    };
    const cursor = chunks.index('root').openKeyCursor(root);
    cursor.onsuccess = () => {
      if (cursor.result) { chunks.delete(cursor.result.primaryKey); cursor.result.continue(); return; }
      if (snapshot) {
        const { charts: ignoredCharts, artistRelations: ignoredRelations, ...metadata } = snapshot;
        sources.put({ ...metadata, chunkCount: parts.length, chartCount: snapshot.charts.length });
        parts.forEach((charts, index) => chunks.put({ root, index, charts }));
      } else sources.delete(root);
    };
  }

  function replace(root, snapshot) {
    const chart = snapshot?.charts.length === 1 ? snapshot.charts[0] : undefined;
    const version = root.startsWith(LOCAL_SCRAPER_ROOT) && chart?.sourceId === 'artist-portal-scraper'
      ? chartVersionRecord(chart, root) : undefined;
    return execute('readwrite', (...stores) => {
      if (!version) return writeSnapshot(root, snapshot, stores);
      const versions = stores[6];
      const lookup = versions.index('work').getAll(version.work);
      lookup.onsuccess = () => {
        const sourceSuffix = `:scraper:${encodeURIComponent(chart.sourceUrl)}`;
        const matches = lookup.result.filter((entry) => entry.directlyImported && entry.version === version.version
          && entry.id.endsWith(sourceSuffix));
        if (!matches.length) return writeSnapshot(root, snapshot, stores);
        // Keep every previously issued content URL usable, including copies already imported under another root.
        for (const { root: existingRoot, id } of matches) {
          writeSnapshot(existingRoot, {
            ...snapshot, root: existingRoot, charts: [{ ...chart, id, sourceRoot: existingRoot }],
          }, stores);
        }
      };
    });
  }

  function searchEntries() {
    return execute('readonly', (_sources, _chunks, search) => {
      const entries = [];
      const request = search.openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        entries.push(...cursor.value.entries);
        cursor.continue();
      };
      return () => entries;
    });
  }

  function songAnalysisPreviews(principalIds, onProcessed) {
    if (!principalIds.size) return Promise.resolve(new Map());
    return execute('readonly', (sources, chunks) => {
      const previews = new Map();
      let processed = 0;
      for (const store of [sources, chunks]) {
        const request = store.openCursor();
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) return;
          for (const chart of cursor.value.charts ?? []) {
            if (!principalIds.has(chart.id)) continue;
            processed++;
            const preview = extractLyricsPreview(chart.text);
            if (preview) previews.set(chart.id, preview);
          }
          onProcessed?.(processed);
          cursor.continue();
        };
      }
      return () => previews;
    });
  }

  function getChartsByIds(ids) {
    const orderedIds = [...new Set(ids)];
    if (orderedIds.length === 0) return Promise.resolve([]);
    const wanted = new Set(orderedIds);
    return execute('readonly', (sources, chunks, _search, locations) => {
      const blocks = new Map();
      for (const id of orderedIds) {
        const lookup = locations.index('ids').getAll(id);
        lookup.onsuccess = () => {
          for (const location of lookup.result) {
            const key = JSON.stringify([location.root, location.index]);
            if (blocks.has(key)) continue;
            blocks.set(key, { ...location, charts: [] });
            const request = location.index === -1
              ? sources.get(location.root)
              : chunks.get([location.root, location.index]);
            request.onsuccess = () => { blocks.get(key).charts = request.result?.charts ?? []; };
          }
        };
      }
      return () => {
        const found = new Map();
        // Preserve the previous precedence: ordered blocks, then legacy sources.
        const ordered = [...blocks.values()].sort((a, b) =>
          Number(a.index === -1) - Number(b.index === -1)
          || (a.root < b.root ? -1 : a.root > b.root ? 1 : 0)
          || a.index - b.index);
        for (const block of ordered) {
          for (const chart of block.charts) if (wanted.has(chart.id)) found.set(chart.id, chart);
        }
        return orderedIds.flatMap(id => found.has(id) ? [found.get(id)] : []);
      };
    });
  }

  function summaries() {
    return execute('readonly', (sources, chunks) => {
      const records = new Map();
      const chunkCounts = new Map();
      const sourceCursor = sources.openCursor();
      sourceCursor.onsuccess = () => {
        const cursor = sourceCursor.result;
        if (!cursor) return;
        const { charts: sourceCharts, ...source } = cursor.value;
        records.set(source.root, {
          root: source.root,
          name: source.name,
          importedAt: source.importedAt,
          count: Number.isSafeInteger(source.chartCount) ? source.chartCount : sourceCharts?.length ?? 0,
          needsChunkCount: !Number.isSafeInteger(source.chartCount) && source.chunkCount !== undefined,
        });
        cursor.continue();
      };
      const chunkCursor = chunks.openCursor();
      chunkCursor.onsuccess = () => {
        const cursor = chunkCursor.result;
        if (!cursor) return;
        const root = cursor.value.root;
        chunkCounts.set(root, (chunkCounts.get(root) ?? 0) + (cursor.value.charts?.length ?? 0));
        cursor.continue();
      };
      return () => [...records.values()].map(({ needsChunkCount, ...summary }) => ({
        ...summary,
        ...(needsChunkCount ? { count: chunkCounts.get(summary.root) ?? 0 } : {}),
      }));
    });
  }

  function list() {
    return execute('readonly', (sources, chunks) => {
      const records = sources.getAll();
      const parts = chunks.getAll();
      return () => {
        const grouped = new Map();
        for (const part of parts.result) {
          if (!grouped.has(part.root)) grouped.set(part.root, []);
          grouped.get(part.root)[part.index] = part.charts;
        }
        return records.result.map((source) => {
          if (source.chunkCount === undefined) return source;
          const { chunkCount, chartCount: _chartCount, ...metadata } = source;
          const blocks = grouped.get(source.root) ?? [];
          if (blocks.length !== chunkCount || Array.from({ length: chunkCount }, (_, index) => blocks[index]).some((block) => !block)) throw new Error('Incomplete stored chart library.');
          return { ...metadata, charts: blocks.flat() };
        });
      };
    });
  }

  return {
    list,
    summaries,
    searchEntries,
    songAnalysisPreviews,
    getChartsByIds,
    getChartVersions: (work) => execute('readonly', (_sources, _chunks, _search, _locations, _relations, _directory, versions) => {
      const request = versions.index('work').getAll(work);
      return () => request.result;
    }),
    put: (snapshot) => replace(snapshot.root, snapshot),
    remove: (root) => replace(root),
    hasArtistRelations: (slug) => execute('readonly', (_sources, _chunks, _search, _locations, artistRelations) => {
      const key = artistRelations.getKey(slug);
      return () => key.result !== undefined;
    }),
    getArtistRelations: (slug) => execute('readonly', (_sources, _chunks, _search, _locations, artistRelations) => {
      const record = artistRelations.get(slug);
      return () => record.result;
    }),
    listArtistSummaries: () => execute('readonly', (_sources, _chunks, _search, _locations, _artistRelations, artistDirectory) => {
      const records = artistDirectory.getAll();
      return () => records.result;
    }),
    putArtistRelations: (records) => execute('readwrite', (_sources, _chunks, _search, _locations, artistRelations, artistDirectory) => {
      replaceArtistRelations(artistRelations, artistDirectory, records);
    }),
    countArtistRelations: () => execute('readonly', (_sources, _chunks, _search, _locations, artistRelations) => {
      const count = artistRelations.count();
      return () => count.result;
    }),
    getArtistSimilarity: (slug) => execute('readonly', (_sources, _chunks, _search, _locations, _relations, _directory, _versions, similarity) => {
      const record = similarity.get(slug);
      return () => record.result;
    }),
    listSimilarityArtists: () => execute('readonly', (_sources, _chunks, _search, _locations, _relations, _directory, _versions, similarity) => {
      const record = similarity.get(SIMILARITY_DIRECTORY_KEY);
      return () => record.result?.artists ?? [];
    }),
    listSimilarityProfiles: () => execute('readonly', (_sources, _chunks, _search, _locations, _relations, _directory, _versions, similarity) => {
      const records = similarity.getAll();
      return () => records.result.filter(({ slug }) => slug !== SIMILARITY_DIRECTORY_KEY);
    }),
    putArtistSimilarity: (profiles) => execute('readwrite', (_sources, _chunks, _search, _locations, _relations, _directory, _versions, similarity) => {
      similarity.clear();
      similarity.put({ slug: SIMILARITY_DIRECTORY_KEY, artists: profiles.map(({ slug, name }) => ({ slug, name })) });
      for (const profile of profiles) similarity.put(profile);
    }),
    clear: () => execute('readwrite', (sources, chunks, search, locations, artistRelations, artistDirectory, versions, similarity) => {
      versions.clear(); sources.clear(); chunks.clear(); search.clear(); locations.clear(); artistRelations.clear(); artistDirectory.clear();
      similarity.clear();
    }),
  };
}
