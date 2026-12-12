import { webcrypto } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { collectMeetingLyrics } from './meeting-lyrics';
import type { SearchResultRow } from './search';

it('syncs the full local principal record and keeps the cleaned lyrics for legacy readers', async () => {
  const verse = 'Caminho pelas ruas desta cidade';
  const lyrics = [...Array(5).fill(verse), 'Acabou a canção'].join('\n');
  const chartBody = `[Intro]\nBb    D7(4/9)\nParte 1 de 2\ne|---0---|\n\n${lyrics}`;
  const rawUrl = 'https://catalog.example/chart/main/content.indexeddb.json';
  const chartRecord = { id: 'raw-id', text: chartBody, artist: { name: 'Artista' }, custom: { views: [14, 32] } };
  const chart = {
    url: 'https://catalog.example/chart/alternative/content.txt',
  } as SearchResultRow;
  const find = vi.fn().mockResolvedValueOnce(chart).mockResolvedValueOnce(null).mockResolvedValueOnce(chart);
  const fetchResource = vi.fn()
    .mockResolvedValueOnce(Response.json({
      playableVersion: { label: 'Simplificada' },
      contentVersions: [{ label: 'Principal', url: 'https://catalog.example/chart/main/content.txt' }],
    }))
    .mockResolvedValueOnce(Response.json({ playableVersion: { label: 'Simplificada' }, content: { text: verse } }))
    .mockResolvedValueOnce(Response.json({
      playableVersion: { label: 'Principal' }, localChartRecordUrl: rawUrl,
    }))
    .mockResolvedValueOnce(Response.json(chartRecord));
  const progress = vi.fn();
  const readTranspose = vi.fn(async () => 3);
  const songs = ['primary', 'missing', 'alternative-only'].map((songId) => ({ songId, title: songId, artistName: 'Artista' }));

  await expect(collectMeetingLyrics(songs, find, fetchResource, new AbortController().signal, progress, readTranspose))
    .resolves.toEqual([{ songId: 'primary', lyrics, chartRecord, transpose: 3 }]);
  expect(progress).toHaveBeenLastCalledWith(3);
  expect(readTranspose).toHaveBeenCalledExactlyOnceWith('https://catalog.example/chart/main/content.txt');
  expect(fetchResource).toHaveBeenLastCalledWith(rawUrl, expect.anything());
});

it('shares the selected edited version with its revised text and checksum', async () => {
  const main = 'https://catalog.example/main/content.txt';
  const edited = 'https://catalog.example/edited/content.txt';
  const recordUrl = 'https://catalog.example/edited/indexeddb.json';
  const record = { id: 'edited', text: 'Texto original', checksum: 'source-hash' };
  const fetchLocalResource = vi.fn(async (url: RequestInfo | URL) => {
    if (url === main.replace('.txt', '.json')) return Response.json({ contentVersions: [{ url: edited }] });
    if (url === edited.replace('.txt', '.json')) return Response.json({
      playableVersion: { label: 'Acústica' }, localChartRecordUrl: recordUrl,
      chordChart: { rawTextChecksum: record.checksum },
    });
    if (url === recordUrl) return Response.json(record);
    return new Response(null, { status: 404 });
  });
  const text = 'A letra que foi editada';
  const drafts = { get: vi.fn(async ({ sourceUrl }: { sourceUrl: string }) => sourceUrl === edited.replace('.txt', '.json')
    ? { found: true, text, baseChecksum: record.checksum, updatedAt: '2026-12-12T00:00:00Z' }
    : { found: false }) };
  vi.stubGlobal('crypto', webcrypto);
  try {
    const items = await collectMeetingLyrics([{ songId: 'song', title: 'Música' }],
      async () => ({ url: main }) as SearchResultRow, fetchLocalResource, new AbortController().signal, vi.fn(), undefined, drafts);
    expect(items).toEqual([{ songId: 'song', lyrics: text, chartRecord: {
      id: 'edited', text, checksum: expect.stringMatching(/^[a-f0-9]{64}$/),
    } }]);
    expect(record.text).toBe('Texto original');
  } finally {
    vi.unstubAllGlobals();
  }
});
