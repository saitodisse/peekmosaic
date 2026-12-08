import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateTabContract } from '@addons-poc/protocol';
import { createTab, request, setup } from './browser.js';
import { manifest } from './manifest.js';
import { createMetadataSearchEntry } from './catalog.js';
import { chartVersionRecord } from './chart-versions.js';
import { sha256 } from './source-import.js';
import { readFile } from 'node:fs/promises';
import { resolveObjectURL } from 'node:buffer';

describe('chord catalogue browser tab', () => {
  it('matches the public runtime field and action contract', () => {
    expect(validateTabContract(manifest, createTab())).toEqual({ valid: true, errors: [] });
  });

  it('keeps remote credentials in a separate group from local files', () => {
    const fields = createTab().fields
      .filter(({ id }) => id === 'certificate' || id === 'certificatePassphrase')
      .map(({ id, group }) => ({ id, group }));

    expect(fields).toEqual([
      { id: 'certificate', group: 'Import from address' },
      { id: 'certificatePassphrase', group: 'Import from address' },
    ]);
    expect(createTab().fields.find(({ id }) => id === 'archives')).toMatchObject({
      group: 'Local archives', fileAction: 'import-local', sensitive: true, fileDirectories: true,
    });
    expect(createTab().actions.find(({ id }) => id === 'update').receives).toEqual(['sources', 'certificate', 'certificatePassphrase']);
  });
});

const stored = vi.hoisted(() => ({
  list: vi.fn(), summaries: vi.fn(), searchEntries: vi.fn(), getChartsByIds: vi.fn(), getChartVersions: vi.fn(),
  remove: vi.fn(), put: vi.fn(), putArtistSimilarity: vi.fn(), getArtistSimilarity: vi.fn(), listSimilarityArtists: vi.fn(), getArtistRelations: vi.fn(),
  hasArtistRelations: vi.fn(), countArtistRelations: vi.fn(),
  listSimilarityProfiles: vi.fn(),
  songAnalysisPreviews: vi.fn(),
}));
vi.mock('./library-store.js', () => ({
  createLibraryStore: () => stored,
}));

afterEach(() => vi.unstubAllGlobals());

