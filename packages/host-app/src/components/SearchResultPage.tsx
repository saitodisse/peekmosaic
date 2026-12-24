import { markChange } from '../backup-changes';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { formatTranspose, readViewClipboard, requestContentView, type ContentViewProvider, type ContentViewResult } from '../content-view';
import { requestContentEditor, supportsContentEditor, type ContentEditorProvider } from '../content-editor';
import type { AddonInstance } from '@addons-poc/protocol';
import { AddonControlPanel } from './AddonControlPanel';
import { ArtistRelations } from './ArtistRelations';
import { ChartPopularity } from './ChartPopularity';
import { FavoriteButton } from './FavoriteButton';
import { MeetingInvite, type MeetingQrLink } from './MeetingInvite';
import { ReadingMediaLinks } from './ReadingMediaLinks';
import { RenderedHtmlView } from './RenderedHtmlView';
import { renderedHtml } from '../tab-view';
import { useAddonTab } from './useAddonTab';
import { href, navigate, resultRoute, ROUTES } from '../router';
import {
  contentJsonUrlFromContentUrl,
  fetchSearchResultContent,
  fetchSearchResultDetails,
  httpUrl,
  type SearchResultDetails,
  type SearchResultImage,
  type SearchResultLinks,
  type SearchResultRow,
} from '../search';

interface SearchResultPageProps {
  fetchResource?: typeof fetch;
  fetchLocalResource?: typeof fetch;
  contentUrl: string | null;
  result: SearchResultRow | null;
  /** Whether installed add-ons and saved search results have finished restoring. */
  ready: boolean;
  /** Add-on that can render this result as HTML, when one is active. */
  viewProvider?: ContentViewProvider;
  /** Add-on behind that view; its controls are shown beside the result. */
  viewAddon?: AddonInstance | null;
  /** Optional provider of an editing view for this result. */
  editorProvider?: ContentEditorProvider;
  editRequested?: boolean;
  onEditChange?: (enabled: boolean) => void;
  backRoute?: string;
  backLabel?: string;
  rankingDetails?: ReactNode;
  meetingQr?: MeetingQrLink;
  versionRoute?: (url: string) => string;
  onBackToResults?: () => void;
  fromFavorites?: boolean;
  onArtistSearch?: (artist: string) => void;
  onMoveBetweenResults?: (direction: -1 | 1) => boolean;
  onReadingTranspose?: (transpose: number) => void;
}

const SIDEBAR_STORAGE_KEY = 'peekmosaic:reading-sidebar';

