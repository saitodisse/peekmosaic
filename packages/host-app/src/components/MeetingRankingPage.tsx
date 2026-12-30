import { markChange } from '../backup-changes';
import type { ChartDraftLookup } from '../preferred-chart-version';
import { collectMeetingLyrics } from '../meeting-lyrics';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type ComponentProps } from 'react';
import { fetchFullRanking, integrationOptions, readRepertorioToken, isRankingContribution, localRepertorioOrigin, REPERTORIO_AUTH_EVENT, REPERTORIO_ORIGIN_KEY, REPERTORIO_TOKEN_KEY, type FeaturedMeeting, type RankingItem, type RankingContribution } from '../repertorio-integration';
import { chooserNamesBySong } from '../integration-ranking';
import { href, Link, meetingSongFromRoute, meetingSongRoute, navigate, ROUTES } from '../router';
import { httpUrl, type SearchResultRow } from '../search';
import { MeetingInvite, type MeetingQrLink } from './MeetingInvite';
import { SearchResultPage } from './SearchResultPage';

type FindChart = (song: Pick<RankingItem, 'songId' | 'title' | 'artist' | 'artistName'>, signal: AbortSignal) => Promise<SearchResultRow | null>;
type ResolvePreferredVersion = (url: string, signal: AbortSignal) => Promise<string>;
type ViewerProps = Pick<ComponentProps<typeof SearchResultPage>,
  'fetchResource' | 'fetchLocalResource' | 'viewProvider' | 'viewAddon' | 'editorProvider' |
  'editRequested' | 'onEditChange' | 'onArtistSearch'>;

const RANKING_VIEW_KEY = 'peekmosaic:meeting-view';
const VOTERS_KEY = 'peekmosaic:meeting-voters';
const TRANSPOSE_DELAY_MS = 1_000;

function readPreference(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function savePreference(key: string, value: string) {
  try { localStorage.setItem(key, value); if (!key.startsWith('peekmosaic:meeting-contributions:')) markChange(key); } catch { /* Keep the current session usable without storage. */ }
}

function clearLegacyChooserCache() {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
      .filter((key): key is string => key?.startsWith('peekmosaic:meeting-contributions:') === true);
    for (const key of keys) localStorage.removeItem(key);
  } catch { /* Cached names are ignored even when storage is unavailable. */ }
}

function VoterNames({ names }: { names: string[] }) {
  return (
    <dl className="host-meeting-voters">
      <div className="host-meeting-votes"><dt>Votaram</dt><dd>{names.join(', ') || '—'}</dd></div>
    </dl>
  );
}

function ReadingChoosers({ names }: { names: string[] }) {
  if (!names.length) return null;
  const list = names.join(', ');
  return <details className="host-reading-choosers">
    <summary><span><strong>Escolha de:</strong> {list}</span></summary>
    <p>{list}</p>
  </details>;
}

type MeetingProps = {
  meeting: FeaturedMeeting;
  onEnded?: () => void;
  onConnection?: (connected: boolean | undefined) => void;
  route: string;
  findChart: FindChart;
  resolvePreferredVersion?: ResolvePreferredVersion;
  drafts?: ChartDraftLookup;
  viewer: ViewerProps;
  meetingQr?: MeetingQrLink;
};

