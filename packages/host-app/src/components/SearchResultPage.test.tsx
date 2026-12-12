// @vitest-environment jsdom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContentEditorProvider } from '../content-editor';
import type { ContentViewProvider } from '../content-view';
import type { SearchResultRow } from '../search';
import type { AddonInstance } from '@addons-poc/protocol';
import { isFavorite, setFavorite } from '../favorites-store';
import { navigate, resultRoute } from '../router';
import { SearchResultPage } from './SearchResultPage';

vi.mock('../favorites-store', () => ({
  isFavorite: vi.fn(async () => false),
  setFavorite: vi.fn(async () => undefined),
}));

const chartUrl = 'http://localhost:5295/text/chart/static-and-rain/content.txt';
const chart: SearchResultRow = {
  key: 'chart:static-and-rain',
  sourceAddonId: 'chord-catalog',
  sourceAddonName: 'Chord Chart Catalogue',
  sourceManifestUrl: 'http://localhost:5295/manifest.json',
  type: 'chart',
  id: 'static-and-rain',
  url: chartUrl,
  name: 'Static and Rain',
  description: 'Vela Nova',
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

describe('SearchResultPage', () => {
  let container: HTMLDivElement;
  let root: Root;
  let originalScrollIntoView: HTMLElement['scrollIntoView'] | undefined;
  let scrollIntoView: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.removeItem('peekmosaic:reading-sidebar');
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}')));
    originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    if (originalScrollIntoView) HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    else delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
    vi.unstubAllGlobals();
  });

  it('shows structured text without mislabelling it as Wikipedia when no renderer is active', async () => {
    const body = '    C       Am\nTexto da música\n';
    const fetchResource = vi.fn(async () => new Response(JSON.stringify({
      title: 'Casa no Campo', type: 'chart', extract: 'Chart summary',
      content: { text: body, contentType: 'text/plain' },
      source: { name: 'Chord chart catalogue' },
    }))) as unknown as typeof fetch;
    await act(async () => {
      root.render(<SearchResultPage contentUrl={chartUrl} result={chart} ready fetchResource={fetchResource} />);
    });
    expect(container.textContent).not.toContain('Wikipedia');
    expect(container.querySelector('pre')?.textContent).toBe(body);
  });

  it('cycles through the song versions in both directions while keeping the search and favorites route', async () => {
    const albumUrl = chartUrl.replace('static-and-rain', 'album');
    const liveUrl = chartUrl.replace('static-and-rain', 'live');
    const nextSongUrl = chartUrl.replace('static-and-rain', 'another-song');
    const versions = [
      { label: 'Principal', url: chartUrl },
      { label: 'Álbum', url: albumUrl },
      { label: 'Ao vivo', url: liveUrl },
    ];
    const fetchResource: typeof fetch = async (request) => Response.json({
      contentVersions: versions.map((version) => ({
        ...version,
        current: version.url.replace('content.txt', 'content.json') === String(request),
      })),
    });
    const query = '?q=Vela+Nova&size=5';
    const show = async (url: string, fromFavorites = true) => {
      window.history.replaceState(null, '', `/${query}#${resultRoute(url, fromFavorites)}`);
      await act(async () => root.render(
        <SearchResultPage contentUrl={url} result={chart} ready fromFavorites={fromFavorites} fetchResource={fetchResource}
          onMoveBetweenResults={(direction) => {
            if (direction < 0) return false;
            navigate(resultRoute(nextSongUrl));
            return true;
          }} />,
      ));
    };
    const press = (key: string, ctrlKey = true, target: EventTarget = document) => {
      const event = new KeyboardEvent('keydown', { key, ctrlKey, bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };

    try {
      await show(chartUrl);
      expect(press('ArrowLeft')).toBe(true);
      expect(window.location.hash).toBe(`#${resultRoute(liveUrl, true)}`);
      expect(window.location.search).toBe(query);

      await show(liveUrl);
      expect(press('ArrowRight')).toBe(true);
      expect(window.location.hash).toBe(`#${resultRoute(chartUrl, true)}`);

      await show(chartUrl, false);
      const input = container.appendChild(document.createElement('input'));
      expect(press('ArrowRight', true, input)).toBe(false);
      input.remove();
      expect(window.location.hash).toBe(`#${resultRoute(chartUrl)}`);
      expect(press('ArrowRight')).toBe(true);
      expect(window.location.hash).toBe(`#${resultRoute(albumUrl)}`);

      await show(albumUrl, false);
      expect(press('ArrowRight', false)).toBe(true);
      expect(window.location.hash).toBe(`#${resultRoute(nextSongUrl)}`);
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it.each([
    [500_000, 2_000_000, '25%'],
    [2_000_000, 2_000_000, '100%'],
    [1_999_999, 2_000_000, '>99,99%'],
    [0, 2_000_000, '0%'],
    [42, undefined, undefined],
  ])('renders views (%s) in the chart sidebar using catalogue maximum %s', async (allTimeViews, catalogueMaxViews, label) => {
    const viewProvider: ContentViewProvider = { render: () => ({ html: '<pre>C</pre>', title: 'Casa no Campo' }) };
    const fetchResource = vi.fn(async () => Response.json({
      playableVersion: { statistics: { allTimeViews, catalogueMaxViews } },
    })) as unknown as typeof fetch;
    await act(async () => {
      root.render(<SearchResultPage contentUrl={chartUrl} result={chart} ready viewProvider={viewProvider} fetchResource={fetchResource} />);
    });
    const popularity = container.querySelector('.host-reading-sidebar .host-chart-popularity');
    expect(popularity?.textContent).toContain(new Intl.NumberFormat('pt-BR').format(allTimeViews));
    const meter = popularity?.querySelector('meter');
    if (catalogueMaxViews) {
      expect(meter?.getAttribute('aria-valuetext')).toBe(label);
      expect(meter?.value).toBeCloseTo(allTimeViews / catalogueMaxViews * 100);
    } else {
      expect(meter).toBeNull();
    }
  });

  it('shows the final rendered chart and Edit together, even when the chart finishes first', async () => {
    const view = deferred<{ html: string; title: string }>();
    const editorSupport = deferred<boolean>();
    const viewProvider: ContentViewProvider = { render: () => view.promise };
    const editorProvider: ContentEditorProvider = {
      supports: () => editorSupport.promise,
      render: () => undefined,
    };

    await act(async () => {
      root.render(<SearchResultPage contentUrl={chartUrl} result={chart} ready viewProvider={viewProvider} editorProvider={editorProvider} />);
    });
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Loading');

    await act(async () => { view.resolve({ html: '<pre>Am F C G</pre>', title: 'Static and Rain' }); });
    expect(container.querySelector('.host-article-card')).toBeNull();
    expect(container.querySelector('.host-article-edit-button')).toBeNull();

    await act(async () => { editorSupport.resolve(true); });
    expect(container.querySelector('.host-article-card pre')?.textContent).toBe('Am F C G');
    expect(container.querySelector('[role=tabpanel]:not([hidden]) .host-article-edit-button')?.textContent).toBe('Edit');
    expect(container.querySelector('[role="status"]')).toBeNull();
  });

  it('returns to reading and reloads the chart after the editor saves a draft', async () => {
    const transition = vi.fn();
    let onSaved: (() => void) | undefined;
    const refreshed = deferred<{ html: string }>();
    const render = vi.fn<ContentViewProvider['render']>(({ refresh }) =>
      refresh ? refreshed.promise : { html: '<pre>Original chart</pre>' });
    const viewProvider: ContentViewProvider = { render };
    const editorProvider: ContentEditorProvider = {
      supports: () => true,
      render: (request) => {
        onSaved = request.onSaved;
        return { html: '<div>Editor</div>' };
      },
    };
    const show = (editRequested: boolean) => act(async () => {
      root.render(<SearchResultPage contentUrl={chartUrl} result={chart} ready
        viewProvider={viewProvider} editorProvider={editorProvider} editRequested={editRequested} onEditChange={transition} />);
    });

    await show(true);
    expect(container.querySelector('.host-tab-view')?.textContent).toBe('Editor');
    expect(transition).not.toHaveBeenCalled();

    await act(async () => onSaved?.());
    expect(transition).toHaveBeenCalledWith(false);
    await show(false);
    expect(render).toHaveBeenLastCalledWith(expect.objectContaining({ url: chartUrl, refresh: true }));
    expect(container.querySelector('.host-article-section')?.textContent).toBe('Atualizando cifra…');
    await act(async () => refreshed.resolve({ html: '<pre>Saved draft</pre>' }));
    expect(container.querySelector('.host-tab-view')?.textContent).toBe('Saved draft');

    transition.mockClear();
    await act(async () => onSaved?.());
    expect(transition).not.toHaveBeenCalled();
  });

  it('copies the original body separately and uses the current view for text and JSON', async () => {
    const original = '\u200b  A#  Bb\r\nPrimeiro verso & refrão + bis\r\n';
    const writeText = vi.fn(async (_text: string) => undefined);
    const clipboardSpy = vi.spyOn(window, 'navigator', 'get');
    clipboardSpy.mockReturnValue(Object.assign(Object.create(window.navigator), { clipboard: { writeText } }));
    const view = (chord: string) => ({
      html: `<pre>${chord}</pre>`,
      clipboard: { currentText: () => chord, diagnostics: () => ({ keys: { current: chord } }) },
    });
    const provider: ContentViewProvider = { render: () => view('A') };
    const pendingSource = deferred<Response>();
    const localChartRecordUrl = chartUrl.replace('content.txt', 'content.indexeddb.json');
    const storedChart = { id: 'static-and-rain', text: original, videos: { music: 'XpqqjU7u5Yc' }, checksum: 'stored-checksum' };
    const fetchLocalResource = vi.fn(async () => Response.json(storedChart));
    const fetchResource: typeof fetch = async (url) => String(url) === chartUrl
      ? pendingSource.promise
      : Response.json({ localChartRecordUrl });
    const addon = {
      manifest: { id: 'chord-viewer', version: '1.2.1', contract: { ui: { fields: [], actions: [{ id: 'apply', receives: [] }] } } },
      ui: {
        title: 'Viewer',
        fields: [{ id: 'transposeNumber', label: 'Transpose', type: 'range', min: -6, max: 6 }],
        actions: [{ id: 'apply', label: 'Apply', live: true, receives: ['transposeNumber'] }],
        run: async () => ({ status: 'success', body: '', view: { kind: 'html', ...view('Bb') } }),
      },
    } as unknown as AddonInstance;
    const button = (label: string) => [...container.querySelectorAll<HTMLButtonElement>('.host-rendered-more button')]
      .find((item) => item.textContent === label)!;
    const debugLink = () => [...container.querySelectorAll<HTMLAnchorElement>('.host-rendered-more a')]
      .find((item) => item.textContent?.includes('Abrir depuração'));

    try {
      await act(async () => root.render(<SearchResultPage contentUrl={chartUrl} result={chart} ready viewProvider={provider} viewAddon={addon}
        fetchResource={fetchResource} fetchLocalResource={fetchLocalResource} />));
      expect(button('Copiar diagnóstico (JSON)').disabled).toBe(true);
      expect(debugLink()).toBeUndefined();
      await act(async () => button('Copiar cifra no tom atual').click());
      expect(writeText).toHaveBeenLastCalledWith('A');

      await act(async () => pendingSource.resolve(new Response(original)));
      await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: ']' })));
      expect(container.querySelector('.host-article-section pre')?.textContent).toBe('Bb');
      const debugUrl = new URL(debugLink()!.href);
      expect(debugUrl.pathname).toMatch(/^\/tab-renderer-debug\/?$/);
      expect(debugUrl.search).toBe('');
      expect(new URLSearchParams(debugUrl.hash.slice(1)).get('chart')).toBe(original);
      expect(debugLink()?.target).toBe('_blank');
      await act(async () => button('Copiar cifra original').click());
      expect(writeText).toHaveBeenLastCalledWith(original);
      await act(async () => button('Copiar cifra no tom atual').click());
      expect(writeText).toHaveBeenLastCalledWith('Bb');
      await act(async () => button('Copiar diagnóstico (JSON)').click());
      expect(JSON.parse(writeText.mock.lastCall![0])).toEqual({
        schemaVersion: 1,
        chart: { title: chart.name, contentUrl: chartUrl },
        renderer: { id: 'chord-viewer', version: '1.2.1' },
        original,
        rendered: { text: 'Bb', html: '<pre>Bb</pre>' },
        diagnostics: { keys: { current: 'Bb' } },
      });
      expect(container.querySelector('.host-rendered-more [role="status"]')?.textContent)
        .toBe('Diagnóstico de renderização copiado.');
      expect(fetchLocalResource).not.toHaveBeenCalled();
      await act(async () => button('Copiar registro do IndexedDB (JSON)').click());
      expect(fetchLocalResource).toHaveBeenCalledWith(localChartRecordUrl);
      expect(JSON.parse(writeText.mock.lastCall![0])).toEqual(storedChart);
      expect(container.querySelector('.host-rendered-more [role="status"]')?.textContent)
        .toBe('Registro da cifra no IndexedDB copiado.');
    } finally {
      clipboardSpy.mockRestore();
    }
  });

  it('keeps the current reading values in the header and updates them through keyboard shortcuts', async () => {
    const onArtistSearch = vi.fn();
    const onReadingTranspose = vi.fn();
    const statusTarget = document.createElement('div');
    statusTarget.id = 'host-reading-status';
    document.body.prepend(statusTarget);
    const snapshot = deferred<{ status: 'success'; body: string; values: Record<string, string>; items: Array<{ label: string; value: string }> }>();
    const responseForChart = (fontSize: string, transposeNumber: string, key: string) => ({
      status: 'success' as const,
      body: '',
      values: { fontSize, transposeNumber },
      items: [
        { label: 'Source', value: chartUrl.replace('/content.txt', '/content.json') },
        { label: 'Keys', value: `${key} played` },
      ],
    });
    const playedKeys: Record<string, string> = { '-1': 'Ab', '0': 'A', '1': 'Bb' };
    const controls = ['fontSize', 'transposeNumber'];
    const addon = {
      manifest: { contract: { ui: {
        fields: controls.map((id) => ({ id, label: id, schema: { type: 'string' } })),
        actions: [{ id: 'apply', receives: controls }],
      } } },
      ui: {
        title: 'Viewer',
        fields: [
          { id: 'fontSize', label: 'Font size', type: 'range', min: 10, max: 40 },
          { id: 'transposeNumber', label: 'Transpose', type: 'range', min: -6, max: 6 },
        ],
        actions: [{ id: 'apply', label: 'Apply', live: true, receives: controls }],
        getSnapshot: () => snapshot.promise,
        run: async (_action: string, { fontSize, transposeNumber }: Record<string, string>) =>
          responseForChart(fontSize, transposeNumber, playedKeys[transposeNumber] ?? 'A'),
      },
    } as unknown as AddonInstance;
    const viewProvider: ContentViewProvider = { render: () => ({ html: '<pre>C</pre>', title: 'Concrete Jungle — Bob Marley' }) };
    try {
      const fetchResource = vi.fn(async () => Response.json({
        musicalWork: { artistName: 'Bob Marley', artistImage: 'https://example.test/bob.jpg' },
      })) as unknown as typeof fetch;
      await act(async () => root.render(<SearchResultPage contentUrl={chartUrl} result={chart} ready viewProvider={viewProvider} viewAddon={addon} fetchResource={fetchResource} onArtistSearch={onArtistSearch} onReadingTranspose={onReadingTranspose} />));
      expect(statusTarget.querySelector('output')).toBeNull();
      await act(async () => snapshot.resolve(responseForChart('20', '-1', 'Ab')));
      expect(statusTarget.textContent).toContain('Font size20 px');
      const title = statusTarget.querySelector('h1.host-reading-status-title');
      expect(title?.textContent).toBe('Concrete Jungle');
      const artist = statusTarget.querySelector<HTMLButtonElement>('button[aria-label="Ver músicas de Bob Marley"]');
      expect(artist?.textContent).toBe('Bob Marley');
      await act(async () => artist!.click());
      expect(onArtistSearch).toHaveBeenCalledExactlyOnceWith('Bob Marley');
      expect(artist?.closest('.host-reading-status-identity')?.firstElementChild?.getAttribute('alt')).toBe('Retrato de Bob Marley');
      expect(container.querySelector('.host-article-header h1')).toBeNull();
      const transposeOutput = () => statusTarget.querySelector('output[aria-label="Transpose (semitones)"]')?.textContent;
      expect(transposeOutput()).toBe('-1');
      expect(statusTarget.textContent).toContain('KeyAb');
      const favorite = statusTarget.querySelector<HTMLButtonElement>('button[aria-label="Favorito"]')!;
      expect(favorite.parentElement?.classList.contains('host-reading-status-identity')).toBe(true);
      expect(favorite.textContent).toBe('♡');
      expect(favorite.getAttribute('aria-pressed')).toBe('false');
      expect(isFavorite).toHaveBeenCalledWith(chartUrl);
      await act(async () => favorite.click());
      expect(setFavorite).toHaveBeenLastCalledWith(chartUrl, 'Concrete Jungle — Bob Marley', true);
      expect(favorite.getAttribute('aria-pressed')).toBe('true');
      vi.mocked(setFavorite).mockRejectedValueOnce(new Error('Write failed'));
      await act(async () => favorite.click());
      expect(favorite.getAttribute('aria-pressed')).toBe('true');
      expect(statusTarget.querySelector('[role="alert"]')?.textContent).toBe('Não foi possível atualizar o favorito.');
      await act(async () => favorite.click());
      expect(setFavorite).toHaveBeenLastCalledWith(chartUrl, 'Concrete Jungle — Bob Marley', false);
      expect(favorite.getAttribute('aria-pressed')).toBe('false');
      await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: '=' })));
      await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: ']' })));
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)); });
      expect(transposeOutput()).toBe('0');
      await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: ']' })));
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)); });
      expect(transposeOutput()).toBe('+1');
      expect(onReadingTranspose.mock.calls).toEqual([[-1], [0], [1]]);
      expect(statusTarget.querySelector('output[aria-label="Font size"]')?.textContent).toBe('21 px');
      expect(statusTarget.querySelector('output[aria-label="Key"]')?.textContent).toBe('Bb');
      await act(async () => container.querySelectorAll<HTMLButtonElement>('[role=tab]')[2].click());
      expect(container.textContent).toContain('Font size21');
      expect(container.textContent).toContain('Transpose1');
      await act(async () => root.render(<SearchResultPage contentUrl={chartUrl.replace('static-and-rain', 'other-chart')} result={chart} ready viewProvider={viewProvider} viewAddon={addon} fetchResource={fetchResource} />));
      expect(statusTarget.querySelector('output')).toBeNull();
      await act(async () => root.render(<SearchResultPage contentUrl={chartUrl} result={chart} ready />));
      expect(statusTarget.textContent).toBe('');
    } finally {
      statusTarget.remove();
    }
  });

  it('opens Geral by default and keeps provider links below the main actions', async () => {
    const albumUrl = chartUrl.replace('static-and-rain', 'album');
    const fetchResource = vi.fn(async () => new Response(JSON.stringify({
      musicalWork: { artistName: 'Alcione', artistImage: 'https://example.test/alcione.jpg' },
      contentVersions: [
        { label: 'Principal', url: chartUrl, current: true },
        { label: 'Álbum', url: albumUrl },
      ],
      externalLinks: [
        { label: 'YouTube', url: 'https://www.youtube.com/results?search_query=Alcione+L%C3%A1+Vem+Voc%C3%AA' },
        { label: 'YouTube Music', url: 'https://music.youtube.com/search?q=Alcione+L%C3%A1+Vem+Voc%C3%AA' },
        { label: 'Unsafe', url: 'javascript:alert(1)' },
      ],
    })));
    const viewProvider: ContentViewProvider = { render: () => ({ html: '<pre>Am F C G</pre>' }) };
    await act(async () => {
      root.render(<SearchResultPage contentUrl={chartUrl} result={chart} ready fetchResource={fetchResource} viewProvider={viewProvider} />);
    });
    let sidebar = container.querySelector('aside[aria-label="Detalhes e controles da cifra"]')!;
    const toggle = sidebar.querySelector<HTMLButtonElement>('.host-reading-sidebar-toggle')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById(toggle.getAttribute('aria-controls')!)).toBe(sidebar.querySelector('.host-reading-sidebar-content'));
    await act(async () => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.previousElementSibling).toBe(container.querySelector('.host-article-back'));
    expect(container.querySelector('.host-rendered-result')?.classList.contains('is-sidebar-collapsed')).toBe(true);
    await act(async () => {
      root.render(<SearchResultPage key="next-chart" contentUrl={chartUrl} result={chart} ready fetchResource={fetchResource} viewProvider={viewProvider} />);
    });
    const restoredToggle = container.querySelector<HTMLButtonElement>('.host-reading-sidebar-toggle')!;
    expect(restoredToggle.getAttribute('aria-expanded')).toBe('false');
    sidebar = restoredToggle.closest('aside')!;
    await act(async () => restoredToggle.click());
    expect(restoredToggle.getAttribute('aria-expanded')).toBe('true');
    expect(sidebar.querySelector('.host-article-back')).toBeNull();
    expect(container.querySelector('.host-rendered-header img[alt="Retrato de Alcione"]')?.getAttribute('src')).toBe('https://example.test/alcione.jpg');
    const tabs = [...sidebar.querySelectorAll<HTMLButtonElement>('[role=tab]')];
    const openPanel = () => sidebar.querySelector('[role=tabpanel]:not([hidden])');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Geral', 'Versões', 'Relações do artista', 'Configurações']);
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true');
    const generalPanel = openPanel();
    const actions = generalPanel?.querySelector('.host-reading-actions');
    expect(actions?.querySelector('summary')?.textContent).toBe('Mais');
    expect(actions?.nextElementSibling).toBe(generalPanel?.querySelector('.host-reading-media-links'));
    await act(async () => tabs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })));
    expect(document.activeElement).toBe(tabs[1]);
    expect(openPanel()?.querySelector('.host-reading-versions')).toBeTruthy();
    await act(async () => tabs[2].click());
    expect(openPanel()?.textContent).toContain('Relações do artista indisponíveis');
    await act(async () => tabs[3].click());
    expect(openPanel()?.querySelector('.host-reading-actions, .host-reading-media-links')).toBeNull();
    const versions = sidebar.querySelector('nav[aria-label="Versões da música"]')!;
    expect(versions.querySelector('[aria-current="page"]')?.textContent).toBe('Principal');
    expect(versions.querySelector('a')?.getAttribute('href')).toBe(`#${resultRoute(albumUrl)}`);
    expect(container.querySelector('.host-rendered-header')?.textContent).toBe(chart.name);
    const links = [...sidebar.querySelectorAll<HTMLAnchorElement>('.host-reading-media-links a')];
    expect(links).toHaveLength(2);
    expect(new URL(links[0]!.href).searchParams.get('search_query')).toBe('Alcione Lá Vem Você');
    expect(new URL(links[1]!.href).searchParams.get('q')).toBe('Alcione Lá Vem Você');
    expect(links[0]!.target).toBe('_blank');
    expect(links[0]!.textContent).toBe('Buscar no YouTube');
    expect(sidebar.querySelector('iframe')).toBeNull();
    expect(sidebar.querySelector('.host-reading-media-links button, .host-reading-media-links input')).toBeNull();
    expect(container.textContent).not.toContain('Unsafe');
  });

  it('keeps the Versões tab selected after following a chart version link', async () => {
    const albumUrl = chartUrl.replace('static-and-rain', 'album');
    const query = '?artist=TIAGO+IORC';
    const fetchResource: typeof fetch = async (url) => Response.json({
      contentVersions: [
        { label: 'Principal', url: chartUrl, current: String(url).includes('static-and-rain') },
        { label: 'Álbum', url: albumUrl, current: String(url).includes('/album/') },
      ],
    });
    const viewProvider: ContentViewProvider = { render: () => ({ html: '<pre>Am F C G</pre>' }) };
    const show = async (url: string) => {
      await act(async () => root.render(<SearchResultPage key={url} contentUrl={url}
        result={chart} ready fromFavorites fetchResource={fetchResource} viewProvider={viewProvider} />));
    };
    const selectedTab = () => container.querySelector('[role="tab"][aria-selected="true"]')?.textContent;

    try {
      window.history.replaceState(null, '', `/${query}#${resultRoute(chartUrl, true)}`);
      await show(chartUrl);
      expect(selectedTab()).toBe('Geral');

      const versionsTab = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
        .find((tab) => tab.textContent === 'Versões')!;
      await act(async () => versionsTab.click());
      const albumLink = container.querySelector<HTMLAnchorElement>('.host-article-versions a')!;
      await act(async () => albumLink.click());

      expect(window.location.hash).toBe(`#${resultRoute(albumUrl, true)}`);
      expect(window.location.search).toBe(query);
      await show(albumUrl);
      expect(selectedTab()).toBe('Versões');
      expect(container.querySelector('[role="tabpanel"]:not([hidden]) [aria-current="page"]')?.textContent).toBe('Álbum');
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it('opens artist relations with portraits, hover details, and direct catalogue navigation', async () => {
    const profileUrl = 'http://localhost:5295/artist-relations/bee-gees.json';
    const onArtistSearch = vi.fn();
    const fetchResource = vi.fn(async (url) => Response.json(url === profileUrl ? {
      name: 'Bee Gees', style: 'Internacional', careerStart: 1958, listeners: 100,
      audience: { source: 'Acervo', from: '2020-01-01', through: '2020-01-31',
        totalListeners: 1000, minArtistListeners: 10, minSharedListeners: 5 },
      related: [
        { slug: 'abba', name: 'ABBA', style: 'Pop', image: 'https://example.test/abba.jpg',
          careerStart: 1972, listeners: 80, sharedListeners: 20, discovery: { jev: 'both' },
          evidence: [{ kind: 'mesmo_evento', url: 'https://example.test/event', detail: 'Festival de música' }] },
        { slug: 'eagles', name: 'Eagles', style: 'Rock' },
      ],
    } : { artistRelationsUrl: profileUrl }));
    const viewProvider: ContentViewProvider = { render: () => ({ html: '<pre>Am F C G</pre>' }) };
    await act(async () => root.render(
      <SearchResultPage contentUrl={chartUrl} result={chart} ready fetchResource={fetchResource} viewProvider={viewProvider} onArtistSearch={onArtistSearch} />,
    ));
    const details = container.querySelector<HTMLDetailsElement>('.host-artist-relations')!;
    expect(details.open).toBe(true);
    const list = details.querySelector('.host-artist-candidates')!;
    expect(list.previousElementSibling?.tagName).toBe('SUMMARY');
    expect([...list.querySelectorAll('strong')].map((title) => title.textContent)).toEqual(['ABBA', 'Eagles']);
    const portrait = list.querySelector('img')!;
    expect(portrait.getAttribute('src')).toBe('https://example.test/abba.jpg');
    expect(details.textContent).not.toMatch(/Internacional|Pop|Rock/);
    await act(async () => portrait.dispatchEvent(new Event('error')));
    expect(list.querySelector('.host-artist-candidate-portrait')?.textContent).toBe('A');
    const artist = list.querySelector('button')!;
    expect(artist.title).toContain('Início das carreiras: 1958 e 1972');
    expect(artist.title).toContain('Jev: Nos dois sentidos');
    expect(artist.title).toContain('Audiência em comum');
    expect(artist.title).toContain('Mesmo evento, apresentações distintas · Festival de música');
    expect(details.textContent).not.toMatch(/Início das carreiras|Audiência em comum|Festival de música/);
    await act(async () => artist.click());
    expect(onArtistSearch).toHaveBeenCalledExactlyOnceWith('ABBA');
    expect(details.querySelector('.host-artist-comparison')).toBeNull();
  });

  it('loads only the selected YouTube video and keeps the external link available', async () => {
    const videoUrl = 'https://www.youtube.com/watch?v=XpqqjU7u5Yc';
    const fetchResource = vi.fn(async () => new Response(JSON.stringify({
      externalLinks: [
        { label: 'YouTube', url: videoUrl },
        { label: 'Aula no YouTube', url: 'https://youtu.be/-xTvXycX-h8' },
        { label: 'Other', url: 'https://youtube.com.example.test/watch?v=XpqqjU7u5Yc' },
      ],
    })));
    const viewProvider: ContentViewProvider = { render: () => ({ html: '<pre>Am F C G</pre>' }) };
    await act(async () => root.render(
      <SearchResultPage contentUrl={chartUrl} result={chart} ready fetchResource={fetchResource} viewProvider={viewProvider} />,
    ));
    const toggle = container.querySelector<HTMLButtonElement>('.host-reading-sidebar-toggle')!;
    const media = container.querySelector('.host-reading-media-links')!;
    const [video, lesson] = media.querySelectorAll<HTMLButtonElement>('button');
    expect(media.querySelectorAll('button')).toHaveLength(2);
    expect(media.querySelector('iframe')).toBeNull();
    await act(async () => video!.click());
    expect(video!.getAttribute('aria-expanded')).toBe('true');
    expect(media.querySelector('iframe')?.getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/XpqqjU7u5Yc?autoplay=1&playsinline=1');
    expect(media.querySelector(`a[href="${videoUrl}"]`)?.textContent).toBe('Abrir no YouTube');
    await act(async () => lesson!.click());
    expect(video!.getAttribute('aria-expanded')).toBe('false');
    expect(media.querySelectorAll('iframe')).toHaveLength(1);
    expect(media.querySelector('iframe')?.getAttribute('src')).toContain('/embed/-xTvXycX-h8');
    await act(async () => toggle.click());
    expect(container.querySelector('.host-reading-media-links iframe')).toBeNull();
  });

  it('waits for installed add-ons and saved results before resolving a direct article URL', async () => {
    const fetch = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', fetch);

    await act(async () => {
      root.render(<SearchResultPage contentUrl={chartUrl} result={null} ready={false} />);
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Loading');
    expect(container.querySelector('.host-article-card')).toBeNull();

    const viewProvider: ContentViewProvider = { render: () => ({ html: '<pre>Am F C G</pre>' }) };
    const editorProvider: ContentEditorProvider = { supports: () => true, render: () => undefined };
    await act(async () => {
      root.render(<SearchResultPage contentUrl={chartUrl} result={chart} ready viewProvider={viewProvider} editorProvider={editorProvider} />);
    });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(container.querySelector('.host-article-card pre')?.textContent).toBe('Am F C G');
    expect(container.querySelector('.host-article-edit-button')?.textContent).toBe('Edit');
  });

  it('keeps the completed chart open when matching search metadata arrives later', async () => {
    const delayedSecondRender = deferred<{ html: string; title: string }>();
    const render = vi.fn()
      .mockResolvedValueOnce({ html: '<pre>Am F C G</pre>', title: 'Static and Rain' })
      .mockImplementationOnce(() => delayedSecondRender.promise);
    const viewProvider: ContentViewProvider = { render };
    const editorProvider: ContentEditorProvider = { supports: () => true, render: () => undefined };

    await act(async () => {
      root.render(<SearchResultPage contentUrl={chartUrl} result={null} ready viewProvider={viewProvider} editorProvider={editorProvider} />);
    });
    expect(container.querySelector('.host-article-edit-button')?.textContent).toBe('Edit');
    expect(render).toHaveBeenCalledTimes(1);

    await act(async () => {
      root.render(<SearchResultPage contentUrl={chartUrl} result={chart} ready viewProvider={viewProvider} editorProvider={editorProvider} />);
    });
    expect(render).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.host-article-edit-button')?.textContent).toBe('Edit');
    expect(container.querySelector('.host-article-card pre')?.textContent).toBe('Am F C G');
  });

  it('scrolls to the rendered article only after the final view includes Edit', async () => {
    const view = deferred<{ html: string; title: string }>();
    const editorSupport = deferred<boolean>();
    const viewProvider: ContentViewProvider = { render: () => view.promise };
    const editorProvider: ContentEditorProvider = {
      supports: () => editorSupport.promise,
      render: () => undefined,
    };

    await act(async () => {
      root.render(<SearchResultPage contentUrl={chartUrl} result={chart} ready viewProvider={viewProvider} editorProvider={editorProvider} />);
    });
    await act(async () => { view.resolve({ html: '<pre>Am F C G</pre>', title: 'Static and Rain' }); });
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(container.querySelector('.host-article-header')).toBeNull();

    await act(async () => { editorSupport.resolve(true); });
    const article = container.querySelector<HTMLElement>('.host-rendered-result');
    expect(container.querySelector('.host-reading-sidebar .host-article-edit-button')?.textContent).toBe('Edit');
    expect(article?.style.scrollMarginTop).toBe('16px');
    expect(scrollIntoView.mock.contexts[0]).toBe(article);
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('keeps showing the loading state when editor support finishes before rendering', async () => {
    const view = deferred<{ html: string; title: string }>();
    const editorSupport = deferred<boolean>();
    const viewProvider: ContentViewProvider = { render: () => view.promise };
    const editorProvider: ContentEditorProvider = {
      supports: () => editorSupport.promise,
      render: () => undefined,
    };

    await act(async () => {
      root.render(<SearchResultPage contentUrl={chartUrl} result={chart} ready viewProvider={viewProvider} editorProvider={editorProvider} />);
    });
    await act(async () => { editorSupport.resolve(true); });
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Loading');
    expect(container.querySelector('.host-article-header')).toBeNull();
    expect(scrollIntoView).not.toHaveBeenCalled();

    await act(async () => { view.resolve({ html: '<pre>Am F C G</pre>', title: 'Static and Rain' }); });
    const article = container.querySelector('.host-rendered-result');
    expect(container.querySelector('.host-reading-sidebar .host-article-edit-button')?.textContent).toBe('Edit');
    expect(scrollIntoView.mock.contexts[0]).toBe(article);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('ignores a late response from a previous article route', async () => {
    const nextUrl = 'http://localhost:5295/text/chart/harbor-light/content.txt';
    const oldView = deferred<{ html: string; title: string }>();
    const oldSupport = deferred<boolean>();
    const nextView = deferred<{ html: string; title: string }>();
    const nextSupport = deferred<boolean>();
    const viewProvider: ContentViewProvider = {
      render: ({ url }) => url === chartUrl ? oldView.promise : nextView.promise,
    };
    const editorProvider: ContentEditorProvider = {
      supports: ({ url }) => url === chartUrl ? oldSupport.promise : nextSupport.promise,
      render: () => undefined,
    };

    await act(async () => {
      root.render(<SearchResultPage key={chartUrl} contentUrl={chartUrl} result={chart} ready viewProvider={viewProvider} editorProvider={editorProvider} />);
    });
    await act(async () => {
      root.render(<SearchResultPage key={nextUrl} contentUrl={nextUrl} result={{ ...chart, url: nextUrl, id: 'harbor-light', name: 'Harbor Light' }} ready viewProvider={viewProvider} editorProvider={editorProvider} />);
    });
    await act(async () => {
      nextView.resolve({ html: '<pre>G D</pre>', title: 'Harbor Light' });
      nextSupport.resolve(true);
    });
    expect(container.querySelector('.host-article-edit-button')?.textContent).toBe('Edit');
    expect(container.querySelector('.host-article-card pre')?.textContent).toBe('G D');

    await act(async () => {
      oldView.resolve({ html: '<pre>old route</pre>', title: 'Old route' });
      oldSupport.resolve(true);
    });
    expect(container.querySelector('.host-article-card h1')?.textContent).toBe('Harbor Light');
    expect(container.querySelector('.host-article-card pre')?.textContent).toBe('G D');
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });
});