it('downloads song details, artist portraits and the ten highest scored neighbors', async () => {
  const matrixPortrait = 'https://cdn.example.com/neighbor.jpg';
  const chartPortrait = 'https://s2.sscdn.co/letras/360x360/fotos/artist.jpg';
  const neighbors = Array.from({ length: 12 }, (_, i) => ({
    slug: `neighbor-${i}`, name: `Neighbor ${i}`, similarity: i * 5,
  }));
  stored.listSimilarityProfiles.mockResolvedValue([
    { slug: 'artist', name: 'Artist', related: neighbors },
    ...neighbors.map(({ slug, name }) => ({
      slug, name, related: [], ...(slug === 'neighbor-11' ? { imageUrl: matrixPortrait } : {}),
    })),
  ]);
  stored.songAnalysisPreviews.mockResolvedValue(new Map([
    ['main', 'Um verso de teste'], ['version', 'Outra prévia'], ['missing-main-alt', 'Outra versão'],
    ['instrumental-alt', 'Verso que não pertence à principal'], ['uncredited', 'Faixa sem artista'],
  ]));
  const principal = {
    statistics: { allTimeViews: 90 },
    id: 'main', title: 'Canção', genre: { name: 'MPB' }, sourceId: 'artist-portal-scraper',
    sourceUrl: 'https://www.cifraclub.com.br/artist/cancao/',
    artist: { slug: 'artist', name: 'Artist' },
  };
  stored.searchEntries.mockResolvedValue([
    principal,
    { ...principal, id: 'version', title: 'Canção (versão)', sourceUrl: principal.sourceUrl + 'simplificada.html', imageUrl: chartPortrait, statistics: { allTimeViews: 120 } },
    { ...principal, id: 'missing-main-alt', title: 'Só alternativa', sourceUrl: 'https://www.cifraclub.com.br/artist/alternate/simplificada.html' },
    { ...principal, id: 'instrumental', title: 'Instrumental', sourceUrl: 'https://www.cifraclub.com.br/artist/instrumental/' },
    { ...principal, id: 'instrumental-alt', title: 'Instrumental (versão)', sourceUrl: 'https://www.cifraclub.com.br/artist/instrumental/simplificada.html' },
    { ...principal, id: 'duplicate', title: 'CANÇÃO', sourceId: undefined, statistics: { allTimeViews: 100 } },
    { id: 'local', title: 'Outra música', artist: { name: 'Local', image: 'http://localhost:5280/portrait.jpg' },
      album: { coverImage: 'https://cdn.example.com/album.jpg' } },
    { id: 'uncredited', title: 'Sem crédito' },
  ].map(createMetadataSearchEntry));
  vi.stubGlobal('location', { origin: 'http://localhost:5280' });
  let download;
  const link = { click: vi.fn(() => { download = resolveObjectURL(link.href); }) };
  vi.stubGlobal('document', { createElement: vi.fn(() => link) });
  await setup({ registerService: vi.fn() });

  const progress = vi.fn();
  expect(await createTab().run('export-artist-analysis', {}, progress)).toMatchObject({
    status: 'success', body: expect.stringContaining('2 with portrait URLs'),
  });
  expect(progress.mock.calls.map(([update]) => update.value)).toEqual([undefined, 0, 1]);
  expect(stored.songAnalysisPreviews).toHaveBeenCalledWith(
    new Set(['main', 'instrumental', 'duplicate', 'local', 'uncredited']), expect.any(Function),
  );
  expect(link.download).toBe('peekmosaic-artist-analysis.v1.json');
  expect(download.type).toBe('application/json');
  const { schemaVersion, artists, uncreditedSongTitles, uncreditedSongDetails } = JSON.parse(await download.text());
  expect(schemaVersion).toBe(1);
  expect(uncreditedSongTitles).toEqual(['Sem crédito']);
  expect(uncreditedSongDetails).toEqual({ 'Sem crédito': { lyricsPreview: 'Faixa sem artista' } });
  const byId = new Map(artists.map((artist) => [artist.id, artist]));
  expect(byId.get('artist')).toMatchObject({
    songTitles: ['Canção', 'Instrumental', 'Só alternativa'], imageUrl: chartPortrait, genre: 'MPB',
    songDetails: {
      'Canção': { allTimeViews: 120, lyricsPreview: 'Um verso de teste' },
      'Instrumental': { lyricsPreview: '' },
      'Só alternativa': { lyricsPreview: '' },
    },
  });
  expect(byId.get('neighbor-11')).toMatchObject({ songTitles: [], imageUrl: matrixPortrait });
  expect(byId.get('artist').related).toEqual(neighbors.slice(2).reverse().map(({ slug, similarity }, i) => ({
    artistId: slug, rank: i + 1, similarity, imageUrl: byId.get(slug).imageUrl,
  })));
  for (const { slug } of neighbors) expect(byId.get(slug).songTitles).toEqual([]);
  expect(byId.get('name:local')).toMatchObject({ slug: null, songTitles: ['Outra música'], related: [], imageUrl: null });
});

