import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { fetchFullRanking, isRankingContribution, type FeaturedMeeting, type RankingItem, type RankingContribution } from '../repertorio-integration';
import { href, Link, meetingSongFromRoute, meetingSongRoute, navigate, ROUTES } from '../router';
import { httpUrl, type SearchResultRow } from '../search';
import { SearchResultPage } from './SearchResultPage';

type FindChart = (song: RankingItem, signal: AbortSignal) => Promise<SearchResultRow | null>;
type ViewerProps = Pick<ComponentProps<typeof SearchResultPage>,
  'fetchResource' | 'fetchLocalResource' | 'viewProvider' | 'viewAddon' | 'editorProvider' |
  'editRequested' | 'onEditChange' | 'onArtistSearch'>;

const RANKING_VIEW_KEY = 'peekmosaic:meeting-view';
const VOTERS_KEY = 'peekmosaic:meeting-voters';

function readPreference(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function savePreference(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Keep the current session usable without storage. */ }
}

function readUnknownSongs(key: string): string[] {
  try {
    const value: unknown = JSON.parse(readPreference(key) ?? '[]');
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
  } catch { return []; }
}

function VoterNames({ contributions }: { contributions: RankingContribution[] }) {
  const votes = [...new Set(contributions.filter(({ choice }) => choice === 'vote').map(({ name }) => name))];
  const vetos = [...new Set(contributions.filter(({ choice }) => choice === 'dislike').map(({ name }) => name))];
  return (
    <dl className="host-meeting-voters">
      <div className="host-meeting-votes"><dt>Votaram</dt><dd>{votes.join(', ') || '—'}</dd></div>
      <div className="host-meeting-vetos"><dt>Vetaram</dt><dd>{vetos.join(', ') || '—'}</dd></div>
    </dl>
  );
}

function UnknownButton({ marked, toggle }: { marked: boolean; toggle: () => void }) {
  return (
    <button className="host-meeting-unknown" type="button" data-unknown={marked}
      title={marked ? 'Habilitar música na sequência' : 'Desabilitar música na sequência'} onClick={toggle}>
      {marked ? 'Desabilitado' : 'Habilitado'}
    </button>
  );
}

