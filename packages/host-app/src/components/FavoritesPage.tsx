import { useEffect, useState } from 'react';
import { formatTranspose, type ContentReadingDetails, type ContentViewProvider } from '../content-view';
import { listFavorites, type FavoriteChart } from '../favorites-store';
import { Link, resultRoute } from '../router';

type FavoritesPageProps = {
  viewProvider?: ContentViewProvider;
  onArtistSearch: (artist: string) => void;
};

function FavoriteRow({ favorite, viewProvider, onArtistSearch }: FavoritesPageProps & { favorite: FavoriteChart }) {
  const { title, url } = favorite;
  const [details, setDetails] = useState<ContentReadingDetails>();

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

  return (
    <tr>
      <td>
        {artist && artist !== '—' && artist !== 'Unknown artist' ? (
          <button
            type="button"
            className="host-search-artist-filter"
            aria-label={`Ver músicas de ${artist}`}
            onClick={() => onArtistSearch(artist)}
          >{artist}</button>
        ) : artist}
      </td>
      <td><Link to={resultRoute(url, true)}>{song}</Link></td>
      <td>{key && transpose !== undefined ? `${key} (${transpose})` : key ?? transpose ?? '—'}</td>
      <td>{typeof fontSize === 'number' && Number.isFinite(fontSize) && fontSize > 0 ? `${fontSize} px` : '—'}</td>
    </tr>
  );
}

export function FavoritesPage({ viewProvider, onArtistSearch }: FavoritesPageProps) {
  const [favorites, setFavorites] = useState<FavoriteChart[]>();
  const [readFailed, setReadFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void listFavorites().then((saved) => {
      if (active) setFavorites(saved);
    }, () => {
      if (active) setReadFailed(true);
    });
    return () => { active = false; };
  }, []);

  return (
    <section className="host-search-results host-favorites-page" aria-labelledby="favorites-heading">
      <h1 id="favorites-heading">Favoritas</h1>
      {readFailed ? <p role="alert">Não foi possível carregar as cifras favoritas.</p>
        : !favorites ? <p role="status">Carregando cifras favoritas…</p>
        : favorites.length === 0 ? <p>Você ainda não marcou nenhuma cifra como favorita.</p>
        : (
          <div className="host-favorites-table">
            <table aria-labelledby="favorites-heading">
              <thead>
                <tr>
                  <th scope="col">Artista</th>
                  <th scope="col">Música</th>
                  <th scope="col">Tom (transpose)</th>
                  <th scope="col">Tamanho da fonte</th>
                </tr>
              </thead>
              <tbody>
                {favorites.map((favorite) => (
                  <FavoriteRow key={favorite.url} favorite={favorite} viewProvider={viewProvider} onArtistSearch={onArtistSearch} />
                ))}
              </tbody>
            </table>
          </div>
        )}
    </section>
  );
}
