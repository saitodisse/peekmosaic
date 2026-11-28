// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { CatalogArtwork } from './CatalogCards';

it('shows an artist portrait that arrives after the cover fails', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  const cover = 'https://fixtures.test/cover.jpg';
  const portrait = 'https://fixtures.test/portrait.jpg';

  try {
    await act(async () => root.render(<CatalogArtwork cover={cover} />));
    const image = container.querySelector('img')!;
    expect(image.getAttribute('src')).toBe(cover);
    await act(async () => image.dispatchEvent(new Event('error')));
    expect(container.querySelector('img')).toBeNull();

    await act(async () => root.render(<CatalogArtwork cover={cover} portrait={portrait} />));
    expect(container.querySelector('img')?.getAttribute('src')).toBe(portrait);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