it('imports loose pairs by relative path and updates individual versions without losing their siblings', async () => {
  const principalUrl = 'https://www.cifraclub.com.br/artist/song/';
  const files = new Map();
  async function setPair(path, sourceUrl, text, name) {
    files.set(`${path}.txt`, text);
    files.set(`${path}.source.json`, JSON.stringify({
      sourceUrl, title: 'Song', collectedAt: '2026-01-01',
      artist: { slug: 'artist', name: 'Artist' },
      chart: { version: { name } },
      file: { name: `${path.split('/').at(-1)}.txt`, sha256: await sha256(text) },
    }));
  }
  await setPair('artist/main/song', principalUrl, 'C', 'Principal');
  await setPair('artist/alternate/song', principalUrl + 'simplificada.html', 'D', 'Simplificada');
  const archiveCopy = {
    id: 'archive-copy', title: 'Song', sourceId: 'artist-portal-scraper', sourceUrl: principalUrl, collectedAt: '2026-01-01',
  };
  const snapshots = new Map();
  stored.put.mockReset().mockImplementation(async (snapshot) => snapshots.set(snapshot.root, snapshot));
  stored.searchEntries.mockReset().mockImplementation(async () => [
    archiveCopy, ...Array.from(snapshots.values()).flatMap(({ charts }) => charts),
  ].map(createMetadataSearchEntry));
  vi.stubGlobal('location', { origin: 'http://localhost:5280' });
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('fetch', vi.fn(async (url) => new Response(files.get(url.slice(5)))));
  await setup({ registerService: vi.fn() });
  const tab = createTab();
  const run = (paths = [...files.keys()]) => tab.run('import-local', {
    archives: JSON.stringify(paths.map((path) => ({ name: path.split('/').at(-1), path, url: `blob:${path}` }))),
  });
  expect(await run()).toMatchObject({ status: 'success', body: expect.stringContaining('2 charts imported') });
  const [original, alternative] = snapshots.values();
  const [firstChart] = original.charts;
  const result = await request({ url: new URL('./search/chart/song.json', import.meta.url).href });
  expect(JSON.parse(result.body).metas.map(({ id }) => id)).toEqual([firstChart.id]);

  await setPair('artist/main/song', principalUrl, 'E', 'Principal');
  expect(await run(['artist/main/song.txt', 'artist/main/song.source.json'])).toMatchObject({ status: 'success' });
  expect([...snapshots.keys()]).toEqual([original.root, alternative.root]);
  expect(snapshots.get(alternative.root)).toBe(alternative);
  expect(snapshots.get(original.root).charts[0]).toMatchObject({ id: firstChart.id, text: 'E' });
  expect(await run(['artist/main/song.source.json'])).toMatchObject({ status: 'error', body: expect.stringContaining('Missing chart text') });
  expect(stored.put).toHaveBeenCalledTimes(3);
});

it('lists a song once under its principal and links both ways to its deduplicated versions', async () => {
  const sourceUrl = 'https://www.cifraclub.com.br/artist/song/';
  const principal = { id: 'principal', sourceId: 'artist-portal-scraper', sourceUrl, title: 'Song', text: 'C', genre: { name: 'MPB' } };
  const simple = { ...principal, id: 'simple', sourceUrl: sourceUrl + 'simplificada.html', versionLabel: 'Simplificada' };
  const oldCopy = { ...simple, id: 'old-simple', collectedAt: '2025-01-01' };
  const charts = [oldCopy, { ...simple, collectedAt: '2026-01-01' }, principal];
  stored.searchEntries.mockReset().mockResolvedValue(charts.map((chart) => {
    const entry = createMetadataSearchEntry(chart);
    delete entry.chart.genre;
    return entry;
  }));
  stored.getChartVersions.mockReset().mockResolvedValue(charts.map((chart) => chartVersionRecord(chart, 'archive')));
  stored.getChartsByIds.mockReset().mockImplementation(async ([id]) => charts.filter((chart) => chart.id === id));
  vi.stubGlobal('location', { origin: 'http://localhost:5280' });
  await setup({ registerService: vi.fn() });
  const payload = async (path) => JSON.parse((await request({ url: new URL(path, import.meta.url).href })).body);
  expect((await payload('./search/chart/song.json')).metas).toMatchObject([
    { id: 'principal', displayFields: expect.arrayContaining([{ id: 'versions', label: 'Versions', value: '2' }]) },
  ]);
  const filtered = await payload('./search/chart/song.json?category=MPB&category=Samba');
  expect(filtered.categories).toEqual(['MPB']);
  expect(filtered.metas).toMatchObject([
    { id: 'principal', displayFields: expect.arrayContaining([{ id: 'category', label: 'Category', value: 'MPB' }]) },
  ]);
  expect((await payload('./search/chart/song.json?category=Rock')).metas).toEqual([]);
  const principalUrl = new URL('./text/chart/principal/content.txt', import.meta.url).href;
  const plainUrl = new URL('./text/chart/simple/content.txt', import.meta.url).href;
  expect((await payload('./text/chart/principal/content.json')).contentVersions).toEqual([
    { label: 'Principal', url: principalUrl, current: true },
    { label: 'Simplificada', url: plainUrl, current: false },
  ]);
  const simplePayload = await payload('./text/chart/simple/content.json');
  expect(simplePayload.playableVersion.label).toBe('Simplificada');
  expect(simplePayload.contentVersions).toEqual([
    { label: 'Principal', url: principalUrl, current: false },
    { label: 'Simplificada', url: plainUrl, current: true },
  ]);
});

