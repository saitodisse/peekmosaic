import { Children, useState, type ComponentProps, type CSSProperties, type ReactNode } from 'react';

import type { SearchResultRow } from '../search';

export function CatalogArtwork({ result, cover, portrait }: { result?: SearchResultRow; cover?: string; portrait?: string }) {
  const [failedSources, setFailedSources] = useState<string[]>([]);
  const songImage = result?.displayFields?.find(({ id }) => id === 'song')?.image;
  const artistImage = result?.displayFields?.find(({ id }) => id === 'artist')?.image;
  const src = [cover, songImage, portrait, artistImage, result?.image]
    .find((url) => url && !failedSources.includes(url));
  return (
    <span className="host-catalog-artwork" aria-hidden="true">
      <span>{result?.emoji || '♫'}</span>
      {src && <img key={src} src={src} alt="" width={120} height={120} loading="lazy" referrerPolicy="no-referrer"
        onError={() => setFailedSources((failed) => [...failed, src])} />}
    </span>
  );
}

interface CatalogCardProps extends ComponentProps<'li'> {
  artwork: ReactNode;
  song: ReactNode;
  artist?: ReactNode;
  details?: ReactNode;
  accessory?: ReactNode;
}

export function CatalogCards({ children }: { children: ReactNode }) {
  return (
    <ul className="host-catalog-grid" style={{ '--song-count': Children.count(children), '--host-catalog-rows': Math.ceil(Children.count(children) / 2) } as CSSProperties}>
      {children}
    </ul>
  );
}

export function CatalogCard({ artwork, song, artist, details, accessory, ...itemProps }: CatalogCardProps) {
  return (
    <li className="host-catalog-card" {...itemProps}>
      {artwork}
      <div className="host-catalog-card-text">
        {song}
        {artist}
        {details}
      </div>
      {accessory}
    </li>
  );
}

export function CatalogSong({ title, href }: { title: string; href: string }) {
  return <a className="host-catalog-song" href={href}>{title}</a>;
}

export function CatalogArtist({ artist, onArtistSearch }: { artist: string; onArtistSearch: (artist: string) => void }) {
  return (
    <button type="button" className="host-search-artist-filter"
      aria-label={`Ver músicas de ${artist}`} onClick={() => onArtistSearch(artist)}>
      {artist}
    </button>
  );
}
