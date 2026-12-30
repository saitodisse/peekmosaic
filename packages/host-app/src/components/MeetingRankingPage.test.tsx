// @vitest-environment jsdom

import { webcrypto } from 'node:crypto';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { meetingSongRoute } from '../router';
import type { RankingItem } from '../repertorio-integration';
import type { SearchResultRow } from '../search';
import { MeetingRankingPage } from './MeetingRankingPage';

vi.mock('../favorites-store', () => ({ isFavorite: async () => false, listFavorites: async () => [] }));

it('opens ranked charts and follows ranking order across API pages, independently of search filters', async () => {
  const meeting = { id: 'm', name: 'Encontro de teste', rankingUrl: 'https://example.org/r/123456789012345678901234',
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
  const readingStatus = document.createElement('div');
  readingStatus.id = 'host-reading-status';
  document.body.append(container, readingStatus);
  const root = createRoot(container);
  const show = async (route: string) => {
    window.history.replaceState(null, '', `/?q=outra+musica&categories=Jazz#${route}`);
    await act(async () => root.render(<MeetingRankingPage meeting={meeting} route={route}
      findChart={findChart} resolvePreferredVersion={resolvePreferredVersion}
      meetingQr={{ url: meeting.rankingUrl, label: 'QR Code do ranking' }} viewer={{ fetchResource, viewProvider }} />));
  };
  try {
    await show('/meeting');
    const admin = container.querySelector<HTMLAnchorElement>('.host-meeting-ranking-header a[href="https://example.org/admin"]');
    const screen = container.querySelector<HTMLIFrameElement>('.host-live-screen')!;
    expect(screen.src).toContain('https://example.org/live/123456789012345678901234?origin=');
    const message = (origin: string) => window.dispatchEvent(new MessageEvent('message', {
      origin, source: screen.contentWindow, data: { type: 'repertorio-live', active: true },
    }));
    await act(async () => { message('https://other.example.org'); });
    expect(screen.dataset.active).toBe('false');
    await act(async () => { message('https://example.org'); });
    expect(screen.dataset.active).toBe('true');
    expect(admin?.target).toBe('_blank');
    expect(admin?.rel).toContain('noreferrer');
    expect([...container.querySelectorAll('ol strong')].map((item) => item.textContent)).toEqual(['Zebra', 'Água']);
    const toggle = container.querySelector<HTMLButtonElement>('.host-meeting-qr-toggle')!;
    await act(async () => toggle.click());
    expect(container.querySelector('.host-meeting-invite-inline')).toBeNull();
    expect(container.querySelector('.host-meeting-invite svg')).toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await act(async () => toggle.click());
    expect(container.querySelector('.host-meeting-invite a')?.getAttribute('href')).toBe(meeting.rankingUrl);
    expect(findChart).not.toHaveBeenCalled();
    expect(container.querySelector('ol a')?.getAttribute('href')).toBe('#/meeting/z');

    await show(meetingSongRoute('z'));
    expect(container.querySelector('pre')?.textContent).toBe('C D G');
    expect(viewProvider.render).toHaveBeenLastCalledWith(expect.objectContaining({ url: versionUrl }));
    const sidebar = container.querySelector('.host-reading-sidebar')!;
    const tabs = [...sidebar.querySelectorAll<HTMLButtonElement>('[role=tab]')];
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Geral', 'Versões', 'Relações do artista', 'Configurações', 'Ranking']);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(readingStatus.querySelector('.host-meeting-invite')).toBeNull();
    await act(async () => tabs[4].click());
    expect(readingStatus.querySelector('.host-meeting-invite')).toBeNull();
    expect(container.querySelector('.host-meeting-invite')).toBeNull();
    expect(readingStatus.querySelector('dialog')).toBeNull();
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
    readingStatus.remove();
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

it('shows voters on demand, navigates adjacent songs in both directions', async () => {
  vi.stubGlobal('crypto', webcrypto);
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
  const chartUrl = 'https://example.org/chart/first/content.txt';
  const localChartRecordUrl = 'https://example.org/chart/first/content.indexeddb.json';
  const chartRecord = { text: 'C   G\nUma canção de teste' };
  const findChart = async (song: Pick<RankingItem, 'songId'>) => song.songId === 'first'
    ? { url: chartUrl } as SearchResultRow
    : null;
  const fetchLocalResource: typeof fetch = async (url) => String(url) === localChartRecordUrl
    ? Response.json(chartRecord)
    : Response.json({ playableVersion: { label: 'Principal' }, localChartRecordUrl });
  const show = async (route: string, key = 'original') => {
    window.history.replaceState(null, '', `/#${route}`);
    await act(async () => root.render(<MeetingRankingPage key={key} meeting={meeting} route={route}
      findChart={findChart} viewer={{ fetchLocalResource }} />));
  };
  try {
    await show('/meeting');
    expect(fetchRanking).toHaveBeenCalledTimes(1);
    expect(container.querySelector('table')).toBeNull();
    expect(container.querySelector('.host-meeting-remove')).toBeNull();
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
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 25)); });
    expect(rows()[0]?.querySelector('.host-meeting-votes dd')?.textContent).toBe('Lia');
    expect(rows()[0]?.textContent).not.toMatch(/Vetaram|Rui/);
    expect(popup.postMessage).toHaveBeenCalledWith({
      type: 'peekmosaic:ranking-lyrics', request: data.request,
      items: [expect.objectContaining({ songId: 'first', chartRecord })],
    }, bridge.origin);
    await act(async () => window.dispatchEvent(new MessageEvent('message', {
      origin: bridge.origin, source: popup,
      data: { type: 'repertorio:ranking-lyrics-result', request: data.request, saved: 1, failed: false },
    })));
    expect(container.querySelector('[role="status"]')?.textContent).toBe('1 de 3 cifras sincronizadas ao Repertório.');

    await show('/meeting/first', 'restored');
    expect(container.querySelector('.host-meeting-score')?.textContent).toBe('8 pontos');
    expect(container.querySelector('[aria-label="Próxima: middle"]')).toBeTruthy();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(location.hash).toBe('#/meeting/middle');
    await show('/meeting/last', 'restored');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(location.hash).toBe('#/meeting/middle');

    await show('/meeting', 'restored');
    expect(rows()[0]?.querySelector('.host-meeting-voter-unavailable')?.textContent).toBe('Consulta administrativa necessária.');
    expect(open).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    localStorage.clear();
    open.mockRestore();
    container.remove();
    window.history.replaceState(null, '', originalUrl);
    vi.unstubAllGlobals();
  }
});

