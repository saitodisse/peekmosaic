import { useEffect, useMemo, useRef, useState } from 'react';
import { findArtist, normalize, rankRelated } from '../artist-recommendations';
import type { ArtistRanking, ArtistRecommendationsProvider, Profile, Related } from '../artist-recommendations';

const scoreFormat = new Intl.NumberFormat('pt-BR', { style: 'percent' });
const previewSize = 24;

function RecommendationPortrait({ artist }: { artist: Related }) {
  const [failedImage, setFailedImage] = useState<string>();
  const image = artist.image;
  const initials = artist.name.trim().split(/\s+/).slice(0, 2)
    .map((part) => Array.from(part)[0]).join('').toLocaleUpperCase('pt-BR');
  return <span className="host-recommendation-portrait" aria-hidden="true">
    {initials}
    {image && /^https?:\/\//i.test(image) && image !== failedImage && (
      <img src={image} alt="" loading="lazy" decoding="async" onError={() => setFailedImage(image)} />
    )}
  </span>;
}

interface ArtistRecommendationsProps {
  name: string;
  provider?: ArtistRecommendationsProvider;
  revision: number;
  ranking: ArtistRanking | null;
  query: string;
  onRankingChange: (ranking: ArtistRanking | null) => void;
  onArtistSearch: (name: string) => void;
}

export function ArtistRecommendations({ name, provider, revision, ranking, query, onRankingChange, onArtistSearch }: ArtistRecommendationsProps) {
  const [data, setData] = useState<{ hasArtists: boolean; profile?: Profile }>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const rankingHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (ranking) rankingHeading.current?.focus(); }, [ranking]);

  useEffect(() => {
    let active = true;
    setData(undefined);
    setFailed(false);
    if (!provider) return;
    void (async () => {
      const directory = await provider.directory();
      const artist = findArtist(directory, name);
      const profile = artist ? await provider.profile(artist.slug) : undefined;
      if (active) setData({ hasArtists: directory.length > 0, profile });
    })().catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt, name, provider, revision]);

  const profile = data?.profile;
  const related = useMemo(() => profile ? rankRelated(profile) : [], [profile]);
  const relatedTitle = 'Artistas mais relacionados';
  const referenceArtist = profile?.name ?? name;
  const words = normalize(query.trim()).split(/\s+/).filter(Boolean);
  const visibleRanks = related.filter(({ artist }) => words.every((word) => normalize(artist.name).includes(word)));
  return (<>
    {ranking && <section id="artist-ranking" className="host-search-results host-artist-ranking" aria-labelledby="artist-ranking-title">
      <div className="host-artist-ranking-header">
        <h2 id="artist-ranking-title" ref={rankingHeading} tabIndex={-1}>{relatedTitle} · {referenceArtist}</h2>
        <button type="button" className="host-ranking-toggle" onClick={() => onRankingChange(null)}>Remover filtro</button>
      </div>
      {!provider && <p>Ative o catálogo de cifras para carregar o ranking.</p>}
      {provider && !data && <p role="status">{failed ? 'Ranking indisponível.' : 'Carregando ranking…'}</p>}
      {data && <p role="status">
        {query.trim() ? `${visibleRanks.length} de ${related.length}` : related.length} {related.length === 1 ? 'artista no ranking' : 'artistas no ranking'}
        {query.trim() && ` para “${query.trim()}”`}.
      </p>}
      {data && !visibleRanks.length && <p>{query.trim() ? 'Nenhum artista corresponde à busca.' : 'O arquivo importado não tem dados para este ranking.'}</p>}
      {visibleRanks.length > 0 && <ol className="host-recommendation-list host-recommendation-ranking">
        {visibleRanks.map(({ artist, similarity, position }) => (
          <li key={artist.slug} value={position}>
            <button type="button" className="host-recommendation-artist" onClick={() => onArtistSearch(artist.name)}>{artist.name}</button>
            <span>{scoreFormat.format(similarity / 100)}</span>
          </li>
        ))}
      </ol>}
    </section>}
    {provider &&
    <aside className="host-artist-sidebar" aria-label={`Recomendações para ${name}`}>
      <header className="host-recommendation-header"><h2>Recomendações</h2></header>
      {failed && <p role="alert">Não foi possível carregar as recomendações.{' '}
        <button type="button" onClick={() => { setFailed(false); setAttempt((value) => value + 1); }}>Tentar novamente</button>
      </p>}
      {!failed && !data && <p role="status">Carregando recomendações…</p>}
      {data && !data.hasArtists && <p>Importe o arquivo artist-similarity.v1.json nas configurações do catálogo para ver as recomendações.</p>}
      {data && data.hasArtists && !profile && <p>O arquivo importado não tem um perfil para {name}.</p>}
      {profile && (
        <section aria-label="Artistas mais relacionados">
          <div className="host-recommendation-heading">
            <h3>{relatedTitle}</h3>
            {related.length > 0 && <button type="button" className="host-ranking-toggle" aria-label="Ver ranking de artistas relacionados"
              aria-pressed={ranking === 'related'} onClick={() => onRankingChange(ranking ? null : 'related')}>Ranking ↗</button>}
          </div>
          {related.length ? (
            <ul className="host-recommendation-gallery">{related.slice(0, previewSize).map(({ artist, similarity }) => (
              <li key={artist.slug}><button type="button" onClick={() => onArtistSearch(artist.name)}>
                <RecommendationPortrait artist={artist} />
                <span className="host-recommendation-name">
                  <strong>{artist.name}</strong>
                  <small>{scoreFormat.format(similarity / 100)}</small>
                </span>
              </button></li>
            ))}</ul>
          ) : <p>O arquivo não tem notas de similaridade para este artista.</p>}
        </section>
      )}
    </aside>}
  </>);
}
