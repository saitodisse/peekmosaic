// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { meetingSongRoute } from '../router';
import type { RankingItem } from '../repertorio-integration';
import { MeetingRankingPage } from './MeetingRankingPage';

vi.mock('../favorites-store', () => ({ isFavorite: async () => false }));

it('opens ranked charts and follows ranking order across API pages, independently of search filters', async () => {
  const meeting = { id: 'm', name: 'Encontro de teste', rankingUrl: 'https://example.org/r/m',
    rankingApiUrl: 'https://example.org/ranking', items: [] };
  const first = { position: 1, title: 'Zebra', songId: 'z', artist: null, votes: 2, vetoes: 0, points: 6 };
  const second = { ...first, position: 2, title: 'Água', songId: 'a', points: 3 };
  const originalUrl = window.location.href;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', vi.fn(async (url: URL) => Response.json(url.searchParams.has('cursor')
    ? { items: [second], nextCursor: null }
    : { items: [first], nextCursor: 'next' })));
  const findChart = vi.fn(async (song: RankingItem) => ({
    key: song.songId, id: song.songId, name: song.title, type: 'chart', sourceAddonId: 'catalogue',
    sourceAddonName: 'Catálogo', sourceManifestUrl: 'https://example.org/manifest.json',
    url: `https://example.org/chart/${song.songId}/content.txt`, description: '',
  }));
  const versionUrl = 'https://example.org/chart/z-alt/content.txt';
  const fetchResource = vi.fn(async () => Response.json({
    title: 'Cifra', type: 'chart', content: { text: 'C D G', contentType: 'text/plain' },
    contentVersions: [
      { label: 'Principal', url: 'https://example.org/chart/z/content.txt', current: true },
      { label: 'Simplificada', url: versionUrl },
    ],
  }));
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const show = async (route: string) => {
    window.history.replaceState(null, '', `/?q=outra+musica&categories=Jazz#${route}`);
    await act(async () => root.render(<MeetingRankingPage meeting={meeting} route={route}
      findChart={findChart} viewer={{ fetchResource }} />));
  };
  try {
    await show('/meeting');
    expect([...container.querySelectorAll('ol strong')].map((item) => item.textContent)).toEqual(['Zebra', 'Água']);
    expect(findChart).not.toHaveBeenCalled();
    expect(container.querySelector('ol a')?.getAttribute('href')).toBe('#/meeting/z');

    await show(meetingSongRoute('z'));
    expect(container.querySelector('pre')?.textContent).toBe('C D G');
    expect(container.querySelector('.host-article-versions a')?.getAttribute('href')).toBe(`#${meetingSongRoute('z', versionUrl)}`);
    expect(container.querySelector('.host-article-back')?.getAttribute('href')).toBe('#/meeting');
    await show(meetingSongRoute('z', versionUrl));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(window.location.hash).toBe('#/meeting/a');
    expect(window.location.search).toBe('?q=outra+musica&categories=Jazz');

    await show(meetingSongRoute('a'));
    expect(findChart).toHaveBeenLastCalledWith(second, expect.any(AbortSignal));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(window.location.hash).toBe('#/meeting/a');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(window.location.hash).toBe('#/meeting/z');
  } finally {
    await act(async () => root.unmount());
    container.remove();
    window.history.replaceState(null, '', originalUrl);
    vi.unstubAllGlobals();
  }
});
