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
  const onNextPage = vi.fn();
  const onPageChange = vi.fn();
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
    const renderPage = (page: number) => act(async () => root.render(<>
      <input type="search" aria-label="Buscar músicas" />
      <SearchResultsTable query="" artistFilter="" albumFilter="" albums={[]} onAlbumChange={noop}
        categories={['Bossa Nova']} selectedCategories={['Bossa Nova']} onCategoryClick={noop} onCategoriesChange={noop}
        browsing results={results} errors={[]} loading={false} providerCount={1} page={page} pageSize={10}
        pageSizes={[10, 20]} canGoNext canGoPrevious keyboardActive onPageChange={onPageChange}
        onLastPage={noop} onPreviousPage={onPreviousPage} onNextPage={onNextPage} onPageSizeChange={noop}
        onClearSearch={noop} onShowShortcuts={noop} onArtistSearch={noop} />
    </>));

    await renderPage(2);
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
      if (layout === 'cards') {
        const last = container.querySelector<HTMLElement>('[data-result-index="1"]')!;
        press('ArrowUp', first);
        expect(onPreviousPage).toHaveBeenCalledOnce();
        await renderPage(1);
        expect(document.activeElement).toBe(last);
        press('ArrowDown', last);
        expect(onNextPage).toHaveBeenCalledOnce();
        await renderPage(2);
        expect(document.activeElement).toBe(first);
        Object.defineProperties(last, { offsetTop: { value: 80 }, offsetLeft: { value: 300 } });
        press('ArrowRight', first);
        expect(onPageChange).toHaveBeenCalledWith(3);
        await renderPage(3);
        expect(document.activeElement).toBe(first);
        onPreviousPage.mockClear();
      }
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
