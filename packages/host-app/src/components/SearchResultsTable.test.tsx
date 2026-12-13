// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { SearchResultsTable } from './SearchResultsTable';

it('focuses the first catalogue result with either vertical arrow from outside the list', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const onPreviousPage = vi.fn();
  const noop = () => {};
  const results = ['Wave', 'Corcovado'].map((name) => ({
    key: name, id: name, name, type: 'chart', url: `https://example.org/${name}`,
    description: '', sourceAddonId: 'catalogue', sourceAddonName: 'Catálogo',
    sourceManifestUrl: 'https://example.org/manifest.json',
  }));
  const press = (key: string, target: EventTarget) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };

  try {
    await act(async () => root.render(<>
      <input type="search" aria-label="Buscar músicas" />
      <SearchResultsTable query="" artistFilter="" albumFilter="" albums={[]} onAlbumChange={noop}
        categories={['Bossa Nova']} selectedCategories={['Bossa Nova']} onCategoriesChange={noop}
        browsing results={results} errors={[]} loading={false} providerCount={1} page={2} pageSize={10}
        pageSizes={[10, 20]} canGoNext canGoPrevious keyboardActive onPageChange={noop}
        onLastPage={noop} onPreviousPage={onPreviousPage} onNextPage={noop} onPageSizeChange={noop}
        onClearSearch={noop} onShowShortcuts={noop} onArtistSearch={noop} />
    </>));

    const tableButton = [...container.querySelectorAll('button')].find(button => button.textContent === 'Tabela')!;
    for (const layout of ['cards', 'table']) {
      if (layout === 'table') await act(async () => tableButton.click());
      expect(container.querySelector('h1')?.textContent).toBe(layout === 'table' ? 'Bossa Nova' : undefined);
      const first = container.querySelector<HTMLElement>('[data-result-index="0"]')!;
      const outsideTargets = [
        document.body,
        container.querySelector('input[type="search"]')!,
        container.querySelector('summary')!,
        container.querySelector('select')!,
        tableButton,
      ];

      for (const key of ['ArrowUp', 'ArrowDown']) {
        for (const target of outsideTargets) {
          (target as HTMLElement).focus();
          expect(press(key, target)).toBe(true);
          expect(document.activeElement).toBe(first);
        }
      }
      expect(onPreviousPage).not.toHaveBeenCalled();
    }

    const first = container.querySelector<HTMLElement>('[data-result-index="0"]')!;
    const second = container.querySelector<HTMLElement>('[data-result-index="1"]')!;
    press('ArrowDown', first);
    expect(document.activeElement).toBe(second);
    press('ArrowUp', second);
    expect(document.activeElement).toBe(first);
    press('ArrowUp', first);
    expect(onPreviousPage).toHaveBeenCalledOnce();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    localStorage.removeItem('addons:state:host:catalogue-layout:v1');
    vi.unstubAllGlobals();
  }
});
