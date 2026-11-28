import { describe, expect, it } from 'vitest';
import { importSource, importArchive, importScraperFiles, sha256, sourceLines, updateSources } from './source-import.js';
import { toContentJson, toMeta } from './payloads-core.js';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { readFile } from 'node:fs/promises';
import { encryptedTestArchive } from './test-crypto-fixture.js';
import { IDBFactory } from 'fake-indexeddb';
import { createLibraryStore } from './library-store.js';

const ROOT = 'https://example.test/source-catalog/';

it('imports the optional artist relationship sidecar from ZIP alongside charts', async () => {
  const { bytes: fixture } = await scraperZip();
  const path = 'downloads/artist-relations.v1.json';
  const dataset = {
    schemaVersion: 1, catalogue: 'artist-portal-scraper',
    artists: [{ slug: 'one', name: 'One' }, { slug: 'two', name: 'Two' }],
    pairs: [{ a: 'one', b: 'two', discovery: { jev: 'ab', microsoft: 'both' } }],
  };
  const zipped = zipSync({ ...unzipSync(fixture), [path]: strToU8(JSON.stringify(dataset)) });
  const snapshot = await importArchive(ROOT, zipped);
  expect(snapshot.charts).toHaveLength(1);
  expect(snapshot.artistRelations[0].related[0].discovery).toEqual({ jev: 'ab', microsoft: 'both' });
  expect(snapshot.artistRelations[1].related[0].discovery).toEqual({ jev: 'ba', microsoft: 'both' });

  const mixedInvalid = zipSync({ ...unzipSync(fixture), [path]: strToU8('invalid') });
  const recovered = await importArchive(ROOT, mixedInvalid);
  expect(recovered.charts).toHaveLength(1);
  expect(recovered).not.toHaveProperty('artistRelations');
  expect(recovered.warnings).toContain('Invalid artist relationships: expected UTF-8 JSON.');

  const standalone = await importArchive(ROOT, zipSync({ [path]: strToU8(JSON.stringify(dataset)) }));
  expect(standalone.charts).toEqual([]);
  expect(standalone.artistRelations).toHaveLength(2);
});
async function fixture({ broken = false, corrupt = false, sidecar = true, inline = true, path = 'entities/charts.ndjson' } = {}) {
  const schemaVersion = '1.3.0';
  const envelope = (entityType, id, payload) => ({ sourceId: 'source-a', schemaVersion, entityType, sourceRecordId: id, payload });
  const rows = {
    artist: ['a', 'b'].map((id) => envelope('artist', id, { slug: id, name: `Artist ${id}` })),
    musicalWork: ['a', 'b'].map((id) => envelope('musicalWork', `work-${id}`, { title: 'Same title', artistSlug: id, identityKey: `work-${id}`,
      ...(id === 'a' ? { album: { title: 'Álbum de estreia', firstReleasedYear: 1976 } } : {}) })),
    playableVersion: ['a', 'b'].map((id) => envelope('playableVersion', `version-${id}`, { title: 'Original', musicalWorkKey: `work-${id}`, artistSlug: id, sourceKey: 'C', instrumentId: 'guitar', tuningId: 'guitar-standard' })),
    chordChart: ['a', 'b'].map((id) => envelope('chordChart', `chart-${id}`, { playableVersionSourceRecordId: broken ? 'missing' : `version-${id}`, rawText: `[Verse]\nC   G\nSong ${id}` })),
  };
  const files = [];
  const responses = new Map();
  const checksums = {};
  for (const [entityType, records] of Object.entries(rows)) {
    const url = entityType === 'chordChart' ? path : `entities/${entityType}.ndjson`;
    const text = records.map((record) => JSON.stringify(record)).join('\n') + '\n';
    const digest = await sha256(text);
    files.push({ url, entityType, mediaType: 'application/x-ndjson', sizeBytes: new TextEncoder().encode(text).length, ...(inline ? { sha256: digest } : {}) });
    checksums[url] = digest;
    responses.set(new URL(url, ROOT).href, text + (corrupt && entityType === 'chordChart' ? ' ' : ''));
  }
  responses.set(`${ROOT}source-manifest.json`, JSON.stringify({ id: 'source-a', name: 'Artists', schemaVersion, mode: 'readonly', capabilities: { pull: true, auth: 'none' }, files }));
  if (sidecar) responses.set(`${ROOT}checksums.json`, JSON.stringify(checksums));
  return { responses, fetchFn: async (url) => new Response(responses.get(url) ?? 'Not found', { status: responses.has(url) ? 200 : 404 }) };
}

