import type { AddonInstance } from '@addons-poc/protocol';
import type { RankingItem } from './repertorio-integration';
import { getSearchResources, hasNextSearchPage, searchActiveAddons, type SearchClient, type SearchLanguages, type SearchPagination } from './search';

function normalized(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export async function findMeetingChart(song: Pick<RankingItem, 'songId' | 'title' | 'artist' | 'artistName'>, addons: AddonInstance[], disabled: readonly string[],
  client: SearchClient, languages: SearchLanguages, signal: AbortSignal) {
  const artist = song.artist?.name || song.artistName;
  const titleKey = normalized(song.title);
  if (!titleKey) return null;
  const providers = addons.filter((addon) => getSearchResources(addon).some((resource) => resource.types.includes('chart')));
  const query = artist ? `${song.title} ${artist}` : song.title;
  const artistKey = artist && normalized(artist);
  let pagination: SearchPagination = {};
  const visited = new Set<string>();
  do {
    signal.throwIfAborted();
    const page = await searchActiveAddons(providers, disabled, query, {}, client, pagination, languages);
    signal.throwIfAborted();
    const match = page.results.find((result) => {
      if (result.type !== 'chart' || normalized(result.name) !== titleKey) return false;
      const chartArtist = result.displayFields?.find(({ id }) => id === 'artist');
      return !artistKey || (chartArtist && normalized(chartArtist.value) === artistKey);
    });
    if (match) return match;
    pagination = page.pagination;
    const cursors = JSON.stringify(Object.entries(pagination).map(([key, entry]) => [key, entry.next]));
    if (visited.has(cursors) || !hasNextSearchPage(pagination)) {
      if (page.errors.length) throw new Error(page.errors[0]!.message);
      return null;
    }
    visited.add(cursors);
  } while (hasNextSearchPage(pagination));
  return null;
}
