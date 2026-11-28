import type { AddonInstance } from "@addons-poc/protocol";
import { Link, ROUTES } from "../router";

interface HeaderProps {
  addons: AddonInstance[];
  searchValue: string;
  searchDisabled?: boolean;
  searching?: boolean;
  activePage?: 'home' | 'favorites' | 'settings';
  searchLabel?: string;
  onSearchValueChange: (value: string) => void;
  onSearch: (value: string) => void;
  onClearSearch: () => void;
  onBrandNavigate: () => void;
  onSettingsNavigate?: () => void;
}

export function Header({
  addons,
  searchValue,
  searchDisabled = false,
  searching = false,
  activePage,
  searchLabel = "Buscar música ou artista",
  onSearchValueChange,
  onSearch,
  onClearSearch,
  onBrandNavigate,
  onSettingsNavigate,
}: HeaderProps) {
  const errorCount = addons.filter((addon) => addon.status === "error").length;

  return (
    <header className="host-site-header" lang="pt-BR">
      <div className="host-header-inner">
        <a
          className="host-brand"
          href={ROUTES.home}
          aria-label="PeekMosaic, início"
          onClick={(event) => {
            if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onBrandNavigate();
          }}
        >
          <picture>
            <source srcSet="/logos/peek-olhos-dark.svg" media="(prefers-color-scheme: dark)" />
            <img src="/logos/peek-olhos-light.svg" alt="" width="80" height="35" />
          </picture>
          <span>PeekMosaic</span>
        </a>

        <form
          className="host-header-search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            onSearch(searchValue);
          }}
        >
          <label htmlFor="global-addon-search" className="host-visually-hidden">
            {searchLabel}
          </label>
          <div className="host-header-search-field">
            <input
              id="global-addon-search"
              name="global-addon-search"
              className="host-header-search-input"
              type="search"
              autoComplete="on"
              value={searchValue}
              onChange={(event) => {
                const value = event.target.value;
                onSearchValueChange(value);
                if (!value) onClearSearch();
              }}
              placeholder={searchLabel}
              aria-keyshortcuts="Enter Escape"
              disabled={searchDisabled}
            />
            <button
              type="submit"
              className="host-header-search-submit"
              aria-label="Buscar"
              title="Buscar"
              disabled={searchDisabled}
              data-searching={searching || undefined}
            >
              {searching ? "Buscando…" : "Buscar"}
            </button>
          </div>
        </form>

        <div className="host-header-actions">
          <nav aria-label="Navegação principal" className="host-header-nav">
            <Link to={ROUTES.home} className="host-header-link" aria-current={activePage === 'home' ? 'page' : undefined}>Início</Link>
            <Link to={ROUTES.favorites} className="host-header-link" aria-current={activePage === 'favorites' ? 'page' : undefined}>
              <span aria-hidden="true">☆</span> Favoritas
            </Link>
            <Link to={ROUTES.settings} onNavigate={onSettingsNavigate} className="host-header-link" aria-current={activePage === 'settings' ? 'page' : undefined}>
              Configurações{errorCount > 0 && <span className="host-addon-status-error" aria-label={`${errorCount} complementos com erro`}>({errorCount})</span>}
            </Link>
          </nav>
        </div>
      </div>
      <div id="host-reading-status" />
    </header>
  );
}
