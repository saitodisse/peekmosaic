import type { SearchResultRow } from './search';

export function catalogueAlbum(result: SearchResultRow) {
  const field = result.displayFields?.find(({ id }) => id === 'album');
  const title = field?.value.trim();
  if (title && title !== '—') {
    return { id: `title:${title.normalize('NFC').toLocaleLowerCase('pt-BR')}`, title, year: field?.detail };
  }
  if (field?.image) return { id: `cover:${field.image}` };
  return undefined;
}

export function filterCatalogueAlbum(results: SearchResultRow[], album: string) {
  return album ? results.filter((result) => catalogueAlbum(result)?.id === album) : results;
}

export function catalogueAlbumOptions(results: readonly SearchResultRow[]) {
  const albums = new Map<string, { title?: string; song: string }>();
  const compare = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { numeric: true });
  for (const result of results) {
    const album = catalogueAlbum(result);
    if (!album) continue;
    const previous = albums.get(album.id);
    if (!previous || compare(result.name, previous.song) < 0) {
      albums.set(album.id, { title: album.title, song: result.name });
    }
  }
  return [...albums].map(([id, { title, song }]) => ({ id, label: title ?? `Capa sem título · ${song}` }))
    .sort((a, b) => Number(a.id.startsWith('cover:')) - Number(b.id.startsWith('cover:')) || compare(a.label, b.label));
}
