import { useEffect, useState, type ComponentProps } from 'react';
import { fetchFullRanking, type FeaturedMeeting, type RankingItem } from '../repertorio-integration';
import { href, Link, meetingSongFromRoute, meetingSongRoute, navigate, ROUTES } from '../router';
import { type SearchResultRow } from '../search';
import { SearchResultPage } from './SearchResultPage';

type FindChart = (song: RankingItem, signal: AbortSignal) => Promise<SearchResultRow | null>;
type ViewerProps = Pick<ComponentProps<typeof SearchResultPage>,
  'fetchResource' | 'fetchLocalResource' | 'viewProvider' | 'viewAddon' | 'editorProvider' |
  'editRequested' | 'onEditChange' | 'onArtistSearch'>;

export function MeetingRankingPage({ meeting, route, findChart, viewer }: {
  meeting: FeaturedMeeting;
  route: string;
  findChart: FindChart;
  viewer: ViewerProps;
}) {
  const [items, setItems] = useState<RankingItem[]>();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);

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
  const previous = items?.[index - 1];
  const next = items?.[index + 1];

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
      {items.length === 0 ? <p>O ranking ainda está vazio.</p> : (
        <ol className="host-meeting-songs" aria-label="Ranking de músicas">
          {items.map((item) => (
            <li key={item.songId} value={item.position}>
              <Link to={meetingSongRoute(item.songId)} className="host-meeting-song">
                <span>
                  <strong>{item.title}</strong>
                  {(item.artist?.name || item.artistName) && <span>{item.artist?.name || item.artistName}</span>}
                </span>
                <span>{item.points} pts</span>
                <span aria-hidden="true">›</span>
              </Link>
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
      <nav className="host-meeting-navigation" aria-label="Navegação pelo ranking">
        <Link to={ROUTES.meeting}>← Ranking</Link>
        <span>{song.position} de {items.length}</span>
        {previous && <Link to={meetingSongRoute(previous.songId)} aria-label={`Anterior: ${previous.title}`}>‹ Anterior</Link>}
        {next && <Link to={meetingSongRoute(next.songId)} aria-label={`Próxima: ${next.title}`}>Próxima ›</Link>}
      </nav>
      <RankedChart key={song.songId} song={song} versionUrl={selection.versionUrl}
        findChart={findChart} viewer={viewer} onMove={move} />
    </>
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
