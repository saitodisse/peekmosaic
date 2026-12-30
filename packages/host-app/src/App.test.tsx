// @vitest-environment jsdom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { NuqsAdapter } from 'nuqs/adapters/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getInteractionContractFingerprint } from '@addons-poc/protocol';
import type { AddonManifest, AddonModule, AddonStateStore, HostAPI, ServiceInteraction } from '@addons-poc/protocol';
import { App } from './App';
import * as search from './search';
import { INSTALLATIONS_STORAGE_KEY } from './factory-reset';
import * as favorites from './favorites-store';
import { resultRoute } from './router';
import { LOCAL_MANIFEST_SUGGESTIONS } from './local-manifest-suggestions';

const chartUrl = 'http://localhost:5295/text/chart/static-and-rain/content.txt';
const editorUrl = 'https://fixtures.test/chord-editor/manifest.json';
const viewerUrl = 'https://fixtures.test/chord-viewer/manifest.json';
const storageUrl = 'https://fixtures.test/storage-local/manifest.json';

function service(
  id: string,
  role: ServiceInteraction['role'],
  methods: string[],
  required = true,
): ServiceInteraction {
  return {
    id,
    role,
    version: role === 'consumes' ? '^1.0.0' : '1.0.0',
    name: id,
    description: `Fixture service ${id}.`,
    ...(role === 'consumes' ? { required } : {}),
    methods: methods.map((method) => ({ id: method, description: `Fixture method ${method}.` })),
  };
}

function manifest(id: string, url: string, services: ServiceInteraction[]): AddonManifest {
  return {
    id,
    version: '1.0.0',
    name: id,
    description: `Fixture for ${id}.`,
    author: 'Host integration tests',
    license: 'MIT',
    entrypoint: new URL('./bundle.js', url).href,
    contract: {
      version: '1.0.0',
      protocol: { version: '1.0.0', range: '^1.0.0' },
      capabilities: { required: [], optional: [] },
      services,
      ui: { title: id, body: `Fixture for ${id}.`, fields: [], actions: [] },
      state: [],
      http: [],
      logs: [],
    },
  };
}

function moduleFor(addonManifest: AddonManifest, setup: (host: HostAPI) => void): AddonModule {
  return {
    manifest: addonManifest,
    setup,
    createTab: () => ({
      title: addonManifest.contract.ui.title ?? addonManifest.name,
      body: addonManifest.contract.ui.body ?? addonManifest.description,
      fields: [],
      actions: [],
      run: async () => ({ status: 'info', body: 'Fixture is ready.' }),
    }),
  };
}

function createFixtures(setupOrder: string[]) {
  const editor = manifest('chord-editor', editorUrl, [
    service('addons.chords.viewer', 'consumes', ['render']),
    service('state-store', 'consumes', ['get', 'set', 'remove']),
    service('addons.chords.drafts', 'provides', ['get']),
    service('host.content-editor', 'provides', ['supports', 'render']),
  ]);
  const viewer = manifest('chord-viewer', viewerUrl, [
    service('addons.chords.viewer', 'provides', ['render']),
    service('host.content-view', 'provides', ['render', 'readingDetails']),
    service('addons.chords.drafts', 'consumes', ['get'], false),
  ]);
  const storage = manifest('storage-local', storageUrl, [
    service('state-store', 'provides', ['get', 'set', 'remove', 'listKeys', 'clear']),
  ]);

  const stored = new Map<string, unknown>();
  const stateStore: AddonStateStore = {
    get: async <T,>(key: string) => stored.get(key) as T | undefined,
    set: async <T,>(key: string, value: T) => { stored.set(key, value); },
    remove: async (key: string) => { stored.delete(key); },
    listKeys: async () => [...stored.keys()],
    clear: async () => { stored.clear(); },
  };

  const modules = new Map<string, AddonModule>([
    [editor.entrypoint!, moduleFor(editor, (host) => {
      setupOrder.push('editor');
      if (!host.services.use({ id: 'addons.chords.viewer', methods: [{ id: 'render' }] })) {
        throw new Error('The chart renderer was unavailable during editor setup.');
      }
      if (!host.services.use({ id: 'state-store', methods: [{ id: 'get' }] })) {
        throw new Error('The storage provider was unavailable during editor setup.');
      }
      host.registerService('addons.chords.drafts', { get: async () => ({ found: false }) });
      host.registerService('host.content-editor', {
        supports: ({ url, type }: { url: string; type?: string }) => url === chartUrl && (!type || type === 'chart'),
        render: async () => ({ html: '<textarea>Am F C G</textarea>', title: 'Edit Static and Rain' }),
      });
    })],
    [viewer.entrypoint!, moduleFor(viewer, (host) => {
      setupOrder.push('viewer');
      host.services.use({ id: 'addons.chords.drafts', methods: [{ id: 'get' }] });
      host.registerService('addons.chords.viewer', { render: () => '<pre>Am F C G</pre>' });
      host.registerService('host.content-view', {
        render: ({ url }: { url: string }) => url === chartUrl
          ? { html: '<pre>Am F C G</pre>', title: 'Static and Rain' }
          : undefined,
        readingDetails: ({ url }: { url: string }) => url === chartUrl
          ? { title: 'Cinco Minutos', artist: 'Artista da cifra', key: 'Bb', transposeNumber: 1, fontSize: 21 }
          : undefined,
      });
    })],
    [storage.entrypoint!, moduleFor(storage, (host) => {
      setupOrder.push('storage');
      host.registerService('state-store', stateStore);
    })],
  ]);
  const manifests = new Map([
    [editorUrl, editor],
    [viewerUrl, viewer],
    [storageUrl, storage],
  ]);

  return { editor, viewer, storage, modules, manifests };
}

async function waitForArticle(container: HTMLElement): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (container.querySelector('.host-article-page')?.getAttribute('aria-busy') === 'false') return;
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
  }
  throw new Error('The direct chart article did not finish bootstrapping.');
}