it('keeps live votes and playback writes separate from global queued chart recovery', async () => {
  const origin = 'http://localhost:5290';
  const token = 't'.repeat(40);
  const meeting = { id: 'm', name: 'Teste', rankingUrl: origin + '/r/123456789012345678901234',
    rankingApiUrl: origin + '/api/v1/integration/rankings/test', items: [] };
  const items = [false, true].map((hasLyrics, position) => ({
    contributions: [{ name: 'Ana', choice: 'vote' }], hasLyrics, position, songId: String(position), title: 'Teste', artist: null, votes: 1, vetoes: 0, points: 1,
  }));
  const remote = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) =>
    Response.json(init?.method === 'POST' ? { saved: 1 } : { items, nextCursor: null }));
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', remote);
  localStorage.setItem('peekmosaic:repertorio-origin:v1', origin);
  localStorage.setItem('peekmosaic:repertorio-token:v1', JSON.stringify({ origin, token }));
  const localChartRecordUrl = origin + '/record';
  const chartRecord = { text: 'C   G\nUma canção de teste' };
  try {
    await act(async () => root.render(<MeetingRankingPage meeting={meeting} route="/meeting"
      findChart={async () => ({ url: origin + '/chart/test/content.txt' } as SearchResultRow)}
      viewer={{ fetchLocalResource: async url => Response.json(String(url) === localChartRecordUrl
        ? chartRecord : { playableVersion: { label: 'Principal' }, localChartRecordUrl }) }} />));
    const chartPosts = () => remote.mock.calls.filter(([url]) => String(url).endsWith('/lyrics'));
    expect(chartPosts()).toHaveLength(0);
    const notify = (revision: number, id = 'a') => act(async () => {
      window.dispatchEvent(new MessageEvent('message', {
        source: container.querySelector('iframe')!.contentWindow, origin,
        data: { type: 'repertorio-live', revision, id, round: 3 },
      }));
    });
    await notify(1);
    items[0].contributions[0].name = 'Maria';
    await notify(2);
    await notify(2);
    expect(chartPosts()).toHaveLength(0);
    expect(localStorage.getItem('peekmosaic:meeting-contributions:v1:' + meeting.rankingApiUrl)).toBeNull();
    await notify(2, 'b');
    expect(chartPosts()).toHaveLength(0);
    const controls = container.querySelectorAll<HTMLButtonElement>('.host-meeting-live-actions button');
    for (const button of controls) await act(async () => button.click());
    const commands = remote.mock.calls.filter(([url]) => url === meeting.rankingApiUrl + '/live');
    expect(commands.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      { action: 'round', round: 3 }, { action: 'start', round: 3 },
    ]);
    expect(new Headers(commands[0][1]?.headers).get('Authorization')).toBe('Bearer ' + token);
    await act(async () => [...container.querySelectorAll("button")].find(b => b.textContent === "Tabela")!.click());
    const remove = container.querySelector<HTMLButtonElement>(".host-meeting-remove")!;
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    vi.stubGlobal("confirm", confirm);
    const removals = () => remote.mock.calls.filter(([url]) => url === meeting.rankingApiUrl + "/remove-song");
    await act(async () => remove.click());
    expect(removals()).toHaveLength(0);
    remote.mockResolvedValueOnce(Response.json({ removedSongId: "0" }));
    await act(async () => remove.click());
    expect(JSON.parse(String(removals()[0][1]?.body))).toEqual({ songId: "0", round: 3, confirmed: true });
    const select = (id: string) => act(async () => root.render(
      <MeetingRankingPage meeting={meeting} route={'/meeting/' + id} findChart={async () => null} viewer={{}} />
    ));
    await select('0');
    await select('1');
    const playback = remote.mock.calls.filter(([url]) => url === meeting.rankingApiUrl + '/playback');
    expect(playback.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([{ songId: '0' }, { songId: '1' }]);
    expect(playback[0][1]?.method).toBe('POST');
    expect(new Headers(playback[0][1]?.headers).get('Authorization')).toBe('Bearer ' + token);
  } finally {
    container.remove();
    await act(async () => root.unmount());
    localStorage.removeItem('peekmosaic:repertorio-origin:v1');
    localStorage.removeItem('peekmosaic:repertorio-token:v1');
    vi.unstubAllGlobals();
  }
});

