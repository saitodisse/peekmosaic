import { beforeEach, expect, it, vi } from 'vitest';
import { listFavorites } from './favorites-store';
import { preferredChartVersion } from './preferred-chart-version';
import { contentJsonUrlFromContentUrl } from './search';

vi.mock('./favorites-store', () => ({ listFavorites: vi.fn() }));

const main = 'https://catalog.example/chart/main/content.txt';
const live = 'https://catalog.example/chart/live/content.txt';
const acoustic = 'https://catalog.example/chart/acoustic/content.txt';
const other = 'https://elsewhere.example/other/content.txt';
const signal = new AbortController().signal;
const resource = vi.fn(async (url: RequestInfo | URL) => {
  if (url === contentJsonUrlFromContentUrl(main)) return Response.json({
    contentVersions: [main, live, acoustic].map((url) => ({ url })),
    chordChart: { rawTextChecksum: 'main' },
  });
  return Response.json({ chordChart: { rawTextChecksum: url === contentJsonUrlFromContentUrl(live) ? 'live' : 'acoustic' } });
});

beforeEach(() => {
  vi.mocked(listFavorites).mockReset().mockResolvedValue([]);
  resource.mockClear();
});

it('chooses the newest favorite from this song before looking up any edits', async () => {
  vi.mocked(listFavorites).mockResolvedValue([
    { url: other, title: 'Outra música', createdAt: 3 },
    { url: live, title: 'Live', createdAt: 2 },
    { url: acoustic, title: 'Acoustic', createdAt: 1 },
  ]);
  const get = vi.fn();
  await expect(preferredChartVersion(main, resource, { get }, signal)).resolves.toBe(live);
  expect(get).not.toHaveBeenCalled();
});

it('chooses the latest usable draft and skips a newer draft with an obsolete checksum', async () => {
  const get = vi.fn(async ({ sourceUrl }: { sourceUrl: string }) => {
    if (sourceUrl === contentJsonUrlFromContentUrl(acoustic)) {
      return { found: true, baseChecksum: 'obsolete', updatedAt: '2026-12-03T00:00:00Z' };
    }
    if (sourceUrl === contentJsonUrlFromContentUrl(live)) {
      return { found: true, baseChecksum: 'live', updatedAt: '2026-12-02T00:00:00Z' };
    }
    return { found: true, baseChecksum: 'main', updatedAt: '2026-12-01T00:00:00Z' };
  });
  await expect(preferredChartVersion(main, resource, { get }, signal)).resolves.toBe(live);
  expect(get).toHaveBeenCalledTimes(3);
});

it('keeps legacy favorites when the same scraper version was reimported under a different source root', async () => {
  const chart = (root: string) => `https://catalog.example/text/chart/${encodeURIComponent(`source:${root}:scraper:https%3A%2F%2Fexample.com%2Fversion`)}/content.txt`;
  vi.mocked(listFavorites).mockResolvedValue([{ url: chart('old'), title: 'Live', createdAt: 1 }]);
  const fetchResource = vi.fn(async () => Response.json({ contentVersions: [{ url: chart('new') }] }));
  await expect(preferredChartVersion(main, fetchResource, undefined, signal)).resolves.toBe(chart('new'));
});

it('leaves the default in place when local preferences are unavailable', async () => {
  vi.mocked(listFavorites).mockRejectedValue(new Error('Storage unavailable'));
  await expect(preferredChartVersion(main, resource, undefined, signal)).resolves.toBeUndefined();
  expect(resource).not.toHaveBeenCalled();
});