it('reopens a saved scraper version after its source root changes', async () => {
  const sourceUrl = 'https://www.cifraclub.com.br/artist/song/';
  const original = { id: 'main', sourceId: 'artist-portal-scraper', sourceUrl, title: 'Song', text: 'C' };
  const version = {
    ...original, id: 'reimported', sourceUrl: sourceUrl + 'sgkkmpm.html', versionLabel: 'Versão 3', text: 'D',
    imageUrl: 'https://example.test/cover.jpg',
  };
  const charts = [original, version];
  stored.getChartsByIds.mockReset().mockImplementation(async (ids) => charts.filter(({ id }) => ids.includes(id)));
  stored.getChartVersions.mockReset().mockImplementation(async (work) => charts
    .map((chart) => chartVersionRecord(chart, 'archive')).filter((record) => record.work === work));
  vi.stubGlobal('location', { origin: 'http://localhost:5280' });
  await setup({ registerService: vi.fn() });

  const savedUrl = (versionUrl, extension) => {
    const id = `source:${encodeURIComponent('https://local-upload.invalid/scraper/old-root/')}:scraper:${encodeURIComponent(versionUrl)}`;
    return new URL(`./text/chart/${encodeURIComponent(id)}/content.${extension}`, import.meta.url).href;
  };
  const response = await request({ url: savedUrl(version.sourceUrl, 'json') });
  expect(response.status).toBe(200);
  expect(JSON.parse(response.body)).toMatchObject({
    id: version.id, source: { imageUrl: version.imageUrl }, playableVersion: { label: version.versionLabel },
  });
  expect(await request({ url: savedUrl(version.sourceUrl, 'txt') })).toMatchObject({ status: 200, body: 'D' });
  expect(await request({ url: savedUrl(sourceUrl + 'missing.html', 'json') })).toMatchObject({ status: 404 });
});

