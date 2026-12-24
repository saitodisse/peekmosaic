import { useEffect, useMemo, useState } from 'react';
import { formatTranspose, type ContentReadingDetails, type ContentViewProvider } from '../content-view';
import { listFavorites, type FavoriteChart } from '../favorites-store';
import { href, Link, ROUTES, resultRoute } from '../router';
import { fetchSearchResultDetails, httpUrl, type SearchResultRow, type SearchResultStructuredPayload } from '../search';
import { CatalogArtist, CatalogArtwork, CatalogCard, CatalogCards, CatalogSong } from './CatalogCards';

type FavoritesPageProps = {
  viewProvider?: ContentViewProvider;
  results: readonly SearchResultRow[];
  fetchResource: typeof fetch;
  ready: boolean;
  onArtistSearch: (artist: string) => void;
};

function favoriteMetadata(data: SearchResultStructuredPayload, url: string) {
  const versions = Array.isArray(data.contentVersions) ? data.contentVersions : [];
  const version = versions.find((item) => item?.current === true) ?? versions.find((item) => httpUrl(item?.url) === url);
  const playable = data.playableVersion;
  const playableLabel = playable && typeof playable === 'object' && 'label' in playable ? playable.label : undefined;
  const work = data.musicalWork;
  return {
    version: [version?.label, playableLabel].find((label): label is string => typeof label === 'string' && !!label.trim())?.trim(),
    cover: httpUrl(data.source?.imageUrl) ?? httpUrl(data.thumbnail?.source) ?? httpUrl(data.originalimage?.source),
    portrait: work && typeof work === 'object' && 'artistImage' in work ? httpUrl(work.artistImage) : undefined,
  };
}

function FavoriteCard({ favorite, result, viewProvider, fetchResource, ready, onArtistSearch }: Omit<FavoritesPageProps, 'results'> & {
  favorite: FavoriteChart;
  result?: SearchResultRow;
}) {
  const { title, url } = favorite;
  const [details, setDetails] = useState<ContentReadingDetails>();
  const [metadata, setMetadata] = useState<ReturnType<typeof favoriteMetadata>>();

  useEffect(() => {
    if (!ready) return;
    const request = new AbortController();
    void fetchSearchResultDetails(url, (metadataUrl) => fetchResource(metadataUrl, { signal: request.signal }))
      .then(({ body }) => {
        if (!request.signal.aborted) setMetadata(favoriteMetadata(body, url));
      }, () => undefined);
    return () => request.abort();
  }, [fetchResource, ready, url]);

  useEffect(() => {
    let active = true;
    setDetails(undefined);
    void Promise.resolve().then(() => viewProvider?.readingDetails?.({ url })).then((result) => {
      if (active) setDetails(result);
    }, () => undefined);
    return () => { active = false; };
  }, [url, viewProvider]);

  const separator = title.lastIndexOf(' — ');
  const artist = typeof details?.artist === 'string' ? details.artist : separator < 0 ? '—' : title.slice(separator + 3);
  const song = typeof details?.title === 'string' ? details.title : separator < 0 ? title : title.slice(0, separator);
  const key = typeof details?.key === 'string' ? details.key : undefined;
  const { fontSize, transposeNumber } = details ?? {};
  const transpose = typeof transposeNumber === 'number' && Number.isInteger(transposeNumber)
    ? formatTranspose(transposeNumber)
    : undefined;

  const tuning = key && transpose !== undefined ? `${key} (${transpose})` : key ?? transpose;
  const hasFontSize = typeof fontSize === 'number' && Number.isFinite(fontSize) && fontSize > 0;

  return (
    <CatalogCard
      artwork={<CatalogArtwork result={result} cover={metadata?.cover} portrait={metadata?.portrait} />}
      song={<CatalogSong title={song} href={href(resultRoute(url, true))} />}
      artist={artist && artist !== '—' && artist !== 'Unknown artist'
        ? <CatalogArtist artist={artist} onArtistSearch={onArtistSearch} /> : null}
      details={(metadata?.version || tuning || hasFontSize) && (
        <dl className="host-favorite-reading">
          {metadata?.version && <div><dt>Versão</dt><dd>{metadata.version}</dd></div>}
          {tuning && <div><dt>Tom</dt><dd>{tuning}</dd></div>}
          {hasFontSize && <div><dt>Fonte</dt><dd>{fontSize} px</dd></div>}
        </dl>
      )}
    />
  );
}

export function FavoritesPage({ viewProvider, results, fetchResource, ready, onArtistSearch }: FavoritesPageProps) {
  const [favorites, setFavorites] = useState<FavoriteChart[]>();
  const [readFailed, setReadFailed] = useState(false);
  const resultsByUrl = useMemo(() => new Map(results.map((result) => [result.url, result])), [results]);

  useEffect(() => {
    let active = true;
    const refresh = () => void listFavorites().then((saved) => {
      if (active) setFavorites(saved);
    }, () => {
      if (active) setReadFailed(true);
    });
    refresh();
    window.addEventListener('peekmosaic:backup-restored', refresh);
    return () => {
      active = false;
      window.removeEventListener('peekmosaic:backup-restored', refresh);
    };
  }, []);

  return (
    <section className="host-search-results is-cards host-favorites-page" aria-labelledby="favorites-heading">
      <header className="host-favorites-heading">
        <h1 id="favorites-heading">Favoritas</h1>
        {!!favorites?.length && (
          <span className="host-catalog-count">
            {favorites.length} {favorites.length === 1 ? 'cifra salva' : 'cifras salvas'}
          </span>
        )}
      </header>
      {readFailed ? <p className="host-catalog-error" role="alert">Não foi possível carregar as cifras favoritas.</p>
        : !favorites ? <p className="host-catalog-empty" role="status">Carregando cifras favoritas…</p>
        : favorites.length === 0 ? (
          <div className="host-catalog-empty host-favorites-empty">
            <p>Você ainda não marcou nenhuma cifra como favorita.</p>
            <Link to={ROUTES.home} className="host-header-link">Ver catálogo</Link>
          </div>
        ) : (
          <CatalogCards>
            {favorites.map((favorite) => (
              <FavoriteCard key={favorite.url} favorite={favorite} result={resultsByUrl.get(favorite.url)}
                viewProvider={viewProvider} fetchResource={fetchResource} ready={ready} onArtistSearch={onArtistSearch} />
            ))}
          </CatalogCards>
        )}
    </section>
  );
}
