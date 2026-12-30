import { markChange, watchStorageChanges } from './backup-changes';
import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { getInteractionContractFingerprint, validateManifest } from '@addons-poc/protocol';
import type { AddonInstance, AddonManifest, AddonModule, AddonStateStore } from '@addons-poc/protocol';
import { parseAsArrayOf, parseAsInteger, parseAsNumberLiteral, parseAsString, parseAsStringLiteral, useQueryStates } from 'nuqs';
import { createResourceFetch } from './runtime/resource-client';
import { retainInstalledAddons } from './offline';
import { ServiceRegistry } from './runtime/registry';
import { orderAddonKeysByDependencies } from './runtime/dependency-graph';
import { ConsoleLogger } from './runtime/logger';
import { FetchAddonLoader } from './runtime/loader';
import { Header } from './components/Header';
import { AddonManager } from './components/AddonManager';
import { BrandAudioSettings } from './components/BrandAudioSettings';
import { RepertorioSettings } from './components/RepertorioSettings';
import { MeetingInvite, useMeetingInvite } from './components/MeetingInvite';
import { InvalidTokenError, lastRankingLink, RANKING_KEY, completeLyricsRecovery, fetchFeaturedMeeting,
  fetchFullRanking, integrationOptions, readRepertorioOrigin, reopenLyricsRecovery, reserveLyricsRecovery,
  type FeaturedMeeting } from './repertorio-integration';
import { readBrandAudio, saveBrandAudio, type BrandAudioConfig } from './brand-audio';
import { AddonDetailPanel } from './components/AddonDetailPanel';
import { MeetingRankingPage } from './components/MeetingRankingPage';
import { findMeetingChart } from './meeting-chart';
import { collectReservedMeetingLyrics } from './meeting-lyrics';
import { CHART_DRAFTS_SERVICE, preferredChartVersion, type ChartDraftLookup } from './preferred-chart-version';
import { SearchResultPage } from './components/SearchResultPage';
import { CONTENT_VIEW_SERVICE, type ContentViewProvider } from './content-view';
import { CONTENT_EDITOR_SERVICE, type ContentEditorProvider } from './content-editor';
import { SearchResultsTable } from './components/SearchResultsTable';
import { KeyboardShortcuts } from './components/KeyboardShortcuts';
import { catalogueAlbumOptions, filterCatalogueAlbum } from './catalogue-albums';
import { catalogueCategories, catalogueCategory, categoryKey } from './catalogue-categories';
import { FavoritesPage } from './components/FavoritesPage';
import { FAVORITE_CHARTS_SERVICE, listFavoriteChartUrls } from './favorites-store';
import { ArtistRecommendations } from './components/ArtistRecommendations';
import { ARTIST_RECOMMENDATIONS_SERVICE, artistRankings, type ArtistRanking, type ArtistRecommendationsProvider } from './artist-recommendations';
import { browsePage, clampSearchLimit, createFetchSearchClient, hasNextSearchPage, SEARCH_ORDER_SERVICE, searchPage } from './search';
import type { SearchCollection, SearchLanguages, SearchLimitValue, SearchOrderProvider, SearchPageState, SearchPagination, SearchProviderError, SearchResultRow } from './search';
import { catalogueResultRoute, catalogueResultUrl, href, isFavoriteResultRoute, isPreferredResultRoute, isResultRoute, manifestUrlFromRoute, navigate, ROUTES, addonRoute, resultRoute, resultUrlFromRoute, useRoute } from './router';
import { INSTALLATIONS_STORAGE_KEY, resetFactoryStorage } from './factory-reset';
import { headersToObject, logBrowserHttpExchange } from './http-observability';
import { isNewerAddonVersion, peekMosaicManifestUrl } from './local-manifest-suggestions';
import type { LocalManifestSuggestion } from './local-manifest-suggestions';

const SEARCH_STATE_KEY = 'host:search:results:v1';
const SEARCH_PAGE_SIZE_STORAGE_KEY = 'addons:state:host:search-page-size:v1';
const SEARCH_PAGE_SIZES = [6, 12, 18, 24, 30, 60, 120] as const;
const DEFAULT_SEARCH_PAGE_SIZE = 12;
const SEARCH_URL_PARAMS = {
  q: parseAsString.withDefault(''),
  artist: parseAsString.withDefault(''),
  album: parseAsString.withDefault(''),
  categories: parseAsArrayOf(parseAsString).withDefault([]),
  ranking: parseAsStringLiteral(artistRankings),
  meetingArtists: parseAsStringLiteral(['1'] as const),
  page: parseAsInteger.withDefault(1),
  size: parseAsNumberLiteral(SEARCH_PAGE_SIZES),
  edit: parseAsStringLiteral(['1'] as const),
};

function readSearchPageSize() {
  try {
    const stored = window.localStorage.getItem(SEARCH_PAGE_SIZE_STORAGE_KEY);
    return SEARCH_PAGE_SIZES.find((size) => String(size) === stored) ?? DEFAULT_SEARCH_PAGE_SIZE;
  } catch {
    return DEFAULT_SEARCH_PAGE_SIZE;
  }
}