it('imports similarity independently of the relationship profile used by chart pages', async () => {
  const dataset = {
    schemaVersion: 1, kind: 'artist-similarity', catalogue: 'artist-portal-scraper',
    artists: [{ slug: 'artist', name: 'Artist', imageUrl: 'https://cdn.example.com/artist.jpg' },
      { slug: 'other', name: 'Other' }, { slug: 'third', name: 'Third' }],
    pairs: [
      { a: 'artist', b: 'other', status: 'scored', similarity: 80 },
      { a: 'third', b: 'artist', status: 'scored', similarity: 40 },
      { a: 'other', b: 'third', status: 'insufficient', similarity: null },
    ],
  };
  vi.stubGlobal('location', { origin: 'http://localhost:5280' });
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(dataset)));
  stored.putArtistSimilarity.mockReset().mockResolvedValue(undefined);
  stored.getArtistSimilarity.mockReset().mockImplementation(async (slug) =>
    stored.putArtistSimilarity.mock.lastCall[0].find((artist) => artist.slug === slug));
  stored.hasArtistRelations.mockReset().mockImplementation(async (slug) => slug === 'artist');
  stored.getArtistRelations.mockReset().mockResolvedValue({
    ...dataset.artists[0],
    related: dataset.artists.slice(1).map((artist) => ({ ...artist, discovery: { jev: 'both' } })),
  });
  const chart = { id: 'song', title: 'Song', text: 'C', sourceId: 'artist-portal-scraper', artist: { name: 'Artist', slug: 'artist' } };
  const portrait = 'https://example.test/portrait.jpg';
  const cover = 'https://example.test/cover.jpg';
  stored.searchEntries.mockResolvedValue([
    { id: 'other-song', title: 'Other Song', text: 'C', artist: { name: 'Other', slug: 'other', image: portrait }, album: { coverImage: cover } },
    { id: 'third-song', title: 'Third Song', text: 'C', artist: { name: 'Third', slug: 'third' }, album: { coverImage: cover } },
  ].map(createMetadataSearchEntry));
  stored.getChartsByIds.mockReset().mockResolvedValue([chart]);
  const registerService = vi.fn();
  await setup({ registerService });
  const response = await createTab().run('import-artist-relations', {
    artistRelations: JSON.stringify([{ name: 'artist-similarity.v1.json', url: 'blob:similarity' }]),
  });
  expect(response.body).toContain('artist-similarity.v1.json: 3 artists and 2 scored pairs');
  expect(stored.putArtistSimilarity.mock.lastCall[0][0].imageUrl).toBe(dataset.artists[0].imageUrl);
  const openedUrl = new URL('./text/chart/song/content.json', import.meta.url).href;
  const opened = JSON.parse((await request({ url: openedUrl })).body);
  const storedRecord = await request({ url: opened.localChartRecordUrl });
  expect(storedRecord).toMatchObject({ status: 200, contentType: 'application/json' });
  expect(JSON.parse(storedRecord.body)).toEqual(chart);
  const profile = JSON.parse((await request({ url: opened.artistRelationsUrl })).body);
  expect(profile.related).toEqual(expect.arrayContaining([
    expect.objectContaining({ slug: 'other', discovery: { jev: 'both' }, image: portrait }),
  ]));
  expect(profile.related.find(({ slug }) => slug === 'third')).not.toHaveProperty('image');
  const recommendations = registerService.mock.calls.find(([id]) => id === 'peekmosaic.artist-recommendations')[1];
  expect((await recommendations.profile('artist')).related).toEqual(expect.arrayContaining([
    expect.objectContaining({ slug: 'other', similarity: 80, image: portrait }),
    expect.objectContaining({ slug: 'third', similarity: 40, image: cover }),
  ]));

  expect((await recommendations.profile('third')).related).toEqual([
    expect.objectContaining({ slug: 'artist', similarity: 40 }),
  ]);

  vi.stubGlobal('fetch', vi.fn(async () => new Response('invalid JSON')));
  const failed = await createTab().run('import-artist-relations', {
    artistRelations: JSON.stringify([{ name: 'invalid.json', url: 'blob:invalid' }]),
  });
  expect(failed).toMatchObject({ status: 'error', body: expect.stringContaining('invalid.json: failed') });
  expect(stored.putArtistSimilarity).toHaveBeenCalledTimes(1);

  stored.getChartsByIds.mockResolvedValue([{ ...chart, sourceId: 'another-source' }]);
  expect(JSON.parse((await request({ url: openedUrl })).body)).not.toHaveProperty('artistRelationsUrl');
});

it('imports valid parts in order, even when a file in the middle fails', async () => {
  const first = await readFile(new URL('./fixtures/downloads.tar.zst', import.meta.url));
  const second = await readFile(new URL('./fixtures/root-directory.tar.zst', import.meta.url));
  const responses = new Map([['blob:first', first], ['blob:bad', 'invalid'], ['blob:second', second]]);
  const fetch = vi.fn(async (url) => {
    if (url === 'blob:bad') expect(stored.put).toHaveBeenCalledTimes(1);
    return new Response(responses.get(url));
  });
  const setItem = vi.fn();
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('location', { origin: 'http://localhost:5280' });
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('localStorage', { setItem });
  stored.put.mockReset().mockResolvedValue(undefined);
  await setup({ registerService: vi.fn() });
  const result = await createTab().run('import-local', {
    archives: JSON.stringify([...responses.keys()].map((url) => ({ name: url.slice(5) + '.tar.zst', url }))),
    sources: 'https://example.test/downloads.tar.zst.enc',
  });
  expect(fetch.mock.calls.flat()).toEqual([...responses.keys()]);
  expect(setItem).not.toHaveBeenCalled();
  expect(stored.put.mock.calls.map(([snapshot]) => snapshot.charts.length)).toEqual([2, 2]);
  expect(new Set(stored.put.mock.calls.map(([snapshot]) => snapshot.root)).size).toBe(2);
  expect(result.status).toBe('error');
  expect(result.body).toMatch(/first\.tar\.zst: 2 charts imported[\s\S]*bad\.tar\.zst: failed[\s\S]*second\.tar\.zst: 2 charts imported/u);
});