export function MeetingRankingPage(props: MeetingProps) {
  const origin = new URL(props.meeting.rankingApiUrl).origin;
  const readCode = new URL(props.meeting.rankingUrl).pathname.match(/^\/r\/([a-zA-Z0-9_-]{20,40})$/)?.[1];
  const { onConnection, onEnded } = props;
  const rankingRevision = useRef<string | undefined>(undefined);
  const liveSnapshot = useRef<string | undefined>(undefined);
  const frame = useRef<HTMLIFrameElement>(null);
  const [round, setRound] = useState<number>();
  const [visible, show] = useState(false);
  const [refresh, update] = useState(0);
  const [ended, setEnded] = useState(false);
  const routeSongId = meetingSongFromRoute(props.route)?.songId;
  const observedRouteSongId = useRef(routeSongId);
  const autoRouteSongId = useRef<string | undefined>(undefined);
  const manualSelection = useRef(routeSongId ? { songId: routeSongId, at: Date.now() } : undefined);
  useEffect(() => {
    if (observedRouteSongId.current === routeSongId) return;
    observedRouteSongId.current = routeSongId;
    if (!routeSongId) return;
    if (autoRouteSongId.current === routeSongId) {
      autoRouteSongId.current = undefined;
      return;
    }
    manualSelection.current = { songId: routeSongId, at: Date.now() };
  }, [routeSongId]);
  useEffect(() => {
    if (!readCode) return;
    let timer: number;
    function watch() {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => onConnection?.(false), 9000);
    }
    watch();
    function receive(event: MessageEvent) {
      if (event.origin !== origin || !frame.current || event.source !== frame.current.contentWindow) return;
      const data = event.data;
      if (data?.type === 'repertorio-ended') {
        setEnded(true);
        onEnded?.();
        return;
      }
      if (data?.type !== 'repertorio-live') return;
      if (Number.isSafeInteger(data.round)) setRound(data.round);
      watch();
      onConnection?.(true);
      show(data.active === true);
      const nextSnapshot = JSON.stringify([data.revision, data.round, data.id, data.active, data.playedAt]);
      const nextRevision = Number.isSafeInteger(data.revision) ? String(data.revision) : undefined;
      const snapshotChanged = liveSnapshot.current !== undefined && liveSnapshot.current !== nextSnapshot;
      const revisionChanged = nextRevision !== undefined && rankingRevision.current !== undefined
        && rankingRevision.current !== nextRevision;
      if (snapshotChanged || revisionChanged) update(n => n + 1);
      liveSnapshot.current = nextSnapshot;
      if (nextRevision !== undefined) rankingRevision.current = nextRevision;
      if (typeof data.winner !== 'string' || !/^[a-f0-9-]{36}$/i.test(data.winner)
        || !data.playedAt || data.now - data.playedAt > 120000) return;
      const manual = manualSelection.current;
      if (manual && Date.now() - manual.at < 120000 && manual.songId !== data.winner) return;
      const key = 'played:' + data.id;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
      update(n => n + 1);
      if (routeSongId !== data.winner) autoRouteSongId.current = data.winner;
      navigate(meetingSongRoute(data.winner));
    }
    window.addEventListener('message', receive);
    return () => {
      window.clearTimeout(timer);
      onConnection?.(undefined);
      window.removeEventListener('message', receive);
    };
  }, [origin, readCode, routeSongId, onConnection, onEnded]);
  return <>
    <MeetingContent key={props.meeting.rankingApiUrl} {...props} refresh={refresh} round={round} active={visible} ended={ended}
      markManualSelection={songId => { manualSelection.current = { songId, at: Date.now() }; }} />
    {readCode && <iframe ref={frame} title="Votação ao vivo" aria-hidden={!visible} tabIndex={visible ? 0 : -1}
      className="host-live-screen" data-active={visible} referrerPolicy="no-referrer"
      src={origin + '/live/' + readCode + '?origin=' + encodeURIComponent(location.origin)} />}
  </>;
}