describe('App add-on bootstrap', () => {
  let container: HTMLDivElement;
  let root: Root;
  let originalScrollIntoView: HTMLElement['scrollIntoView'] | undefined;
  let scrollIntoView: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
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
    window.localStorage.removeItem(INSTALLATIONS_STORAGE_KEY);
    window.localStorage.removeItem('addons:state:host:search-page-size:v1');
    window.location.hash = '';
    if (originalScrollIntoView) HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    else delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
    vi.unstubAllGlobals();
  });

  it('follows the global meeting despite a saved invite and switches only on submit', async () => {
    const origin = 'http://localhost:5290';
    const keys = ['repertorio-token', 'repertorio-invite', 'repertorio-ranking'].map(name => `peekmosaic:${name}:v1`);
    localStorage.setItem(keys[0]!, JSON.stringify({ origin, token: 'a'.repeat(48) }));
    localStorage.setItem(keys[1]!, '/convite?url=' + encodeURIComponent(origin + '/e/old'));
    let current = 'NOVA';
    vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL, options?: RequestInit) => {
      const path = String(url);
      if (path.endsWith('/meetings')) return Response.json({
        meetings: ['NOVA', 'Outro'].map(id => ({ id, name: id, createdAt: '2026-12-26' })),
      });
      if (path.endsWith('/featured-meeting')) {
        if (options?.method === 'POST') {
          current = JSON.parse(String(options.body)).meetingId;
          return Response.json({ featuredMeetingId: current });
        }
        return Response.json({ meeting: { id: current, name: current, inviteUrl: origin + '/e/' + current,
          rankingUrl: origin + '/r/' + current, rankingApiUrl: origin + '/rankings/' + current } });
      }
      return Response.json({ items: [] });
    }));
    try {
      window.history.replaceState(null, '', '/#/settings');
      await act(async () => root.render(<NuqsAdapter><App /></NuqsAdapter>));
      expect(container.querySelector('.host-featured-name')?.textContent).toBe('NOVA');
      const select = container.querySelector<HTMLSelectElement>('.host-repertorio-field select')!;
      await act(async () => {
        select.value = 'Outro';
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(current).toBe('NOVA');
      await act(async () => select.form!.requestSubmit());
      expect(container.querySelector('.host-featured-name')?.textContent).toBe('Outro');
      expect(localStorage.getItem(keys[2]!)).toBe(origin + '/r/Outro');
    } finally {
      keys.forEach(key => localStorage.removeItem(key));
    }
  });

  it('processes Repertório recovery requests globally while the catalogue home is open', async () => {
    const origin = 'http://localhost:5290';
    const token = 'g'.repeat(40);
    const readCode = '123456789012345678901234';
    const requestId = '37d7d48b-1e14-4121-8704-cc8f0bd964e2';
    const reservationToken = '1cb17dca-599b-43b8-a24e-8dab2b34a009';
    const fixtures = createFixtures([]);
    const importAddonModule = vi.fn(async (url: string) => fixtures.modules.get(url)!);
    localStorage.setItem('peekmosaic:repertorio-token:v1', JSON.stringify({ origin, token }));
    localStorage.setItem(INSTALLATIONS_STORAGE_KEY, JSON.stringify({
      manifestUrls: [viewerUrl], disabledManifestUrls: [],
      acceptedContractFingerprints: { [viewerUrl]: getInteractionContractFingerprint(fixtures.viewer.contract) },
    }));
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      if (url === viewerUrl) return Response.json(fixtures.viewer);
      if (url.endsWith('/api/v1/integration/featured-meeting')) return Response.json({ meeting: {
        id: 'meeting', name: 'Encontro', rankingUrl: `${origin}/r/${readCode}`,
        rankingApiUrl: `${origin}/api/v1/integration/rankings/${readCode}`,
      } });
      if (url.includes(`/api/v1/integration/rankings/${readCode}?`)) return Response.json({ items: [], nextCursor: null });
      if (url.endsWith('/lyrics/claim')) return Response.json({ request: {
        requestId, revision: requestId, generation: 1, reservationToken, attempt: 1,
        leaseExpiresAt: '2027-01-01T00:00:45.000Z', baseRevision: null, round: 1, automaticInitial: true,
        song: { songId: '6ab0d14b-d88e-4cc7-b2e9-3c4f4140d0a5', title: 'Canção', artistName: 'Artista' },
      } });
      if (url.endsWith('/lyrics/complete')) return Response.json({ state: 'absent' });
      if (url.endsWith('/api/v1/integration/backup')) return Response.json([]);
      return new Response(null, { status: 404 });
    }));
    window.history.replaceState(null, '', '/');
    try {
      await act(async () => root.render(<NuqsAdapter><App importAddonModule={importAddonModule} /></NuqsAdapter>));
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)); });
      expect(container.querySelector('.host-home-main')).toBeTruthy();
      const claim = calls.find(({ url }) => url.endsWith('/lyrics/claim'));
      const completion = calls.find(({ url }) => url.endsWith('/lyrics/complete'));
      expect(claim?.url).toBe(`${origin}/api/v1/integration/rankings/${readCode}/lyrics/claim`);
      expect(new Headers(claim?.init?.headers).get('Authorization')).toBe(`Bearer ${token}`);
      expect(JSON.parse(String(completion?.init?.body))).toMatchObject({
        requestId, revision: requestId, generation: 1, reservationToken, outcome: 'absent',
      });
    } finally {
      localStorage.removeItem('peekmosaic:repertorio-token:v1');
      localStorage.removeItem('peekmosaic:repertorio-origin:v1');
    }
  });

  it('filters catalogue songs by artists from all ranking pages before pagination', async () => {
    const origin = 'http://localhost:5290';
    const tokenKey = 'peekmosaic:repertorio-token:v1';
    localStorage.setItem(tokenKey, JSON.stringify({ origin, token: 'a'.repeat(48) }));
    const results = ['Outro', 'TIE', 'Outra', 'Gil'].map((artist, index): search.SearchResultRow => ({
      key: artist, id: artist, name: `Faixa ${index}`, type: 'chart', url: origin + '/' + index,
      sourceAddonId: 'fixture', sourceAddonName: 'Fixture', sourceManifestUrl: viewerUrl, description: '',
      displayFields: [{ id: 'artist', label: 'Artist', value: artist }],
    }));
    vi.spyOn(search, 'browsePage').mockResolvedValue({
      page: 1, collection: { results, errors: [], providerCount: 1, pagination: {} },
    });
    vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).endsWith('/featured-meeting')) return Response.json({ meeting: {
        id: 'm', name: 'Festa', rankingUrl: origin + '/r/m', rankingApiUrl: origin + '/rankings/m',
      } });
      if (!String(url).includes('/rankings/m')) return Response.json({});
      const second = String(url).includes('cursor=second');
      return Response.json({ items: [{ songId: 'song', title: 'Votada', position: 1, votes: 1, vetoes: 0,
        points: 1, artist: null, artistName: second ? 'Tiê' : 'Gil' }], nextCursor: second ? null : 'second' });
    }));
    try {
      window.history.replaceState(null, '', '/?size=24');
      await act(async () => root.render(<NuqsAdapter><App /></NuqsAdapter>));
      const select = container.querySelector<HTMLSelectElement>('.host-catalog-sort select')!;
      await act(async () => {
        select.value = 'meetingArtists';
        select.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(resolve => setTimeout(resolve, 100));
      });
      expect([...container.querySelectorAll('.host-catalog-song')].map(link => link.textContent)).toEqual(['Faixa 1', 'Faixa 3']);
    } finally {
      localStorage.removeItem(tokenKey);
      localStorage.removeItem('peekmosaic:repertorio-ranking:v1');
    }
  });

  it('upgrades the suggested add-on in one click and keeps the previous installation on failure', async () => {
    const latestUrl = LOCAL_MANIFEST_SUGGESTIONS.find(({ manifestUrl }) =>
      manifestUrl.endsWith('/chord-viewer/manifest.json') || manifestUrl.includes(':5305/'))!.manifestUrl;
    const services = [service('addons.chords.viewer', 'provides', ['render'])];
    const old = manifest('chord-viewer', viewerUrl, services);
    const latest = { ...manifest('chord-viewer', latestUrl, services), version: '1.2.0' };
    latest.contract.ui.body = 'Updated viewer contract.';
    const oldFingerprint = getInteractionContractFingerprint(old.contract);
    let setupFails = true;
    const importAddonModule = vi.fn(async (url: string) => {
      if (url.startsWith(old.entrypoint!)) return moduleFor(old, () => {});
      return moduleFor(latest, () => {
        if (setupFails) throw new Error('New setup failed.');
      });
    });
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === viewerUrl) return Response.json(old);
      if (String(input) === latestUrl) return Response.json(latest);
      return new Response(null, { status: 404 });
    }));
    window.localStorage.setItem(INSTALLATIONS_STORAGE_KEY, JSON.stringify({
      manifestUrls: [viewerUrl],
      disabledManifestUrls: [viewerUrl],
      acceptedContractFingerprints: { [viewerUrl]: oldFingerprint },
      searchLimits: { [viewerUrl]: 18 },
      searchLanguages: { [viewerUrl]: 'pt' },
    }));
    window.history.replaceState(null, '', '/?q=Tom+Jobim#/settings');
    await act(async () => root.render(<NuqsAdapter><App importAddonModule={importAddonModule} /></NuqsAdapter>));

    const upgrade = () => container.querySelector<HTMLButtonElement>('button[aria-label="Atualizar para v1.2.0 de chord-viewer"]')!;
    const installation = () => JSON.parse(window.localStorage.getItem(INSTALLATIONS_STORAGE_KEY)!);
    expect(upgrade()).not.toBeNull();
    await act(async () => upgrade().click());
    expect(container.querySelector('.host-addon-manager [role="alert"]')?.textContent).toBe('New setup failed.');
    expect(installation().manifestUrls).toEqual([viewerUrl]);
    expect(installation().acceptedContractFingerprints).toEqual({ [viewerUrl]: oldFingerprint });

    setupFails = false;
    await act(async () => upgrade().click());
    expect(container.querySelector('.host-addon-suggestion [role="status"]')?.textContent).toBe('Atualizado para v1.2.0.');
    expect(container.querySelector('[aria-label="Review before installation"]')).toBeNull();
    expect(installation()).toEqual({
      manifestUrls: [latestUrl],
      disabledManifestUrls: [latestUrl],
      acceptedContractFingerprints: { [latestUrl]: getInteractionContractFingerprint(latest.contract) },
      searchLimits: { [latestUrl]: 18 },
      searchLanguages: { [latestUrl]: 'pt' },
    });
    expect(window.location.search).toBe('?q=Tom+Jobim');
  });

  it('updates available plugins from the settings header and retries only failed updates', async () => {
    const latestViewerUrl = LOCAL_MANIFEST_SUGGESTIONS.find(({ manifestUrl }) =>
      manifestUrl.endsWith('/chord-viewer/manifest.json') || manifestUrl.includes(':5305/'))!.manifestUrl;
    const latestEditorUrl = LOCAL_MANIFEST_SUGGESTIONS.find(({ manifestUrl }) =>
      manifestUrl.endsWith('/chord-editor/manifest.json') || manifestUrl.includes(':5309/'))!.manifestUrl;
    const viewerServices = [service('addons.chords.viewer', 'provides', ['render'])];
    const editorServices = [service('addons.chords.drafts', 'provides', ['get'])];
    const oldViewer = manifest('chord-viewer', viewerUrl, viewerServices);
    const oldEditor = manifest('chord-editor', editorUrl, editorServices);
    const latestViewer = { ...manifest('chord-viewer', latestViewerUrl, viewerServices), version: '1.2.0' };
    const latestEditor = { ...manifest('chord-editor', latestEditorUrl, editorServices), version: '2.0.0' };
    const manifests = new Map([
      [viewerUrl, oldViewer], [editorUrl, oldEditor],
      [latestViewerUrl, latestViewer], [latestEditorUrl, latestEditor],
    ]);
    let failEditor = true;
    const importAddonModule = vi.fn(async (url: string) => {
      const addon = [...manifests.values()].find((candidate) => url.startsWith(candidate.entrypoint!))!;
      return moduleFor(addon, () => {
        if (addon === latestEditor && failEditor) throw new Error('Falha no editor.');
      });
    });
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const addon = manifests.get(String(input));
      return addon ? Response.json(addon) : new Response(null, { status: 404 });
    }));
    window.localStorage.setItem(INSTALLATIONS_STORAGE_KEY, JSON.stringify({
      manifestUrls: [viewerUrl, editorUrl],
      disabledManifestUrls: [],
      acceptedContractFingerprints: {
        [viewerUrl]: getInteractionContractFingerprint(oldViewer.contract),
        [editorUrl]: getInteractionContractFingerprint(oldEditor.contract),
      },
    }));
    window.history.replaceState(null, '', '/#/settings');
    await act(async () => root.render(<NuqsAdapter><App importAddonModule={importAddonModule} /></NuqsAdapter>));

    const panel = container.querySelector('.host-settings-page > h1 + .host-addon-batch-update')!;
    const installedUrls = () => JSON.parse(window.localStorage.getItem(INSTALLATIONS_STORAGE_KEY)!).manifestUrls;
    expect(panel.querySelector('button')?.textContent).toBe('Atualizar todos os plugins');
    await act(async () => panel.querySelector('button')!.click());
    expect(installedUrls()).toEqual([latestViewerUrl, editorUrl]);
    expect(panel.querySelector('[role="alert"]')?.textContent).toContain('chord-editor — Falha no editor.');

    failEditor = false;
    importAddonModule.mockClear();
    await act(async () => panel.querySelector('button')!.click());
    expect(installedUrls()).toEqual([latestViewerUrl, latestEditorUrl]);
    expect(importAddonModule).toHaveBeenCalledTimes(1);
    expect(panel.querySelector('button')).toBeNull();
    expect(panel.querySelector('[role="status"]')?.textContent).toContain('1');
  });

  it('remembers the selected page size for searches without an explicit URL size', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
    window.history.replaceState(null, '', '/?q=Jo%C3%A3o+Gilberto&page=2#/');
    await act(async () => root.render(<NuqsAdapter><App /></NuqsAdapter>));
    const pageSize = () => container.querySelector<HTMLSelectElement>('select[aria-label="Itens por página"]')!;
    expect(Array.from(pageSize().options, (option) => option.value)).toEqual(['6', '12', '18', '24', '30', '60', '120']);
    expect(pageSize().value).toBe('12');

    await act(async () => {
      pageSize().value = '120';
      pageSize().dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(pageSize().value).toBe('120');
    expect(new URLSearchParams(window.location.search).get('size')).toBe('120');
    expect(new URLSearchParams(window.location.search).get('page')).toBeNull();
    expect(window.localStorage.getItem('addons:state:host:search-page-size:v1')).toBe('120');

    async function reopenAt(path: string) {
      await act(async () => root.unmount());
      window.history.replaceState(null, '', path);
      root = createRoot(container);
      await act(async () => root.render(<NuqsAdapter><App /></NuqsAdapter>));
      return pageSize().value;
    }

    expect(await reopenAt('/?q=Tom+Jobim&size=18#/')).toBe('18');
    expect(await reopenAt('/?q=Tom+Jobim&size=120#/')).toBe('120');
    expect(await reopenAt('/?q=Tom+Jobim&size=25#/')).toBe('120');
    expect(await reopenAt('/?q=Tom+Jobim#/')).toBe('120');
  });

  it('moves one catalogue page at a time with PageDown and PageUp', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
    const results = Array.from({ length: 480 }, (_, index): search.SearchResultRow => ({
      key: String(index), id: String(index), name: `Faixa ${index}`, type: 'chart',
      url: `https://fixtures.test/charts/${index}/content.txt`,
      sourceAddonId: 'fixture', sourceAddonName: 'Fixture', sourceManifestUrl: viewerUrl, description: '',
    }));
    vi.spyOn(search, 'browsePage').mockResolvedValue({
      page: 1, collection: { results, errors: [], providerCount: 1, pagination: {} },
    });
    window.history.replaceState(null, '', '/?size=12&page=38');
    await act(async () => root.render(<NuqsAdapter><App /></NuqsAdapter>));
    for (const [key, page] of [['PageDown', '39'], ['PageUp', '38'], ['PageUp', '37']] as const) {
      await act(async () => {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        await new Promise((resolve) => setTimeout(resolve, 100));
      });
      const params = new URLSearchParams(window.location.search);
      expect(params.get('page')).toBe(page);
      expect(params.get('size')).toBe('12');
    }
  });

  it('crosses catalogue page boundaries while reading articles', async () => {
    const rows = Array.from({ length: 121 }, (_, index): search.SearchResultRow => ({
      key: String(index), id: String(index), name: `Faixa ${index + 1}`, type: 'chart',
      url: `https://fixtures.test/charts/${index + 1}/content.txt`,
      sourceAddonId: 'fixture', sourceAddonName: 'Fixture', sourceManifestUrl: viewerUrl, description: '',
    }));
    vi.spyOn(search, 'searchPage').mockImplementation(async (_addons, _disabled, _query, page = 1) => ({
      page, collection: {
        results: rows.slice((page - 1) * 60, page * 60),
        errors: [], providerCount: 1,
        pagination: { fixture: { loaded: page * 60, ...(page < 3 ? { next: String(page + 1) } : {}) } },
      },
    }));
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) =>
      String(input).endsWith('content.txt') ? new Response('Am F C G') : new Response(null, { status: 404 })));
    const articleHash = (track: number) => `#${resultRoute(rows[track - 1]!.url)}`;
    window.history.replaceState(null, '', `/?q=Faixa&page=2&size=60${articleHash(119)}`);
    await act(async () => root.render(<NuqsAdapter><App /></NuqsAdapter>));
    await waitForArticle(container);

    const press = async (key: string) => {
      await act(async () => {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    };
    for (const [key, track, page] of [
      ['ArrowRight', 120, '2'],
      ['ArrowRight', 121, '3'],
      ['ArrowRight', 121, '3'],
      ['ArrowLeft', 120, '2'],
    ] as const) {
      await press(key);
      expect(window.location.hash).toBe(articleHash(track));
      const params = new URLSearchParams(window.location.search);
      expect(params.get('page')).toBe(page);
      expect(params.get('q')).toBe('Faixa');
      expect(params.get('size')).toBe('60');
    }
    await press('Escape');
    expect(window.location.hash).toBe('#/');
    expect(container.querySelector('.host-catalog-pagination [aria-current="page"]')?.textContent).toBe('Página 2');
    expect(document.activeElement?.getAttribute('data-result-index')).toBe('59');
  });

  it('clears q on artist click and alphabetizes across provider pages before pagination', async () => {
    window.history.replaceState(null, '', '/?q=Skank&artist=Skank&size=6#/');
    const row = (name: string): search.SearchResultRow => ({
      key: name, id: name, name, type: 'chart', url: `https://fixtures.test/${name}`,
      sourceAddonId: 'fixture', sourceAddonName: 'Fixture', sourceManifestUrl: viewerUrl,
      description: '', displayFields: [
        { id: 'artist', label: 'Artist', value: 'Skank', image: 'https://fixtures.test/skank.jpg' },
        { id: 'song', label: 'Song', value: name, image: `https://fixtures.test/${encodeURIComponent(name)}.jpg` },
        { id: 'versions', label: 'Versions', value: name === 'Água' ? '3' : '1' },
        { id: 'category', label: 'Category', value: name === 'Lua' ? 'MPB' : name === 'Zulu' ? 'Samba' : 'Rock' },
        { id: 'album', label: 'Album', value: ['Água', 'Vento'].includes(name) ? 'Fixture' : '—',
          ...(['Lua', 'Zulu'].includes(name) ? { image: 'https://fixtures.test/cover.jpg' } : {}) },
      ],
    });
    const browse = vi.spyOn(search, 'browsePage').mockResolvedValue({
      page: 1, collection: { results: ['Lua', 'Zulu', 'Sol'].map(row), errors: [], providerCount: 1, pagination: {} },
    });
    vi.spyOn(search, 'searchPage').mockImplementation(async (_addons, _disabled, _query, page) => ({
      page: page!, collection: {
        results: (page === 1 ? ['Zulu', 'Vento', 'Sol', 'Mar', 'Lua'] : ['Água', 'X']).map(row),
        errors: [], providerCount: 1,
        pagination: { fixture: { loaded: page === 1 ? 5 : 7, ...(page === 1 ? { next: 'second' } : {}) } },
      },
    }));
    await act(async () => { root.render(<NuqsAdapter><App /></NuqsAdapter>); });
    const titles = () => [...container.querySelectorAll('.host-catalog-song')].map((link) => link.textContent);
    const cards = [...container.querySelectorAll<HTMLElement>('.host-catalog-card')];
    expect(cards).toHaveLength(6);
    expect(container.querySelector('.host-catalog-card .host-catalog-versions')).toBeNull();
    expect(titles()).toEqual(['Água', 'Lua', 'Mar', 'Sol', 'Vento', 'X']);
    expect(container.querySelector('.host-artist-hero h1')?.textContent).toBe('Skank');
    expect(container.querySelector('.host-artist-portrait img')?.getAttribute('src')).toBe('https://fixtures.test/skank.jpg');
    expect(cards[0]?.querySelector('img')?.getAttribute('src')).toBe('https://fixtures.test/%C3%81gua.jpg');
    let columnCount = 2;
    const columnHeight = 3;
    cards.forEach((card, index) => {
      Object.defineProperties(card, {
        offsetLeft: { get: () => columnCount === 2 ? Math.floor(index / columnHeight) * 300 : 0 },
        offsetTop: { get: () => (columnCount === 2 ? index % columnHeight : index) * 100 },
      });
    });
    const pressArrow = (direction: string) => document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: `Arrow${direction}`, bubbles: true, cancelable: true }),
    );
    cards[0]!.focus();
    for (const [direction, index] of [['Down', 1], ['Right', 4], ['Down', 5], ['Up', 4], ['Left', 1]] as const) {
      pressArrow(direction);
      expect(document.activeElement).toBe(cards[index]);
    }
    cards[2]!.focus();
    pressArrow('Down');
    expect(document.activeElement).toBe(cards[3]);
    pressArrow('Up');
    expect(document.activeElement).toBe(cards[2]);
    pressArrow('Right');
    expect(document.activeElement).toBe(cards[5]);
    columnCount = 1;
    cards[0]!.focus();
    pressArrow('Down');
    expect(document.activeElement).toBe(cards[1]);
    await act(async () => {
      pressArrow('Right');
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(titles()).toEqual(['Zulu']);
    expect(document.activeElement?.getAttribute('data-result-index')).toBe('0');
    expect(new URLSearchParams(window.location.search).get('page')).toBe('2');
    await act(async () => {
      pressArrow('Left');
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(titles()).toEqual(['Água', 'Lua', 'Mar', 'Sol', 'Vento', 'X']);
    expect(document.activeElement?.getAttribute('data-result-index')).toBe('0');
    expect(new URLSearchParams(window.location.search).get('page')).toBeNull();
    await act(async () => {
      [...container.querySelectorAll('button')].find((button) => button.textContent === 'Tabela')!.click();
    });
    expect(window.localStorage.getItem('addons:state:host:catalogue-layout:v1')).toBe('table');
    expect([...container.querySelectorAll('thead th')].map((header) => header.textContent)).toEqual(['Música', 'Artista', 'Versões']);
    expect(container.querySelector('tbody tr:first-child .host-catalog-versions')?.textContent).toBe('3 versões');
    expect(container.querySelector('tbody tr:first-child img')?.getAttribute('src')).toBe('https://fixtures.test/%C3%81gua.jpg');
    expect(titles()).toEqual(['Água', 'Lua', 'Mar', 'Sol', 'Vento', 'X']);
    await act(async () => {
      container.querySelector<HTMLButtonElement>('button[aria-label="Ver músicas de Skank"]')!.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(new URLSearchParams(window.location.search).get('q')).toBeNull();
    expect(new URLSearchParams(window.location.search).get('artist')).toBe('Skank');
    expect(container.querySelector<HTMLInputElement>('#global-addon-search')?.value).toBe('');
    expect(titles()).toEqual(['Água', 'Lua', 'Mar', 'Sol', 'Vento', 'X']);
    await act(async () => {
      container.querySelector<HTMLButtonElement>('button[aria-label="Próxima página"]')!.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(titles()).toEqual(['Zulu']);

    const albumSelect = container.querySelector<HTMLSelectElement>('.host-catalog-album-filter select')!;
    expect([...albumSelect.options].map(({ text }) => text)).toEqual(['Todos os álbuns', 'Fixture', 'Lua']);
    async function chooseAlbum(album: string) {
      await act(async () => {
        albumSelect.value = album;
        albumSelect.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((resolve) => setTimeout(resolve, 100));
      });
    }
    await chooseAlbum('cover:https://fixtures.test/cover.jpg');
    expect(titles()).toEqual(['Lua', 'Zulu']);
    expect([...container.querySelectorAll('tbody .host-catalog-category')].map((item) => item.textContent)).toEqual(['MPB', 'Samba']);
    expect(container.querySelector('tbody .host-catalog-detail:not(.host-catalog-category)')).toBeNull();
    expect(new URLSearchParams(window.location.search).get('page')).toBeNull();
    expect(new URLSearchParams(window.location.search).get('album')).toBe('cover:https://fixtures.test/cover.jpg');
    expect(container.querySelector<HTMLButtonElement>('button[aria-label="Próxima página"]')?.disabled).toBe(true);
    await chooseAlbum('title:fixture');
    expect(titles()).toEqual(['Água', 'Vento']);
    expect(container.querySelector('tbody .host-catalog-detail:not(.host-catalog-category)')?.textContent).toBe('Álbum: Fixture');
    await chooseAlbum('');
    expect(titles()).toEqual(['Água', 'Lua', 'Mar', 'Sol', 'Vento', 'X']);

    const filter = container.querySelector<HTMLDetailsElement>('.host-catalog-category-filter')!;
    filter.open = true;
    async function toggleCategory(category: string) {
      await act(async () => {
        [...filter.querySelectorAll('label')].find((label) => label.textContent === category)!.querySelector('input')!.click();
        await new Promise((resolve) => setTimeout(resolve, 80));
      });
    }
    await toggleCategory('MPB');
    expect(titles()).toEqual(['Lua']);
    await toggleCategory('Samba');
    expect(titles()).toEqual(['Lua', 'Zulu']);
    expect(new URLSearchParams(window.location.search).get('categories')).toBe('MPB,Samba');
    const clickCategory = async (selector: string, category: string) => {
      await act(async () => {
        [...container.querySelectorAll<HTMLButtonElement>(selector)]
          .find((button) => button.textContent === category)!.click();
        await new Promise((resolve) => setTimeout(resolve, 80));
      });
      expect(window.location.pathname + window.location.search + window.location.hash).toBe(`/?categories=${category}`);
      expect(container.querySelector('.host-artist-hero')).toBeNull();
      expect(titles()).toEqual(category === 'MPB' ? ['Lua'] : ['Zulu']);
      expect(container.querySelector('.host-catalog-category-filter summary')?.textContent).toBe(`Categorias: ${category}`);
      await act(async () => {
        window.history.back();
        await new Promise((resolve) => setTimeout(resolve, 100));
      });
    };
    await clickCategory('tbody .host-catalog-category button', 'Samba');
    expect(titles()).toEqual(['Lua', 'Zulu']);
    filter.open = false;
    const clearCategories = container.querySelector<HTMLButtonElement>('.host-catalog-clear-categories')!;
    expect(clearCategories.textContent).toBe('Limpar categorias');
    expect(filter.contains(clearCategories)).toBe(false);
    await act(async () => {
      clearCategories.click();
      await new Promise((resolve) => setTimeout(resolve, 80));
    });
    expect(titles()).toEqual(['Água', 'Lua', 'Mar', 'Sol', 'Vento', 'X']);
    expect(new URLSearchParams(window.location.search).get('categories')).toBeNull();
    expect(new URLSearchParams(window.location.search).get('artist')).toBe('Skank');
    expect(container.querySelector('.host-catalog-clear-categories')).toBeNull();
    expect(document.activeElement).toBe(container.querySelector('.host-artist-songs-title'));
    await act(async () => {
      [...container.querySelectorAll('button')].find((button) => button.textContent === 'Cards')!.click();
    });
    await clickCategory('.host-catalog-card .host-catalog-category button', 'MPB');
    browse.mockRestore();
    expect(titles()).toEqual(['Água', 'Lua', 'Mar', 'Sol', 'Vento', 'X']);
    expect(new URLSearchParams(window.location.search).get('categories')).toBeNull();
    expect(titles()).toEqual(['Água', 'Lua', 'Mar', 'Sol', 'Vento', 'X']);

    const artistSearch = container.querySelector<HTMLFormElement>('.host-artist-hero form')!;
    const songInput = artistSearch.querySelector('input')!;
    const typeSong = (value: string) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(songInput, value);
      songInput.dispatchEvent(new Event('input', { bubbles: true }));
    };
    await act(async () => {
      container.querySelector<HTMLButtonElement>('button[aria-label="Próxima página"]')!.click();
    });
    expect(titles()).toEqual(['Zulu']);
    await act(async () => typeSong('agua'));
    await act(async () => {
      artistSearch.querySelector('button')!.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(titles()).toEqual(['Água']);
    expect(new URLSearchParams(window.location.search).get('q')).toBe('agua');
    expect(new URLSearchParams(window.location.search).get('artist')).toBe('Skank');
    expect(new URLSearchParams(window.location.search).get('page')).toBeNull();

    await act(async () => {
      typeSong('');
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(new URLSearchParams(window.location.search).get('q')).toBeNull();
    expect(new URLSearchParams(window.location.search).get('artist')).toBe('Skank');
    expect(titles()).toEqual(['Água', 'Lua', 'Mar', 'Sol', 'Vento', 'X']);

    const brandLink = container.querySelector<HTMLAnchorElement>('a[aria-label="PeekMosaic, início"]')!;
    expect(container.querySelector('.host-site-header audio')).toBeNull();
    expect(brandLink.querySelector('picture:not([hidden]) img')?.getAttribute('src')).toBe('/logos/peek-olhos-light.svg');
    await act(async () => {
      brandLink.click();
    });
    expect(window.location.href).toBe(new URL('/', window.location.origin).href);
    expect(container.querySelector<HTMLInputElement>('#global-addon-search')?.value).toBe('');
    expect(titles()).not.toContain('Zulu');
  });

  it('opens the favorite version from search and returns focus to the original catalogue row', async () => {
    const primaryUrl = 'https://fixtures.test/chart/principal/content.txt';
    const favoriteUrl = 'https://fixtures.test/chart/acoustic/content.txt';
    const row: search.SearchResultRow = {
      key: 'track', id: 'track', name: 'Faixa', type: 'chart', url: primaryUrl,
      sourceAddonId: 'catalogue', sourceAddonName: 'Catálogo', sourceManifestUrl: viewerUrl, description: '',
      displayFields: [{ id: 'versions', label: 'Versões', value: '2' }],
    };
    vi.spyOn(favorites, 'listFavorites').mockResolvedValue([{ url: favoriteUrl, title: 'Faixa', createdAt: 1 }]);
    vi.spyOn(search, 'searchPage').mockResolvedValue({
      page: 1, collection: { results: [row], errors: [], providerCount: 1, pagination: {} },
    });
    vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL) => {
      if (String(url) === search.contentJsonUrlFromContentUrl(primaryUrl)) {
        return Response.json({ contentVersions: [{ url: favoriteUrl }] });
      }
      return new Response(null, { status: 404 });
    }));
    window.history.replaceState(null, '', '/?q=Faixa#/');
    await act(async () => root.render(<NuqsAdapter><App /></NuqsAdapter>));
    const link = container.querySelector<HTMLAnchorElement>('.host-catalog-song')!;
    await act(async () => {
      link.click();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    await vi.waitFor(() => expect(window.location.hash).toBe(`#${resultRoute(favoriteUrl)}`));
    expect(window.location.search).toBe('?q=Faixa');
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(window.location.hash).toBe('#/');
    expect(document.activeElement?.getAttribute('data-result-index')).toBe('0');
  });

  it('lists saved charts on a dedicated page and opens them with a link back to favorites', async () => {
    const fixtures = createFixtures([]);
    const cover = 'https://fixtures.test/cover.jpg';
    const portrait = 'https://fixtures.test/portrait.jpg';
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === viewerUrl) return Response.json(fixtures.viewer);
      if (String(input) === search.contentJsonUrlFromContentUrl(chartUrl)) return Response.json({
        source: { imageUrl: cover }, musicalWork: { artistImage: portrait },
        playableVersion: { label: 'Original' }, contentVersions: [{ label: 'Ao vivo', current: true }],
      });
      return new Response('', { status: 404 });
    }));
    vi.spyOn(favorites, 'listFavorites').mockResolvedValue([
      { url: chartUrl, title: 'Cinco Minutos — Artista', createdAt: 2 },
      { url: chartUrl.replace('static-and-rain', 'older'), title: 'Outra Música — Outro Artista', createdAt: 1 },
    ]);
    window.localStorage.setItem(INSTALLATIONS_STORAGE_KEY, JSON.stringify({
      manifestUrls: [viewerUrl],
      acceptedContractFingerprints: { [viewerUrl]: getInteractionContractFingerprint(fixtures.viewer.contract) },
    }));
    const importAddonModule = async (url: string) => {
      const entrypoint = new URL(url);
      entrypoint.searchParams.delete('__host_load');
      entrypoint.hash = '';
      return fixtures.modules.get(entrypoint.href)!;
    };
    window.history.replaceState(null, '', '/?q=cinco#/favorites');
    await act(async () => { root.render(<NuqsAdapter><App importAddonModule={importAddonModule} /></NuqsAdapter>); });

    const listing = container.querySelector('main section[aria-labelledby="favorites-heading"]')!;
    expect(listing.querySelector('h1')?.textContent).toBe('Favoritas');
    expect(container.querySelector('[aria-label="Catálogo e resultados"]')).toBeNull();
    const content = (selector: string) => [...listing.querySelectorAll(selector)].map((element) => element.textContent);
    await vi.waitFor(() => expect(content('li:first-child dd')).toEqual(['Ao vivo', 'Bb (+1)', '21 px']));
    const artwork = listing.querySelector('li:first-child img')!;
    expect(artwork.getAttribute('src')).toBe(cover);
    await act(async () => artwork.dispatchEvent(new Event('error')));
    expect(listing.querySelector('li:first-child img')?.getAttribute('src')).toBe(portrait);
    expect(content('li .host-catalog-song')).toEqual(['Cinco Minutos', 'Outra Música']);
    expect(content('li .host-search-artist-filter')).toEqual(['Artista da cifra', 'Outro Artista']);
    expect(content('li:last-child .host-favorite-reading')).toEqual([]);
    const chart = listing.querySelector('a')!;
    expect(chart.textContent).toBe('Cinco Minutos');
    await act(async () => { chart.click(); await new Promise((resolve) => setTimeout(resolve, 20)); });

    const back = container.querySelector<HTMLAnchorElement>('a.host-article-back')!;
    expect(back.getAttribute('href')).toBe('#/favorites');
    await act(async () => { back.click(); await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(container.querySelector('#favorites-heading')).not.toBeNull();
    expect(window.location.search).toBe('?q=cinco');

    const artist = container.querySelector<HTMLButtonElement>('button[aria-label="Ver músicas de Artista da cifra"]')!;
    await act(async () => { artist.click(); });
    await vi.waitFor(() => {
      expect(new URLSearchParams(window.location.search).get('artist')).toBe('Artista da cifra');
      expect(window.location.hash).toBe('#/');
    });
    const params = new URLSearchParams(window.location.search);
    expect(params.get('q')).toBeNull();
  });

  it.each([
    ['editor saved before its providers', [editorUrl, viewerUrl, storageUrl], false],
    ['providers saved before the editor', [viewerUrl, storageUrl, editorUrl], true],
  ])('restores the chart and its mode after reload when %s', async (_description, manifestUrls, startsEditing) => {
    const setupOrder: string[] = [];
    const fixtures = createFixtures(setupOrder);
    const manifestFetches = new Map<string, number>();
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const addonManifest = fixtures.manifests.get(url);
      if (!addonManifest) return new Response(null, { status: 404 });

      const count = (manifestFetches.get(url) ?? 0) + 1;
      manifestFetches.set(url, count);
      // During the second pass, keep the renderer in flight while the host tries
      // to reactivate its consumers. This makes the original race deterministic.
      if (url === viewerUrl && count === 2) await new Promise((resolve) => setTimeout(resolve, 20));
      return new Response(JSON.stringify(addonManifest), { status: 200 });
    }));

    window.localStorage.setItem(INSTALLATIONS_STORAGE_KEY, JSON.stringify({
      manifestUrls,
      disabledManifestUrls: [],
      acceptedContractFingerprints: Object.fromEntries([...fixtures.manifests].map(([url, addonManifest]) => [
        url,
        getInteractionContractFingerprint(addonManifest.contract),
      ])),
      searchLimits: {},
      searchLanguages: {},
    }));
    window.history.replaceState(null, '', `/?q=rain${startsEditing ? '&edit=1' : ''}#${resultRoute(chartUrl)}`);
    const importAddonModule = async (url: string): Promise<AddonModule> => {
      const httpUrl = new URL(url);
      httpUrl.searchParams.delete('__host_load');
      httpUrl.hash = '';
      const addonModule = fixtures.modules.get(httpUrl.href);
      if (!addonModule) throw new Error(`No fixture module for ${url}`);
      return addonModule;
    };

    await act(async () => {
      root.render(
        <NuqsAdapter>
          <App importAddonModule={importAddonModule} />
        </NuqsAdapter>,
      );
    });

    await waitForArticle(container);
    expect(container.querySelector('.host-article-page')?.getAttribute('aria-busy')).toBe('false');
    const editButton = container.querySelector<HTMLButtonElement>('.host-article-edit-button')!;
    expect(editButton.textContent).toBe(startsEditing ? '← Back to reading' : 'Edit');
    expect(container.querySelector(startsEditing ? '.host-article-card textarea' : '.host-article-card pre')?.textContent).toBe('Am F C G');

    await act(async () => { editButton.click(); });
    await vi.waitFor(() => {
      const params = new URLSearchParams(window.location.search);
      expect(params.get('edit')).toBe(startsEditing ? null : '1');
      expect(params.get('q')).toBe('rain');
      expect(window.location.hash).toBe(`#${resultRoute(chartUrl)}`);
    });
    expect(container.querySelector(startsEditing ? '.host-article-card pre' : '.host-article-card textarea')?.textContent).toBe('Am F C G');
    expect(setupOrder.slice(-2)).toEqual(['viewer', 'editor']);
    expect([...manifestFetches]).toEqual(expect.arrayContaining([
      [editorUrl, 2],
      [viewerUrl, 2],
      [storageUrl, 1],
    ]));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);

    if (startsEditing) {
      await act(async () => {
        window.history.replaceState(null, '', '/?q=rain#/');
        window.dispatchEvent(new PopStateEvent('popstate'));
      });
      expect(container.querySelector('.host-article-page')).toBeNull();

      await act(async () => {
        window.history.replaceState(null, '', `/?q=rain&edit=1#${resultRoute(chartUrl)}`);
        window.dispatchEvent(new PopStateEvent('popstate'));
      });
      await waitForArticle(container);
      expect(container.querySelector('.host-article-card textarea')?.textContent).toBe('Am F C G');
      expect(new URLSearchParams(window.location.search).get('edit')).toBe('1');
    }
  });
});
