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
  const findChart = vi.fn(async (song: Pick<RankingItem, 'songId' | 'title'>) => ({
    key: song.songId, id: song.songId, name: song.title, type: 'chart', sourceAddonId: 'catalogue',
    sourceAddonName: 'Catálogo', sourceManifestUrl: 'https://example.org/manifest.json',
    url: `https://example.org/chart/${song.songId}/content.txt`, description: '',
  }));
  const versionUrl = 'https://example.org/chart/z-alt/content.txt';
  const resolvePreferredVersion = vi.fn(async (url: string) =>
    url.endsWith('/z/content.txt') ? versionUrl : url);
  const fetchResource = vi.fn(async () => Response.json({
    title: 'Cifra', type: 'chart', content: { text: 'C D G', contentType: 'text/plain' },
    contentVersions: [
      { label: 'Principal', url: 'https://example.org/chart/z/content.txt', current: true },
      { label: 'Simplificada', url: versionUrl },
    ],
  }));
  const viewProvider = { render: vi.fn(() => ({ html: '<pre>C D G</pre>', title: 'Cifra' })) };
  const scrollIntoView = vi.fn();
  const previousScrollIntoView = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = scrollIntoView;
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const show = async (route: string) => {
    window.history.replaceState(null, '', `/?q=outra+musica&categories=Jazz#${route}`);
    await act(async () => root.render(<MeetingRankingPage meeting={meeting} route={route}
      findChart={findChart} resolvePreferredVersion={resolvePreferredVersion} viewer={{ fetchResource, viewProvider }} />));
  };
  try {
    await show('/meeting');
    expect([...container.querySelectorAll('ol strong')].map((item) => item.textContent)).toEqual(['Zebra', 'Água']);
    expect(findChart).not.toHaveBeenCalled();
    expect(container.querySelector('ol a')?.getAttribute('href')).toBe('#/meeting/z');

    await show(meetingSongRoute('z'));
    expect(container.querySelector('pre')?.textContent).toBe('C D G');
    expect(viewProvider.render).toHaveBeenLastCalledWith(expect.objectContaining({ url: versionUrl }));
    const sidebar = container.querySelector('.host-reading-sidebar')!;
    const tabs = [...sidebar.querySelectorAll<HTMLButtonElement>('[role=tab]')];
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Geral', 'Versões', 'Relações do artista', 'Configurações', 'Ranking']);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    await act(async () => tabs[4].click());
    const summary = sidebar.querySelector('section[aria-label="Resumo da música no ranking"]');
    expect(summary?.querySelector('.host-meeting-score')?.textContent).toBe('6 pontos');
    expect(summary?.querySelector('a[aria-label="Próxima: Água"]')?.getAttribute('href')).toBe('#/meeting/a');
    expect(summary?.closest('[role=tabpanel]')?.hasAttribute('hidden')).toBe(false);
    await act(async () => tabs[1].click());
    expect(summary?.closest('[role=tabpanel]')?.hasAttribute('hidden')).toBe(true);
    expect(container.textContent).toContain('Conectar como administrador e sincronizar cifras');
    expect(container.querySelector('.host-article-versions a')?.getAttribute('href')).toBe(`#${meetingSongRoute('z', versionUrl)}`);
    expect(container.querySelector('.host-article-back')?.getAttribute('href')).toBe('#/meeting');
    const principalUrl = 'https://example.org/chart/z/content.txt';
    await show(meetingSongRoute('z', principalUrl));
    expect(viewProvider.render).toHaveBeenLastCalledWith(expect.objectContaining({ url: principalUrl }));
    expect(resolvePreferredVersion).toHaveBeenCalledTimes(1);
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
    HTMLElement.prototype.scrollIntoView = previousScrollIntoView;
    vi.unstubAllGlobals();
  }
});

it('shows the Repertório portrait and recovers a broken photo from the chart catalogue', async () => {
  const remotePhoto = 'https://example.org/repertorio.jpg';
  const localPhoto = 'https://example.org/catalogue.jpg';
  const artist = { name: 'Gilberto Gil', imageUrl: remotePhoto };
  const song = { position: 1, title: 'A Novidade', songId: 'song', artist, votes: 1, vetoes: 0, points: 3 };
  const meeting = { id: 'm', name: 'Encontro', rankingUrl: 'https://example.org/r/m',
    rankingApiUrl: 'https://example.org/ranking', items: [] };
  const findChart = vi.fn(async () => ({
    key: 'song', id: 'song', name: song.title, type: 'chart', sourceAddonId: 'catalogue',
    sourceAddonName: 'Catálogo', sourceManifestUrl: 'https://example.org/manifest.json',
    url: 'https://example.org/chart/content.txt', description: '',
    displayFields: [{ id: 'artist', label: 'Artist', value: artist.name, image: localPhoto }],
  }));
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ items: [song] })));
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<MeetingRankingPage meeting={meeting} route="/meeting" findChart={findChart} viewer={{}} />));
    const portrait = () => container.querySelector<HTMLImageElement>('.host-meeting-portrait img');
    expect(portrait()?.src).toBe(remotePhoto);
    expect(findChart).not.toHaveBeenCalled();

    await act(async () => portrait()?.dispatchEvent(new Event('error')));
    expect(findChart).toHaveBeenCalledWith(song, expect.any(AbortSignal));
    expect(portrait()?.src).toBe(localPhoto);

    await act(async () => portrait()?.dispatchEvent(new Event('error')));
    expect(portrait()).toBeNull();
    expect(container.querySelector('.host-meeting-song strong')?.textContent).toBe(song.title);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