export function MeetingRankingPage({ meeting, route, findChart, viewer }: {
  meeting: FeaturedMeeting;
  route: string;
  findChart: FindChart;
  viewer: ViewerProps;
}) {
  const [items, setItems] = useState<RankingItem[]>();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [table, setTable] = useState(() => readPreference(RANKING_VIEW_KEY) === 'table');
  const [showVoters, setShowVoters] = useState(() => readPreference(VOTERS_KEY) === 'show');
  const unknownKey = `peekmosaic:meeting-unknown:${meeting.rankingApiUrl}`;
  const [unknown, setUnknown] = useState(() => new Set(readUnknownSongs(unknownKey)));
  const [voters, setVoters] = useState<Map<string, RankingContribution[]>>();
  const [connectionError, setConnectionError] = useState(false);
  const pendingConnection = useRef<{ popup: Window; request: string } | null>(null);
  const repertorioOrigin = new URL(meeting.rankingApiUrl).origin;

  useEffect(() => {
    const receive = (event: MessageEvent<unknown>) => {
      const pending = pendingConnection.current;
      if (!pending || event.origin !== repertorioOrigin || event.source !== pending.popup) return;
      const message = event.data;
      if (!message || typeof message !== 'object' || !('type' in message) || message.type !== 'repertorio:ranking-contributions'
        || !('request' in message) || message.request !== pending.request || !('data' in message)) return;
      const data = message.data;
      if (!data || typeof data !== 'object' || !('meetingId' in data) || data.meetingId !== meeting.id
        || !('items' in data) || !Array.isArray(data.items)) return;
      const names = new Map<string, RankingContribution[]>();
      for (const item of data.items as unknown[]) {
        if (!item || typeof item !== 'object' || !('songId' in item) || typeof item.songId !== 'string'
          || !('contributions' in item) || !Array.isArray(item.contributions)) continue;
        names.set(item.songId, item.contributions.filter(isRankingContribution));
      }
      pendingConnection.current = null;
      pending.popup.close();
      setVoters(names);
      setConnectionError(false);
    };
    window.addEventListener('message', receive);
    return () => {
      window.removeEventListener('message', receive);
      pendingConnection.current?.popup.close();
      pendingConnection.current = null;
    };
  }, [meeting.id, repertorioOrigin]);

  const connectVoters = () => {
    const request = crypto.randomUUID();
    const url = new URL('/admin/peekmosaic', repertorioOrigin);
    url.search = new URLSearchParams({ origin: window.location.origin, meeting: meeting.id, request }).toString();
    pendingConnection.current?.popup.close();
    const popup = window.open(url.href, '_blank', 'popup,width=540,height=460');
    pendingConnection.current = popup ? { popup, request } : null;
    setConnectionError(!popup);
  };

  const voterConnection = (
    <>
      <button className="host-meeting-unknown" type="button" onClick={connectVoters}>
        {voters ? 'Atualizar nomes dos votos' : 'Consultar votos como administrador'}
      </button>
      {connectionError && <span role="alert">Permita a abertura da janela do Repertório.</span>}
    </>
  );

  const toggleUnknown = (id: string) => {
    const next = new Set(unknown);
    if (!next.delete(id)) next.add(id);
    setUnknown(next);
    savePreference(unknownKey, JSON.stringify([...next]));
  };

  const renderVoters = (id: string) => {
    const contributions = voters?.get(id);
    if (contributions) return <VoterNames contributions={contributions} />;
    return <span className="host-meeting-voter-unavailable">{voters ? 'Sem nomes nesta música.' : 'Consulta administrativa necessária.'}</span>;
  };

  useEffect(() => {
    const controller = new AbortController();
    void fetchFullRanking(meeting.rankingApiUrl, controller.signal).then(
      (ranking) => { if (!controller.signal.aborted) setItems(ranking); },
      (reason: Error) => { if (!controller.signal.aborted) setError(reason.message); },
    );
    return () => controller.abort();
  }, [attempt, meeting.rankingApiUrl]);

  const selection = meetingSongFromRoute(route);
  const index = items?.findIndex((item) => item.songId === selection?.songId) ?? -1;
  const song = items?.[index];
  const previous = index > 0 ? items?.slice(0, index).reverse().find((item) => !unknown.has(item.songId)) : undefined;
  const next = index >= 0 ? items?.slice(index + 1).find((item) => !unknown.has(item.songId)) : undefined;

  const openSong = (item: RankingItem) => (
    <Link to={meetingSongRoute(item.songId)} className="host-meeting-song">
      <MeetingArtistPortrait song={item} findChart={findChart} />
      <span className="host-meeting-song-name">
        <strong>{item.title}</strong>
        {(item.artist?.name || item.artistName) && <span>{item.artist?.name || item.artistName}</span>}
      </span>
      {!table && <span>{item.points} pts</span>}
      <span aria-hidden="true">›</span>
    </Link>
  );

  const markButton = (id: string) => <UnknownButton marked={unknown.has(id)} toggle={() => toggleUnknown(id)} />;

  if (error) return (
    <section className="host-meeting-page">
      <p role="alert">{error}</p>
      <button type="button" onClick={() => { setError(undefined); setAttempt(attempt + 1); }}>Tentar novamente</button>
    </section>
  );
  if (!items) return <p className="host-meeting-page" role="status">Carregando ranking…</p>;

  if (route === ROUTES.meeting) return (
    <section className="host-meeting-page" aria-labelledby="host-meeting-heading">
      <h1 id="host-meeting-heading">{meeting.name}</h1>
      <div className="host-meeting-view-controls">
        <button type="button" aria-pressed={!table} onClick={() => { setTable(false); savePreference(RANKING_VIEW_KEY, 'list'); }}>Lista</button>
        <button type="button" aria-pressed={table} onClick={() => { setTable(true); savePreference(RANKING_VIEW_KEY, 'table'); }}>Tabela</button>
        <label><input type="checkbox" checked={showVoters} onChange={(event) => {
          setShowVoters(event.target.checked);
          savePreference(VOTERS_KEY, event.target.checked ? 'show' : 'hide');
        }} /> Mostrar quem votou</label>
      </div>
      {showVoters && voterConnection}
      {items.length === 0 ? <p>O ranking ainda está vazio.</p> : table ? (
        <div className="host-meeting-table-scroll">
          <table className="host-meeting-table" aria-label="Ranking de músicas">
            <thead><tr><th scope="col">Pos.</th><th scope="col">Música</th><th scope="col">Pontos</th>
              <th scope="col">Repertório</th>{showVoters && <th scope="col">Votos e vetos</th>}</tr></thead>
            <tbody>{items.map((item) => (
              <tr key={item.songId} data-unknown={unknown.has(item.songId)}>
                <td>{item.position}</td><td>{openSong(item)}</td><td>{item.points}</td>
                <td>{markButton(item.songId)}</td>{showVoters && <td>{renderVoters(item.songId)}</td>}
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
        <ol className="host-meeting-songs" aria-label="Ranking de músicas">
          {items.map((item) => (
            <li key={item.songId} value={item.position} data-unknown={unknown.has(item.songId)}>
              <div className="host-meeting-song-card">
                {openSong(item)}
                {markButton(item.songId)}
              </div>
              {showVoters && <div className="host-meeting-song-meta">{renderVoters(item.songId)}</div>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
  if (!song || !selection) return (
    <section className="host-meeting-page">
      <p>Esta música não está no ranking do encontro.</p>
      <Link to={ROUTES.meeting}>← Voltar ao ranking</Link>
    </section>
  );

  const move = (direction: -1 | 1) => {
    const adjacent = direction === -1 ? previous : next;
    if (!adjacent || window.location.hash !== href(route)) return false;
    navigate(meetingSongRoute(adjacent.songId));
    return true;
  };

  return (
    <>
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
        </div>
      </section>
      <RankedChart key={song.songId} song={song} versionUrl={selection.versionUrl}
        findChart={findChart} viewer={viewer} onMove={move} />
    </>
  );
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

function RankedChart({ song, versionUrl, findChart, viewer, onMove }: {
  song: RankingItem;
  versionUrl?: string;
  findChart: FindChart;
  viewer: ViewerProps;
  onMove: (direction: -1 | 1) => boolean;
}) {
  const [chart, setChart] = useState<SearchResultRow | null>();
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void findChart(song, controller.signal).then(
      (result) => { if (!controller.signal.aborted) { setError(false); setChart(result); } },
      () => { if (!controller.signal.aborted) setError(true); },
    );
    return () => controller.abort();
  }, [findChart, song]);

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
      <h1>{song.title}</h1>
      {(song.artist?.name || song.artistName) && <p>{song.artist?.name || song.artistName}</p>}
      <p role="status">{error ? 'Não foi possível consultar o catálogo de cifras.'
        : chart === null ? 'Cifra indisponível no catálogo deste aparelho.' : 'Buscando cifra…'}</p>
    </section>
  );

  const contentUrl = versionUrl ?? chart.url;
  return <SearchResultPage {...viewer} key={contentUrl} contentUrl={contentUrl} result={chart} ready
    backRoute={ROUTES.meeting} backLabel="← Voltar ao ranking" onBackToResults={() => navigate(ROUTES.meeting)}
    versionRoute={(url) => meetingSongRoute(song.songId, url)}
    onMoveBetweenResults={onMove} />;
}