function memoryStore(initial = []) {
  const sources = new Map(initial.map((source) => [source.root, source]));
  return { list: async () => [...sources.values()], put: async (snapshot) => sources.set(snapshot.root, snapshot) };
}

describe('Source Catalog importer', () => {
  it('normalizes root URLs, ignores duplicate lines, and reports invalid lines independently', () => {
    expect(sourceLines(`${ROOT}\n${ROOT.slice(0, -1)}\n\nfile:///x`)).toEqual([{ root: ROOT }, { root: 'file:///x', error: expect.any(String) }]);
  });
  it('joins multiple artists and keeps equally titled charts distinct', async () => {
    const { fetchFn } = await fixture();
    const snapshot = await importSource(ROOT, fetchFn);
    expect(snapshot.charts.map((chart) => chart.artist.name)).toEqual(['Artist a', 'Artist b']);
    expect(new Set(snapshot.charts.map((chart) => chart.id)).size).toBe(2);
    expect(snapshot.charts[0].checksum).toBe(await sha256(snapshot.charts[0].text));
    expect(snapshot.charts[0].album).toEqual({ title: 'Álbum de estreia', firstReleasedYear: 1976 });
    expect(snapshot.charts[1]).not.toHaveProperty('album');
  });
  it('supports checksums only in descriptors or only in the sidecar', async () => {
    for (const options of [{ sidecar: false }, { inline: false }]) {
      const { fetchFn } = await fixture(options);
      expect((await importSource(ROOT, fetchFn)).charts).toHaveLength(2);
    }
  });
  it('rejects bytes changed before parsing', async () => {
    const { fetchFn } = await fixture({ corrupt: true });
    await expect(importSource(ROOT, fetchFn)).rejects.toThrow('Integrity check failed');
  });
  it('rejects broken relationships before publishing a source', async () => {
    const { fetchFn } = await fixture({ broken: true });
    await expect(importSource(ROOT, fetchFn)).rejects.toThrow('Broken chart relationship');
  });
  it('rejects traversal and escaped paths', async () => {
    for (const path of ['../charts.ndjson', '%2e%2e/charts.ndjson', '/charts.ndjson', 'https://elsewhere.test/charts.ndjson']) {
      const { fetchFn } = await fixture({ path });
      await expect(importSource(ROOT, fetchFn)).rejects.toThrow(/relative paths|root/);
    }
  });
  it('retains a failed snapshot while independently importing healthy sources', async () => {
    const old = { root: 'https://failed.test/', charts: [{ id: 'old', text: 'old chart' }] };
    const store = memoryStore([old]);
    const { fetchFn } = await fixture();
    const results = await updateSources(`${old.root}\n${ROOT}`, store, fetchFn);
    expect(results[0].error).toContain('HTTP 404');
    expect(results[1].count).toBe(2);
    expect((await store.list())[0]).toEqual(old);
  });
  it('does not remove snapshots when their URL leaves the settings list', async () => {
    const old = { root: ROOT, charts: [{ id: 'old' }] };
    const store = memoryStore([old]);
    await updateSources('', store, () => { throw new Error('Must not fetch'); });
    expect(await store.list()).toEqual([old]);
  });
  it('reports storage errors without declaring a successful import', async () => {
    const { fetchFn } = await fixture();
    const results = await updateSources(ROOT, { put: async () => { throw new Error('Quota exceeded'); } }, fetchFn);
    expect(results).toEqual([{ root: ROOT, error: 'Quota exceeded' }]);
  });
});

