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