function normalizeSearchText(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function matchesArtist(result: SearchResultRow, artist: string): boolean {
  const artistField = result.displayFields?.find((field) => field.id === 'artist');
  return Boolean(artistField && normalizeSearchText(artistField.value) === normalizeSearchText(artist));
}

interface PersistedInstallations {
  manifestUrls: string[];
  disabledManifestUrls: string[];
  acceptedContractFingerprints: Record<string, string>;
  searchLimits: Record<string, SearchLimitValue>;
  searchLanguages: SearchLanguages;
}

interface PersistedSearchState {
  query: string;
  results: SearchResultRow[];
  pagination?: SearchPagination;
  page?: number;
}

function readPersistedInstallations(): PersistedInstallations {
  if (typeof window === 'undefined') return { manifestUrls: [], disabledManifestUrls: [], acceptedContractFingerprints: {}, searchLimits: {}, searchLanguages: {} };
  try {
    const saved = JSON.parse(window.localStorage.getItem(INSTALLATIONS_STORAGE_KEY) ?? '{}') as Partial<PersistedInstallations>;
    const manifestUrls = Array.isArray(saved.manifestUrls) ? saved.manifestUrls.filter((url): url is string => typeof url === 'string') : [];
    const disabledManifestUrls = Array.isArray(saved.disabledManifestUrls)
      ? saved.disabledManifestUrls.filter((url): url is string => typeof url === 'string' && manifestUrls.includes(url))
      : [];
    const acceptedContractFingerprints = saved.acceptedContractFingerprints && typeof saved.acceptedContractFingerprints === 'object'
      ? Object.fromEntries(Object.entries(saved.acceptedContractFingerprints).filter(([url, fingerprint]) => manifestUrls.includes(url) && typeof fingerprint === 'string'))
      : {};
    const searchLimits: Record<string, SearchLimitValue> = saved.searchLimits && typeof saved.searchLimits === 'object'
      ? Object.fromEntries(Object.entries(saved.searchLimits)
        .filter(([url, value]) => manifestUrls.includes(url) && (value === '' || (typeof value === 'number' && Number.isFinite(value))))
        .map(([url, value]) => [url, value === '' ? '' : clampSearchLimit(value)])) as Record<string, SearchLimitValue>
      : {};
    const searchLanguages: SearchLanguages = saved.searchLanguages && typeof saved.searchLanguages === 'object'
      ? Object.fromEntries(Object.entries(saved.searchLanguages)
        .filter(([url, value]) => manifestUrls.includes(url) && typeof value === 'string' && value.trim()))
      : {};
    return { manifestUrls: [...new Set(manifestUrls)], disabledManifestUrls: [...new Set(disabledManifestUrls)], acceptedContractFingerprints, searchLimits, searchLanguages };
  } catch {
    return { manifestUrls: [], disabledManifestUrls: [], acceptedContractFingerprints: {}, searchLimits: {}, searchLanguages: {} };
  }
}

function normalizeManifestUrl(value: string): string {
  const url = new URL(value);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('The URL must use http or https');
  return url.href;
}

function persistInstallations(installations: PersistedInstallations): void {
  if (typeof window === 'undefined') return;
  try {
    if (installations.manifestUrls.length === 0) {
      window.localStorage.removeItem(INSTALLATIONS_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(INSTALLATIONS_STORAGE_KEY, JSON.stringify(installations));
  } catch {
    // If the browser blocks localStorage, the installation remains valid until this tab reloads.
  }
}

function parsePersistedSearchState(value: unknown): PersistedSearchState | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const candidate = value as Partial<PersistedSearchState>;
  if (typeof candidate.query !== 'string' || !Array.isArray(candidate.results)) return undefined;
  const results = candidate.results.filter((result): result is SearchResultRow => {
    if (!result || typeof result !== 'object') return false;
    const row = result as Partial<SearchResultRow>;
    return [row.key, row.sourceAddonId, row.sourceAddonName, row.sourceManifestUrl, row.type, row.id, row.url, row.name, row.description]
      .every((field) => typeof field === 'string');
  });
  const pagination = candidate.pagination && typeof candidate.pagination === 'object'
    ? Object.fromEntries(Object.entries(candidate.pagination).flatMap(([key, value]) => {
      if (!value || typeof value !== 'object') return [];
      const page = value as Partial<SearchPageState>;
      if (typeof page.loaded !== 'number' || !Number.isSafeInteger(page.loaded) || page.loaded < 0) return [];
      if (page.total !== undefined && (typeof page.total !== 'number' || !Number.isSafeInteger(page.total) || page.total < 0)) return [];
      if (page.next !== undefined && typeof page.next !== 'string') return [];
      return [[key, {
        loaded: page.loaded,
        ...(page.total === undefined ? {} : { total: page.total }),
        ...(page.next === undefined ? {} : { next: page.next }),
      } satisfies SearchPageState]];
    })) as SearchPagination
    : {};
  const page = typeof candidate.page === 'number' && Number.isSafeInteger(candidate.page) && candidate.page > 0
    ? candidate.page
    : 1;
  return { query: candidate.query, results, pagination, page };
}

interface AppProps {
  /** Injectable at the ESM boundary so bootstrap behavior can be exercised without a network server. */
  importAddonModule?: (url: string) => Promise<AddonModule>;
}

export function App({ importAddonModule }: AppProps = {}) {
  const [brandAudio, setBrandAudio] = useState<BrandAudioConfig | null | false>();
  const [resetting, setResetting] = useState(false);
  const route = useRoute();
  const [invite, clearInvite] = useMeetingInvite(route);
  const inviteUrl = invite?.url;
  const [backupStatus, setBackupStatus] = useState('');
  const [repertorioOrigin, setRepertorioOrigin] = useState('');
  const [repertorioRefreshKey, setRepertorioRefreshKey] = useState(0);
  const connectedOrigin = Boolean(repertorioOrigin && new Headers(integrationOptions(repertorioOrigin).headers).has('Authorization'));
  const [showMeetingQr, setShowMeetingQr] = useState(() => {
    try { return localStorage.getItem('peekmosaic:meeting-qr') !== 'off'; } catch { return true; }
  });
  const updateMeetingQr = (enabled: boolean) => {
    setShowMeetingQr(enabled);
    try { localStorage.setItem('peekmosaic:meeting-qr', enabled ? 'on' : 'off'); markChange('peekmosaic:meeting-qr'); } catch { /* Apply for this session. */ }
  };
  const [featuredMeeting, setFeaturedMeeting] = useState<FeaturedMeeting | null>(null);
  const [liveConnected, setLiveConnected] = useState<boolean>();
  const [repertorioStatus, setRepertorioStatus] = useState<'idle' | 'connected' | 'unavailable' | 'invalid'>('idle');
  const meetingEnded = useCallback(() => {
    setFeaturedMeeting(null);
    setLiveConnected(undefined);
    clearInvite();
    try { localStorage.removeItem(RANKING_KEY); } catch { /* Session only. */ }
    setRepertorioRefreshKey(key => key + 1);
  }, [clearInvite]);
  const brandAudioWriteRef = useRef<Promise<void> | null>(null);
  useEffect(() => {
    let active = true;
    void readBrandAudio().then(
      (config) => { if (active) setBrandAudio(config); },
      () => { if (active) setBrandAudio(false); },
    );
    return () => { active = false; };
  }, []);

  useEffect(watchStorageChanges, []);
  useEffect(() => setRepertorioOrigin(readRepertorioOrigin()), []);

  useEffect(() => {
    setFeaturedMeeting(null);
    if (!connectedOrigin) {
      setRepertorioStatus('idle');
      return;
    }
    setRepertorioStatus('idle');
    let stopped = false;
    let currentRequest: AbortController | undefined;
    const refresh = async () => {
      if (document.visibilityState === 'hidden' || currentRequest) return;
      const controller = new AbortController();
      currentRequest = controller;
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
        const meeting = await fetchFeaturedMeeting(repertorioOrigin, signal);
        if (!stopped) {
          try {
            if (meeting) localStorage.setItem(RANKING_KEY, meeting.rankingUrl);
            else localStorage.removeItem(RANKING_KEY);
          } catch { /* Keep the connection usable without a cached link. */ }
          setFeaturedMeeting(meeting);
          setRepertorioStatus('connected');
        }
      } catch (cause) {
        if (!stopped && !controller.signal.aborted) {
          setFeaturedMeeting(null);
          setRepertorioStatus(cause instanceof InvalidTokenError ? 'invalid' : 'unavailable');
        }
      } finally {
        if (currentRequest === controller) currentRequest = undefined;
      }
    };
    void refresh();
    const interval = window.setInterval(() => void refresh(), 30_000);
    const onVisibility = () => { if (document.visibilityState === 'visible') void refresh(); };
    const disconnected = () => {
      currentRequest?.abort();
      currentRequest = undefined;
      setRepertorioStatus('unavailable');
    };
    window.addEventListener('offline', disconnected);
    window.addEventListener('online', onVisibility);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('offline', disconnected);
      window.removeEventListener('online', onVisibility);
      stopped = true;
      currentRequest?.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [repertorioOrigin, repertorioRefreshKey, connectedOrigin]);

  useEffect(() => {
    setBackupStatus('');
    if (!repertorioOrigin || resetting || !new Headers(integrationOptions(repertorioOrigin).headers).has('Authorization')) return;
    const controller = new AbortController();
    let busy = false;
    let queued = false;
    let restored = false;
    async function refreshBackup() {
      if (document.visibilityState === 'hidden' || controller.signal.aborted) return;
      if (busy) {
        queued = true;
        return;
      }
      busy = true;
      try {
        const { syncBackup } = await import('./repertorio-backup');
        const count = await syncBackup(repertorioOrigin, controller.signal);
        if (count === undefined || controller.signal.aborted) return;
        restored ||= count > 0;
        setBackupStatus(restored ? 'Backup sincronizado. Reabra a página para atualizar as preferências em uso.'
          : 'Backup sincronizado às ' + new Date().toLocaleTimeString('pt-BR'));
      } catch {
        if (!controller.signal.aborted) setBackupStatus('Backup pendente. Confira o token, a conexão e o espaço local.');
      } finally {
        busy = false;
        if (queued) {
          queued = false;
          void refreshBackup();
        }
      }
    }
    void refreshBackup();
    let debounce: number;
    const changed = () => {
      window.clearTimeout(debounce);
      debounce = window.setTimeout(refreshBackup, 800);
    };
    window.addEventListener('peekmosaic:backup-change', changed);
    const timer = window.setInterval(refreshBackup, 30_000);
    document.addEventListener('visibilitychange', refreshBackup);
    window.addEventListener('online', refreshBackup);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.clearTimeout(debounce);
      window.removeEventListener('peekmosaic:backup-change', changed);
      document.removeEventListener('visibilitychange', refreshBackup);
      window.removeEventListener('online', refreshBackup);
    };
  }, [repertorioOrigin, repertorioRefreshKey, resetting]);

  const updateBrandAudio = async (config: BrandAudioConfig | null) => {
    const write = saveBrandAudio(config);
    brandAudioWriteRef.current = write;
    try {
      await write;
      setBrandAudio(config);
      markChange('peekmosaic:logo-audio');
    } finally {
      if (brandAudioWriteRef.current === write) brandAudioWriteRef.current = null;
    }
  };

  const [registry] = useState(() => {
    const registry = new ServiceRegistry();
    registry.register(FAVORITE_CHARTS_SERVICE, { listUrls: listFavoriteChartUrls }, 'host', undefined, {
      id: FAVORITE_CHARTS_SERVICE, role: 'provides', version: '1.0.0',
      description: 'Reads local favorite chart URLs for a catalogue.',
      methods: [{ id: 'listUrls', description: 'Lists favorite URLs under the requested catalogue base.' }],
    });
    return registry;
  });
  const [logger] = useState(() => new ConsoleLogger());
  const [addons, setAddons] = useState<AddonInstance[]>([]);
  const addonsRef = useRef(addons);
  addonsRef.current = addons;
  const [disabledAddonUrls, setDisabledAddonUrls] = useState<string[]>([]);
  const disabledAddonUrlsRef = useRef(disabledAddonUrls);
  disabledAddonUrlsRef.current = disabledAddonUrls;
  const [acceptedContractFingerprints, setAcceptedContractFingerprints] = useState<Record<string, string>>({});
  const [pendingContractUrls, setPendingContractUrls] = useState<string[]>([]);
  const [searchLimits, setSearchLimits] = useState<Record<string, SearchLimitValue>>({});
  const [searchLanguages, setSearchLanguages] = useState<SearchLanguages>({});
  const [{ meetingArtists, q: searchUrlQuery, artist: searchUrlArtist, album: searchUrlAlbum, categories: selectedCategories, ranking: searchUrlRanking, page: searchUrlPage, size: searchUrlSize, edit }, setSearchUrl] =
    useQueryStates(SEARCH_URL_PARAMS, { history: 'push' });
  const [savedSearchPageSize, setSavedSearchPageSize] = useState(readSearchPageSize);
  const artistRanking = searchUrlArtist.trim() ? searchUrlRanking : null;
  const albumFilter = searchUrlArtist.trim() ? searchUrlAlbum : '';
  const currentSearchPage = Number.isSafeInteger(searchUrlPage) && searchUrlPage > 0 ? searchUrlPage : 1;
  const currentSearchPageSize = searchUrlSize ?? savedSearchPageSize;
  const [searchInput, setSearchInput] = useState(searchUrlQuery);
  const [artistSongInput, setArtistSongInput] = useState(searchUrlQuery);
  useEffect(() => setArtistSongInput(searchUrlQuery), [searchUrlArtist, searchUrlQuery]);
  const shortcutsDialogRef = useRef<HTMLDialogElement>(null);
  /**
   * The query the address bar carried when the page opened.
   *
   * It is read once, when the add-ons and the storage provider are ready: a ref
   * keeps a change of the address bar from running the hydration again, which
   * used to restore the previous term right after the person cleared the field.
   */
  const openingQueryRef = useRef(searchUrlQuery);
  openingQueryRef.current = searchUrlQuery;
  const openingArtistRef = useRef(searchUrlArtist);
  openingArtistRef.current = searchUrlArtist;
  const openingCategoriesRef = useRef(selectedCategories);
  openingCategoriesRef.current = selectedCategories;
  const skipSearchRestoreRef = useRef(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResultRow[]>([]);
  const [availableCategories, setAvailableCategories] = useState<string[]>([]);
  const [searchErrors, setSearchErrors] = useState<SearchProviderError[]>([]);
  const [searchProviderCount, setSearchProviderCount] = useState(0);
  const [searchPagination, setSearchPagination] = useState<SearchPagination>({});
  const [searching, setSearching] = useState(false);
  const [searchStateReady, setSearchStateReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [installationsReady, setInstallationsReady] = useState(false);
  const loadedRef = useRef(false);
  const factoryResetRef = useRef(false);
  const searchRequestRef = useRef(0);
  const pendingArticlePageRef = useRef<URL | null>(null);
  const loadedListKeyRef = useRef<string | null>(null);
  const [resultToFocus, setResultToFocus] = useState<string | null>(null);
  const [searchRefreshKey, setSearchRefreshKey] = useState(0);
  const [catalogRevision, setCatalogRevision] = useState(0);
  const searchPagesRef = useRef(new Map<string, Map<number, SearchCollection>>());
  /** Pages of the catalogue listing, used while the search field is empty. */
  const browsePagesRef = useRef(new Map<string, Map<number, SearchCollection>>());
  const [browsing, setBrowsing] = useState(false);
  const addonLifecycleRef = useRef(0);
  const resourceAddonsRef = useRef(addons);
  resourceAddonsRef.current = addons;
  const { fetchResource, fetchLocalResource } = useMemo(() => {
    const locations = () => resourceAddonsRef.current.flatMap((addon) =>
      addon.status === 'ready' && addon.manifest.entrypoint
        ? [{ manifestUrl: addon.manifestUrl, entrypoint: addon.manifest.entrypoint }]
        : []);
    return {
      fetchResource: createResourceFetch(registry, fetch, locations),
      fetchLocalResource: createResourceFetch(registry, async () => new Response(null, { status: 404 }), locations),
    };
  }, [registry]);
  const httpTextClient = useMemo(() => createFetchSearchClient(fetchResource), [fetchResource]);
  useEffect(() => {
    if (factoryResetRef.current && addons.length === 0) return;
    void retainInstalledAddons(addons.filter((addon) => addon.status === 'ready').map((addon) => addon.manifestUrl));
  }, [addons]);
  const isSearchResultRoute = isResultRoute(route);
  const showingFavorites = route === ROUTES.favorites;
  const showingMeeting = route === ROUTES.meeting || route.startsWith(`${ROUTES.meeting}/`);
  useEffect(() => {
    if (!inviteUrl || connectedOrigin || !showMeetingQr || new URL(inviteUrl).origin !== repertorioOrigin) return;
    const controller = new AbortController();
    const check = async () => {
      if (document.hidden) return;
      try {
        const url = new URL(inviteUrl);
        const response = await fetch(url.origin + '/api/v1/live/' + url.pathname.split('/')[2], {
          method: 'HEAD', credentials: 'omit', cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(4500)]),
        });
        if (response.status === 404 && !controller.signal.aborted) clearInvite();
      } catch { /* A temporary outage does not end a meeting. */ }
    };
    void check();
    const timer = window.setInterval(check, 5000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [inviteUrl, connectedOrigin, showMeetingQr, repertorioOrigin, clearInvite]);
  const qrInvite = connectedOrigin ? featuredMeeting?.inviteUrl : inviteUrl;
  const meetingQr = showMeetingQr
    ? qrInvite ? { url: qrInvite, label: 'QR Code do convite', expandable: true }
      : featuredMeeting && showingMeeting ? { url: featuredMeeting.rankingUrl, label: 'QR Code do ranking' }
        : undefined
    : undefined;
  const findRankedChart = useCallback(async (song: Parameters<typeof findMeetingChart>[0], signal: AbortSignal) => {
    if (!installationsReady) return null;
    const client = createFetchSearchClient((input, init) => fetchLocalResource(input, { ...init, signal }));
    return findMeetingChart(song, addons, disabledAddonUrls, client, searchLanguages, signal);
  }, [addons, disabledAddonUrls, fetchLocalResource, installationsReady, searchLanguages]);
  const fromFavorites = isFavoriteResultRoute(route);

  useEffect(() => {
    if (!isSearchResultRoute && (!showingMeeting || route === ROUTES.meeting) && edit) void setSearchUrl({ edit: null }, { history: 'replace' });
  }, [edit, isSearchResultRoute, route, setSearchUrl, showingMeeting]);

  const returnToResults = useCallback(() => {
    if (fromFavorites) {
      navigate(ROUTES.favorites);
      return;
    }
    setResultToFocus(window.history.state?.catalogueResultUrl ?? resultUrlFromRoute(route));
    navigate(ROUTES.home);
  }, [fromFavorites, route]);

  const clearResultToFocus = useCallback(() => setResultToFocus(null), []);

  const createLoader = useCallback(
    () => new FetchAddonLoader(registry, logger, importAddonModule),
    [importAddonModule, logger, registry],
  );

  const scrollToSettings = useCallback(() => {
    const target = document.getElementById('host-settings-title');
    if (!target) return;
    const headerHeight = document.querySelector('.host-site-header')?.getBoundingClientRect().height ?? 0;
    target.style.scrollMarginTop = `${Math.ceil(headerHeight + 16)}px`;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const behavior = reduceMotion ? 'auto' : 'smooth';
    target.scrollIntoView({ behavior, block: 'start' });
  }, []);

  useEffect(() => {
    if (route !== ROUTES.settings) return;
    const frame = window.requestAnimationFrame(scrollToSettings);
    return () => window.cancelAnimationFrame(frame);
  }, [route, scrollToSettings]);

  const handleSettingsNavigate = useCallback(() => {
    if (route === ROUTES.settings) window.requestAnimationFrame(scrollToSettings);
  }, [route, scrollToSettings]);

  const loadRemoteAddon = useCallback(async (manifestUrl: string): Promise<AddonInstance> => {
    return createLoader().load(manifestUrl);
  }, [createLoader]);

  const recheckDependencies = useCallback(async (manifestUrls: string[]) => {
    const urls = [...new Set(manifestUrls)];
    if (urls.length === 0) return;
    const lifecycle = addonLifecycleRef.current;
    const dependencyInputs = addonsRef.current
      .filter((addon) => addon.status !== 'error')
      .map((addon) => ({ key: addon.manifestUrl, manifest: addon.manifest }));
    const orderedUrls = orderAddonKeysByDependencies(urls, dependencyInputs);
    for (const manifestUrl of urls) registry.clearAddon(manifestUrl);
    const refreshed: AddonInstance[] = [];
    for (const manifestUrl of orderedUrls) refreshed.push(await createLoader().load(manifestUrl));
    if (lifecycle !== addonLifecycleRef.current) {
      for (const instance of refreshed) registry.clearAddon(instance.manifestUrl);
      return;
    }
    setAddons((current) => current.map((addon) => refreshed.find((item) => item.manifestUrl === addon.manifestUrl) ?? addon));
  }, [createLoader, registry]);

  const inspectManifest = useCallback(async (value: string): Promise<AddonManifest> => {
    const manifestUrl = normalizeManifestUrl(value);
    const startedAt = Date.now();
    const request = { method: 'GET', url: manifestUrl, headers: { Accept: 'application/json' }, body: null };
    let response: Response | undefined;
    let logged = false;
    try {
      response = await fetch(manifestUrl, { headers: { Accept: 'application/json' } });
      const body = await response.json();
      logBrowserHttpExchange({
        source: 'host-manifest-inspection',
        method: 'GET',
        url: manifestUrl,
        request,
        response: { status: response.status, ok: response.ok, headers: headersToObject(response.headers), body },
        durationMs: Date.now() - startedAt,
      });
      logged = true;
      if (!response.ok) throw new Error(`HTTP ${response.status} while fetching the manifest`);
      const manifest = body as AddonManifest;
      const validation = validateManifest(manifest);
      if (!validation.valid) throw new Error(`Invalid manifest: ${validation.errors.join(', ')}`);
      return manifest;
    } catch (error) {
      if (!logged) {
        logBrowserHttpExchange({
          source: 'host-manifest-inspection',
          method: 'GET',
          url: manifestUrl,
          request,
          ...(response ? { response: { status: response.status, ok: response.ok, headers: headersToObject(response.headers) } } : {}),
          durationMs: Date.now() - startedAt,
          error: { name: error instanceof Error ? error.name : 'Error', message: error instanceof Error ? error.message : String(error) },
        });
      }
      throw error;
    }
  }, []);

  useEffect(() => {
    if (!loadedRef.current) {
      loadedRef.current = true;
      const loadInitialAddons = async () => {
        setLoading(true);
        const instances = new Map<string, AddonInstance>();
        const persisted = readPersistedInstallations();
        const initialUrls = persisted.manifestUrls;
        try {
          for (const instance of await createLoader().loadAll(initialUrls)) {
            if (instance.manifest) instances.set(instance.manifestUrl, instance);
          }
        } catch (error) {
          console.error('Could not restore installed add-ons', error);
        }
        let restored = [...instances.values()];
        const pending: string[] = [];
        for (const instance of restored) {
          if (instance.status !== 'ready') continue;
          const fingerprint = getInteractionContractFingerprint(instance.manifest.contract);
          if (persisted.acceptedContractFingerprints[instance.manifestUrl] !== fingerprint) {
            pending.push(instance.manifestUrl);
            registry.clearAddon(instance.manifestUrl);
          }
        }
        const disabled = new Set(persisted.disabledManifestUrls);
        for (const instance of restored) {
          if (disabled.has(instance.manifestUrl) || pending.includes(instance.manifestUrl)) {
            registry.clearAddon(instance.manifestUrl);
          }
        }
        const dependents = restored
          .filter((instance) => instance.status !== 'error' && !disabled.has(instance.manifestUrl) && !pending.includes(instance.manifestUrl))
          .filter((instance) => instance.manifest.contract.services.some((service) => service.role === 'consumes'))
          .map((instance) => instance.manifestUrl);
        if (dependents.length > 0) {
          const dependencyInputs = restored
            .filter((instance) => instance.status !== 'error' && !disabled.has(instance.manifestUrl) && !pending.includes(instance.manifestUrl))
            .map((instance) => ({ key: instance.manifestUrl, manifest: instance.manifest }));
          const orderedDependents = orderAddonKeysByDependencies(dependents, dependencyInputs);
          for (const manifestUrl of dependents) registry.clearAddon(manifestUrl);
          const refreshed: AddonInstance[] = [];
          for (const manifestUrl of orderedDependents) refreshed.push(await createLoader().load(manifestUrl));
          restored = restored.map((instance) => refreshed.find((item) => item.manifestUrl === instance.manifestUrl) ?? instance);
        }
        setAddons(restored);
        setAcceptedContractFingerprints(persisted.acceptedContractFingerprints);
        setSearchLimits(persisted.searchLimits);
        setSearchLanguages(persisted.searchLanguages);
        setPendingContractUrls(pending);
        setDisabledAddonUrls([...new Set([
          ...persisted.disabledManifestUrls.filter((url) => restored.some((addon) => addon.manifestUrl === url)),
          ...pending,
        ])]);
        setInstallationsReady(true);
        setLoading(false);
      };
      void loadInitialAddons();
    }
  }, [createLoader, loadRemoteAddon]);

  useEffect(() => {
    if (!installationsReady) return;
    if (factoryResetRef.current && addons.length === 0) return;
    factoryResetRef.current = false;
    persistInstallations({
      manifestUrls: addons.map((addon) => addon.manifestUrl),
      disabledManifestUrls: disabledAddonUrls.filter((url) => addons.some((addon) => addon.manifestUrl === url)),
      acceptedContractFingerprints: Object.fromEntries(addons.flatMap((addon) => {
        const fingerprint = acceptedContractFingerprints[addon.manifestUrl];
        return fingerprint ? [[addon.manifestUrl, fingerprint]] : [];
      })),
      searchLimits: Object.fromEntries(addons.flatMap((addon) => {
        const limit = searchLimits[addon.manifestUrl];
        return limit === undefined
          ? []
          : [[addon.manifestUrl, limit === '' ? '' : clampSearchLimit(limit)]];
      })),
      searchLanguages: Object.fromEntries(addons.flatMap((addon) => {
        const language = searchLanguages[addon.manifestUrl];
        return language?.trim() ? [[addon.manifestUrl, language]] : [];
      })),
    });
  }, [acceptedContractFingerprints, addons, disabledAddonUrls, installationsReady, searchLanguages, searchLimits]);

  const activeStateStoreAddon = useMemo(() => addons.find((addon) =>
    addon.status === 'ready'
    && !disabledAddonUrls.includes(addon.manifestUrl)
    && addon.services.includes('state-store'),
  ), [addons, disabledAddonUrls]);
  const activeStateStoreKey = activeStateStoreAddon?.manifestUrl ?? null;
  const hydratedStateStoreRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (!installationsReady) return;
    hydratedStateStoreRef.current = undefined;
    const store = activeStateStoreKey ? registry.get<AddonStateStore>('state-store') : undefined;
    if (!store) {
      hydratedStateStoreRef.current = null;
      setSearchStateReady(true);
      return;
    }
    if (skipSearchRestoreRef.current || openingQueryRef.current.trim() || openingArtistRef.current.trim() || openingCategoriesRef.current.length) {
      hydratedStateStoreRef.current = activeStateStoreKey;
      setSearchInput(openingQueryRef.current);
      setSearchStateReady(true);
      return;
    }
    setSearchStateReady(false);
    let active = true;
    void store.get<unknown>(SEARCH_STATE_KEY).then((saved) => {
      if (!active) return;
      const restored = parsePersistedSearchState(saved);
      if (restored && !skipSearchRestoreRef.current) {
        setSearchInput(restored.query);
        setSearchQuery(restored.query);
        setSearchResults(restored.results);
        setSearchErrors([]);
        setSearchPagination(restored.pagination ?? {});
        if (restored.query.trim()) void setSearchUrl({ q: restored.query.trim(), page: restored.page ?? 1 });
      }
      hydratedStateStoreRef.current = activeStateStoreKey;
      setSearchStateReady(true);
    }).catch(() => {
      if (!active) return;
      hydratedStateStoreRef.current = activeStateStoreKey;
      setSearchStateReady(true);
    });
    return () => {
      active = false;
    };
  }, [activeStateStoreKey, installationsReady, registry, setSearchUrl]);

  useEffect(() => {
    if (!installationsReady || !searchStateReady || !activeStateStoreKey || hydratedStateStoreRef.current !== activeStateStoreKey) return;
    const store = registry.get<AddonStateStore>('state-store');
    void store?.set(SEARCH_STATE_KEY, { query: searchQuery, results: searchResults, pagination: searchPagination, page: currentSearchPage });
  }, [activeStateStoreKey, currentSearchPage, installationsReady, registry, searchPagination, searchQuery, searchResults, searchStateReady]);

  const onSearchLimitChange = useCallback((manifestUrl: string, value: SearchLimitValue) => {
    setSearchLimits((current) => ({ ...current, [manifestUrl]: value === '' ? '' : clampSearchLimit(value) }));
  }, []);

  const onSearchLanguageChange = useCallback((manifestUrl: string, value: string) => {
    if (!value.trim()) return;
    setSearchLanguages((current) => ({ ...current, [manifestUrl]: value }));
  }, []);

  const clearSearchView = useCallback(() => {
    searchRequestRef.current += 1;
    setSearchInput('');
    setSearchQuery('');
    setSearchResults([]);
    setSearchErrors([]);
    setSearchProviderCount(0);
    setSearchPagination({});
    setSearching(false);
  }, []);

  const clearSearch = useCallback(() => {
    clearSearchView();
    void setSearchUrl({ q: null, artist: null, album: null, categories: null, ranking: null, page: null });
    setSearchRefreshKey((key) => key + 1);
  }, [clearSearchView, setSearchUrl]);

  const resetToHome = useCallback(() => {
    skipSearchRestoreRef.current = true;
    clearSearchView();
    if (window.location.pathname !== ROUTES.home || window.location.search || window.location.hash) {
      window.history.pushState(null, '', ROUTES.home);
      // The hash router and the search query adapter both subscribe to popstate.
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
    setSearchRefreshKey((key) => key + 1);
  }, [clearSearchView]);

  useEffect(() => {
    searchPagesRef.current.clear();
    browsePagesRef.current.clear();
  }, [addons, disabledAddonUrls, searchLanguages, searchLimits]);

  const refreshResources = useCallback((catalogChanged = false) => {
    searchPagesRef.current = new Map();
    browsePagesRef.current = new Map();
    setSearchRefreshKey((key) => key + 1);
    if (catalogChanged) setCatalogRevision((revision) => revision + 1);
  }, []);

  const [artistRoster, setArtistRoster] = useState<{ url: string; names: string; failed?: boolean }>();
  const rankingUrl = meetingArtists ? featuredMeeting?.rankingApiUrl : undefined;
  useEffect(() => {
    if (!rankingUrl) {
      setArtistRoster(undefined);
      return;
    }
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]);
    void fetchFullRanking(rankingUrl, signal).then(items => {
      const names = new Set(items.map(item => normalizeSearchText(item.artist?.name || item.artistName || '')).filter(Boolean));
      if (!controller.signal.aborted) setArtistRoster({ url: rankingUrl, names: JSON.stringify([...names].sort()) });
    }).catch(() => {
      if (!controller.signal.aborted) setArtistRoster({ url: rankingUrl, names: '[]', failed: true });
    });
    return () => controller.abort();
  }, [rankingUrl, featuredMeeting]);
  const rosterKey = meetingArtists ? (artistRoster?.url === rankingUrl ? artistRoster?.names : undefined) ?? '[]' : undefined;
  const roster = useMemo(() => rosterKey ? new Set<string>(JSON.parse(rosterKey)) : null, [rosterKey]);

  const searchOrderManifest = registry.providerOf(SEARCH_ORDER_SERVICE);
  const searchOrderProvider = registry.get<SearchOrderProvider>(SEARCH_ORDER_SERVICE);
  const searchOrder = searchOrderProvider?.get() ?? '';
  const orderedProvider = searchOrder ? searchOrderManifest : undefined;
  const changeSearchOrder = (order: string) => {
    const filterByMeeting = order === 'meetingArtists';
    if (!filterByMeeting) searchOrderProvider?.set(order);
    void setSearchUrl({ page: 1, meetingArtists: filterByMeeting ? '1' : null });
    refreshResources();
  };

  const loadSearchPage = useCallback((query: string, page: number) => {
    const key = JSON.stringify([query, selectedCategories]);
    let cachedPages = searchPagesRef.current.get(key);
    if (!cachedPages) {
      cachedPages = new Map<number, SearchCollection>();
      searchPagesRef.current.set(key, cachedPages);
    }
    return searchPage(addons, disabledAddonUrls, query, page, searchLimits, httpTextClient, cachedPages, searchLanguages, selectedCategories);
  }, [addons, disabledAddonUrls, httpTextClient, searchLanguages, searchLimits, selectedCategories]);

  const loadBrowsePage = useCallback((page: number) => {
    const key = JSON.stringify(selectedCategories);
    let cachedPages = browsePagesRef.current.get(key);
    if (!cachedPages) {
      cachedPages = new Map<number, SearchCollection>();
      browsePagesRef.current.set(key, cachedPages);
    }
    return browsePage(addons, disabledAddonUrls, page, searchLimits, httpTextClient, cachedPages, searchLanguages, selectedCategories);
  }, [addons, disabledAddonUrls, httpTextClient, searchLanguages, searchLimits, selectedCategories]);

  const collectDisplayPage = useCallback(async (query: string, displayPage: number, pageSize: number, artistFilter: string) => {
    const requiredCount = displayPage * pageSize;
    const sourceQuery = artistFilter || query;
    const songQuery = artistFilter && normalizeSearchText(query) !== normalizeSearchText(artistFilter)
      ? normalizeSearchText(query)
      : '';
    const results: SearchResultRow[] = [];
    const errors = new Map<string, SearchProviderError>();
    const available = new Set<string>();
    const categoryKeys = new Set(selectedCategories.map(categoryKey).filter(Boolean));
    let providerCount = 0;
    let pagination: SearchPagination = {};
    let sourcePage = 1;
    let stalled = false;
    const maxSourcePages = roster || artistFilter || categoryKeys.size ? Number.MAX_SAFE_INTEGER : requiredCount + 25;

    while (roster?.size !== 0 && sourcePage <= maxSourcePages) {
      const loaded = sourceQuery ? await loadSearchPage(sourceQuery, sourcePage) : await loadBrowsePage(sourcePage);
      if (loaded.page < sourcePage) break;
      for (const category of loaded.collection.categories ?? []) available.add(category);
      for (const result of loaded.collection.results) {
        if (artistFilter && !matchesArtist(result, artistFilter)) continue;
        if (roster) {
          const artist = result.displayFields?.find(field => field.id === 'artist')?.value;
          if (!artist || !roster.has(normalizeSearchText(artist))) continue;
        }
        const category = catalogueCategory(result);
        if (category) available.add(category);
        const title = result.displayFields?.find((field) => field.id === 'song')?.value ?? result.name;
        if (songQuery && !normalizeSearchText(title).includes(songQuery)) continue;
        if (!categoryKeys.size || categoryKeys.has(categoryKey(category))) results.push(result);
      }
      for (const error of loaded.collection.errors) errors.set(`${error.addonName}:${error.message}`, error);
      providerCount = loaded.collection.providerCount;
      const nextPagination = loaded.collection.pagination;
      stalled = loaded.collection.errors.length > 0 && JSON.stringify(nextPagination) === JSON.stringify(pagination);
      pagination = nextPagination;

      if (stalled || (!artistFilter && results.length >= requiredCount) || !hasNextSearchPage(pagination)) break;
      sourcePage = loaded.page + 1;
    }

    if ((stalled || sourcePage > maxSourcePages) && hasNextSearchPage(pagination)) {
      pagination = Object.fromEntries(Object.entries(pagination).map(([key, state]) => [key, {
        loaded: state.loaded,
        ...(state.total === undefined ? {} : { total: state.total }),
      }]));
    }

    if (artistFilter) results.sort((left, right) => {
      const leftOrdered = left.sourceManifestUrl === orderedProvider;
      const rightOrdered = right.sourceManifestUrl === orderedProvider;
      if (leftOrdered || rightOrdered) return Number(rightOrdered) - Number(leftOrdered);
      return left.name.localeCompare(right.name, 'pt-BR', { sensitivity: 'base', numeric: true }) || left.key.localeCompare(right.key);
    });

    return {
      page: Math.min(displayPage, Math.max(1, Math.ceil(results.length / pageSize))),
      collection: { results, errors: [...errors.values()], providerCount, pagination, categories: catalogueCategories(available) },
    };
  }, [loadBrowsePage, loadSearchPage, orderedProvider, selectedCategories, roster]);

  const loadDisplayPage = useMemo(() => {
    const pages = new Map<string, ReturnType<typeof collectDisplayPage>>();
    return (query: string, page: number, pageSize: number, artist: string) => {
      const key = JSON.stringify([query, page, pageSize, artist]);
      const cached = pages.get(key);
      if (cached) return cached;
      const pending = collectDisplayPage(query, page, pageSize, artist).catch((error) => {
        pages.delete(key);
        throw error;
      });
      if (pages.size >= 12) pages.delete(pages.keys().next().value!);
      pages.set(key, pending);
      return pending;
    };
  }, [collectDisplayPage, searchRefreshKey]);

  useEffect(() => {
    if (!installationsReady || !searchStateReady) return;
    setSearchInput(searchUrlQuery);
    if (artistRanking) {
      searchRequestRef.current += 1;
      setSearching(false);
      return;
    }
    const artistFilter = searchUrlArtist.trim();
    const query = searchUrlQuery.trim() || artistFilter;
    const listKey = JSON.stringify([query, artistFilter, selectedCategories, rosterKey]);
    const changedList = loadedListKeyRef.current !== listKey;
    loadedListKeyRef.current = listKey;
    setBrowsing(!query);
    setSearchQuery(query);
    if (changedList) {
      setSearchResults([]);
      setSearchErrors([]);
      setSearchProviderCount(0);
      setSearchPagination({});
    }
    setSearching(true);
    const requestId = ++searchRequestRef.current;
    void loadDisplayPage(query, currentSearchPage, currentSearchPageSize, artistFilter)
      .then(({ page, collection }) => {
        if (requestId !== searchRequestRef.current) return;
        setSearchResults(collection.results);
        setAvailableCategories(collection.categories ?? []);
        setSearchErrors(collection.errors);
        setSearchProviderCount(collection.providerCount);
        setSearchPagination(collection.pagination);
        const matchingPage = albumFilter
          ? Math.min(page, Math.max(1, Math.ceil(filterCatalogueAlbum(collection.results, albumFilter).length / currentSearchPageSize)))
          : page;
        if (roster?.size !== 0 && matchingPage !== currentSearchPage) void setSearchUrl({ page: matchingPage });
        if (artistFilter) return;
        // Keep cursor requests ordered and yield before preparing the next pages.
        window.setTimeout(() => {
          void (async () => {
            for (let ahead = 1; ahead <= 2; ahead += 1) {
              if (requestId !== searchRequestRef.current) return;
              const prefetched = await loadDisplayPage(query, page + ahead, currentSearchPageSize, artistFilter);
              if (prefetched.page < page + ahead || !hasNextSearchPage(prefetched.collection.pagination)) break;
            }
          })().catch(() => { /* Foreground navigation reports provider errors. */ });
        }, 100);
      })
      .catch((error) => {
        if (requestId !== searchRequestRef.current) return;
        setSearchResults([]);
        setAvailableCategories([]);
        setSearchErrors([{ addonName: 'Host', message: (error as Error).message || (query ? 'The search could not be completed.' : 'The listing could not be completed.') }]);
        setSearchProviderCount(0);
        setSearchPagination({});
      })
      .finally(() => {
        if (requestId === searchRequestRef.current) setSearching(false);
      });
  }, [albumFilter, artistRanking, roster, rosterKey, currentSearchPage, currentSearchPageSize, installationsReady, loadDisplayPage, searchRefreshKey, searchStateReady, searchUrlArtist, searchUrlQuery, selectedCategories, setSearchUrl]);

  const albums = useMemo(() => searchUrlArtist.trim() ? catalogueAlbumOptions(searchResults) : [], [searchResults, searchUrlArtist]);
  const matchingSearchResults = useMemo(() => filterCatalogueAlbum(searchResults, albumFilter), [searchResults, albumFilter]);
  const visibleSearchResults = matchingSearchResults.slice(
    (currentSearchPage - 1) * currentSearchPageSize,
    currentSearchPage * currentSearchPageSize,
  );
  const moreProviderPages = !albumFilter && hasNextSearchPage(searchPagination);
  const searchPageCount = Math.max(1, Math.ceil(matchingSearchResults.length / currentSearchPageSize));
  const hasMoreSearchResults = currentSearchPage < searchPageCount || moreProviderPages;

  const changeSearchPage = useCallback((page: number) => {
    if (searching || page < 1) return;
    const destination = moreProviderPages ? page : Math.min(page, searchPageCount);
    void setSearchUrl({ page: destination });
  }, [moreProviderPages, searchPageCount, searching, setSearchUrl]);

  const goToLastSearchPage = useCallback(async () => {
    if (searching) return;
    if (albumFilter) {
      await setSearchUrl({ page: searchPageCount });
      return;
    }
    const requestId = ++searchRequestRef.current;
    setSearching(true);
    try {
      const loaded = await loadDisplayPage(searchQuery, Number.MAX_SAFE_INTEGER, currentSearchPageSize, searchUrlArtist.trim());
      if (requestId === searchRequestRef.current) await setSearchUrl({ page: loaded.page });
    } catch (error) {
      if (requestId === searchRequestRef.current) setSearchErrors([{ addonName: 'Host', message: (error as Error).message }]);
    } finally {
      if (requestId === searchRequestRef.current) setSearching(false);
    }
  }, [albumFilter, searchPageCount, searching, loadDisplayPage, searchQuery, currentSearchPageSize, searchUrlArtist, setSearchUrl]);

  const changeSearchPageSize = useCallback((pageSize: number) => {
    const size = SEARCH_PAGE_SIZES.find((option) => option === pageSize);
    if (size === undefined) return;
    setSavedSearchPageSize(size);
    try {
      window.localStorage.setItem(SEARCH_PAGE_SIZE_STORAGE_KEY, String(size));
      markChange(SEARCH_PAGE_SIZE_STORAGE_KEY);
    } catch {
      // The selector still works for this visit when browser storage is blocked.
    }
    void setSearchUrl({ size, page: 1 });
  }, [setSearchUrl]);

  const runSearch = useCallback((value: string, artistFilter = '') => {
    const query = value.trim();
    setSearchInput(artistFilter ? '' : value);
    if (!query) {
      navigate(ROUTES.home);
      clearSearch();
      return;
    }
    searchPagesRef.current.delete(JSON.stringify([query, artistFilter ? [] : selectedCategories]));
    setSearchRefreshKey((key) => key + 1);
    setSearchResults([]);
    setSearchErrors([]);
    setSearchPagination({});
    // Changing the hash can reset the queued query update.
    void setSearchUrl({
      q: artistFilter ? null : query,
      artist: artistFilter || null,
      album: null,
      ...(artistFilter ? { categories: null } : {}),
      ranking: null,
      page: 1,
    })
      .then(() => navigate(ROUTES.home));
  }, [clearSearch, selectedCategories, setSearchUrl]);

  const showArtistRanking = (ranking: ArtistRanking | null) => {
    void setSearchUrl({ ranking, page: 1 });
  };

  const installFromUrl = useCallback(async (value: string, acceptedFingerprint: string): Promise<string | undefined> => {
    let manifestUrl: string;
    try {
      manifestUrl = normalizeManifestUrl(value);
    } catch (error) {
      return (error as Error).message || 'Enter a valid manifest URL';
    }

    if (addons.some((addon) => addon.manifestUrl === manifestUrl)) {
      return 'This add-on is already installed';
    }

    setLoading(true);
    try {
      const installed = await loadRemoteAddon(manifestUrl);

      if (installed.status === 'error') {
        return installed.error?.message ?? 'Could not install the add-on';
      }
      const currentFingerprint = getInteractionContractFingerprint(installed.manifest.contract);
      if (currentFingerprint !== acceptedFingerprint) {
        registry.clearAddon(manifestUrl);
        return 'The contract changed during installation. Review it again before accepting.';
      }

      setAddons((current) => [...current, installed]);
      setAcceptedContractFingerprints((current) => ({ ...current, [manifestUrl]: currentFingerprint }));
      void recheckDependencies(addons.filter((addon) => addon.status === 'blocked').map((addon) => addon.manifestUrl));
      return undefined;
    } catch (error) {
      return (error as Error).message || 'Could not install the add-on';
    } finally {
      setLoading(false);
    }
  }, [addons, loadRemoteAddon, recheckDependencies, registry]);

  const upgradeAddon = useCallback(async (oldUrl: string, target: LocalManifestSuggestion): Promise<string | undefined> => {
    const previous = addonsRef.current.find((addon) => addon.manifestUrl === oldUrl);
    const { manifestUrl, id, version, contractFingerprint } = target;
    if (!previous || id !== previous.manifest.id || !version || !contractFingerprint
      || !isNewerAddonVersion(version, previous.manifest.version)
      || addonsRef.current.some((addon) => peekMosaicManifestUrl(addon.manifestUrl) === manifestUrl)) {
      return 'A atualização não está mais disponível. Recarregue as configurações.';
    }

    const lifecycle = addonLifecycleRef.current;
    const wasDisabled = disabledAddonUrlsRef.current.includes(oldUrl);
    setLoading(true);
    try {
      const upgraded = await createLoader().load(manifestUrl, (manifest) => {
        if (manifest.id !== id || manifest.version !== version
          || getInteractionContractFingerprint(manifest.contract) !== contractFingerprint) {
          throw new Error('O manifesto mudou. Recarregue as configurações e confira a versão antes de atualizar.');
        }
      });
      if (upgraded.status !== 'ready' || lifecycle !== addonLifecycleRef.current) {
        registry.clearAddon(manifestUrl);
        return upgraded.error?.message ?? 'Não foi possível ativar a nova versão.';
      }

      if (wasDisabled) registry.clearAddon(manifestUrl);
      registry.clearAddon(oldUrl);
      // The next upgrade can start before React commits these state updates.
      addonsRef.current = addonsRef.current.map((addon) => addon.manifestUrl === oldUrl ? upgraded : addon);
      setAddons((current) => current.map((addon) => addon.manifestUrl === oldUrl ? upgraded : addon));
      disabledAddonUrlsRef.current = disabledAddonUrlsRef.current.map((url) => url === oldUrl ? manifestUrl : url);
      setDisabledAddonUrls((urls) => urls.map((url) => url === oldUrl ? manifestUrl : url));
      setPendingContractUrls((urls) => urls.filter((url) => url !== oldUrl));
      setAcceptedContractFingerprints(({ [oldUrl]: _previous, ...current }) => ({ ...current, [manifestUrl]: contractFingerprint }));
      setSearchLimits(({ [oldUrl]: limit, ...current }) => limit === undefined ? current : { ...current, [manifestUrl]: limit });
      setSearchLanguages(({ [oldUrl]: language, ...current }) => language === undefined ? current : { ...current, [manifestUrl]: language });
      refreshResources(true);

      if (!wasDisabled) {
        const changedServices = new Set([...previous.services, ...upgraded.services]);
        const dependents = addonsRef.current.filter((addon) => addon.manifestUrl !== manifestUrl
          && !disabledAddonUrlsRef.current.includes(addon.manifestUrl) && !pendingContractUrls.includes(addon.manifestUrl)
          && addon.manifest.contract.services.some((service) => service.role === 'consumes' && changedServices.has(service.id)));
        await recheckDependencies(dependents.map((addon) => addon.manifestUrl));
      }
      return undefined;
    } finally {
      setLoading(false);
    }
  }, [createLoader, pendingContractUrls, recheckDependencies, refreshResources, registry]);

  const toggleAddon = useCallback(async (manifestUrl: string) => {
    const addon = addons.find((current) => current.manifestUrl === manifestUrl);
    if (!addon) return;

    if (pendingContractUrls.includes(manifestUrl)) return;

    if (!disabledAddonUrls.includes(manifestUrl)) {
      const dependents = addons
        .filter((item) => item.manifestUrl !== manifestUrl && item.manifest.contract.services.some((service) => service.role === 'consumes'))
        .map((item) => item.manifestUrl);
      registry.clearAddon(manifestUrl);
      setDisabledAddonUrls((urls) => [...urls, manifestUrl]);
      void recheckDependencies(dependents);
      return;
    }

    setLoading(true);
    try {
      const reloaded = await loadRemoteAddon(manifestUrl);

      if (reloaded.status === 'ready') {
        setAddons((current) => current.map((item) => item.manifestUrl === manifestUrl ? reloaded : item));
        setDisabledAddonUrls((urls) => urls.filter((url) => url !== manifestUrl));
        void recheckDependencies(addons.filter((addon) => addon.status === 'blocked' && addon.manifestUrl !== manifestUrl).map((addon) => addon.manifestUrl));
      } else {
        console.error('Could not enable the add-on', reloaded.error);
      }
    } catch (error) {
      console.error('Could not enable the add-on', error);
    } finally {
      setLoading(false);
    }
  }, [addons, disabledAddonUrls, loadRemoteAddon, pendingContractUrls, recheckDependencies, registry]);

  const acceptContract = useCallback(async (manifestUrl: string) => {
    const addon = addons.find((current) => current.manifestUrl === manifestUrl);
    if (!addon) return;
    const reviewedFingerprint = getInteractionContractFingerprint(addon.manifest.contract);
    setLoading(true);
    try {
      const reloaded = await loadRemoteAddon(manifestUrl);
      if (reloaded.status !== 'ready') return;
      if (getInteractionContractFingerprint(reloaded.manifest.contract) !== reviewedFingerprint) {
        setAddons((current) => current.map((item) => item.manifestUrl === manifestUrl ? reloaded : item));
        return;
      }
      setAddons((current) => current.map((item) => item.manifestUrl === manifestUrl ? reloaded : item));
      setAcceptedContractFingerprints((current) => ({ ...current, [manifestUrl]: reviewedFingerprint }));
      setPendingContractUrls((urls) => urls.filter((url) => url !== manifestUrl));
      setDisabledAddonUrls((urls) => urls.filter((url) => url !== manifestUrl));
      void recheckDependencies(addons
        .filter((item) => item.manifestUrl !== manifestUrl && item.manifest.contract.services.some((service) => service.role === 'consumes'))
        .map((item) => item.manifestUrl));
    } finally {
      setLoading(false);
    }
  }, [addons, loadRemoteAddon]);

  const removeAddon = useCallback((manifestUrl: string) => {
    registry.clearAddon(manifestUrl);
    const dependents = addons
      .filter((addon) => addon.manifestUrl !== manifestUrl && addon.manifest.contract.services.some((service) => service.role === 'consumes'))
      .map((addon) => addon.manifestUrl);
    setAddons((current) => current.filter((addon) => addon.manifestUrl !== manifestUrl));
    setDisabledAddonUrls((urls) => urls.filter((url) => url !== manifestUrl));
    setPendingContractUrls((urls) => urls.filter((url) => url !== manifestUrl));
    setAcceptedContractFingerprints((current) => {
      const { [manifestUrl]: _removed, ...remaining } = current;
      return remaining;
    });
    void recheckDependencies(dependents);
  }, [addons, recheckDependencies, registry]);

  const resetFactory = useCallback(async () => {
    addonLifecycleRef.current += 1;
    factoryResetRef.current = true;
    setLoading(true);
    setRepertorioOrigin('');
    setResetting(true);
    try {
      const stateStores = registry.getAll<AddonStateStore>('state-store');
      await Promise.allSettled(stateStores.map((store) => store.clear()));
      for (const addon of addons) registry.clearAddon(addon.manifestUrl);
      let resetError: unknown;
      try {
        await brandAudioWriteRef.current?.catch(() => {});
        await resetFactoryStorage();
      } catch (error) {
        resetError = error;
      }
      setAddons([]);
      setDisabledAddonUrls([]);
      setAcceptedContractFingerprints({});
      setPendingContractUrls([]);
      setSearchLimits({});
      setSearchLanguages({});
      setSavedSearchPageSize(DEFAULT_SEARCH_PAGE_SIZE);
      clearSearch();
      void setSearchUrl({ size: null });
      setSearchStateReady(true);
      setBrandAudio(null);
      if (resetError) throw resetError;
    } finally {
      setResetting(false);
      setLoading(false);
    }
  }, [addons, clearSearch, registry, setSearchUrl]);

  const activeAddons = addons.filter((addon) =>
    addon.status === 'ready' &&
    addon.ui &&
    !disabledAddonUrls.includes(addon.manifestUrl),
  );

  const selectedManifestUrl = manifestUrlFromRoute(route);
  const selectedAddon = activeAddons.find((addon) => addon.manifestUrl === selectedManifestUrl) ?? null;
  // Re-read when the active add-ons change, so the result page follows them.
  const contentViewProvider = useMemo(
    () => registry.get<ContentViewProvider>(CONTENT_VIEW_SERVICE),
    [addons, registry],
  );
  const contentEditorProvider = useMemo(
    () => registry.get<ContentEditorProvider>(CONTENT_EDITOR_SERVICE),
    [addons, registry],
  );
  // The add-on behind that service: the result page shows its controls too.
  const contentViewAddon = useMemo(() => {
    const manifestUrl = registry.providerOf(CONTENT_VIEW_SERVICE);
    return manifestUrl ? addons.find((addon) => addon.manifestUrl === manifestUrl) ?? null : null;
  }, [addons, registry]);
  const isAddonRoute = route.startsWith('/addons/');
  const artistPageName = route === ROUTES.home ? searchUrlArtist.trim() : '';
  const artistRecommendations = artistPageName
    ? registry.get<ArtistRecommendationsProvider>(ARTIST_RECOMMENDATIONS_SERVICE)
    : undefined;
  const showingArtistRanking = route === ROUTES.home && artistRanking !== null;
  const showingArtistPage = Boolean(artistPageName) && !showingArtistRanking;
  const artistPortrait = useMemo(() => {
    if (!showingArtistPage) return;
    let fallback: string | undefined;
    for (const result of searchResults) {
      if (!matchesArtist(result, artistPageName)) continue;
      const image = result.displayFields?.find((field) => field.id === 'artist')?.image;
      if (image) return image;
      fallback ??= result.image;
    }
    return fallback;
  }, [artistPageName, searchResults, showingArtistPage]);
  const searchResultContentUrl = resultUrlFromRoute(route);
  const resolvingPreferredVersion = isPreferredResultRoute(route) && searchResultContentUrl !== null;
  const drafts = registry.get<ChartDraftLookup>(CHART_DRAFTS_SERVICE);
  const terminalRecoveryRef = useRef(new Map<string, { generation: number; catalogRevision: number }>());
  const resolvePreferredVersion = useCallback(async (url: string, signal: AbortSignal) =>
    await preferredChartVersion(url, fetchResource, drafts, signal).catch(() => undefined) ?? url, [drafts, fetchResource]);

  useEffect(() => {
    if (!featuredMeeting || !connectedOrigin || !installationsReady || resetting || !fetchLocalResource) return;
    const controller = new AbortController();
    let cycle: AbortController | undefined;
    let timer: number | undefined;
    let stopped = false;
    let busy = false;
    let failures = 0;
    const apiUrl = featuredMeeting.rankingApiUrl;
    const schedule = (delay: number) => {
      if (stopped || controller.signal.aborted || !navigator.onLine || document.hidden) return;
      const jitter = delay <= 5000 ? 0.95 + Math.random() * 0.1 : 0.9 + Math.random() * 0.2;
      timer = window.setTimeout(() => void run(), Math.round(delay * jitter));
    };
    const run = async () => {
      if (stopped || busy || controller.signal.aborted || !navigator.onLine || document.hidden) return;
      busy = true;
      try {
        for (const [songId, terminal] of terminalRecoveryRef.current) {
          if (terminal.catalogRevision >= catalogRevision) continue;
          const reopened = await reopenLyricsRecovery(apiUrl, songId, terminal.generation, controller.signal);
          if (reopened.state === 'pending' || reopened.state === 'reserved') {
            terminalRecoveryRef.current.delete(songId);
          } else if (['absent', 'ambiguous', 'too_large', 'failed'].includes(reopened.state)) {
            terminalRecoveryRef.current.set(songId, { generation: reopened.generation ?? terminal.generation,
              catalogRevision });
          } else {
            terminalRecoveryRef.current.delete(songId);
          }
        }
        const reservation = await reserveLyricsRecovery(apiUrl, controller.signal);
        failures = 0;
        if (!reservation) {
          schedule(4000);
          return;
        }
        cycle = new AbortController();
        let completion;
        try {
          completion = await collectReservedMeetingLyrics(reservation, findRankedChart, fetchLocalResource,
            AbortSignal.any([controller.signal, cycle.signal, AbortSignal.timeout(15000)]),
            contentViewProvider?.readingDetails
              ? async (url) => (await contentViewProvider.readingDetails?.({ url }))?.transposeNumber
              : undefined, drafts);
        } catch {
          completion = { requestId: reservation.requestId, revision: reservation.revision,
            generation: reservation.generation, reservationToken: reservation.reservationToken, outcome: 'retry' as const };
        }
        if (controller.signal.aborted || stopped) return;
        const result = await completeLyricsRecovery(apiUrl, completion, controller.signal);
        if (['absent', 'ambiguous', 'too_large', 'failed'].includes(result.state)) {
          terminalRecoveryRef.current.set(reservation.song.songId, { generation: reservation.generation, catalogRevision });
        } else if (result.state === 'complete' || result.state === 'stale') {
          terminalRecoveryRef.current.delete(reservation.song.songId);
        }
        if (completion.outcome === 'retry' && result.state === 'pending' && reservation.attempt < 3) {
          schedule(reservation.attempt === 1 ? 5000 : 15000);
        } else {
          schedule(4000);
        }
      } catch (error) {
        if (controller.signal.aborted || stopped) return;
        if (error instanceof InvalidTokenError) {
          stopped = true;
          return;
        }
        if (!navigator.onLine) return;
        failures++;
        if (failures >= 3) {
          stopped = true;
          return;
        }
        schedule(failures === 1 ? 5000 : 15000);
      } finally {
        cycle = undefined;
        busy = false;
      }
    };
    const resume = () => { if (!document.hidden && navigator.onLine) { window.clearTimeout(timer); void run(); } };
    const pause = () => { window.clearTimeout(timer); cycle?.abort(); };
    const onVisibility = () => document.hidden ? pause() : resume();
    window.addEventListener('online', resume);
    window.addEventListener('offline', pause);
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', onVisibility);
    void run();
    return () => {
      stopped = true;
      controller.abort();
      cycle?.abort();
      window.clearTimeout(timer);
      window.removeEventListener('online', resume);
      window.removeEventListener('offline', pause);
      window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [connectedOrigin, contentViewProvider, drafts, featuredMeeting, fetchLocalResource,
    findRankedChart, installationsReady, resetting, catalogRevision]);

  useEffect(() => {
    if (!installationsReady || !resolvingPreferredVersion || !searchResultContentUrl) return;
    const controller = new AbortController();
    void resolvePreferredVersion(searchResultContentUrl, controller.signal).then((url) => {
      if (controller.signal.aborted || window.location.hash !== href(route)) return;
      window.history.replaceState({ ...window.history.state, catalogueResultUrl: searchResultContentUrl }, '', href(resultRoute(url)));
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    return () => controller.abort();
  }, [installationsReady, resolvePreferredVersion, resolvingPreferredVersion, route, searchResultContentUrl]);

  const catalogueUrl = searchResultContentUrl && (window.history.state?.catalogueResultUrl ?? searchResultContentUrl);
  const matchesCatalogueResult = (result: SearchResultRow) => result.url === catalogueUrl || catalogueResultUrl(result) === catalogueUrl;
  const selectedSearchResult = catalogueUrl ? searchResults.find(matchesCatalogueResult) ?? null : null;
  const selectedSearchResultIndex = catalogueUrl ? matchingSearchResults.findIndex(matchesCatalogueResult) : -1;

  const moveBetweenResults = (direction: -1 | 1): boolean => {
    if (fromFavorites || artistRanking || searching || !searchStateReady || selectedSearchResultIndex < 0) return false;
    const origin = new URL(window.location.href);
    if (origin.hash !== `#${route}`) return false;
    if (pendingArticlePageRef.current?.href === origin.href) return true;

    const index = selectedSearchResultIndex + direction;
    if (index < 0) return false;
    const page = Math.floor(index / currentSearchPageSize) + 1;
    const openResult = (result: SearchResultRow) => {
      if (page === currentSearchPage) {
        navigate(catalogueResultRoute(result));
        return;
      }
      const destination = new URL(origin);
      if (page === 1) destination.searchParams.delete('page');
      else destination.searchParams.set('page', String(page));
      destination.hash = catalogueResultRoute(result);
      // Keep the article and its catalogue page in the same history entry.
      window.history.pushState(null, '', destination);
      window.dispatchEvent(new PopStateEvent('popstate'));
    };
    const result = matchingSearchResults[index];
    if (result) {
      openResult(result);
      return true;
    }
    if (!moreProviderPages) return false;

    pendingArticlePageRef.current = origin;
    const requestId = searchRequestRef.current;
    const artist = searchUrlArtist.trim();
    void loadDisplayPage(searchUrlQuery.trim() || artist, page, currentSearchPageSize, artist)
      .then(({ collection }) => {
        if (window.location.href !== origin.href || requestId !== searchRequestRef.current) return;
        const nextResult = collection.results[index];
        if (nextResult) openResult(nextResult);
      })
      .catch(() => { /* Keep the current article open so the shortcut can be retried. */ })
      .finally(() => {
        if (pendingArticlePageRef.current === origin) pendingArticlePageRef.current = null;
      });
    return true;
  };

  useEffect(() => {
    if (!loading && selectedManifestUrl && !selectedAddon) {
      navigate(ROUTES.home);
    }
  }, [loading, selectedAddon, selectedManifestUrl]);

  const reviewAddonContract = useCallback((_manifestUrl: string) => {
    navigate(ROUTES.settings);
  }, []);

  return (
    <div className="host-app-shell">
      <KeyboardShortcuts dialogRef={shortcutsDialogRef} />
      <Header
        addons={addons.filter((addon) => !disabledAddonUrls.includes(addon.manifestUrl))}
        searchValue={searchInput}
        searchDisabled={!installationsReady || !searchStateReady}
        searching={!showingArtistRanking && searching}
        activePage={route === ROUTES.home ? 'home' : showingFavorites ? 'favorites' : showingMeeting ? 'meeting' : route === ROUTES.settings ? 'settings' : undefined}
        searchLabel={showingArtistRanking ? 'Filtrar artistas no ranking' : undefined}
        brandAudio={resetting ? null : brandAudio || null}
        featuredMeeting={featuredMeeting}
        meetingOffline={repertorioStatus === 'unavailable' || repertorioStatus === 'invalid'
          || (showingMeeting && liveConnected === false)}
        onSearchValueChange={setSearchInput}
        onSearch={(value) => {
          if (showingArtistRanking) void setSearchUrl({ q: value.trim() || null });
          else runSearch(value);
        }}
        onClearSearch={showingArtistRanking ? () => { void setSearchUrl({ q: null }); } : clearSearch}
        onBrandNavigate={resetToHome}
        onSettingsNavigate={handleSettingsNavigate}
      />

      <main
        className={route === ROUTES.home
          ? `host-home-main${showingArtistPage ? ' host-artist-page' : ''}${artistRecommendations ? ' host-artist-layout' : ''}`
          : showingFavorites ? 'host-home-main' : (isSearchResultRoute || (showingMeeting && route !== ROUTES.meeting)) ? 'host-search-result-page-main' : isAddonRoute ? 'host-addon-route-main' : 'host-interior-main'}
      >
        {showingArtistPage && (
          <header className="host-artist-hero">
            <div className="host-artist-portrait" aria-hidden="true">
              <span>{artistPageName.slice(0, 1).toLocaleUpperCase('pt-BR')}</span>
              {artistPortrait && <img key={artistPortrait} src={artistPortrait} alt="" width={360} height={360}
                referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} />}
            </div>
            <div>
              <h1>{artistPageName}</h1>
              <form className="host-artist-song-search" role="search" aria-label={`Músicas de ${artistPageName}`}
                onSubmit={(event) => {
                  event.preventDefault();
                  void setSearchUrl({ q: artistSongInput.trim() || null, page: 1 });
                }}>
                <label className="host-visually-hidden" htmlFor="artist-song-search">Buscar músicas deste artista</label>
                <div className="host-header-search-field">
                  <input id="artist-song-search" className="host-header-search-input" type="search"
                    placeholder="Buscar músicas deste artista" value={artistSongInput}
                    disabled={!installationsReady || !searchStateReady}
                    onChange={(event) => {
                      const value = event.target.value;
                      setArtistSongInput(value);
                      if (!value) void setSearchUrl({ q: null, page: 1 });
                    }} />
                  <button className="host-header-search-submit" type="submit"
                    disabled={!installationsReady || !searchStateReady}>Buscar</button>
                </div>
              </form>
            </div>
          </header>
        )}
        {route === ROUTES.home && !showingArtistRanking && (
          <SearchResultsTable
            query={searchQuery}
            artistFilter={searchUrlArtist}
            albumFilter={albumFilter}
            albums={albums}
            categories={availableCategories}
            selectedCategories={selectedCategories}
            onCategoryClick={(category) => {
              window.history.pushState(null, '', `/?${new URLSearchParams({ categories: category })}`);
              window.dispatchEvent(new PopStateEvent('popstate'));
            }}
            onCategoriesChange={(categories) => { void setSearchUrl({ categories, page: 1 }); }}
            onAlbumChange={(album) => { void setSearchUrl({ album: album || null, page: 1 }); }}
            browsing={browsing}
            results={visibleSearchResults}
            errors={searchErrors}
            loading={searching}
            providerCount={searchProviderCount}
            keyboardActive={route === ROUTES.home}
            page={currentSearchPage}
            pageSize={currentSearchPageSize}
            pageSizes={SEARCH_PAGE_SIZES}
            searchOrder={meetingArtists ? 'meetingArtists' : searchOrder}
            meetingAvailable={Boolean(featuredMeeting)}
            meetingMessage={!meetingArtists ? undefined
              : !rankingUrl ? 'Nenhum encontro em destaque conectado.'
              : artistRoster?.url !== rankingUrl ? 'Consultando artistas do encontro…'
              : artistRoster.failed ? 'Não foi possível consultar o ranking do encontro.'
              : !roster?.size ? 'Ainda não há artistas no ranking do encontro.' : undefined}
            searchOrderOptions={searchOrderProvider?.options()}
            onSearchOrderChange={changeSearchOrder}
            canGoPrevious={currentSearchPage > 1}
            canGoNext={hasMoreSearchResults}
            onClearSearch={clearSearch}
            onShowShortcuts={() => shortcutsDialogRef.current?.showModal()}
            onArtistSearch={(artist) => runSearch(artist, artist)}
            focusResultUrl={route === ROUTES.home ? resultToFocus : null}
            onResultFocused={clearResultToFocus}
            onPageChange={changeSearchPage}
            onLastPage={() => { void goToLastSearchPage(); }}
            onPreviousPage={() => changeSearchPage(currentSearchPage - 1)}
            onNextPage={() => changeSearchPage(currentSearchPage + 1)}
            onPageSizeChange={changeSearchPageSize}
          />
        )}
        {(artistRecommendations || showingArtistRanking) && <ArtistRecommendations
          key={artistPageName}
          name={artistPageName}
          provider={artistRecommendations}
          revision={searchRefreshKey}
          ranking={artistRanking}
          query={searchUrlQuery}
          onRankingChange={showArtistRanking}
          onArtistSearch={(artist) => runSearch(artist, artist)}
        />}
        {route === ROUTES.settings ? (
          <section className="host-settings-page">
            <h1 id="host-settings-title">Configurações</h1>
            <AddonManager
              addons={addons}
              onResourcesChanged={() => refreshResources(true)}
              disabledAddonUrls={disabledAddonUrls}
              pendingContractUrls={pendingContractUrls}
              searchLimits={searchLimits}
              searchLanguages={searchLanguages}
              onSearchLimitChange={onSearchLimitChange}
              onSearchLanguageChange={onSearchLanguageChange}
              onInspectManifest={inspectManifest}
              onInstallFromUrl={installFromUrl}
              onUpgrade={upgradeAddon}
              onToggle={toggleAddon}
              onRemove={removeAddon}
              onAcceptContract={acceptContract}
              onFactoryReset={resetFactory}
              loading={loading}
            >
              <details className="host-brand-settings-panel">
                <summary>Áudio e animação do logo</summary>
                <p>Escolha um WAV sem compressão para tocar ao clicar no logo. O arquivo e as marcações ficam neste navegador.</p>
                {brandAudio === false ? <p role="alert">O armazenamento local está indisponível neste navegador.</p>
                  : brandAudio === undefined || resetting ? <p role="status">Carregando configuração do logo…</p>
                    : <BrandAudioSettings config={brandAudio} onSave={updateBrandAudio} />}
              </details>
              <RepertorioSettings onFeaturedChange={() => setRepertorioRefreshKey(key => key + 1)} backupStatus={backupStatus} origin={repertorioOrigin} status={repertorioStatus} featuredMeeting={featuredMeeting}
                showMeetingQr={showMeetingQr} onShowMeetingQrChange={updateMeetingQr}
                onSaved={(origin) => { if (origin !== repertorioOrigin) clearInvite(); setRepertorioOrigin(origin); setRepertorioRefreshKey((key) => key + 1); }}
                onClear={() => { clearInvite(); setRepertorioOrigin(''); }} />
            </AddonManager>
          </section>
        ) : showingFavorites ? (
          <FavoritesPage viewProvider={contentViewProvider} results={searchResults} fetchResource={fetchResource}
            ready={installationsReady} onArtistSearch={(artist) => runSearch(artist, artist)} />
        ) : showingMeeting ? (
          featuredMeeting ? <MeetingRankingPage onEnded={meetingEnded} onConnection={setLiveConnected} key={featuredMeeting.rankingApiUrl} meeting={featuredMeeting} route={route}
            findChart={findRankedChart} resolvePreferredVersion={resolvePreferredVersion} drafts={drafts} meetingQr={meetingQr} viewer={{
              fetchResource, fetchLocalResource, viewProvider: contentViewProvider, viewAddon: contentViewAddon,
              editorProvider: contentEditorProvider, editRequested: edit === '1',
              onEditChange: (enabled) => void setSearchUrl({ edit: enabled ? '1' : null }),
              onArtistSearch: (artist) => runSearch(artist, artist),
            }} />
            : <section className="host-meeting-page">
              <p role="status">{repertorioStatus === 'invalid' ? 'Confira o token nas configurações.' : repertorioStatus === 'unavailable' ? 'Não foi possível carregar o encontro.'
                : connectedOrigin && repertorioStatus === 'idle' ? 'Carregando encontro…' : 'Nenhum encontro em destaque.'}</p>
              {repertorioStatus === "unavailable" && lastRankingLink(repertorioOrigin) && (
                <a href={lastRankingLink(repertorioOrigin)} target="_blank" rel="noreferrer">Abrir último ranking salvo</a>
              )}
              <a href="#/settings">Configurações do encontro</a>
            </section>
        ) : resolvingPreferredVersion ? (
          <p className="host-article-state" role="status">Buscando versão da cifra…</p>
        ) : isSearchResultRoute ? (
          <SearchResultPage
            key={searchResultContentUrl ?? 'invalid-result'}
            fetchResource={fetchResource}
            fetchLocalResource={fetchLocalResource}
            contentUrl={searchResultContentUrl}
            result={selectedSearchResult}
            ready={installationsReady && searchStateReady}
            onBackToResults={returnToResults}
            fromFavorites={fromFavorites}
            onArtistSearch={(artist) => runSearch(artist, artist)}
            onMoveBetweenResults={moveBetweenResults}
            viewProvider={contentViewProvider}
            viewAddon={contentViewAddon}
            editorProvider={contentEditorProvider}
            editRequested={edit === '1'}
            onEditChange={(enabled) => void setSearchUrl({ edit: enabled ? '1' : null })}
          />
        ) : route === ROUTES.home ? null : (
          <section className="addon-route-page" aria-label={selectedAddon ? `Add-on details for ${selectedAddon.manifest.name}` : 'Add-on details'}>
            <a href="#/" className="addon-route-back">← Back to start</a>
            {selectedAddon && (
              <header className="addon-route-header">
                <span className="addon-route-kicker">Installed add-on</span>
                <h2>{selectedAddon.manifest.name}</h2>
                <p>{selectedAddon.manifest.description}</p>
                <code>{selectedAddon.manifestUrl}</code>
              </header>
            )}
            <div className="addon-route-detail">
              <AddonDetailPanel addon={selectedAddon} loading={loading} selectedManifestUrl={selectedManifestUrl} />
            </div>
          </section>
        )}
      </main>

      {meetingQr && !showingMeeting && <MeetingInvite link={meetingQr} />}
    </div>
  );
}