const ZIP_URL = 'https://example.test/downloads.zip';
const SCRAPER_TEXT = '[Intro]\r\nC   G\r\n  Canção brasileira  \r\n';
async function scraperZip({ prefix = 'downloads/artist/', changeText = false, missingText = false } = {}) {
  const data = {
    source: 'Cifra Club', sourceUrl: 'https://www.cifraclub.com.br/artist/song/', collectedAt: '2026-10-18T12:00:00Z',
    artist: { id: 5579, name: 'Artista', slug: 'artist', sourceUrl: '/artist/', genre: { id: 39, name: 'MPB', slug: 'mpb' } }, title: 'Canção',
    page: {
      canonicalUrl: 'https://www.cifraclub.com.br/artist/canonical/', imageUrl: '/images/song.jpg',
      language: 'pt-BR', title: 'Canção - Artista - Cifra Club',
      extractionSelector: 'pre[data-chord-content]', structuredVersionFound: false,
    },
    file: { name: 'song.txt', sha256: await sha256(SCRAPER_TEXT), bytes: strToU8(SCRAPER_TEXT).length },
    chart: { displayedKey: 'C', capo: 2, tuning: 'E A D G B E', instrument: { slug: 'cifra-group' }, composers: ['Compositor'], version: { name: 'Principal' }, statistics: { allTimeViews: 1234, listAppearances: 42 } },
    chords: [{ name: 'C', shapes: { guitar: ['X 3 2 0 1 0'] } }, { name: 'G' }],
  };
  const files = { [`${prefix}song.source.json`]: strToU8(JSON.stringify(data)), [`${prefix}songs.json`]: strToU8('[]') };
  if (!missingText) files[`${prefix}song.txt`] = strToU8(changeText ? 'changed text' : SCRAPER_TEXT);
  return { bytes: zipSync(files), data };
}
const zipFetch = (bytes) => async () => new Response(bytes, { headers: { 'Content-Type': 'application/zip' } });

it('imports the newest scraper pair per source URL while keeping other versions', async () => {
  const { data } = await scraperZip();
  const newer = 'G   D\r\n  Canção atualizada  \r\n';
  const collectedAt = '2026-11-26T17:36:46Z';
  const files = new Map([
    ['artist/song.txt', strToU8(SCRAPER_TEXT)],
    ['artist/song.source.json', strToU8(JSON.stringify(data))],
    ['artist/song_principal.txt', strToU8(newer)],
    ['artist/song_principal.source.json', strToU8(JSON.stringify({
      ...data, collectedAt, file: { name: 'song_principal.txt', sha256: await sha256(newer), bytes: strToU8(newer).length },
    }))],
    ['artist/song_simplificada.txt', strToU8(SCRAPER_TEXT)],
    ['artist/song_simplificada.source.json', strToU8(JSON.stringify({
      ...data, sourceUrl: `${data.sourceUrl}simplificada.html`, file: { ...data.file, name: 'song_simplificada.txt' },
      chart: { ...data.chart, version: { name: 'Simplificada' } },
    }))],
  ]);

  for (const entries of [files, new Map([...files].reverse())]) {
    const { snapshots, warnings } = await importScraperFiles(entries);
    const charts = snapshots.flatMap((snapshot) => snapshot.charts);
    expect(charts).toHaveLength(2);
    expect(charts).toContainEqual(expect.objectContaining({ sourceUrl: data.sourceUrl, collectedAt, text: newer }));
    expect(charts).toContainEqual(expect.objectContaining({ versionLabel: 'Simplificada' }));
    expect(warnings).toEqual(['1 duplicate chart pair(s) ignored. The newest collection per source URL was kept.']);
  }

  const snapshot = await importArchive(ZIP_URL, zipSync(Object.fromEntries(files)));
  expect(snapshot.charts).toHaveLength(2);
  expect(snapshot.charts[0]).toMatchObject({ collectedAt, text: newer });

  files.set('artist/song.txt', strToU8('corrupt'));
  await expect(importScraperFiles(files)).rejects.toThrow('Integrity check failed');
});

