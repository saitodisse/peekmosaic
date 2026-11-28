import { useEffect, useRef, useState } from 'react';
import { truncateDescription } from '../search';
import type { SearchOrderOption, SearchProviderError, SearchResultRow } from '../search';
import { href, navigate, resultRoute } from '../router';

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
  onArtistSearch: (artist: string) => void;
  focusResultUrl?: string | null;
  onResultFocused?: () => void;
}
export function SearchResultsTable({ query, artistFilter, browsing = false, results, errors, loading, providerCount, page, pageSize, pageSizes, searchOrder, searchOrderOptions, onSearchOrderChange, keyboardActive = false, canGoPrevious, canGoNext, onPageChange, onLastPage, onPreviousPage, onNextPage, onPageSizeChange, onClearSearch, onArtistSearch, focusResultUrl, onResultFocused }: SearchResultsTableProps) {
  const [layout, setLayout] = useState(readLayout);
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
      ...proposedFields.filter((field) => field.id !== 'album' && field.id !== 'song'),
    ]
    : undefined;
  const listsSomething = Boolean(query) || browsing;
  const emptyMessage = providerCount === 0
    ? 'Ative um complemento em Configurações para ver as músicas.'
    : query ? 'Nenhum resultado encontrado.' : 'O catálogo está vazio.';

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
      if (target?.closest('.host-artist-sidebar')) return;
      const searchField = target?.closest<HTMLInputElement>('#global-addon-search');

      if (event.key === 'Escape') {
        event.preventDefault();
        onClearSearch();
        window.requestAnimationFrame(() => document.querySelector<HTMLInputElement>('#global-addon-search')?.focus());
        return;
      }

      if (event.key === 'Enter' && target?.closest('button, a')) return;

      const activeRowIndex = Number(target?.closest<HTMLElement>('[data-result-index]')?.dataset.resultIndex);
      if (event.key === 'Enter' && Number.isInteger(activeRowIndex) && activeRowIndex >= 0) {
        const result = results[activeRowIndex];
        if (result) {
          event.preventDefault();
          const songUrl = result.displayFields?.find((field) => field.id === 'song')?.url ?? result.url;
          navigate(resultRoute(songUrl));
        }
        return;
      }

      if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) {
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

      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      if (loading) return;
      if (target?.closest('textarea, select, [contenteditable="true"]')) return;
      if (target?.closest('input') && !searchField) return;
      if (target?.closest('button')) return;

      event.preventDefault();
      const rows = [...resultRowsRef.current.entries()].sort(([left], [right]) => left - right).map(([, row]) => row);
      const activeIndex = Number.isInteger(activeRowIndex) && activeRowIndex >= 0 ? activeRowIndex : -1;
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      const nextIndex = activeIndex < 0 ? (direction > 0 ? 0 : rows.length - 1) : activeIndex + direction;

      if (nextIndex >= 0 && nextIndex < rows.length) {
        rows[nextIndex]?.focus();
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
  }, [canGoNext, canGoPrevious, keyboardActive, loading, onClearSearch, onPageChange, onLastPage, onNextPage, onPreviousPage, page, results]);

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
  const renderArtwork = (result: SearchResultRow) => {
    const src = fieldFor(result, 'artist')?.image || result.image;
    return (
      <span className="host-catalog-artwork" aria-hidden="true">
        <span>{result.emoji || '♫'}</span>
        {src && <img src={src} alt="" width={120} height={120} loading="lazy" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} />}
      </span>
    );
  };
  const renderTitle = (result: SearchResultRow) => {
    const song = fieldFor(result, 'song');
    return <a className="host-catalog-song" href={href(resultRoute(song?.url ?? result.url))}>{song?.value ?? result.name}</a>;
  };
  const renderArtist = (result: SearchResultRow) => {
    const artist = fieldFor(result, 'artist')?.value;
    return artist && artist !== 'Unknown artist'
      ? <button className="host-search-artist-filter" type="button" onClick={() => onArtistSearch(artist)} aria-label={`Ver músicas de ${artist}`}>{artist}</button>
      : null;
  };
  const renderVersions = (result: SearchResultRow) => {
    const versions = fieldFor(result, 'versions')?.value;
    if (!versions) return null;
    return <strong className="host-catalog-versions">{versions} {versions === '1' ? 'versão' : 'versões'}</strong>;
  };
  const renderField = (result: SearchResultRow, id: string) => {
    if (id === 'name') return <div className="host-catalog-song-cell">{renderArtwork(result)}<div>{renderTitle(result)}<div className="host-catalog-detail">{result.sourceAddonName}</div></div></div>;
    if (id === 'song') return <div className="host-catalog-song-cell">{renderArtwork(result)}{renderTitle(result)}</div>;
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
  const title = query ? 'Resultados da busca' : layout === 'cards' ? 'Catálogo de músicas' : 'Catálogo';
  const showPagination = results.length > 0 || canGoPrevious || canGoNext;

  return (
    <section className={`host-search-results is-${layout}`} lang="pt-BR" aria-label="Catálogo e resultados">
      <h1>{title}</h1>
      {query && <p className="host-catalog-description">{artistFilter ? `Músicas de “${artistFilter}”` : `Busca por “${query}”`}</p>}
      {!query && layout === 'table' && browsing && <p className="host-catalog-description">
        Todas as músicas publicadas ({providerCount} {providerCount === 1 ? 'complemento ativo' : 'complementos ativos'}).
      </p>}
      {listsSomething && (
        <div className="host-catalog-toolbar">
          <div className="host-catalog-options">
            <span role="status" className="host-catalog-count">
              {loading ? 'Carregando…' : `${results.length} ${results.length === 1 ? 'música' : 'músicas'}`}
            </span>
            {Boolean(searchOrderOptions?.length) && (
              <label className="host-search-page-size">
                <span>Ordenar por</span>
                <select value={searchOrder} onChange={(event) => onSearchOrderChange?.(event.target.value)}>
                  <option value="">{artistFilter ? 'Título da música' : browsing ? 'Atualização recente' : 'Relevância'}</option>
                  {searchOrderOptions?.map(({ id, label }) => <option key={id} value={id}>{ORDER_LABELS[id] ?? label}</option>)}
                </select>
              </label>
            )}
            <label className="host-search-page-size">
              <span>Itens por página</span>
              <select aria-label="Itens por página" value={pageSize} onChange={(event) => onPageSizeChange(Number(event.target.value))}>
                {pageSizes.map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
            </label>
          </div>
          <div className="host-catalog-options">
            <div className="host-catalog-layout" role="group" aria-label="Modo de exibição">
              <button type="button" aria-pressed={layout === 'cards'} onClick={() => chooseLayout('cards')}>Cards</button>
              <button type="button" aria-pressed={layout === 'table'} onClick={() => chooseLayout('table')}>Tabela</button>
            </div>
            <details className="host-catalog-shortcuts">
              <summary>⌨ Atalhos</summary>
              <p>Use ↑ e ↓ para escolher uma música e Enter para abrir. Use ← e → para trocar de página, Home e End para ir ao início ou ao fim, e Page Up e Page Down para avançar ou voltar cinco páginas. Esc limpa a busca.</p>
            </details>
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
        <ul className="host-catalog-grid">
          {results.map((result, index) => (
            <li className="host-catalog-card" key={result.key} data-result-index={index} tabIndex={-1}
              ref={(node) => trackRow(index, node)} aria-label={`Abrir ${result.name}`} aria-keyshortcuts="Enter">
              {renderArtwork(result)}
              <div className="host-catalog-card-text">
                {renderTitle(result)}
                {renderArtist(result)}
                {!displayFields && result.description && <div className="host-catalog-detail">{truncateDescription(result.description)}</div>}
              </div>
              {renderVersions(result)}
            </li>
          ))}
        </ul>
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
                    if (event.button === 0 && event.target instanceof Element && !event.target.closest('a, button')) navigate(resultRoute(fieldFor(result, 'song')?.url ?? result.url));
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
