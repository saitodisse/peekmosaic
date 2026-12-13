import { useEffect, useRef, useState } from 'react';
import { truncateDescription } from '../search';
import type { SearchOrderOption, SearchProviderError, SearchResultRow } from '../search';
import { catalogueResultRoute, href, navigate, resultRoute } from '../router';
import { catalogueAlbum } from '../catalogue-albums';
import { catalogueCategories, catalogueCategory, categoryKey } from '../catalogue-categories';
import { CatalogArtist, CatalogArtwork, CatalogCard, CatalogCards, CatalogSong } from './CatalogCards';

const LAYOUT_STORAGE_KEY = 'addons:state:host:catalogue-layout:v1';
type CatalogueLayout = 'cards' | 'table';

const FIELD_LABELS: Record<string, string> = { song: 'Música', artist: 'Artista', versions: 'Versões' };
const ORDER_LABELS: Record<string, string> = { versionCount: 'Mais versões', allTimeViews: 'Mais acessadas', listAppearances: 'Mais presentes em listas', songTitle: 'Título da música' };

function readLayout(): CatalogueLayout {
  try {
    return localStorage.getItem(LAYOUT_STORAGE_KEY) === 'table' ? 'table' : 'cards';
  } catch {
    return 'cards';
  }
}

interface SearchResultsTableProps {
  query: string;
  artistFilter: string;
  albumFilter: string;
  albums: readonly { id: string; label: string }[];
  onAlbumChange: (album: string) => void;
  categories: readonly string[];
  selectedCategories: readonly string[];
  onCategoriesChange: (categories: string[]) => void;
  /** True while the table lists the catalogues instead of a search term. */
  browsing?: boolean;
  results: SearchResultRow[];
  errors: SearchProviderError[];
  loading: boolean;
  providerCount: number;
  page: number;
  pageSize: number;
  pageSizes: readonly number[];
  searchOrder?: string;
  searchOrderOptions?: readonly SearchOrderOption[];
  onSearchOrderChange?: (order: string) => void;
  keyboardActive?: boolean;
  canGoPrevious: boolean;
  canGoNext: boolean;
  onPageChange: (page: number) => void;
  onLastPage: () => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
  onPageSizeChange: (pageSize: number) => void;
  onClearSearch: () => void;
  onShowShortcuts: () => void;
  onArtistSearch: (artist: string) => void;
  focusResultUrl?: string | null;
  onResultFocused?: () => void;
}
export function SearchResultsTable({ query, artistFilter, albumFilter, albums, onAlbumChange, categories, selectedCategories, onCategoriesChange, browsing = false, results, errors, loading, providerCount, page, pageSize, pageSizes, searchOrder, searchOrderOptions, onSearchOrderChange, keyboardActive = false, canGoPrevious, canGoNext, onPageChange, onLastPage, onPreviousPage, onNextPage, onPageSizeChange, onClearSearch, onShowShortcuts, onArtistSearch, focusResultUrl, onResultFocused }: SearchResultsTableProps) {
  const [layout, setLayout] = useState(readLayout);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const catalogueRef = useRef<HTMLElement>(null);
  const resultRowsRef = useRef(new Map<number, HTMLElement>());
  const chooseLayout = (next: CatalogueLayout) => {
    setLayout(next);
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, next);
    } catch {
      // The current view still works when storage is blocked.
    }
  };
  const trackRow = (index: number, node: HTMLElement | null) => {
    if (node) resultRowsRef.current.set(index, node);
    else resultRowsRef.current.delete(index);
  };
  const pendingFocusRef = useRef<{ page: number; edge: 'first' | 'last'; sawLoading: boolean } | null>(null);
  const firstRowOnPageChangeRef = useRef<{ page: number; results: SearchResultRow[] } | null>(null);
  const proposedFields = results[0]?.displayFields;
  const displayFields = proposedFields && proposedFields.length >= 3 && results.every((result) => result.displayFields?.length === proposedFields.length
    && result.displayFields.every((field, index) => field.id === proposedFields[index]?.id && field.label === proposedFields[index]?.label))
    ? [
      ...proposedFields.filter((field) => field.id === 'song'),
      ...proposedFields.filter((field) => !['album', 'song', 'category'].includes(field.id)),
    ]
    : undefined;
  const listsSomething = Boolean(query) || browsing;
  const emptyMessage = providerCount === 0
    ? 'Ative um complemento em Configurações para ver as músicas.'
    : albumFilter ? 'Nenhuma música corresponde ao filtro de álbum.'
      : selectedCategories.length ? 'Nenhuma música nas categorias selecionadas.'
        : query ? 'Nenhum resultado encontrado.' : 'O catálogo está vazio.';
  const albumLabels = new Map(albums.map(({ id, label }) => [id, label]));
  const categoryOptions = catalogueCategories([...categories, ...selectedCategories]);
  const selectedCategoryKeys = new Set(selectedCategories.map(categoryKey));
  const soloCategory = selectedCategoryKeys.size === 1
    ? categoryOptions.find((category) => selectedCategoryKeys.has(categoryKey(category)))
    : undefined;

  useEffect(() => {
    const first = firstRowOnPageChangeRef.current;
    const firstRow = resultRowsRef.current.get(0);
    if (first && firstRow && !loading && page !== first.page && results !== first.results) {
      firstRow.focus();
      firstRowOnPageChangeRef.current = null;
    }
  }, [loading, page, results]);

  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending || page !== pending.page) return;
    if (loading) {
      pending.sawLoading = true;
      return;
    }
    if (!pending.sawLoading) return;
    const index = pending.edge === 'first' ? 0 : results.length - 1;
    if (index >= 0) resultRowsRef.current.get(index)?.focus();
    pendingFocusRef.current = null;
  }, [loading, page, results.length]);

  useEffect(() => {
    if (!focusResultUrl || loading) return;
    const resultIndex = results.findIndex((result) => result.url === focusResultUrl);
    if (resultIndex < 0) return;
    const row = resultRowsRef.current.get(resultIndex);
    if (!row) return;
    row.focus();
    onResultFocused?.();
  }, [focusResultUrl, loading, onResultFocused, results]);

  useEffect(() => {
    if (!keyboardActive) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target instanceof Element ? event.target : null;
      const activeRowIndex = Number(target?.closest<HTMLElement>('[data-result-index]')?.dataset.resultIndex);
      const activeRow = resultRowsRef.current.get(activeRowIndex);
      const verticalArrow = event.key === 'ArrowUp' || event.key === 'ArrowDown';
      if (verticalArrow && !activeRow) {
        const firstRow = resultRowsRef.current.get(0);
        if (firstRow && !loading && !event.defaultPrevented && !event.isComposing &&
          !document.querySelector('dialog[open], [aria-modal="true"]')) {
          event.preventDefault();
          firstRow.focus();
        }
        return;
      }
      if (target?.closest('.host-artist-sidebar, .host-catalog-category-filter, .host-artist-song-search')) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        onClearSearch();
        window.requestAnimationFrame(() => document.querySelector<HTMLInputElement>('#global-addon-search')?.focus());
        return;
      }

      if (event.key === 'Enter' && target?.closest('button, a')) return;

      const activeCard = layout === 'cards' ? activeRow : undefined;
      const horizontalArrow = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
      if (activeCard && (horizontalArrow || verticalArrow)) {
        event.preventDefault();
        if (loading) return;
        if (verticalArrow) {
          // Cards follow catalogue order down each column, then into the next column.
          const step = event.key === 'ArrowDown' ? 1 : -1;
          resultRowsRef.current.get(activeRowIndex + step)?.focus();
          return;
        }
        // Match the visible grid so keyboard movement also follows a responsive reflow.
        const direction = event.key === 'ArrowLeft' ? -1 : 1;
        let neighbor: HTMLElement | undefined;
        let nearestDistance = Infinity;
        let outerColumn = true;
        for (const card of resultRowsRef.current.values()) {
          const distance = (card.offsetLeft - activeCard.offsetLeft) * direction;
          if (distance <= 0) continue;
          outerColumn = false;
          if (card.offsetTop === activeCard.offsetTop && distance < nearestDistance) {
            neighbor = card;
            nearestDistance = distance;
          }
        }
        if (neighbor) {
          neighbor.focus();
          return;
        }
        if (!outerColumn || (direction < 0 ? !canGoPrevious : !canGoNext)) return;
      }

      if (event.key === 'Enter' && Number.isInteger(activeRowIndex) && activeRowIndex >= 0) {
        const result = results[activeRowIndex];
        if (result) {
          event.preventDefault();
          navigate(catalogueResultRoute(result));
        }
        return;
      }

      if ((horizontalArrow && (layout === 'table' || activeCard)) || ['Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) {
        if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
        event.preventDefault();
        if (loading) return;
        const staysOnPage = (['ArrowLeft', 'PageUp', 'Home'].includes(event.key) && page === 1)
          || (['ArrowRight', 'PageDown', 'End'].includes(event.key) && !canGoNext);
        if (staysOnPage) {
          firstRowOnPageChangeRef.current = null;
          resultRowsRef.current.get(0)?.focus();
          return;
        }
        pendingFocusRef.current = null;
        firstRowOnPageChangeRef.current = { page, results };
        if (event.key === 'End') { onLastPage(); return; }
        const destination = event.key === 'Home' ? 1
          : page + ({ ArrowLeft: -1, ArrowRight: 1, PageUp: -5, PageDown: 5 }[event.key] ?? 0);
        onPageChange(Math.max(1, destination));
        return;
      }

      if (!verticalArrow) return;
      if (loading) return;
      if (target?.closest('input, textarea, select, button, [contenteditable="true"]')) return;

      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      const nextRow = resultRowsRef.current.get(activeRowIndex + direction);
      if (nextRow) {
        nextRow.focus();
        return;
      }

      if (direction > 0 && canGoNext) {
        pendingFocusRef.current = { page: page + 1, edge: 'first', sawLoading: false };
        onNextPage();
      } else if (direction < 0 && canGoPrevious) {
        pendingFocusRef.current = { page: page - 1, edge: 'last', sawLoading: false };
        onPreviousPage();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [canGoNext, canGoPrevious, keyboardActive, layout, loading, onClearSearch, onPageChange, onLastPage, onNextPage, onPreviousPage, page, results]);

  const renderPagination = (ariaLabel: string) => (
    <nav className="host-catalog-pagination" aria-label={ariaLabel}>
      {canGoPrevious && <button type="button" onClick={onPreviousPage} disabled={loading} aria-label="Página anterior">‹ Anterior</button>}
      <span aria-current="page">Página {page}</span>
      <button className="host-catalog-primary" type="button" onClick={onNextPage} disabled={loading || !canGoNext} aria-label="Próxima página">
        Próxima ›
      </button>
    </nav>
  );

  const fieldFor = (result: SearchResultRow, id: string) => result.displayFields?.find((field) => field.id === id);
  const renderTitle = (result: SearchResultRow) => {
    const song = fieldFor(result, 'song');
    return <CatalogSong title={song?.value ?? result.name} href={href(catalogueResultRoute(result))} />;
  };
  const renderArtist = (result: SearchResultRow) => {
    const artist = fieldFor(result, 'artist')?.value;
    return artist && artist !== 'Unknown artist'
      ? <CatalogArtist artist={artist} onArtistSearch={onArtistSearch} />
      : null;
  };
  const renderVersions = (result: SearchResultRow) => {
    const versions = fieldFor(result, 'versions')?.value;
    if (!versions) return null;
    return <strong className="host-catalog-versions">{versions} {versions === '1' ? 'versão' : 'versões'}</strong>;
  };
  const renderSongDetails = (result: SearchResultRow) => {
    const album = catalogueAlbum(result);
    const category = catalogueCategory(result);
    return <>
      {category && <div className="host-catalog-detail host-catalog-category">
        <button type="button" aria-label={`Filtrar apenas ${category}`} onClick={() => {
          onCategoriesChange([category]);
        (headingRef.current ?? catalogueRef.current)?.focus();
        }}>{category}</button>
      </div>}
      {album?.title && <div className="host-catalog-detail">
        Álbum: {album.title}{album.year ? ` (${album.year})` : ''}
      </div>}
    </>;
  };
  const renderField = (result: SearchResultRow, id: string) => {
    if (id === 'name' || id === 'song') return <div className="host-catalog-song-cell"><CatalogArtwork result={result} />
      <div>{renderTitle(result)}{renderSongDetails(result)}{id === 'name' && <div className="host-catalog-detail">{result.sourceAddonName}</div>}</div>
    </div>;
    if (id === 'artist') return renderArtist(result) ?? '—';
    if (id === 'versions') return renderVersions(result) ?? '—';
    if (id === 'type') return <code>{result.type}</code>;
    if (id === 'id') return <code>{result.id}</code>;
    if (id === 'description') return truncateDescription(result.description);
    const field = fieldFor(result, id);
    return <>{field?.url ? <a href={href(resultRoute(field.url))}>{field.value}</a> : field?.value ?? '—'}{field?.detail && <div className="host-catalog-detail">{field.detail}</div>}</>;
  };
  const columns = displayFields ?? [
    { id: 'name', label: 'Resultado' },
    { id: 'type', label: 'Tipo' },
    { id: 'id', label: 'ID' },
    ...(results.some((result) => fieldFor(result, 'artist')) ? [{ id: 'artist', label: 'Artista' }] : []),
    ...(results.some((result) => fieldFor(result, 'versions')) ? [{ id: 'versions', label: 'Versões' }] : []),
    { id: 'description', label: 'Descrição' },
  ];
  const title = soloCategory ?? (query ? 'Resultados da busca' : 'Catálogo');
  const hasCatalogueHeading = Boolean(artistFilter) || layout === 'table';
  const showPagination = results.length > 0 || canGoPrevious || canGoNext;
  const catalogueCount = (
    <span role="status" className="host-catalog-count">
      {loading ? 'Carregando…' : `${results.length} ${results.length === 1 ? 'música' : 'músicas'}`}
    </span>
  );

  return (
    <section ref={catalogueRef} tabIndex={hasCatalogueHeading ? undefined : -1}
      className={`host-search-results is-${layout}${artistFilter ? '' : ' host-home-catalog'}`} lang="pt-BR" aria-label="Catálogo e resultados">
      {artistFilter ? (
        <div className="host-artist-catalog-heading">
          <h2 ref={headingRef} tabIndex={-1} className="host-artist-songs-title">{soloCategory ?? 'Músicas'}</h2>
          {listsSomething && catalogueCount}
        </div>
      ) : hasCatalogueHeading && <h1 ref={headingRef} tabIndex={-1}>{title}</h1>}
      {query && !artistFilter && <p className="host-catalog-description">Busca por “{query}”</p>}
      {!query && layout === 'table' && browsing && <p className="host-catalog-description">
        Todas as músicas publicadas ({providerCount} {providerCount === 1 ? 'complemento ativo' : 'complementos ativos'}).
      </p>}
      {listsSomething && (
        <div className={`host-catalog-toolbar${artistFilter ? ' is-artist-toolbar' : ''}`}>
          <div className="host-catalog-options host-catalog-filters" role="group" aria-label="Filtros do catálogo">
            {!artistFilter && catalogueCount}
            {artistFilter && (albums.length > 0 || albumFilter) && (
              <label className="host-search-page-size host-catalog-album-filter">
                <span>Álbum</span>
                <select value={albumFilter} onChange={(event) => onAlbumChange(event.target.value)}>
                  <option value="">Todos os álbuns</option>
                  {albumFilter && !albumLabels.has(albumFilter) && <option value={albumFilter}>Álbum indisponível</option>}
                  {albums.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                </select>
              </label>
            )}
            {categoryOptions.length > 0 && (
              <div className="host-catalog-category-controls">
                <details className="host-catalog-category-filter">
                  <summary>Categorias{soloCategory ? `: ${soloCategory}` : selectedCategories.length > 1 ? ` (${selectedCategories.length})` : ''}</summary>
                  <div className="host-catalog-category-options" role="group" aria-label="Categorias musicais">
                    {categoryOptions.map((category) => {
                      const key = categoryKey(category);
                      return (
                        <label key={key}>
                          <input type="checkbox" checked={selectedCategoryKeys.has(key)} onChange={(event) => {
                            const next = event.target.checked ? [...selectedCategories, category]
                              : selectedCategories.filter((selected) => categoryKey(selected) !== key);
                            onCategoriesChange(next);
                          }} />
                          {category}
                        </label>
                      );
                    })}
                  </div>
                </details>
                {selectedCategories.length > 0 && (
                  <button type="button" className="host-catalog-clear-categories" onClick={() => {
                    onCategoriesChange([]);
                    (headingRef.current ?? catalogueRef.current)?.focus({ preventScroll: true });
                  }}>Limpar categorias</button>
                )}
              </div>
            )}
            {Boolean(searchOrderOptions?.length) && (
              <label className="host-search-page-size host-catalog-sort">
                <span>Ordenar por</span>
                <select value={searchOrder} onChange={(event) => onSearchOrderChange?.(event.target.value)}>
                  <option value="">{artistFilter ? 'Título da música' : browsing ? 'Atualização recente' : 'Relevância'}</option>
                  {searchOrderOptions?.map(({ id, label }) => <option key={id} value={id}>{ORDER_LABELS[id] ?? label}</option>)}
                </select>
              </label>
            )}
            <label className="host-search-page-size host-catalog-page-size">
              <span>{artistFilter ? 'Por página' : 'Itens por página'}</span>
              <select aria-label="Itens por página" value={pageSize} onChange={(event) => onPageSizeChange(Number(event.target.value))}>
                {pageSizes.map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
            </label>
          </div>
          <div className="host-catalog-options host-catalog-actions">
            <div className="host-catalog-view-actions">
              <div className="host-catalog-layout" role="group" aria-label="Modo de exibição">
                <button type="button" aria-pressed={layout === 'cards'} onClick={() => chooseLayout('cards')}>Cards</button>
                <button type="button" aria-pressed={layout === 'table'} onClick={() => chooseLayout('table')}>Tabela</button>
              </div>
              <button type="button" aria-haspopup="dialog" aria-keyshortcuts="?" onClick={onShowShortcuts}>⌨ Atalhos</button>
            </div>
            {showPagination && renderPagination('Paginação do catálogo')}
          </div>
        </div>
      )}

      {errors.length > 0 && (
        <p role="status" className="host-catalog-error">
          {errors.length === 1 ? 'Um complemento não respondeu. ' : `${errors.length} complementos não responderam. `}
          {errors.map((error) => `${error.addonName} (${error.message})`).join(' · ')}
        </p>
      )}

      {results.length === 0 ? (
        <p className="host-catalog-empty">{loading ? 'Consultando complementos…' : emptyMessage}</p>
      ) : layout === 'cards' ? (
        <CatalogCards>
          {results.map((result, index) => (
            <CatalogCard key={result.key} data-result-index={index} tabIndex={-1}
              ref={(node) => trackRow(index, node)} aria-label={`Abrir ${result.name}`} aria-keyshortcuts="Enter"
              artwork={<CatalogArtwork result={result} />} song={renderTitle(result)} artist={renderArtist(result)}
              details={<>
                {renderSongDetails(result)}
                {!displayFields && result.description && <div className="host-catalog-detail">{truncateDescription(result.description)}</div>}
              </>}
              accessory={renderVersions(result)}
            />
          ))}
        </CatalogCards>
      ) : (
        <div className="host-catalog-table-wrap">
          <table className="host-catalog-table">
            <thead><tr>{columns.map((column) => <th className={`host-catalog-column-${column.id}`} scope="col" key={column.id}>{FIELD_LABELS[column.id] ?? column.label}</th>)}</tr></thead>
            <tbody>
              {results.map((result, index) => (
                <tr key={result.key} data-result-index={index} tabIndex={-1}
                  aria-label={`Abrir ${result.name}`} aria-keyshortcuts="Enter" className="host-search-result-row"
                  ref={(node) => trackRow(index, node)}
                  onClick={(event) => {
                    if (event.button === 0 && event.target instanceof Element && !event.target.closest('a, button')) navigate(catalogueResultRoute(result));
                  }}>
                  {columns.map((column) => (
                    <td className={`host-catalog-column-${column.id}`} key={column.id}>
                      {renderField(result, column.id)}
                      {column.id === 'versions' && <span className="host-catalog-chevron" aria-hidden="true">›</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {results.length > 8 && <div className="host-catalog-bottom">{renderPagination('Paginação no fim do catálogo')}</div>}
    </section>
  );
}