const ALLOWED_EXTRACT_TAGS = new Set(['P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'UL', 'OL', 'LI', 'SUB', 'SUP', 'SPAN']);

function textValue(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function plainTextValue(value: unknown): string | undefined {
  const candidate = textValue(value);
  if (!candidate) return undefined;
  if (typeof DOMParser === 'undefined') return candidate.replace(/<[^>]*>/g, '').trim();
  const document = new DOMParser().parseFromString(candidate, 'text/html');
  return document.body.textContent?.trim() || candidate;
}

function imageUrl(image: SearchResultImage | undefined): string | undefined {
  return httpUrl(image?.source);
}

function sanitizeExtractHtml(value: string): string {
  if (typeof DOMParser === 'undefined') return '';

  const document = new DOMParser().parseFromString(`<div>${value}</div>`, 'text/html');
  const root = document.body.firstElementChild;
  if (!root) return '';

  const sanitize = (parent: Node) => {
    for (const child of [...parent.childNodes]) {
      if (child.nodeType === Node.TEXT_NODE) continue;
      if (child.nodeType !== Node.ELEMENT_NODE) {
        parent.removeChild(child);
        continue;
      }

      const element = child as HTMLElement;
      if (!ALLOWED_EXTRACT_TAGS.has(element.tagName)) {
        while (element.firstChild) parent.insertBefore(element.firstChild, element);
        parent.removeChild(element);
        continue;
      }

      for (const attribute of [...element.attributes]) element.removeAttribute(attribute.name);
      sanitize(element);
    }
  };

  sanitize(root);
  return root.innerHTML;
}

function LoadingState({ title }: { title: string }) {
  return (
    <div className="host-article-state" role="status">
      <span className="host-article-kicker">Dedicated page</span>
      <h1>{title}</h1>
      <p>Loading structured content and article metadata…</p>
    </div>
  );
}

function navigateChartVersion(route: string, keepVersionsOpen: boolean) {
  const catalogueResultUrl = window.history.state?.catalogueResultUrl;
  if (!keepVersionsOpen && !catalogueResultUrl) {
    navigate(route);
    return;
  }

  window.history.pushState({ catalogueResultUrl, chartSidebarTab: keepVersionsOpen ? 'versions' : undefined }, '', href(route));
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function SearchResultPage({ contentUrl, result, ready, viewProvider, viewAddon, editorProvider, editRequested = false, onEditChange, onBackToResults, backRoute, backLabel, rankingDetails, meetingQr, versionRoute, fromFavorites = false, onArtistSearch, onMoveBetweenResults, onReadingTranspose, fetchResource = fetch, fetchLocalResource }: SearchResultPageProps) {
  const [details, setDetails] = useState<SearchResultDetails | null>(null);
  const [originalText, setOriginalText] = useState<string | null | undefined>(undefined);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [fallbackContent, setFallbackContent] = useState<string | null>(null);
  const [renderedView, setRenderedView] = useState<ContentViewResult | null>(null);
  const [loading, setLoading] = useState(Boolean(contentUrl));
  const [error, setError] = useState<string | null>(null);
  const [editorAvailable, setEditorAvailable] = useState(false);
  const [editorView, setEditorView] = useState<ContentViewResult | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const editing = editRequested && editorAvailable && !loading;
  const [sidebarTab, setSidebarTab] = useState(() => window.history.state?.chartSidebarTab === 'versions' ? 'versions' : 'general');
  const sidebarTabs = [
    { id: 'general', label: 'Geral' },
    { id: 'versions', label: 'Versões' },
    { id: 'artist', label: 'Relações do artista' },
    { id: 'settings', label: 'Configurações' },
    ...(rankingDetails ? [{ id: 'ranking', label: 'Ranking' }] : []),
  ];
  const [sidebarExpanded, setSidebarExpanded] = useState(() => {
    try { return localStorage.getItem(SIDEBAR_STORAGE_KEY) !== 'collapsed'; } catch { return true; }
  });
  const toggleSidebar = () => {
    const expanded = !sidebarExpanded;
    setSidebarExpanded(expanded);
    try { localStorage.setItem(SIDEBAR_STORAGE_KEY, expanded ? 'expanded' : 'collapsed'); markChange(SIDEBAR_STORAGE_KEY); } catch { /* Session state still works. */ }
  };
  const sidebarContentId = useId();
  const openedEditor = useRef(false);
  const renderedArticleRef = useRef<HTMLElement>(null);
  const scrolledContentUrlRef = useRef<string | null>(null);
  const resultRef = useRef(result);
  resultRef.current = result;
  const onEditChangeRef = useRef(onEditChange);
  onEditChangeRef.current = onEditChange;

  const editorRequest = useCallback((url: string) => {
    const currentResult = resultRef.current;
    return {
      url,
      ...(currentResult?.type ? { type: currentResult.type } : {}),
      ...(currentResult?.name ? { name: currentResult.name } : {}),
    };
  }, []);

  const loadView = useCallback(async (url: string, refresh = false): Promise<ContentViewResult | undefined> => requestContentView(viewProvider, {
    url,
    ...(refresh ? { refresh } : {}),
    ...(resultRef.current?.type ? { type: resultRef.current.type } : {}),
    ...(resultRef.current?.name ? { name: resultRef.current.name } : {}),
  }), [viewProvider]);

  /** True while the view on the page was published by this add-on for this URL. */
  const addonOwnsView = useRef(false);

  // The controls of the add-on behind the view; every change renders it again.
  //
  // The action already renders the content with the controls in use, so the page
  // paints the view that came with the response. Asking the provider again would
  // read the content URL over the network and render the same content a second
  // time on every step of a dragged slider.
  //
  // The add-on only owns this page after its provider accepted the URL. A
  // response that arrives meanwhile — the add-on restoring its own controls, for
  // instance — must not replace an article with content the person never opened.
  const controller = useAddonTab(viewAddon ?? null, {
    onResponse: (response) => {
      if (!addonOwnsView.current) return;
      const html = renderedHtml(response);
      if (!html) return;
      const clipboard = readViewClipboard(response.view);
      setRenderedView((current) => ({
        html,
        ...(current?.title ? { title: current.title } : {}),
        ...(clipboard ? { clipboard } : {}),
      }));
    },
  });
  const viewerFields = new Map((viewAddon?.ui?.fields ?? []).map((field) => [field.id, field]));
  const liveFieldIds = new Set(controller.sections.flatMap((section) => section.actions.flatMap((action) => action.live ? action.receives ?? [] : [])));
  const fontField = viewerFields.get('fontSize');
  const transposeField = viewerFields.get('transposeNumber');
  const canAdjustFontSize = Boolean(fontField?.type === 'range' && liveFieldIds.has('fontSize'));
  const canTranspose = Boolean(transposeField?.type === 'range' && liveFieldIds.has('transposeNumber'));
  const readingStatusTarget = typeof document === 'undefined' ? null : document.getElementById('host-reading-status');
  const responseItems = controller.response?.items;
  const responseSource = responseItems?.find((item) => item.label === 'Source')?.value;
  const responseMatchesChart = contentUrl !== null && responseSource === contentJsonUrlFromContentUrl(contentUrl);
  const responseKey = responseMatchesChart
    ? responseItems?.find((item) => item.label === 'Keys')?.value.match(/^([^\s?]+) played$/u)?.[1]
    : undefined;
  const responseFont = responseMatchesChart && canAdjustFontSize ? Number(controller.response?.values?.fontSize) : NaN;
  const responseTranspose = responseMatchesChart && canTranspose
    ? Number(controller.response?.values?.transposeNumber || NaN)
    : NaN;
  useEffect(() => {
    if (Number.isInteger(responseTranspose)) onReadingTranspose?.(responseTranspose);
  }, [onReadingTranspose, responseTranspose]);
  const data = details?.body;
  const musicalWork = data?.musicalWork;
  const artistField = result?.displayFields?.find((field) => field.id === 'artist');
  const artistImage = (musicalWork && typeof musicalWork === 'object' && 'artistImage' in musicalWork
    ? httpUrl(musicalWork.artistImage) : undefined) ?? httpUrl(artistField?.image);
  const artistName = (musicalWork && typeof musicalWork === 'object' && 'artistName' in musicalWork
    ? plainTextValue(musicalWork.artistName) : undefined) ?? plainTextValue(artistField?.value);
  const artistPortrait = artistImage && (
    <img className="host-reading-artist-portrait" key={artistImage} src={artistImage}
      alt={artistName ? `Retrato de ${artistName}` : 'Retrato do artista'} width={192} height={192}
      referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} />
  );
  const playableVersion = data?.playableVersion;
  const statistics = playableVersion && typeof playableVersion === 'object' && 'statistics' in playableVersion
    ? playableVersion.statistics : undefined;
  const versionData = data?.contentVersions;
  const versions = useMemo(() => (Array.isArray(versionData) ? versionData : []).flatMap((value: unknown) => {
    if (!value || typeof value !== 'object') return [];
    const version = value as Record<string, unknown>;
    const label = textValue(version.label);
    const url = httpUrl(version.url);
    return label && url ? [{ label, url, current: version.current === true }] : [];
  }), [versionData]);
  const currentVersionIndex = versions.findIndex((version) => version.current);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const isHorizontalArrow = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
      if (event.altKey || event.metaKey || (event.ctrlKey && (!isHorizontalArrow || event.shiftKey))) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        if (onBackToResults) onBackToResults();
        else navigate(ROUTES.home);
        return;
      }
      if (editing) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, select, button, [contenteditable]:not([contenteditable="false"])')) return;
      if (isHorizontalArrow) {
        if (event.defaultPrevented) return;
        const goingBack = event.key === 'ArrowLeft';
        if (event.ctrlKey) {
          if (loading || currentVersionIndex < 0 || versions.length < 2) return;
          const index = (currentVersionIndex + (goingBack ? -1 : 1) + versions.length) % versions.length;
          event.preventDefault();
          const url = versions[index]!.url;
          navigateChartVersion(versionRoute?.(url) ?? resultRoute(url, fromFavorites), sidebarTab === 'versions');
          return;
        }
        if (onMoveBetweenResults?.(goingBack ? -1 : 1)) event.preventDefault();
        return;
      }
      if (!renderedView) return;

      if ((event.key === '-' || event.key === '=' || event.key === '+') && canAdjustFontSize && fontField) {
        const min = fontField.type === 'range' ? fontField.min ?? 10 : 10;
        const max = fontField.type === 'range' ? fontField.max ?? 40 : 40;
        const current = Number.parseFloat(controller.values.fontSize ?? '');
        const size = Number.isFinite(current) ? current : 16;
        const next = Math.min(max, Math.max(min, size + (event.key === '-' ? -1 : 1)));
        if (next === size) return;
        event.preventDefault();
        controller.setValue('fontSize', String(next));
        return;
      }

      if ((event.key === '[' || event.key === ']') && canTranspose && transposeField) {
        const currentValue = Number.parseInt(controller.values.transposeNumber ?? '0', 10);
        const current = Number.isFinite(currentValue) ? currentValue : 0;
        const direction = event.key === ']' ? 1 : -1;
        const next = ((current + direction + 6) % 12 + 12) % 12 - 6;
        event.preventDefault();
        controller.setValue('transposeNumber', String(next));
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [canAdjustFontSize, canTranspose, controller, currentVersionIndex, editing, fontField, fromFavorites, loading, onBackToResults, onMoveBetweenResults, renderedView, sidebarTab, transposeField, versionRoute, versions]);

  useEffect(() => {
    let active = true;
    openedEditor.current = false;
    addonOwnsView.current = false;
    scrolledContentUrlRef.current = null;
    setDetails(null);
    setOriginalText(undefined);
    setCopyStatus(null);
    setFallbackContent(null);
    setRenderedView(null);
    setError(null);
    setLoading(Boolean(contentUrl));
    setEditorAvailable(false);
    setEditorView(null);
    setEditorError(null);

    if (!ready) return () => { active = false; };

    if (!contentUrl) {
      setLoading(false);
      setError('The article route does not contain a valid HTTP URL.');
      return () => {
        active = false;
      };
    }

    // An add-on that understands this result renders it; otherwise the page
    // keeps its own layout for the structured article payload.
    void (async () => {
      const [view, canEdit] = await Promise.all([
        loadView(contentUrl),
        supportsContentEditor(editorProvider, editorRequest(contentUrl)),
      ]);
      if (!active) return;
      if (view) {
        addonOwnsView.current = true;
        setRenderedView(view);
        setEditorAvailable(canEdit);
        setLoading(false);
        void fetchSearchResultDetails(contentUrl, fetchResource)
          .then((nextDetails) => { if (active) setDetails(nextDetails); })
          .catch(() => { /* Optional metadata must not interrupt the rendered view. */ });
        void fetchSearchResultContent(contentUrl, fetchResource)
          .then((text) => { if (active) setOriginalText(text); })
          .catch(() => { if (active) setOriginalText(null); });
        return;
      }

      try {
        const nextDetails = await fetchSearchResultDetails(contentUrl, fetchResource);
        if (active) setDetails(nextDetails);
      } catch (reason) {
        try {
          const text = await fetchSearchResultContent(contentUrl, fetchResource);
          if (active) setFallbackContent(text);
        } catch {
          if (active) setError(reason instanceof Error ? reason.message : String(reason));
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [contentUrl, editorProvider, editorRequest, fetchResource, loadView, ready]);

  async function copyChart(getText: () => string | Promise<string>, success: string): Promise<void> {
    setCopyStatus(null);
    try {
      const clipboard = navigator.clipboard;
      if (!clipboard) throw new Error('Clipboard unavailable');
      const text = getText();
      if (typeof text === 'string') {
        await clipboard.writeText(text);
      } else if (typeof ClipboardItem === 'function' && clipboard.write) {
        await clipboard.write([new ClipboardItem({ 'text/plain': text.then((value) => new Blob([value], { type: 'text/plain' })) })]);
      } else {
        await clipboard.writeText(await text);
      }
      setCopyStatus(success);
    } catch {
      setCopyStatus('Não foi possível copiar para a área de transferência.');
    }
  }

  useEffect(() => {
    if (!contentUrl) return;
    let active = true;

    if (editing) {
      openedEditor.current = true;
      setEditorError(null);
      void requestContentEditor(editorProvider, {
        ...editorRequest(contentUrl),
        onSaved: () => { if (active) onEditChangeRef.current?.(false); },
      })
        .then((view) => {
          if (!active) return;
          if (view) setEditorView(view);
          else setEditorError('This add-on could not open an editor for this result.');
        })
        .catch((reason) => {
          if (active) setEditorError(reason instanceof Error ? reason.message : String(reason));
        });
    } else if (openedEditor.current) {
      openedEditor.current = false;
      addonOwnsView.current = false;
      setEditorError(null);
      void loadView(contentUrl, true).then((updated) => {
        if (!active) return;
        if (updated) {
          addonOwnsView.current = true;
          setRenderedView(updated);
        } else {
          setEditorError('Não foi possível atualizar a cifra. Reabra a edição ou recarregue a página.');
        }
        setEditorView(null);
      });
    }

    return () => { active = false; };
  }, [contentUrl, editing, editorProvider, editorRequest, loadView]);

  const relationsUrl = httpUrl(data?.artistRelationsUrl);
  const localChartRecordUrl = httpUrl(data?.localChartRecordUrl);
  const artistRelations = relationsUrl && contentUrl && new URL(relationsUrl).origin === new URL(contentUrl).origin
    ? <ArtistRelations key={relationsUrl} url={relationsUrl} fetchResource={fetchResource} onArtistSearch={onArtistSearch} />
    : null;
  const title = plainTextValue(data?.displaytitle) ?? plainTextValue(data?.title) ?? plainTextValue(data?.id) ?? result?.name ?? 'Article';
  const renderedTitle = (editing ? editorView?.title : undefined) ?? renderedView?.title ?? result?.name ?? title;
  const readingArtist = artistName === 'Unknown artist' ? undefined : artistName;
  const artistSuffix = readingArtist ? ` — ${readingArtist}` : '';
  const readingTitle = artistSuffix && renderedTitle.endsWith(artistSuffix)
    ? renderedTitle.slice(0, -artistSuffix.length)
    : renderedTitle;
  const readingArtistLabel = readingArtist && (onArtistSearch
    ? <button type="button" className="host-reading-artist-link" aria-label={`Ver músicas de ${readingArtist}`}
        onClick={() => onArtistSearch(readingArtist)}>{readingArtist}</button>
    : <span>{readingArtist}</span>);
  const clipboard = editing ? undefined : renderedView?.clipboard;
  const debugUrl = useMemo(() => {
    if (typeof originalText !== 'string') return undefined;
    const page = import.meta.env.DEV ? 'http://localhost:5310/tab-renderer-debug/' : '/tab-renderer-debug';
    return `${page}#${new URLSearchParams({ chart: originalText })}`;
  }, [originalText]);

  function renderDiagnosticsJson(): string {
    if (!renderedView || !clipboard || typeof originalText !== 'string') {
      throw new Error('O diagnóstico ainda está indisponível.');
    }
    return JSON.stringify({
      schemaVersion: 1,
      chart: { title: renderedTitle, contentUrl },
      renderer: viewAddon ? { id: viewAddon.manifest.id, version: viewAddon.manifest.version } : undefined,
      original: originalText,
      rendered: { text: clipboard.currentText(), html: renderedView.html },
      diagnostics: clipboard.diagnostics(),
    }, null, 2);
  }

  function downloadDiagnostics() {
    try {
      const url = URL.createObjectURL(new Blob([renderDiagnosticsJson()], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'peekmosaic-tab-renderer.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      setCopyStatus('Arquivo de diagnóstico gerado.');
    } catch {
      setCopyStatus('Não foi possível gerar o arquivo de diagnóstico.');
    }
  }

  const description = textValue(data?.description) ?? result?.description;
  const externalLinks = (Array.isArray(data?.externalLinks) ? data.externalLinks : []).flatMap((link: unknown) => {
    if (!link || typeof link !== 'object') return [];
    const item = link as Record<string, unknown>;
    const label = plainTextValue(item.label);
    const url = httpUrl(item.url);
    return label && url ? [{ label, url }] : [];
  });
  const versionLinks = versions.length > 1 && (
    <nav className="host-article-versions" aria-label="Versões da música">
      {versions.map(({ label, url, current }) => {
        if (current) return <span key={url} aria-current="page">{label}</span>;

        const route = versionRoute?.(url) ?? resultRoute(url, fromFavorites);
        return <a key={url} href={href(route)} onClick={(event) => {
          if (sidebarTab !== 'versions' || event.defaultPrevented || event.button !== 0
            || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          event.preventDefault();
          navigateChartVersion(route, true);
        }}>{label}</a>;
      })}
    </nav>
  );
  const contentText = textValue(data?.content?.text);
  const extract = textValue(data?.extract);
  const extractHtml = textValue(data?.extract_html);
  const sanitizedExtractHtml = useMemo(() => extractHtml ? sanitizeExtractHtml(extractHtml) : '', [extractHtml]);
  const originalImage = imageUrl(data?.originalimage);
  const thumbnail = imageUrl(data?.thumbnail);
  const heroImage = originalImage ?? thumbnail;
  const heroImageLabel = originalImage ? 'Original image' : 'Thumbnail';
  const desktopLinks: SearchResultLinks | undefined = data?.content_urls?.desktop;
  const mobileLinks: SearchResultLinks | undefined = data?.content_urls?.mobile;
  const originalArticleUrl = httpUrl(desktopLinks?.page) ?? httpUrl(mobileLinks?.page);
  const language = textValue(data?.lang);
  const direction = data?.dir === 'rtl' ? 'rtl' : 'ltr';
  const hasFallbackContent = !loading && !error && !data && fallbackContent !== null;
  const showReadingStatus = Boolean(readingStatusTarget && renderedView);
  const favoriteButton = contentUrl ? <FavoriteButton key={contentUrl} url={contentUrl} title={renderedTitle} icon={showReadingStatus ? 'heart' : 'star'} /> : null;

  const showReadingHeader = !loading && !error && showReadingStatus;
  const showBackInSidebar = !sidebarExpanded && !loading && !error && Boolean(renderedView);
  const backLink = (
    <a
      href={href(backRoute ?? (fromFavorites ? ROUTES.favorites : ROUTES.home))}
      className="host-article-back"
      onClick={(event) => {
        if (!onBackToResults) return;
        event.preventDefault();
        onBackToResults();
      }}
    >{backLabel ?? (fromFavorites ? '← Voltar para favoritas' : '← Back to results')}</a>
  );

  useLayoutEffect(() => {
    if (!ready || loading || !contentUrl || !renderedView || scrolledContentUrlRef.current === contentUrl) return;
    const article = renderedArticleRef.current;
    if (!article) return;
    const siteHeader = document.querySelector('.host-site-header');
    const sticky = siteHeader && getComputedStyle(siteHeader).position === 'sticky';
    const stickyHeaderHeight = sticky ? siteHeader.getBoundingClientRect().height : 0;
    article.style.scrollMarginTop = `${Math.ceil(stickyHeaderHeight + 16)}px`;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const target = sticky ? article : readingStatusTarget ?? article;
    target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    scrolledContentUrlRef.current = contentUrl;
  }, [contentUrl, loading, readingStatusTarget, ready, renderedView]);

  useEffect(() => {
    if (!details) return;
    const previousTitle = document.title;
    document.title = `${title} · PeekMosaic`;
    return () => {
      document.title = previousTitle;
    };
  }, [details, title]);

  return (
    <section
      className={`host-article-page${renderedView ? ' is-rendered-view' : ''}`}
      aria-label={`${renderedView ? 'Result' : 'Article'} ${title}`}
      aria-busy={loading}
      lang={language}
      dir={direction}
    >
      {readingStatusTarget && showReadingHeader && createPortal(
        <div className="host-reading-status" aria-label="Reading settings">
          <div className="host-reading-status-identity">
            {artistPortrait}
            <div className="host-reading-status-copy">
              {readingArtistLabel && <div className="host-reading-status-artist">{readingArtistLabel}</div>}
              <h1 className="host-reading-status-title">{readingTitle}</h1>
            </div>
            <div className="host-reading-status-controls">
              {Number.isFinite(responseFont) && responseFont > 0 && <span className="host-reading-status-item">
                <span>Font size</span>
                <output key={responseFont} className="host-reading-status-value" aria-label="Font size">{responseFont} px</output>
              </span>}
              {Number.isInteger(responseTranspose) && <span className="host-reading-status-item">
                <span>Transpose</span>
                <output key={responseTranspose} className="host-reading-status-value" aria-label="Transpose (semitones)">
                  {formatTranspose(responseTranspose)}
                </output>
              </span>}
              {responseKey && <span className="host-reading-status-item">
                <span>Key</span>
                <output key={responseKey} className="host-reading-status-value" aria-label="Key">{responseKey}</output>
              </span>}
            </div>
            {meetingQr && <MeetingInvite link={meetingQr} inline />}
            {favoriteButton}
          </div>
        </div>, readingStatusTarget,
      )}
      {!showBackInSidebar && backLink}
      {meetingQr && !showReadingHeader && <MeetingInvite link={meetingQr} inline />}

      {!loading && !renderedView && rankingDetails}

      {loading && <LoadingState title={result?.name ?? title} />}

      {!loading && error && (
        <div className="host-article-state" role="alert">
          <span className="host-article-kicker">Could not open the article</span>
          <h1>{result?.name ?? 'Search result'}</h1>
          <p>{error}</p>
          {contentUrl && <code className="host-article-request-url">Structured URL: {contentUrl.replace(/\/content\.txt(?=$|[?#])/, '/content.json')}</code>}
        </div>
      )}

      {!loading && !error && renderedView && (
        <article ref={renderedArticleRef} className={`host-article-card host-rendered-result${editing ? ' is-editing' : ''}${sidebarExpanded ? '' : ' is-sidebar-collapsed'}`}>
          {!showReadingStatus && <header className="host-article-header host-rendered-header">
            {artistPortrait}
            <h1>{onArtistSearch && readingArtistLabel ? <>{readingTitle} — {readingArtistLabel}</> : renderedTitle}</h1>
          </header>}
          <aside className="host-reading-sidebar" aria-label="Detalhes e controles da cifra">
            {showBackInSidebar && backLink}
            <button type="button" className="host-reading-sidebar-toggle" aria-expanded={sidebarExpanded}
              aria-controls={sidebarContentId} onClick={toggleSidebar}>
              {sidebarExpanded ? 'Ocultar detalhes da cifra' : 'Mostrar detalhes da cifra'}
            </button>
            <div className="host-reading-sidebar-content" id={sidebarContentId}>
              <div className="host-reading-tabs" role="tablist" aria-label="Seções da cifra">
                {sidebarTabs.map(({ id, label }, index) => (
                  <button key={id} type="button" role="tab" id={`${sidebarContentId}-${id}-tab`}
                    aria-controls={`${sidebarContentId}-${id}`} aria-selected={sidebarTab === id}
                    tabIndex={sidebarTab === id ? 0 : -1} onClick={() => setSidebarTab(id)}
                    onKeyDown={(event) => {
                      const last = sidebarTabs.length - 1;
                      const targets: Partial<Record<string, number>> = {
                        ArrowLeft: index === 0 ? last : index - 1,
                        ArrowRight: index === last ? 0 : index + 1,
                        Home: 0,
                        End: last,
                      };
                      const target = targets[event.key];
                      if (typeof target !== 'number') return;
                      event.preventDefault();
                      const next = sidebarTabs[target].id;
                      setSidebarTab(next);
                      document.getElementById(`${sidebarContentId}-${next}-tab`)?.focus();
                    }}>{label}</button>
                ))}
              </div>
              <div role="tabpanel" id={`${sidebarContentId}-general`} aria-labelledby={`${sidebarContentId}-general-tab`}
                hidden={sidebarTab !== 'general'} tabIndex={0}>
                <div className="host-reading-actions">
                  {editorAvailable && (
                    <button type="button" className="host-article-edit-button" onClick={() => onEditChange?.(!editing)}>
                      {editing ? '← Back to reading' : 'Edit'}
                    </button>
                  )}
                  <details className="host-rendered-more">
                    <summary>Mais</summary>
                    <div className="host-article-links">
                      <button
                        type="button"
                        className="host-article-original-link"
                        disabled={typeof originalText !== 'string'}
                        onClick={() => {
                          if (typeof originalText === 'string') void copyChart(() => originalText, 'Cifra original copiada.');
                        }}
                      >
                        {originalText === undefined ? 'Carregando cifra original…' : originalText === null ? 'Cifra original indisponível' : 'Copiar cifra original'}
                      </button>
                      {localChartRecordUrl && fetchLocalResource && <button
                        type="button"
                        className="host-article-original-link"
                        onClick={() => void copyChart(async () => {
                          const response = await fetchLocalResource(localChartRecordUrl);
                          if (!response.ok) throw new Error('Stored chart unavailable');
                          return response.text();
                        }, 'Registro da cifra no IndexedDB copiado.')}
                      >
                        Copiar registro do IndexedDB (JSON)
                      </button>}
                      {clipboard && <>
                        <button
                          type="button"
                          className="host-article-original-link"
                          onClick={() => void copyChart(() => clipboard.currentText(), 'Cifra no tom atual copiada.')}
                        >
                          Copiar cifra no tom atual
                        </button>
                        <button
                          type="button"
                          className="host-article-original-link"
                          disabled={typeof originalText !== 'string'}
                          onClick={() => void copyChart(renderDiagnosticsJson, 'Diagnóstico de renderização copiado.')}
                        >
                          Copiar diagnóstico (JSON)
                        </button>
                        <button
                          type="button"
                          className="host-article-original-link"
                          disabled={typeof originalText !== 'string'}
                          onClick={downloadDiagnostics}
                        >
                          Baixar diagnóstico (.json)
                        </button>
                        {debugUrl && <a
                          className="host-article-original-link"
                          href={debugUrl}
                          target="_blank"
                          rel="noopener"
                        >
                          Abrir depuração ↗
                        </a>}
                      </>}
                      {copyStatus && <span role="status">{copyStatus}</span>}
                      {contentUrl && (
                        <a className="host-article-original-link" href={contentUrl} target="_blank" rel="noreferrer">
                          Open the content URL ↗
                        </a>
                      )}
                    </div>
                  </details>
                  {!showReadingStatus && favoriteButton}
                </div>
                {externalLinks.length > 0 && <ReadingMediaLinks key={`${contentUrl}:${sidebarExpanded}`}
                  links={externalLinks} title={renderedTitle} />}
              </div>
              <div role="tabpanel" id={`${sidebarContentId}-versions`} aria-labelledby={`${sidebarContentId}-versions-tab`}
                hidden={sidebarTab !== 'versions'} tabIndex={0}>
                {versionLinks ? <div className="host-reading-versions">
                  <h2>Versões da música</h2>
                  {versionLinks}
                </div> : <p>Nenhuma versão alternativa disponível.</p>}
                <ChartPopularity statistics={statistics} />
              </div>
              <div role="tabpanel" id={`${sidebarContentId}-artist`} aria-labelledby={`${sidebarContentId}-artist-tab`}
                hidden={sidebarTab !== 'artist'} tabIndex={0}>
                {!editing && artistRelations ? artistRelations : <p>Relações do artista indisponíveis.</p>}
              </div>
              <div role="tabpanel" id={`${sidebarContentId}-settings`} aria-labelledby={`${sidebarContentId}-settings-tab`}
                hidden={sidebarTab !== 'settings'} tabIndex={0}>
                {!editing && viewAddon?.ui && <AddonControlPanel addon={viewAddon} controller={controller} reading />}
              </div>
              {rankingDetails && <div role="tabpanel" id={`${sidebarContentId}-ranking`}
                aria-labelledby={`${sidebarContentId}-ranking-tab`} hidden={sidebarTab !== 'ranking'} tabIndex={0}>
                {rankingDetails}
              </div>}
            </div>
          </aside>
          <section className="host-article-section">
            {editing
              ? editorView ? <RenderedHtmlView html={editorView.html} /> : !editorError && <p role="status">Opening editor…</p>
              : editorView ? <p role="status">Atualizando cifra…</p>
                : !editorError && <RenderedHtmlView html={renderedView.html} />}
            {editorError && <p role="alert">{editorError}</p>}
          </section>
        </article>
      )}

      {!loading && !error && !renderedView && data && (
        <article className="host-article-card">
          {heroImage && (
            <figure className="host-article-hero-image">
              <img src={heroImage} alt={title} />
              <figcaption>{heroImageLabel}{data.originalimage?.width && data.originalimage?.height ? ` · ${data.originalimage.width} × ${data.originalimage.height}px` : ''}</figcaption>
            </figure>
          )}

          <header className="host-article-header">
            <span className="host-article-kicker">{textValue(data.source?.name) ?? 'Content'}</span>
            <h1>{title}</h1>
            {artistPortrait}
            <ChartPopularity statistics={statistics} />
            {favoriteButton}
            {versionLinks}
            {description && <p className="host-article-description">{description}</p>}
            {originalArticleUrl && (
              <a className="host-article-original-link" href={originalArticleUrl} target="_blank" rel="noreferrer">
                Open original article ↗
              </a>
            )}
          </header>
          {artistRelations}

          {contentText && (
            <section className="host-article-section" aria-label="Content">
              <pre className="host-article-fallback-content">{contentText}</pre>
            </section>
          )}

          {(sanitizedExtractHtml || extract) && (
            <section className="host-article-section" aria-labelledby="host-article-summary-title">
              <h2 id="host-article-summary-title">Summary</h2>
              {sanitizedExtractHtml
                ? <div className="host-article-extract" dangerouslySetInnerHTML={{ __html: sanitizedExtractHtml }} />
                : <p className="host-article-extract">{extract}</p>}
            </section>
          )}
        </article>
      )}

      {!renderedView && hasFallbackContent && (
        <article className="host-article-card">
          <header className="host-article-header">
            <span className="host-article-kicker">Compatible content</span>
            <h1>{result?.name ?? title}</h1>
            {favoriteButton}
            {versionLinks}
            {description && <p className="host-article-description">{description}</p>}
            <a className="host-article-original-link" href={contentUrl ?? '#'} target="_blank" rel="noreferrer">
              Open add-on content ↗
            </a>
          </header>
          <section className="host-article-section" aria-labelledby="host-article-fallback-title">
            <h2 id="host-article-fallback-title">Content</h2>
            <pre className="host-article-fallback-content">{fallbackContent}</pre>
          </section>
        </article>
      )}
    </section>
  );
}