describe('TAR with Zstandard imports', () => {
  it('imports an archive containing the root directory entry ./', async () => {
    const bytes = await readFile(new URL('./fixtures/root-directory.tar.zst', import.meta.url));
    const snapshot = await importArchive('https://local-upload.invalid/root', bytes);
    expect(snapshot.charts).toHaveLength(2);
  });
  it('imports an entire downloads folder packed with tar -I zstd, preserving artists and text', async () => {
    const bytes = await readFile(new URL('./fixtures/downloads.tar.zst', import.meta.url));
    const root = 'https://example.test/downloads.tar.zst';
    const requests = [];
    const store = memoryStore();
    const result = await updateSources(root, store, async (url) => { requests.push(url); return new Response(bytes); });
    expect(result).toEqual([{ root, count: 2, warnings: ['1 TXT file(s) without .source.json were ignored.'] }]);
    expect(requests).toEqual([root]);
    const snapshot = (await store.list())[0];
    expect(snapshot.charts.map((chart) => chart.artist.slug).sort()).toEqual(['first', 'second']);
    expect(snapshot.charts[0].text).toBe('[Intro]\r\nC   G\r\n  Exemplo  \r\n');
  });
  it('keeps a fragment access token out of the source URL and sends it as a bearer header', async () => {
    const bytes = await readFile(new URL('./fixtures/downloads.tar.zst', import.meta.url));
    const token = 'v1.YWJj.ZGVm';
    const url = `https://downloads.example/api/downloads.tar.zst#token=${token}`;
    const requests = [];
    const store = memoryStore();
    const result = await updateSources(url, store, async (requestUrl, options) => {
      requests.push({ url: requestUrl, authorization: new Headers(options.headers).get('Authorization') });
      return new Response(bytes);
    });
    expect(sourceLines(url)).toEqual([{ root: 'https://downloads.example/api/downloads.tar.zst', token }]);
    expect(requests).toEqual([{ url: 'https://downloads.example/api/downloads.tar.zst', authorization: `Bearer ${token}` }]);
    expect(result[0].root).toBe('https://downloads.example/api/downloads.tar.zst');
    expect((await store.list())[0].root).not.toContain(token);
  });

  it('downloads ciphertext with the link token, decrypts locally, and imports the complete archive', async () => {
    const plaintext = (await scraperZip()).bytes;
    const passphrase = 'a correct horse battery 2026';
    const encrypted = await encryptedTestArchive(plaintext, passphrase);
    const token = 'v1.YWJj.ZGVm';
    const url = `https://downloads.example/api/downloads.tar.zst.enc#token=${token}`;
    const store = memoryStore();
    const requests = [];
    const results = await updateSources(url, store, async (requestUrl, options) => {
      requests.push({ url: requestUrl, authorization: new Headers(options.headers).get('Authorization') });
      return new Response(encrypted.bytes);
    }, { certificate: encrypted.certificate, passphrase });
    expect(requests).toEqual([{ url: 'https://downloads.example/api/downloads.tar.zst.enc', authorization: `Bearer ${token}` }]);
    expect(results).toEqual([{ root: 'https://downloads.example/api/downloads.tar.zst.enc', count: 1 }]);
    expect((await store.list())[0].charts[0].title).toBe('Canção');
  });

  it('keeps the previous charts when the local certificate password is wrong', async () => {
    const plaintext = (await scraperZip()).bytes;
    const encrypted = await encryptedTestArchive(plaintext, 'right horse battery staple');
    const root = 'https://downloads.example/downloads.tar.zst.enc';
    const previous = { root, charts: [{ id: 'existing' }] };
    const store = memoryStore([previous]);
    const result = await updateSources(root, store, async () => new Response(encrypted.bytes), {
      certificate: encrypted.certificate, passphrase: 'wrong password',
    });
    expect(result[0].error).toMatch(/certificate|passphrase|decrypt/i);
    expect(await store.list()).toEqual([previous]);
  });

  it('rejects malformed fragment access tokens', () => {
    expect(sourceLines('https://downloads.example/api/downloads.tar.zst#token=plain-secret')[0].error).toMatch(/token/i);
    expect(sourceLines('https://downloads.example/api/downloads.tar.zst#token=a&extra=b')[0].error).toMatch(/fragment/i);
  });

  it('retains signed TAR URLs and identifies Zstandard from bytes even with a ZIP filename', async () => {
    const bytes = await readFile(new URL('./fixtures/downloads.tar.zst', import.meta.url));
    const root = 'https://example.test/downloads.tar.zst?signature=test';
    expect(sourceLines(root)).toEqual([{ root }]);
    expect(sourceLines('https://example.test/downloads.tzst')).toEqual([{ root: 'https://example.test/downloads.tzst' }]);
    expect((await importSource(ZIP_URL, async () => new Response(bytes))).charts).toHaveLength(2);
  });

  it('detects unencrypted bytes even when the URL ends in .enc', async () => {
    const bytes = await readFile(new URL('./fixtures/downloads.tar.zst', import.meta.url));
    const snapshot = await importSource('https://example.test/downloads.tar.zst.enc', async () => new Response(bytes));
    expect(snapshot.charts).toHaveLength(2);
  });

  it('imports a local binary archive without fetching its source URL', async () => {
    const bytes = await readFile(new URL('./fixtures/downloads.tar.zst', import.meta.url));
    const snapshot = await importArchive('https://local-upload.invalid/example', bytes);
    expect(snapshot.charts).toHaveLength(2);
    expect(snapshot.charts[0].sourceRoot).toBe('https://local-upload.invalid/example');
  });

  it('requires credentials for encrypted bytes regardless of extension', async () => {
    const encrypted = await encryptedTestArchive((await scraperZip()).bytes, 'right horse battery staple');
    await expect(importSource('https://example.test/downloads.zip', async () => new Response(encrypted.bytes))).rejects.toThrow(/certificate/);
    expect((await importArchive('https://local-upload.invalid/encrypted', encrypted.bytes, { certificate: encrypted.certificate, passphrase: 'right horse battery staple' })).charts).toHaveLength(1);
  });

  it('keeps the previous library when the Zstandard download is truncated', async () => {
    const bytes = await readFile(new URL('./fixtures/downloads.tar.zst', import.meta.url));
    const root = 'https://example.test/downloads.tar.zst';
    const previous = { root, charts: [{ id: 'existing' }] };
    const store = memoryStore([previous]);
    const results = await updateSources(root, store, async () => new Response(bytes.subarray(0, bytes.length - 8)));
    expect(results[0].error).toBeTruthy();
    expect(await store.list()).toEqual([previous]);
  });

});

