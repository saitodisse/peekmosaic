// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { ArtistRanking, ArtistRecommendationsProvider, Profile } from '../artist-recommendations';
import { ArtistRecommendations } from './ArtistRecommendations';
import { rankCategories, rankContext } from '../artist-recommendations';

it('uses category evidence to order tied scores in both lists', () => {
  const modelsAgree = { jev: { festa: 3, karaoke: 3 }, microsoft: { festa: 3, karaoke: 3 } };
  const topTrack = { microsoft: { festa: 3, karaoke: 3 } };
  const secondTrack = { microsoft: { festa: 3 } };
  const profile: Profile = { slug: 'trio', name: 'Trio Mocotó', ratings: modelsAgree, related: [],
    songs: [{ title: 'A', ratings: topTrack }, { title: 'B', ratings: secondTrack }] };
  const directory = [
    { slug: 'a', name: 'A', ratings: { microsoft: { festa: 3 } }, trackRatings: [topTrack] },
    { slug: 'b', name: 'B', ratings: modelsAgree },
    { slug: 'c', name: 'C', ratings: modelsAgree, trackRatings: [topTrack, { microsoft: { festa: 1 } }] },
    { slug: 'd', name: 'D', ratings: modelsAgree, trackRatings: [topTrack] },
    { slug: 'e', name: 'E', ratings: modelsAgree, trackRatings: [topTrack] },
    { ...profile, trackRatings: [topTrack, secondTrack] },
  ];
  expect(rankContext(directory, 'festa').map(({ artist, position }) => [artist.name, position])).toEqual([
    ['Trio Mocotó', 1], ['D', 2], ['E', 2], ['C', 4], ['B', 5], ['A', 6],
  ]);
  expect(rankCategories(directory, profile).map(({ goal }) => goal)).toEqual(['festa', 'karaoke']);
});

it('shows only scored similarity, with a filterable ranking that preserves ties', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  const profile: Profile = {
    slug: 'legiao-urbana', name: 'Legião Urbana',
    related: [
      { slug: 'zeca', name: 'Zeca Baleiro', similarity: 40 },
      { slug: 'legacy', name: 'Sem nota', discovery: { jev: 'both' } },
      { slug: 'titas', name: 'Titãs', similarity: 70.56, image: 'https://example.test/titas.jpg' },
      { slug: 'paralamas', name: 'Os Paralamas do Sucesso', similarity: 70.56 },
      ...Array.from({ length: 22 }, (_, index) => ({
        slug: `relacionado-${index}`, name: `Relacionado ${index}`, similarity: index,
      })),
    ],
  };
  const provider: ArtistRecommendationsProvider = {
    directory: async () => [profile],
    profile: vi.fn(async () => profile),
  };
  const openArtist = vi.fn();
  function TestView({ query = '' }: { query?: string }) {
    const [ranking, setRanking] = useState<ArtistRanking | null>(null);
    return <ArtistRecommendations name="Legiao Urbana" provider={provider} revision={0} onArtistSearch={openArtist}
      ranking={ranking} query={query} onRankingChange={setRanking} />;
  }
  try {
    await act(async () => root.render(<TestView />));
    expect(provider.profile).toHaveBeenCalledWith('legiao-urbana');
    const related = container.querySelector('[aria-label="Artistas mais relacionados"]')!;
    expect(container.querySelectorAll('aside section')).toHaveLength(1);
    expect(related.querySelector('li')?.textContent).toContain('Os Paralamas do Sucesso71%');
    expect(related.querySelectorAll('li')).toHaveLength(24);
    const portrait = related.querySelector('img')!;
    expect(portrait.getAttribute('src')).toBe('https://example.test/titas.jpg');
    await act(async () => portrait.dispatchEvent(new Event('error')));
    expect(related.querySelector('img')).toBeNull();
    await act(async () => related.querySelector<HTMLButtonElement>('li button')?.click());
    expect(openArtist).toHaveBeenLastCalledWith('Os Paralamas do Sucesso');

    await act(async () => related.querySelector<HTMLButtonElement>('.host-ranking-toggle')?.click());
    expect(container.querySelector('#artist-ranking h2')?.textContent).toContain('Legião Urbana');
    const ranks = [...container.querySelectorAll<HTMLLIElement>('#artist-ranking li')];
    expect(ranks).toHaveLength(25);
    expect(ranks.slice(0, 3).map((row) => row.value)).toEqual([1, 1, 3]);
    await act(async () => root.render(<TestView query="Titas" />));
    const filtered = container.querySelectorAll<HTMLLIElement>('#artist-ranking li');
    expect(filtered).toHaveLength(1);
    expect(filtered[0].value).toBe(1);
    expect(filtered[0].textContent).toBe('Titãs71%');
    await act(async () => container.querySelector<HTMLButtonElement>('#artist-ranking .host-ranking-toggle')?.click());
    expect(container.querySelector('#artist-ranking')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