it('starts empty and returns 404 for the removed bundled charts', async () => {
  stored.list.mockReset().mockResolvedValue([]);
  stored.searchEntries.mockReset().mockResolvedValue([]);
  stored.getChartsByIds.mockReset().mockResolvedValue([]);
  vi.stubGlobal('location', { origin: 'http://localhost:5280' });
  await setup({ registerService: vi.fn() });
  const read = (path) => request({ url: new URL(path, import.meta.url).href });
  expect(JSON.parse((await read('./catalog/chart/recent.json')).body).metas).toEqual([]);
  expect(JSON.parse((await read('./search/chart/mare%20alta.json')).body).metas).toEqual([]);
  for (const id of [
    'static-and-rain', 'northbound-train', 'harbor-light', 'paper-lanterns',
    'sunday-kitchen', 'blue-hour-waltz', 'long-way-home', 'copper-kettle-road',
  ]) {
    expect((await read(`./text/chart/${id}/content.txt`)).status).toBe(404);
  }
});

it('copies all artists as TSV in both orders using the metadata index', async () => {
  const charts = [
    { id: 'main', title: 'Primeira', artist: { name: 'Zeca', slug: 'zeca-original' }, statistics: { allTimeViews: 42 }, versionIdentity: { work: 'first', version: 'main', principal: true } },
    { id: 'main-copy', title: 'Primeira', artist: { name: 'Zeca', slug: 'zeca-original' }, statistics: { allTimeViews: 40 }, versionIdentity: { work: 'first', version: 'main', principal: true } },
    { id: 'alternate', title: 'Primeira', artist: { name: 'Zeca', slug: 'zeca-original' }, versionIdentity: { work: 'first', version: 'alternate' } },
    { id: 'second', title: 'Segunda', artist: { name: 'Zeca', slug: 'zeca-original' }, statistics: { allTimeViews: 18 } },
    { id: 'one', title: 'Uma', artist: { name: 'Ágata', slug: 'agata' }, statistics: { allTimeViews: 12 } },
    { id: 'two', title: 'Duas', artist: { name: 'Ágata', slug: 'agata' }, statistics: { listAppearances: 4 } },
    { id: 'no-slug', title: 'Uma', artist: { name: '=1+1\nArtista' } },
  ];
  stored.searchEntries.mockReset().mockResolvedValue(charts.map(createMetadataSearchEntry));
  stored.list.mockClear();
  vi.stubGlobal('location', { origin: 'http://localhost:5280' });
  vi.stubGlobal('ClipboardItem', undefined);
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  await setup({ registerService: vi.fn() });
  const listUrls = vi.fn().mockResolvedValue([new URL('./text/chart/alternate/content.txt', import.meta.url).href]);
  const tab = createTab({ services: { use: () => ({ listUrls }) } });
  for (const [action, order] of [
    ['copy-artists-alphabetical', ['Ágata', 'Zeca']],
    ['copy-artists-by-views', ['Zeca', 'Ágata']],
  ]) {
    expect(await tab.run(action, {})).toEqual({ status: 'success', body: '3 artists copied to the clipboard.' });
    const [header, ...rows] = writeText.mock.lastCall[0].split('\n');
    expect(header).toBe('Artist\tSongs\tTotal views\tOriginal slug\tVersions\tFavorited');
    expect(rows.filter((row) => /^(Ágata|Zeca)\t/u.test(row))).toEqual(order.map((name) => name === 'Ágata'
      ? 'Ágata\t2\t12\tagata\t2\tfalse'
      : 'Zeca\t2\t60\tzeca-original\t3\ttrue'));
    expect(rows).toHaveLength(3);
    expect(rows).toContain("'=1+1 Artista\t1\t0\t\t1\tfalse");
  }
  expect(listUrls).toHaveBeenCalledTimes(2);
  listUrls.mockResolvedValue([]);
  await tab.run('copy-artists-alphabetical', {});
  expect(writeText.mock.lastCall[0]).toContain('Zeca\t2\t60\tzeca-original\t3\tfalse');
  expect(stored.list).not.toHaveBeenCalled();
  writeText.mockRejectedValueOnce(new Error('Clipboard denied'));
  await expect(tab.run('copy-artists-alphabetical', {})).rejects.toThrow('Could not copy');
});