it('shows authenticated chooser names in the reader outside the Ranking tab and ignores the old cache', async () => {
  const origin = 'http://localhost:5290';
  const token = 'x'.repeat(40);
  const meeting = { id: 'm', name: 'Encontro', rankingUrl: origin + '/r/123456789012345678901234',
    rankingApiUrl: origin + '/api/v1/integration/rankings/test', items: [] };
  const ranking = [{ position: 1, songId: 'first', title: 'Primeira', artist: null, votes: 2, vetoes: 0, points: 6,
    contributions: [{ name: 'Ana', choice: 'vote' }, { name: 'Ana', choice: 'vote' }, { name: 'Bia', choice: 'like' }] },
  { position: 2, songId: 'second', title: 'Segunda', artist: null, votes: 1, vetoes: 0, points: 3,
    contributions: [{ name: 'João'.repeat(10), choice: 'vote' }] }];
  const remote = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => Response.json({ items: ranking, nextCursor: null }));
  const container = document.body.appendChild(document.createElement('div'));
  const readingStatus = document.body.appendChild(document.createElement('div'));
  readingStatus.id = 'host-reading-status';
  const root = createRoot(container);
  const originalUrl = window.location.href;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', remote);
  localStorage.setItem('peekmosaic:repertorio-origin:v1', origin);
  localStorage.setItem('peekmosaic:repertorio-token:v1', JSON.stringify({ origin, token }));
  localStorage.setItem('peekmosaic:meeting-contributions:v1:' + meeting.rankingApiUrl,
    JSON.stringify({ first: [{ name: 'Nome antigo', choice: 'vote' }] }));
  const findChart = async (song: Pick<RankingItem, 'songId' | 'title'>) => ({
    key: song.songId, id: song.songId, name: song.title, type: 'chart', sourceAddonId: 'catalogue',
    sourceAddonName: 'Catálogo', sourceManifestUrl: 'https://example.org/manifest.json',
    url: `https://example.org/chart/${song.songId}/content.txt`, description: '',
  } as SearchResultRow);
  const fetchResource = async () => Response.json({ title: 'Cifra', type: 'chart', content: { text: 'C G' }, contentVersions: [] });
  const viewProvider = { render: vi.fn(() => ({ html: '<pre>C G</pre>', title: 'Canção' })) };
  const previousScrollIntoView = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = vi.fn();
  const show = async (route: string) => {
    window.history.replaceState(null, '', '/#' + route);
    await act(async () => {
      root.render(<MeetingRankingPage meeting={meeting} route={route} findChart={findChart} viewer={{ fetchResource, viewProvider }} />);
      await new Promise(resolve => setTimeout(resolve, 0));
    });
  };
  try {
    await show('/meeting/first');
    const overlay = container.querySelector('.host-reading-chooser-overlay');
    expect(overlay?.textContent).toContain('Escolha de: Ana, Ana');
    expect(overlay?.textContent).not.toContain('Bia');
    expect(overlay?.textContent).not.toContain('Nome antigo');
    expect(container.querySelector('.host-reading-sidebar [role="tab"][aria-selected="true"]')?.textContent).toBe('Geral');
    expect(new URL(String(remote.mock.calls[0]?.[0])).searchParams.get('contributions')).toBe('1');
    expect(new Headers(remote.mock.calls[0]?.[1]?.headers).get('Authorization')).toBe('Bearer ' + token);

    await show(meetingSongRoute('first', 'https://example.org/chart/first/alternate/content.txt'));
    expect(container.querySelector('.host-reading-chooser-overlay')?.textContent).toContain('Escolha de: Ana, Ana');

    await show('/meeting/second');
    expect(container.querySelector('.host-reading-chooser-overlay')?.textContent).toContain('João'.repeat(10));
    expect(container.querySelector('.host-reading-chooser-overlay')?.textContent).not.toContain('Ana');
    expect(container.querySelector<HTMLDetailsElement>('.host-reading-chooser-overlay details')?.open).toBe(false);

    localStorage.removeItem('peekmosaic:repertorio-token:v1');
    await act(async () => {
      window.dispatchEvent(new Event('peekmosaic:repertorio-auth-change'));
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(container.querySelector('.host-reading-chooser-overlay')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    readingStatus.remove();
    window.history.replaceState(null, '', originalUrl);
    localStorage.removeItem('peekmosaic:repertorio-origin:v1');
    localStorage.removeItem('peekmosaic:repertorio-token:v1');
    localStorage.removeItem('peekmosaic:meeting-contributions:v1:' + meeting.rankingApiUrl);
    HTMLElement.prototype.scrollIntoView = previousScrollIntoView;
    vi.unstubAllGlobals();
  }
});

it('does not display cached chooser names without an integration token', async () => {
  const origin = 'http://localhost:5290';
  const meeting = { id: 'm', name: 'Encontro', rankingUrl: origin + '/r/123456789012345678901234',
    rankingApiUrl: origin + '/api/v1/integration/rankings/test', items: [] };
  const remote = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => Response.json({ items: [{ position: 1, songId: 'first', title: 'Primeira',
    artist: null, votes: 1, vetoes: 0, points: 3 }], nextCursor: null }));
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const originalUrl = window.location.href;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', remote);
  localStorage.setItem('peekmosaic:meeting-voters', 'show');
  localStorage.setItem('peekmosaic:meeting-contributions:v1:' + meeting.rankingApiUrl,
    JSON.stringify({ first: [{ name: 'Nome sem autorização', choice: 'vote' }] }));
  try {
    window.history.replaceState(null, '', '/#/meeting');
    await act(async () => root.render(<MeetingRankingPage meeting={meeting} route="/meeting" findChart={async () => null} viewer={{}} />));
    expect(container.textContent).not.toContain('Nome sem autorização');
    expect(container.querySelector('.host-meeting-voter-unavailable')?.textContent).toBe('Consulta administrativa necessária.');
  } finally {
    await act(async () => root.unmount());
    container.remove();
    window.history.replaceState(null, '', originalUrl);
    localStorage.removeItem('peekmosaic:meeting-contributions:v1:' + meeting.rankingApiUrl);
    localStorage.removeItem('peekmosaic:meeting-voters');
    vi.unstubAllGlobals();
  }
});

it('keeps a manually selected song for 120 seconds when a live message arrives late', async () => {
  const origin = 'https://example.org';
  const manualSong = '11111111-1111-4111-8111-111111111111';
  const liveWinner = '22222222-2222-4222-8222-222222222222';
  const meeting = { id: 'm', name: 'Encontro', rankingUrl: origin + '/r/123456789012345678901234',
    rankingApiUrl: origin + '/api/v1/integration/rankings/test', items: [] };
  const remote = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => Response.json({ items: [
    { position: 1, songId: manualSong, title: 'Manual', artist: null, votes: 1, vetoes: 0, points: 3 },
    { position: 2, songId: liveWinner, title: 'Ao vivo', artist: null, votes: 1, vetoes: 0, points: 3 },
  ], nextCursor: null }));
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const originalUrl = window.location.href;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', remote);
  sessionStorage.clear();
  try {
    const route = meetingSongRoute(manualSong);
    window.history.replaceState(null, '', '/#' + route);
    await act(async () => root.render(<MeetingRankingPage meeting={meeting} route={route} findChart={async () => null} viewer={{}} />));
    const frame = container.querySelector('iframe')!;
    await act(async () => window.dispatchEvent(new MessageEvent('message', {
      source: frame.contentWindow, origin,
      data: { type: 'repertorio-live', id: 'poll', winner: liveWinner, playedAt: Date.now() - 1000, now: Date.now(), round: 1, revision: 1 },
    })));
    expect(window.location.hash).toBe('#' + route);
    expect(sessionStorage.getItem('played:poll')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    window.history.replaceState(null, '', originalUrl);
    vi.unstubAllGlobals();
  }
});

it('ignores a ranking response that finishes after a newer revision', async () => {
  const origin = 'http://localhost:5290';
  const token = 'r'.repeat(40);
  const meeting = { id: 'm', name: 'Encontro', rankingUrl: origin + '/r/123456789012345678901234',
    rankingApiUrl: origin + '/api/v1/integration/rankings/test', items: [] };
  let resolveOld!: (response: Response) => void;
  let requestCount = 0;
  const remote = vi.fn((_url: RequestInfo | URL, _init?: RequestInit) => {
    requestCount++;
    if (requestCount === 1) return new Promise<Response>(resolve => { resolveOld = resolve; });
    return Promise.resolve(Response.json({ items: [{ position: 1, songId: 'song', title: 'Canção', artist: null,
      votes: 2, vetoes: 0, points: 6, contributions: [{ name: 'Atual', choice: 'vote' }] }], nextCursor: null }));
  });
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const originalUrl = window.location.href;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', remote);
  localStorage.setItem('peekmosaic:repertorio-origin:v1', origin);
  localStorage.setItem('peekmosaic:repertorio-token:v1', JSON.stringify({ origin, token }));
  localStorage.setItem('peekmosaic:meeting-voters', 'show');
  try {
    window.history.replaceState(null, '', '/#/meeting');
    await act(async () => root.render(<MeetingRankingPage meeting={meeting} route="/meeting" findChart={async () => null} viewer={{}} />));
    const frame = container.querySelector('iframe')!;
    const notify = async (revision: number) => act(async () => window.dispatchEvent(new MessageEvent('message', {
      source: frame.contentWindow, origin,
      data: { type: 'repertorio-live', revision, id: 'poll', round: 1, active: false },
    })));
    await notify(1);
    await notify(2);
    expect(requestCount).toBe(2);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(container.querySelector('.host-meeting-votes dd')?.textContent).toBe('Atual');
    await act(async () => resolveOld(Response.json({ items: [{ position: 1, songId: 'song', title: 'Canção', artist: null,
      votes: 1, vetoes: 0, points: 3, contributions: [{ name: 'Antigo', choice: 'vote' }] }], nextCursor: null })));
    expect(container.querySelector('.host-meeting-votes dd')?.textContent).toBe('Atual');
  } finally {
    await act(async () => root.unmount());
    container.remove();
    window.history.replaceState(null, '', originalUrl);
    localStorage.removeItem('peekmosaic:repertorio-origin:v1');
    localStorage.removeItem('peekmosaic:repertorio-token:v1');
    localStorage.removeItem('peekmosaic:meeting-voters');
    vi.unstubAllGlobals();
  }
});