it('shows voters on demand, persists unknown songs, and skips them in both directions', async () => {
  const meeting = { id: 'skip', name: 'Encontro', rankingUrl: 'https://example.org/r/skip',
    rankingApiUrl: 'https://example.org/ranking/skip', items: [] };
  const songs = ['first', 'middle', 'last'].map((songId, index) => ({
    position: index + 1, songId, title: songId, artist: null, votes: 1, vetoes: 1, points: 8,
  }));
  const originalUrl = location.href;
  const fetchRanking = vi.fn(async () => Response.json({ items: songs }));
  const popup = { close: vi.fn(), postMessage: vi.fn() } as unknown as Window;
  const open = vi.spyOn(window, 'open').mockReturnValue(popup);
  vi.stubGlobal('fetch', fetchRanking);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const findChart = async () => null;
  const show = async (route: string, key = 'original') => {
    window.history.replaceState(null, '', `/#${route}`);
    await act(async () => root.render(<MeetingRankingPage key={key} meeting={meeting} route={route}
      findChart={findChart} viewer={{}} />));
  };
  try {
    await show('/meeting');
    expect(fetchRanking).toHaveBeenCalledTimes(1);
    expect(container.querySelector('table')).toBeNull();
    expect(container.querySelector('ol .host-meeting-unknown')).toBeNull();
    const tableButton = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Tabela')!;
    await act(async () => tableButton.click());
    const rows = () => [...container.querySelectorAll('tbody tr')];
    expect(rows()).toHaveLength(3);
    await act(async () => container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
    expect(fetchRanking).toHaveBeenCalledTimes(1);
    const connect = [...container.querySelectorAll('button')]
      .find((button) => button.textContent === 'Conectar como administrador e sincronizar cifras')!;
    await act(async () => connect.click());
    const bridge = new URL(String(open.mock.lastCall?.[0]));
    expect(bridge.pathname).toBe('/admin/peekmosaic');
    const data = {
      type: 'repertorio:ranking-contributions', request: bridge.searchParams.get('request'),
      data: { meetingId: meeting.id, acceptsChartRecords: true, items: songs.map(({ songId, title }) => ({
        songId, title, contributions: [{ name: 'Lia', choice: 'vote' }, { name: 'Rui', choice: 'dislike' }],
      })) },
    };
    const deliver = (origin: string, source: Window | null) => {
      window.dispatchEvent(new MessageEvent('message', { origin, source, data }));
    };
    await act(async () => deliver('https://other.example.org', popup));
    await act(async () => deliver(bridge.origin, null));
    expect(container.querySelector('.host-meeting-votes')).toBeNull();
    await act(async () => deliver(bridge.origin, popup));
    expect(rows()[0]?.querySelector('.host-meeting-votes dd')?.textContent).toBe('Lia');
    expect(rows()[0]?.querySelector('.host-meeting-vetos dd')?.textContent).toBe('Rui');
    expect(popup.postMessage).toHaveBeenCalledWith({
      type: 'peekmosaic:ranking-lyrics', request: data.request, items: [],
    }, bridge.origin);
    await act(async () => window.dispatchEvent(new MessageEvent('message', {
      origin: bridge.origin, source: popup,
      data: { type: 'repertorio:ranking-lyrics-result', request: data.request, saved: 0, failed: false },
    })));
    expect(container.querySelector('[role="status"]')?.textContent).toBe('0 de 3 cifras sincronizadas ao Repertório.');
    await act(async () => rows()[1]?.querySelector('button')?.click());
    expect(rows()[1]?.getAttribute('data-unknown')).toBe('true');

    await show('/meeting/first', 'restored');
    expect(container.querySelector('.host-meeting-score')?.textContent).toBe('8 pontos');
    expect(container.querySelector('[aria-label="Próxima: last"]')).toBeTruthy();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(location.hash).toBe('#/meeting/last');
    await show('/meeting/last', 'restored');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(location.hash).toBe('#/meeting/first');

    await show('/meeting', 'restored');
    expect(rows()[1]?.getAttribute('data-unknown')).toBe('true');
    await act(async () => rows()[1]?.querySelector('button')?.click());
    expect(rows()[1]?.getAttribute('data-unknown')).toBe('false');
  } finally {
    await act(async () => root.unmount());
    localStorage.clear();
    open.mockRestore();
    container.remove();
    window.history.replaceState(null, '', originalUrl);
    vi.unstubAllGlobals();
  }
});