describe('browser catalogue navigation cache', () => {
  it('finds artist portraits and view counts across sources and refreshes them after removal', async () => {
    const artist = { name: 'First artist', slug: 'first-artist' };
    const opened = {
      id: 'opened', title: 'Opened chart', artist, text: 'C',
      imageUrl: 'https://akamai.sscdn.co/letras/360x360/albuns/album.jpg',
      key: 'C', statistics: { allTimeViews: 250 },
    };
    const portrait = 'https://akamai.sscdn.co/letras/360x360/fotos/artist.jpg';
    const mostViewed = {
      id: 'leader', title: 'Another chart', artist, sourceId: 'artist-portal-scraper', imageUrl: portrait,
      statistics: { allTimeViews: 1000 },
    };
    const entries = [opened, mostViewed].map(createMetadataSearchEntry);
    stored.searchEntries.mockReset().mockResolvedValue(entries);
    stored.getChartsByIds.mockReset().mockResolvedValue([opened]);
    stored.remove.mockReset().mockImplementation(async () => { stored.searchEntries.mockResolvedValue(entries.slice(0, 1)); });
    vi.stubGlobal('location', { origin: 'http://localhost:5280' });
    await setup({ registerService: vi.fn() });
    const details = async () => JSON.parse((await request({
      url: new URL('./text/chart/opened/content.json', import.meta.url).href,
    })).body);

    expect(await details()).toMatchObject({
      playableVersion: { statistics: { allTimeViews: 250, catalogueMaxViews: 1000 } },
      musicalWork: { artistImage: portrait },
    });
    expect((await details()).playableVersion.statistics.catalogueMaxViews).toBe(1000);
    expect(stored.searchEntries).toHaveBeenCalledTimes(1);
    await createTab().run('delete', { deleteSource: 'https://example.test/leader/' });
    const updated = await details();
    expect(updated.playableVersion.statistics).toEqual({ allTimeViews: 250, catalogueMaxViews: 250 });
    expect(updated.musicalWork).not.toHaveProperty('artistImage');
    expect(stored.searchEntries).toHaveBeenCalledTimes(2);
  });

  it('persists a shared order and applies it to every matching chart before pagination', async () => {
    const storage = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key) => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    });
    vi.stubGlobal('location', { origin: 'http://localhost:5280' });
    const charts = [
      { id: 'missing', title: 'Amor', artist: { name: 'Anitta' }, updatedAt: '9999-01-01' },
      { id: 'views', title: 'O Amor', artist: { name: 'Anitta' }, statistics: { allTimeViews: 900, listAppearances: 2 } },
      { id: 'lists', title: 'Amor Maior', artist: { name: 'Anitta' }, statistics: { allTimeViews: 2, listAppearances: 15 } },
    ].flatMap((chart) => {
      const principal = { updatedAt: '9998-01-01', ...chart };
      const alternatives = chart.id === 'views' ? ['album'] : chart.id === 'lists' ? ['live', 'simple', 'simple'] : [];
      const work = chart.id;
      return [
        { ...principal, versionIdentity: { work, version: 'principal', principal: true } },
        ...alternatives.map((version, index) => ({
          ...principal, id: `${work}-${index}`, versionIdentity: { work, version, principal: false },
        })),
      ];
    });
    stored.list.mockReset().mockResolvedValue([{ charts }]);
    stored.searchEntries.mockReset().mockResolvedValue(charts.map(createMetadataSearchEntry));
    const registerService = vi.fn();
    await setup({ registerService });
    const preference = registerService.mock.calls.find(([id]) => id === 'peekmosaic.search-order')[1];
    const firstMeta = async (query, cursor = 0) => {
      const path = query ? `search/chart/${query}` : 'catalog/chart/recent';
      const response = await request({ url: new URL(`./${path}.json?limit=1&cursor=${cursor}`, import.meta.url).href });
      return JSON.parse(response.body).metas[0];
    };
    const firstMatch = async (query, cursor) => (await firstMeta(query, cursor))?.id;
    expect(await firstMatch('amor')).toBe('missing');
    expect(await firstMatch('')).toBe('missing');
    preference.set('allTimeViews');
    expect(await firstMatch('amor')).toBe('views');
    expect(await firstMatch('amor', 2)).toBe('missing');
    expect(await firstMatch('')).toBe('views');
    expect(await firstMatch('', 1)).toBe('lists');
    preference.set('listAppearances');
    expect(await firstMatch('amor')).toBe('lists');
    await setup({ registerService });
    expect(preference.get()).toBe('listAppearances');
    expect(await firstMatch('anitta')).toBe('lists');
    expect(await firstMatch('')).toBe('lists');
    expect(preference.options()).toContainEqual({ id: 'versionCount', label: 'Most versions' });
    preference.set('versionCount');
    await setup({ registerService });
    expect(preference.get()).toBe('versionCount');
    for (const query of ['anitta', '']) {
      const ordered = await Promise.all([0, 1, 2].map((cursor) => firstMeta(query, cursor)));
      expect(ordered.map((meta) => [meta.id, meta.displayFields.find(({ id }) => id === 'versions').value]))
        .toEqual([['lists', '3'], ['views', '2'], ['missing', '1']]);
      expect(await firstMeta(query, 3)).toBeUndefined();
    }
    preference.set('');
    expect(await firstMatch('amor')).toBe('missing');
    expect(await firstMatch('')).toBe('missing');
  });

  it('loads the library once for multiple pages and invalidates results after deleting a source', async () => {
    stored.sources = [{ root: 'https://example.test/charts/', charts: [
      { artist: { name: 'Imported artist' }, id: 'imported-cache-test', title: 'Unique cached chart', checksum: 'test' },
    ] }];
    stored.list.mockReset().mockImplementation(async () => stored.sources);
    stored.searchEntries.mockReset().mockImplementation(async () => stored.sources.flatMap((source) => source.charts.map(createMetadataSearchEntry)));
    stored.getChartsByIds.mockReset().mockImplementation(async (ids) => stored.sources.flatMap((source) => source.charts.filter((chart) => ids.includes(chart.id))));
    stored.remove.mockReset().mockImplementation(async () => { stored.sources = []; });
    vi.stubGlobal('location', { origin: 'http://localhost:5280' });
    await setup({ registerService: vi.fn() });
    const search = (cursor) => request({ url: new URL(
      `./search/chart/unique%20cached%20chart.json?limit=1&cursor=${cursor}`, import.meta.url,
    ).href });
    const first = JSON.parse((await search(0)).body);
    expect(first.metas.map((chart) => chart.id)).toEqual(['imported-cache-test']);
    expect(JSON.parse((await search(1)).body).metas).toEqual([]);
    expect(stored.searchEntries).toHaveBeenCalledTimes(1);
    expect(stored.getChartsByIds).not.toHaveBeenCalled();
    await createTab().run('delete', { deleteSource: 'https://example.test/charts/' });
    expect(JSON.parse((await search(0)).body).metas).toEqual([]);
    expect(stored.searchEntries).toHaveBeenCalledTimes(2);
  });
});