describe('ZIP source imports', () => {
  it('preserves ZIP URLs, signed queries and deduplicates them without appending a slash', () => {
    const signed = `${ZIP_URL}?token=example`;
    expect(sourceLines(`${ZIP_URL}\n${ZIP_URL}\n${signed}`)).toEqual([{ root: ZIP_URL }, { root: signed }]);
    expect(sourceLines(`${ROOT}source-manifest.json`)).toEqual([{ root: ROOT }]);
  });

  it('converts scraper pairs while storing only metadata used by the app', async () => {
    const { bytes, data } = await scraperZip();
    const snapshot = await importSource(ZIP_URL, zipFetch(bytes));
    expect(snapshot.root).toBe(ZIP_URL);
    expect(snapshot.charts).toHaveLength(1);
    expect(snapshot.charts[0]).toMatchObject({ title: 'Canção', text: SCRAPER_TEXT, artist: { name: 'Artista', slug: 'artist' },
      key: 'C', capo: 2, composers: ['Compositor'], genre: { name: 'MPB' }, tags: ['MPB'], visits: 1234,
      statistics: { allTimeViews: 1234, listAppearances: 42 }, collectedAt: data.collectedAt,
      canonicalUrl: data.page.canonicalUrl, imageUrl: 'https://www.cifraclub.com.br/images/song.jpg',
      sourceUrl: data.sourceUrl, instrumentId: 'guitar', tuningId: 'guitar-standard' });
    expect(snapshot.charts[0]).not.toHaveProperty('scraperMetadata');
    expect(snapshot.charts[0]).not.toHaveProperty('chords');
    const payload = toContentJson(snapshot.charts[0], { baseUrl: 'https://example.test/', checksum: snapshot.charts[0].checksum });
    expect(payload.musicalWork).toMatchObject({
      artistId: 5579, artistName: 'Artista', artistSlug: 'artist', artistSourceUrl: 'https://www.cifraclub.com.br/artist/',
      genre: data.artist.genre,
    });
    expect(payload.playableVersion.statistics).toEqual({ allTimeViews: 1234, listAppearances: 42 });
    expect(payload.source).toMatchObject({ ...data.page, imageUrl: 'https://www.cifraclub.com.br/images/song.jpg' });
    expect(toMeta({
      ...snapshot.charts[0],
      artist: { ...snapshot.charts[0].artist, image: '/artist.jpg' },
    }, 'https://example.test/').displayFields).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'artist', image: 'https://example.test/artist.jpg' }),
      expect.objectContaining({ id: 'song', image: 'https://www.cifraclub.com.br/images/song.jpg' }),
    ]));
    const portraitUrl = 'https://akamai.sscdn.co/letras/360x360/fotos/a/b/c/d/portrait.jpg';
    const portraitFields = toMeta({ ...snapshot.charts[0], imageUrl: portraitUrl }, 'https://example.test/').displayFields;
    expect(portraitFields.find(({ id }) => id === 'artist')?.image).toBe(portraitUrl);
    expect(portraitFields.find(({ id }) => id === 'album')?.image).toBeUndefined();
    const albumCover = 'https://akamai.sscdn.co/letras/360x360/albuns/a/b/c/d/cover.jpg';
    const resizedCover = albumCover.replace('360x360', '180x180');
    const coverFields = toMeta({ ...snapshot.charts[0], imageUrl: resizedCover }, 'https://example.test/').displayFields;
    expect(coverFields.find(({ id }) => id === 'artist')?.image).toBeUndefined();
    expect(coverFields.find(({ id }) => id === 'album')).toMatchObject({ value: '—', image: albumCover });

    const files = unzipSync(bytes);
    const metadataPath = Object.keys(files).find((path) => path.endsWith('.source.json'));
    files[metadataPath] = strToU8(JSON.stringify({
      ...data, page: { ...data.page, imageUrl: portraitUrl },
      song: { album: { title: 'Álbum de estreia', firstReleasedYear: 1976 }, image: { x1: resizedCover } },
    }));
    const named = await importSource(ZIP_URL, zipFetch(zipSync(files)));
    const namedFields = toMeta(named.charts[0], 'https://example.test/').displayFields;
    expect(namedFields.find(({ id }) => id === 'album')).toMatchObject({ value: 'Álbum de estreia', detail: '1976', image: albumCover });
    expect(namedFields.find(({ id }) => id === 'artist')?.image).toBe(portraitUrl);
  });

  it('restores source metadata and per-version video links from IndexedDB after import', async () => {
    const { data } = await scraperZip();
    data.chart.videos = {
      music: { youtubeId: 'XpqqjU7u5Yc', url: 'https://example.test/ignored' },
      lesson: { url: 'https://youtu.be/-xTvXycX-h8' },
    };
    const indexedDB = new IDBFactory();
    const readChart = async () => {
      const { snapshots } = await importScraperFiles(new Map(Object.entries({
        'song.txt': strToU8(SCRAPER_TEXT),
        'song.source.json': strToU8(JSON.stringify(data)),
      })));
      const [snapshot] = snapshots;
      await createLibraryStore(indexedDB).put(snapshot);
      const [chart] = await createLibraryStore(indexedDB).getChartsByIds([snapshot.charts[0].id]);
      return chart;
    };

    const chart = await readChart();
    expect(chart).toMatchObject({
      artist: { id: 5579, name: data.artist.name, slug: data.artist.slug, sourceUrl: 'https://www.cifraclub.com.br/artist/' },
      genre: data.artist.genre,
      canonicalUrl: data.page.canonicalUrl,
      imageUrl: 'https://www.cifraclub.com.br/images/song.jpg',
      page: {
        language: 'pt-BR', title: data.page.title,
        extractionSelector: data.page.extractionSelector, structuredVersionFound: false,
      },
      videos: {
        music: { youtubeId: 'XpqqjU7u5Yc', url: 'https://www.youtube.com/watch?v=XpqqjU7u5Yc' },
        lesson: { youtubeId: '-xTvXycX-h8', url: 'https://www.youtube.com/watch?v=-xTvXycX-h8' },
      },
    });
    expect(toContentJson(chart, { baseUrl: ROOT }).externalLinks).toEqual([
      { label: 'YouTube', url: 'https://www.youtube.com/watch?v=XpqqjU7u5Yc' },
      { label: 'Aula no YouTube', url: 'https://www.youtube.com/watch?v=-xTvXycX-h8' },
      { label: 'YouTube Music', url: 'https://music.youtube.com/search?q=Artista+Can%C3%A7%C3%A3o' },
    ]);
    data.chart.videos.music.youtubeId = '../anything';
    const links = toContentJson(await readChart(), { baseUrl: ROOT }).externalLinks;
    expect(links[0].url).toBe('https://www.youtube.com/results?search_query=Artista+Can%C3%A7%C3%A3o');
    expect(toContentJson({ ...chart, videos: { music: 'd70UZSSDq1k' } }, { baseUrl: ROOT }).externalLinks[0].url)
      .toBe('https://www.youtube.com/watch?v=d70UZSSDq1k');
  });

  it('imports multiple artists together and reports auxiliary TXT files without metadata', async () => {
    const { bytes, data } = await scraperZip();
    const files = unzipSync(bytes);
    files['downloads/second/song.txt'] = strToU8(SCRAPER_TEXT);
    files['downloads/second/song.source.json'] = strToU8(JSON.stringify({ ...data,
      artist: { name: 'Segunda artista', slug: 'second' }, sourceUrl: 'https://www.cifraclub.com.br/second/song/' }));
    files['downloads/musicas.txt'] = strToU8('auxiliary list');
    const store = memoryStore();
    const results = await updateSources(ZIP_URL, store, zipFetch(zipSync(files)));
    expect(results[0]).toMatchObject({ count: 2, warnings: ['1 TXT file(s) without .source.json were ignored.'] });
    expect((await store.list())[0].charts.map((chart) => chart.artist.name)).toEqual(['Artista', 'Segunda artista']);
  });

  it('imports a packed Source Catalog using the same hashes and relationships as HTTP imports', async () => {
    const { responses } = await fixture();
    const files = Object.fromEntries([...responses].map(([url, text]) => [`export/${url.slice(ROOT.length)}`, strToU8(text)]));
    const snapshot = await importSource(ZIP_URL, zipFetch(zipSync(files)));
    expect(snapshot.charts.map((chart) => chart.artist.slug)).toEqual(['a', 'b']);
    expect(snapshot.charts[0].sourceRoot).toBe(ZIP_URL);
  });

  it('keeps chart IDs stable when the ZIP wrapper folder changes', async () => {
    const first = await scraperZip();
    const second = await scraperZip({ prefix: 'artist/' });
    expect((await importSource(ZIP_URL, zipFetch(first.bytes))).charts[0].id)
      .toBe((await importSource(ZIP_URL, zipFetch(second.bytes))).charts[0].id);
  });

  it('detects an extensionless ZIP endpoint after a missing catalogue manifest', async () => {
    const { bytes } = await scraperZip();
    const requests = [];
    const snapshot = await importSource('https://example.test/export', async (url) => {
      requests.push(url);
      return url === 'https://example.test/export' ? new Response(bytes, { headers: { 'Content-Type': 'application/zip' } }) : new Response('', { status: 404 });
    });
    expect(snapshot.charts).toHaveLength(1);
    expect(requests).toEqual(['https://example.test/export/source-manifest.json', 'https://example.test/export/', 'https://example.test/export']);
  });

  it('does not probe ZIP endpoints when a catalogue returns 403', async () => {
    let requests = 0;
    await expect(importSource(ROOT, async () => { requests++; return new Response('', { status: 403 }); })).rejects.toThrow('HTTP 403');
    expect(requests).toBe(1);
  });

  it('keeps the previous snapshot if a TXT is missing or its bytes fail verification', async () => {
    for (const options of [{ missingText: true }, { changeText: true }]) {
      const old = { root: ZIP_URL, charts: [{ id: 'old' }] };
      const store = memoryStore([old]);
      const { bytes } = await scraperZip(options);
      const results = await updateSources(ZIP_URL, store, zipFetch(bytes));
      expect(results[0].error).toMatch(/Missing chart text|Integrity check failed/);
      expect(await store.list()).toEqual([old]);
    }
  });

  it('rejects traversal, unsupported archives and non-ZIP responses', async () => {
    for (const [bytes, message] of [
      [zipSync({ '../escape.txt': strToU8('x') }), /Unsafe ZIP path/],
      [zipSync({ 'readme.json': strToU8('{}') }), /neither a Source Catalog/],
      [strToU8('<html>not a zip</html>'), /not a ZIP/],
    ]) await expect(importSource(ZIP_URL, zipFetch(bytes))).rejects.toThrow(message);
  });

  it('rejects oversized declared entries before decompressing and retains explicit HTTP failures', async () => {
    const bytes = zipSync({ 'song.txt': strToU8('small') });
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    for (let i = 0; i < bytes.length - 24; i++) {
      if (view.getUint32(i, true) === 0x02014b50) { view.setUint32(i + 24, 33 * 1024 * 1024, true); break; }
    }
    await expect(importSource(ZIP_URL, zipFetch(bytes))).rejects.toThrow('ZIP exceeds the extraction limit');
    await expect(importSource(ZIP_URL, async () => new Response('', { status: 403 }))).rejects.toThrow('HTTP 403');
  });
});