function MeetingContent({ meeting, onEnded, route, findChart, resolvePreferredVersion, drafts, viewer, meetingQr, refresh, round, active, ended, markManualSelection }: MeetingProps & { refresh: number; round?: number; active: boolean; ended: boolean; markManualSelection: (songId: string) => void }) {
  const [items, setItems] = useState<RankingItem[]>();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [table, setTable] = useState(() => readPreference(RANKING_VIEW_KEY) === 'table');
  const [showVoters, setShowVoters] = useState(() => readPreference(VOTERS_KEY) === 'show');
  const [voters, setVoters] = useState<Map<string, string[]> | undefined>();
  const [connectionError, setConnectionError] = useState(false);
  const [lyricsStatus, setLyricsStatus] = useState('');
  const [syncingLyrics, setSyncingLyrics] = useState(false);
  const pendingConnection = useRef<{
    popup: Window; request: string; controller: AbortController; generation: number; total?: number; collected?: number; monitor: number;
  } | null>(null);
  const rankingGeneration = useRef(0);
  const [transposeStatus, setTransposeStatus] = useState<{ songId: string; text: string; failed?: boolean }>();
  const transposeTimers = useRef(new Map<string, number>());
  const queuedTranspose = useRef(new Map<string, number>());
  const transposeWrites = useRef(Promise.resolve());
  const [playbackFailed, setPlaybackFailed] = useState(false);
  const playbackWrites = useRef(Promise.resolve());
  const lyricsSources = useRef({ findChart, drafts, fetchLocalResource: viewer.fetchLocalResource, viewProvider: viewer.viewProvider });
  useEffect(() => {
    lyricsSources.current = { findChart, drafts, fetchLocalResource: viewer.fetchLocalResource, viewProvider: viewer.viewProvider };
  }, [findChart, drafts, viewer.fetchLocalResource, viewer.viewProvider]);
  const rankingLayout = useRef<HTMLDivElement>(null);
  const showRankingQr = Boolean(meetingQr && items && !error && route === ROUTES.meeting);
  useLayoutEffect(() => {
    const layout = rankingLayout.current;
    const header = layout?.closest('.host-app-shell')?.querySelector('.host-site-header');
    if (!layout || !header || !showRankingQr) return;

    const update = () => layout.style.setProperty('--meeting-header-height', `${header.getBoundingClientRect().height}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    return () => observer.disconnect();
  }, [showRankingQr]);
  const repertorioOrigin = new URL(meeting.rankingApiUrl).origin;
  const localConductor = localRepertorioOrigin() === repertorioOrigin && window.location.port === '5280';

  useEffect(() => {
    const authorizationChanged = () => {
      rankingGeneration.current++;
      setVoters(undefined);
      clearLegacyChooserCache();
      setAttempt(value => value + 1);
    };
    const storageChanged = (event: StorageEvent) => {
      if (event.key === null || event.key === REPERTORIO_TOKEN_KEY || event.key === REPERTORIO_ORIGIN_KEY) authorizationChanged();
    };
    window.addEventListener(REPERTORIO_AUTH_EVENT, authorizationChanged);
    window.addEventListener('storage', storageChanged);
    return () => {
      window.removeEventListener(REPERTORIO_AUTH_EVENT, authorizationChanged);
      window.removeEventListener('storage', storageChanged);
    };
  }, []);
  useEffect(() => { if (ended) { setVoters(undefined); clearLegacyChooserCache(); } }, [ended]);
  useEffect(() => () => clearLegacyChooserCache(), []);

  const [sending, setSending] = useState(false);
  const [liveStatus, setLiveStatus] = useState('');
  useEffect(() => {
    if (!liveStatus) return;
    const timer = window.setTimeout(() => setLiveStatus(''), 8000);
    return () => window.clearTimeout(timer);
  }, [liveStatus]);

  const canRemove = Boolean(readRepertorioToken(repertorioOrigin));
  async function removeSong(item: RankingItem) {
    if (!canRemove || !round || sending) return;
    const artist = item.artist?.name || item.artistName;
    const name = artist ? item.title + ' — ' + artist : item.title;
    if (!window.confirm(`Excluir “${name}” do encontro “${meeting.name}” para todos? Os votos e as reações dessa música serão apagados.`)) return;
    setSending(true);
    try {
      const options = integrationOptions(repertorioOrigin, AbortSignal.timeout(10000));
      const response = await fetch(meeting.rankingApiUrl + '/remove-song', {
        ...options, method: 'POST', headers: { ...options.headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ songId: item.songId, round, confirmed: true }),
      });
      const result = await response.json();
      if (!response.ok || result.removedSongId !== item.songId) {
        setLiveStatus(result.error?.message ?? 'Não foi possível excluir a música.');
        return;
      }
      setVoters(current => {
        if (!current) return undefined;
        const next = new Map(current);
        next.delete(item.songId);
        return next.size ? next : undefined;
      });
      setLiveStatus(`“${item.title}” excluída do encontro.`);
      setAttempt(value => value + 1);
    } catch {
      setLiveStatus('Sem resposta do encontro. Confira o ranking antes de tentar novamente.');
    } finally {
      setSending(false);
    }
  }

  async function sendLive(action: 'round' | 'start' | 'end') {
    if (!round || sending || (active && action !== 'end')) return;
    if (action === 'end' && !window.confirm(`Encerrar “${meeting.name}” para todos? Os links serão desativados e o histórico ficará em Arquivados.`)) return;
    setSending(true);
    setLiveStatus('');
    try {
      const options = integrationOptions(repertorioOrigin, AbortSignal.timeout(10000));
      const response = await fetch(meeting.rankingApiUrl + '/live', {
        ...options, method: 'POST', headers: { ...options.headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, round }),
      });
      const result = await response.json();
      if (!response.ok) {
        setLiveStatus(result.error?.message ?? 'Não foi possível iniciar. Confira a conexão com o encontro.');
        return;
      }
      if (action === 'end') {
        onEnded?.();
        return;
      }
      setLiveStatus(action === 'round' ? `Rodada ${result.round} de escolhas iniciada.` : 'Votação iniciada.');
    } catch {
      setLiveStatus('Sem resposta do encontro. Confira o painel antes de tentar novamente.');
    } finally {
      setSending(false);
    }
  }

  const writeConductor = useCallback(async (songId: string, update: { transpose: number } | { playing: true }) => {
    try {
      const url = `${repertorioOrigin}/api/v1/conductor/${encodeURIComponent(meeting.id)}/${encodeURIComponent(songId)}`;
      const response = await fetch(url, {
        method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(update),
      });
      return response.ok;
    } catch {
      return false;
    }
  }, [meeting.id, repertorioOrigin]);

  const sendTranspose = useCallback((songId: string, transpose: number, retry = false) => {
    if (!localConductor || !Number.isInteger(transpose) || Math.abs(transpose) > 11) return;
    if (!retry && queuedTranspose.current.get(songId) === transpose) return;
    queuedTranspose.current.set(songId, transpose);
    clearTimeout(transposeTimers.current.get(songId));
    const timer = window.setTimeout(() => {
      transposeTimers.current.delete(songId);
      transposeWrites.current = transposeWrites.current.then(async () => {
        if (queuedTranspose.current.get(songId) !== transpose) return;
        const failed = !await writeConductor(songId, { transpose });
        if (queuedTranspose.current.get(songId) === transpose) {
          setTransposeStatus({ songId, failed, text: failed
            ? 'Tom não enviado. Verifique a conexão administrativa e tente novamente.'
            : `Tom do encontro atualizado (${transpose > 0 ? '+' : ''}${transpose}).` });
        }
      });
    }, TRANSPOSE_DELAY_MS);
    transposeTimers.current.set(songId, timer);
  }, [localConductor, writeConductor]);

  useEffect(() => {
    const receive = (event: MessageEvent<unknown>) => {
      const pending = pendingConnection.current;
      if (!pending || pending.generation !== rankingGeneration.current
        || event.origin !== repertorioOrigin || event.source !== pending.popup) return;
      const message = event.data;
      if (!message || typeof message !== 'object' || !('type' in message)
        || !('request' in message) || message.request !== pending.request) return;
      if (message.type === 'repertorio:ranking-lyrics-result' && pending.total !== undefined
        && 'saved' in message && typeof message.saved === 'number' && 'failed' in message) {
        setLyricsStatus(message.failed
          ? `Envio interrompido. ${message.saved} cifras gravadas. Abra a conexão para tentar novamente.`
          : pending.collected === 0
            ? 'Nenhuma cifra do ranking foi encontrada no catálogo local deste navegador.'
            : `${message.saved} de ${pending.total} cifras sincronizadas ao Repertório.`);
        setSyncingLyrics(false);
        clearInterval(pending.monitor);
        pendingConnection.current = null;
        pending.popup.close();
        return;
      }
      if (message.type !== 'repertorio:ranking-contributions' || !('data' in message)
        || pending.total !== undefined) return;
      const data = message.data;
      if (!data || typeof data !== 'object' || !('meetingId' in data) || data.meetingId !== meeting.id
        || !('items' in data) || !Array.isArray(data.items)) return;
      const chooserSources: { songId: string; contributions: RankingContribution[] }[] = [];
      const songs: { songId: string; title: string; artistName?: string }[] = [];
      for (const item of data.items as unknown[]) {
        if (!item || typeof item !== 'object' || !('songId' in item) || typeof item.songId !== 'string'
          || !('contributions' in item) || !Array.isArray(item.contributions)) continue;
        const contributions = item.contributions.filter(isRankingContribution).map(({ name, choice }) => ({ name, choice }));
        chooserSources.push({ songId: item.songId, contributions });
        if ('title' in item && typeof item.title === 'string') {
          songs.push({ songId: item.songId, title: item.title,
            artistName: 'artistName' in item && typeof item.artistName === 'string' ? item.artistName : undefined });
        }
      }
      const names = chooserNamesBySong(chooserSources, true);
      setVoters(names.size ? names : undefined);
      setConnectionError(false);
      if (!('acceptsChartRecords' in data) || data.acceptsChartRecords !== true) {
        clearInterval(pending.monitor);
        pendingConnection.current = null;
        pending.popup.close();
        setSyncingLyrics(false);
        setLyricsStatus('Esta instância do Repertório ainda não recebe cifras completas.');
        return;
      }
      pending.total = songs.length;
      setLyricsStatus(`Lendo cifras locais: 0 de ${songs.length}.`);
      const { findChart, drafts, fetchLocalResource, viewProvider } = lyricsSources.current;
      const signal = pending.controller.signal;
      void collectMeetingLyrics(songs, findChart, fetchLocalResource, signal,
        (done) => setLyricsStatus(`Lendo cifras locais: ${done} de ${songs.length}.`),
        localConductor ? async (url) => (await viewProvider?.readingDetails?.({ url }))?.transposeNumber : undefined, drafts)
        .then((items) => {
          if (signal.aborted) return;
          pending.collected = items.length;
          setLyricsStatus(`Enviando ${items.length} cifras ao Repertório…`);
          pending.popup.postMessage({
            type: 'peekmosaic:ranking-lyrics', request: pending.request, items,
          }, repertorioOrigin);
        }).catch(() => {
          if (signal.aborted) return;
          clearInterval(pending.monitor);
          pendingConnection.current = null;
          pending.popup.close();
          setSyncingLyrics(false);
          setLyricsStatus('Falha ao preparar as cifras. Abra a conexão para tentar novamente.');
        });
    };
    window.addEventListener('message', receive);
    return () => {
      window.removeEventListener('message', receive);
      const pending = pendingConnection.current;
      if (pending) {
        clearInterval(pending.monitor);
        pending.controller.abort();
        pending.popup.close();
      }
      pendingConnection.current = null;
    };
  }, [localConductor, meeting.id, repertorioOrigin]);

  const connectVoters = () => {
    const request = crypto.randomUUID();
    const url = new URL('/admin/peekmosaic', repertorioOrigin);
    url.search = new URLSearchParams({ origin: window.location.origin, meeting: meeting.id, request }).toString();
    const popup = window.open(url.href, '_blank', 'popup,width=540,height=460');
    setConnectionError(!popup);
    if (!popup) return;
    const controller = new AbortController();
    const monitor = window.setInterval(() => {
      if (!popup.closed) return;
      clearInterval(monitor);
      controller.abort();
      pendingConnection.current = null;
      setSyncingLyrics(false);
      setLyricsStatus('Conexão encerrada. Abra novamente para sincronizar as cifras.');
    }, 500);
    pendingConnection.current = { popup, request, controller, generation: rankingGeneration.current, monitor };
    setSyncingLyrics(true);
    setLyricsStatus('Aguardando a conexão administrativa…');
  };

  const voterConnection = (
    <>
      <button className="host-meeting-action" type="button" onClick={connectVoters} disabled={syncingLyrics}>
        {voters ? 'Atualizar votos e sincronizar cifras' : 'Conectar como administrador e sincronizar cifras'}
      </button>
      {error && <span role="alert">{error} Tentando novamente…</span>}
      {lyricsStatus && <span role="status">{lyricsStatus}</span>}
      {connectionError && <span role="alert">Permita a abertura da janela do Repertório.</span>}
    </>
  );

  const renderVoters = (id: string) => {
    const names = voters?.get(id);
    if (names) return <VoterNames names={names} />;
    return <span className="host-meeting-voter-unavailable">{voters ? 'Sem nomes nesta música.' : 'Consulta administrativa necessária.'}</span>;
  };

  useEffect(() => {
    const controller = new AbortController();
    const generation = ++rankingGeneration.current;
    let retry: number | undefined;
    setVoters(undefined);
    clearLegacyChooserCache();
    const load = async () => {
      try {
        const ranking = await fetchFullRanking(meeting.rankingApiUrl,
          AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]));
        if (controller.signal.aborted || generation !== rankingGeneration.current) return;
        const names = chooserNamesBySong(ranking, Boolean(readRepertorioToken(repertorioOrigin)));
        setVoters(names.size ? names : undefined);
        setError(undefined);
        setItems(ranking);
      } catch (reason) {
        if (controller.signal.aborted || generation !== rankingGeneration.current) return;
        setVoters(undefined);
        clearLegacyChooserCache();
        setError(reason instanceof Error ? reason.message : 'Falha ao atualizar o ranking.');
        retry = window.setTimeout(load, 10000);
      }
    };
    void load();
    return () => { controller.abort(); window.clearTimeout(retry); };
  }, [attempt, meeting.rankingApiUrl, refresh, repertorioOrigin]);

  const selection = meetingSongFromRoute(route);
  const index = items?.findIndex((item) => item.songId === selection?.songId) ?? -1;
  const song = items?.[index];
  const playingSongId = song?.songId;
  useEffect(() => {
    setPlaybackFailed(false);
    if (!playingSongId) return;
    const useToken = Boolean(readRepertorioToken(repertorioOrigin));
    if (!useToken && !localConductor) return;
    let superseded = false;
    playbackWrites.current = playbackWrites.current.then(async () => {
      if (superseded) return;
      try {
        let ok: boolean;
        if (useToken) {
          const options = integrationOptions(repertorioOrigin, AbortSignal.timeout(10000));
          const response = await fetch(meeting.rankingApiUrl + '/playback', {
            ...options, method: 'POST', headers: { ...options.headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({ songId: playingSongId }),
          });
          ok = response.ok;
        } else {
          ok = await writeConductor(playingSongId, { playing: true });
        }
        if (!superseded) setPlaybackFailed(!ok);
      } catch {
        if (!superseded) setPlaybackFailed(true);
      }
    });
    return () => { superseded = true; };
  }, [localConductor, meeting.rankingApiUrl, playingSongId, repertorioOrigin, writeConductor]);
  const previous = index > 0 ? items?.[index - 1] : undefined;
  const next = index >= 0 ? items?.[index + 1] : undefined;

  const openSong = (item: RankingItem) => (
    <Link to={meetingSongRoute(item.songId)} className="host-meeting-song" onClick={() => markManualSelection(item.songId)}>
      <MeetingArtistPortrait song={item} findChart={findChart} />
      <span className="host-meeting-song-name">
        <strong>{item.title}</strong>
        {(item.artist?.name || item.artistName) && <span>{item.artist?.name || item.artistName}</span>}
      </span>
      {!table && <span className="host-meeting-song-points">{item.points} pts</span>}
      <span aria-hidden="true">›</span>
    </Link>
  );

  const qr = route === ROUTES.meeting && meetingQr && <MeetingInvite link={meetingQr} />;

  if (error && !items) return (
    <section className="host-meeting-page">
      {qr}
      <p role="alert">{error}</p>
      <button type="button" onClick={() => { setError(undefined); setAttempt(attempt + 1); }}>Tentar novamente</button>
    </section>
  );
  if (!items) return <section className="host-meeting-page">{qr}<p role="status">Carregando ranking…</p></section>;

  if (route === ROUTES.meeting) return (
    <div ref={rankingLayout} className="host-meeting-ranking-layout">
      {meetingQr && <div className="host-meeting-ranking-qr"><MeetingInvite link={meetingQr} inline /></div>}
      <section className="host-meeting-page" aria-labelledby="host-meeting-heading">
        <header className="host-meeting-ranking-header">
          <h1 id="host-meeting-heading">{meeting.name}</h1>
          <div className="host-meeting-view-controls">
            <div className="host-meeting-view-picker" role="group" aria-label="Visualização do ranking">
              <button type="button" aria-pressed={!table} onClick={() => { setTable(false); savePreference(RANKING_VIEW_KEY, 'list'); }}>Lista</button>
              <button type="button" aria-pressed={table} onClick={() => { setTable(true); savePreference(RANKING_VIEW_KEY, 'table'); }}>Tabela</button>
            </div>
            <label><input type="checkbox" checked={showVoters} onChange={(event) => {
              setShowVoters(event.target.checked);
              savePreference(VOTERS_KEY, event.target.checked ? 'show' : 'hide');
            }} /> Mostrar quem votou</label>
          </div>
          <div className="host-meeting-ranking-sync">
            <div className="host-meeting-live-actions">
              <button type="button" disabled={sending || active || !round} onClick={() => void sendLive('round')}>
                Nova rodada de escolhas
              </button>
              <button type="button" disabled={sending || active || !round} onClick={() => void sendLive('start')}>
                Votar na próxima música
              </button>
            </div>
            <span className="host-meeting-live-status" aria-live="polite">
              {sending ? 'Enviando…' : !round ? 'Conectando ao encontro…' : liveStatus}
            </span>
            <a href={`${repertorioOrigin}/admin`} target="_blank" rel="noopener noreferrer">
              Administrar repertório ↗
            </a>
            {voterConnection}
          </div>
        </header>
        {items.length === 0 ? <p>O ranking ainda está vazio.</p> : table ? (
          <div className="host-meeting-table-scroll">
            <table className="host-meeting-table" aria-label="Ranking de músicas">
              <thead><tr><th scope="col">Pos.</th><th scope="col">Música</th><th scope="col">Pontos</th>
                {canRemove && <th scope="col">Ação</th>}</tr></thead>
              <tbody>{items.map((item) => (
                <tr key={item.songId}>
                  <td className="host-meeting-rank-number">{item.position}</td>
                  <td className="host-meeting-track-cell">
                    {openSong(item)}
                    {showVoters && <div className="host-meeting-song-meta">{renderVoters(item.songId)}</div>}
                  </td>
                  <td className="host-meeting-song-points">{item.points}</td>
                  {canRemove && <td><button type="button" className="host-meeting-action host-meeting-remove"
                    disabled={sending || !round} aria-label={`Excluir ${item.title} do encontro`}
                    onClick={() => void removeSong(item)}>Excluir</button></td>}
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : (
          <ol className="host-meeting-songs" aria-label="Ranking de músicas" role="list">
            {items.map((item) => (
              <li key={item.songId} value={item.position}>
                <span className="host-meeting-rank-number" aria-label={`Posição ${item.position}`}>{item.position}</span>
                {openSong(item)}
                {showVoters && <div className="host-meeting-song-meta">{renderVoters(item.songId)}</div>}
              </li>
            ))}
          </ol>
        )}
        <button type="button" className="host-end-meeting" disabled={sending || !round} onClick={() => void sendLive('end')}>
          Encerrar encontro
        </button>
      </section>
    </div>
  );
  if (!song || !selection) return (
    <section className="host-meeting-page">
      {qr}
      <p>Esta música não está no ranking do encontro.</p>
      <Link to={ROUTES.meeting}>← Voltar ao ranking</Link>
    </section>
  );

  const move = (direction: -1 | 1) => {
    const adjacent = direction === -1 ? previous : next;
    if (!adjacent || window.location.hash !== href(route)) return false;
    markManualSelection(adjacent.songId);
    navigate(meetingSongRoute(adjacent.songId));
    return true;
  };

  const rankingDetails = (
    <section className="host-meeting-song-summary" aria-label="Resumo da música no ranking">
      <nav className="host-meeting-navigation" aria-label="Navegação pelo ranking">
        <Link to={ROUTES.meeting} className="host-meeting-rank-back">Voltar ao ranking</Link>
        <div className="host-meeting-pager">
          {previous && <Link to={meetingSongRoute(previous.songId)} className="host-meeting-previous"
            aria-label={`Anterior: ${previous.title}`}><span aria-hidden="true">←</span> Anterior</Link>}
          <span className="host-meeting-position"><strong>{song.position}</strong> de {items.length}</span>
          {next && <Link to={meetingSongRoute(next.songId)} className="host-meeting-next"
            aria-label={`Próxima: ${next.title}`}>Próxima <span aria-hidden="true">→</span></Link>}
        </div>
      </nav>
      <div className="host-meeting-summary-details">
        <strong className="host-meeting-score">{song.points} <small>pontos</small></strong>
        {voters && renderVoters(song.songId)}
        {voterConnection}
        {playbackFailed && <span role="alert">Não foi possível sincronizar a música com os convidados.</span>}
        {transposeStatus?.songId === song.songId && (
          <div role="status">
            {transposeStatus.text}
            {transposeStatus.failed && <button type="button" className="host-meeting-action" onClick={() => {
              const value = queuedTranspose.current.get(song.songId);
              if (value !== undefined) sendTranspose(song.songId, value, true);
            }}>Reenviar tom</button>}
          </div>
        )}
      </div>
    </section>
  );
  return <RankedChart key={song.songId} song={song} chooserNames={voters?.get(song.songId)} versionUrl={selection.versionUrl}
    findChart={findChart} resolvePreferredVersion={resolvePreferredVersion} viewer={viewer} onMove={move} rankingDetails={rankingDetails} sendTranspose={sendTranspose} />;
}

function MeetingArtistPortrait({ song, findChart }: { song: RankingItem; findChart: FindChart }) {
  const repertorioImage = httpUrl(song.artist?.imageUrl);
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const [catalogueImage, setCatalogueImage] = useState<string>();
  const artistName = song.artist?.name || song.artistName;
  const remoteImage = repertorioImage && !failedImages.includes(repertorioImage) ? repertorioImage : undefined;

  useEffect(() => {
    if (remoteImage || !artistName) return;
    const controller = new AbortController();
    void findChart(song, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      const image = result?.displayFields?.find(({ id }) => id === 'artist')?.image;
      setCatalogueImage(httpUrl(image));
    }, () => { /* The portrait is optional when the catalogue is unavailable. */ });
    return () => controller.abort();
  }, [artistName, findChart, remoteImage, song]);

  const src = remoteImage ?? (catalogueImage && !failedImages.includes(catalogueImage) ? catalogueImage : undefined);
  return (
    <span className="host-meeting-portrait" aria-hidden="true">
      {src && <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
        width={48} height={48} onError={() => setFailedImages((images) => [...images, src])} />}
    </span>
  );
}

function RankedChart({ song, chooserNames, versionUrl, findChart, resolvePreferredVersion, viewer, onMove, rankingDetails, sendTranspose }: {
  song: RankingItem;
  chooserNames?: string[];
  versionUrl?: string;
  findChart: FindChart;
  resolvePreferredVersion?: ResolvePreferredVersion;
  viewer: ViewerProps;
  rankingDetails: ReactNode;
  sendTranspose: (songId: string, transpose: number) => void;
  onMove: (direction: -1 | 1) => boolean;
}) {
  const [chart, setChart] = useState<{ row: SearchResultRow; preferredUrl: string } | null>();
  const [error, setError] = useState(false);
  const onReadingTranspose = useCallback((transpose: number) => {
    sendTranspose(song.songId, transpose);
  }, [sendTranspose, song.songId]);

  useEffect(() => {
    const controller = new AbortController();
    void findChart(song, controller.signal).then(async (row) => {
      const preferredUrl = row && !versionUrl && resolvePreferredVersion
        ? await resolvePreferredVersion(row.url, controller.signal).catch(() => row.url)
        : row?.url;
      if (!controller.signal.aborted) {
        setError(false);
        setChart(row && preferredUrl ? { row, preferredUrl } : null);
      }
    },
      () => { if (!controller.signal.aborted) setError(true); },
    );
    return () => controller.abort();
  }, [findChart, resolvePreferredVersion, song, versionUrl]);

  useEffect(() => {
    if (chart && !error) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, button, [contenteditable]')) return;
      if (onMove(event.key === 'ArrowLeft' ? -1 : 1)) event.preventDefault();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [chart, error, onMove]);

  if (error || !chart) return (
    <section className="host-meeting-page">
      {rankingDetails}
      <h1>{song.title}</h1>
      {(song.artist?.name || song.artistName) && <p>{song.artist?.name || song.artistName}</p>}
      <p role="status">{error ? 'Não foi possível consultar o catálogo de cifras.'
        : chart === null ? 'Cifra indisponível no catálogo deste aparelho.' : 'Buscando cifra…'}</p>
    </section>
  );

  const contentUrl = versionUrl ?? chart.preferredUrl;
  return <SearchResultPage {...viewer} key={contentUrl} contentUrl={contentUrl} result={chart.row} ready
    backRoute={ROUTES.meeting} backLabel="← Voltar ao ranking" onBackToResults={() => navigate(ROUTES.meeting)}
    versionRoute={(url) => meetingSongRoute(song.songId, url)}
    rankingDetails={rankingDetails}
    readingOverlay={chooserNames?.length ? <ReadingChoosers names={chooserNames} /> : undefined}
    onReadingTranspose={versionUrl || contentUrl !== chart.row.url ? undefined : onReadingTranspose} onMoveBetweenResults={onMove} />;
}
