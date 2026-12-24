// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { syncBackup } from './repertorio-backup';
import { disconnectRepertorio, saveRepertorioOrigin } from './repertorio-integration';
import { markChange } from './backup-changes';

vi.mock('./favorites-store', () => ({ listFavorites: async () => [] }));
vi.mock('./brand-audio', () => ({ readBrandAudio: async () => null }));

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

it('limits credentials to the selected origin, merges by date and syncs removals', async () => {
  const origin = 'http://localhost:5290';
  const token = 'x'.repeat(40);
  saveRepertorioOrigin(origin, token);
  const key = 'addons:state:chords-editor:draft:one';
  const draft = (time: number) => JSON.stringify({ updatedAt: new Date(time).toISOString(), text: String(time) });
  let row: { key: string; value: string | null; updatedAt: number } = { key, value: draft(4), updatedAt: 4 };
  const fetchMock = vi.fn(async (_url: URL, options: RequestInit) => {
    expect(new Headers(options.headers).get('Authorization')).toBe('Bearer ' + token);
    expect(options.redirect).toBe('error');
    if (!options.body) return Response.json([{ key, updatedAt: row.updatedAt }]);
    const input = JSON.parse(String(options.body));
    expect(input.key).toBe(key);
    if (input.updatedAt > row.updatedAt) row = input;
    return Response.json(row);
  });
  vi.stubGlobal('fetch', fetchMock);
  const sync = (base = origin) => syncBackup(base, new AbortController().signal);
  localStorage.setItem(key, draft(3));
  localStorage.setItem('addons:state:chord-catalog:settings:v1', 'secret');
  await sync('https://other.example');
  expect(fetchMock).not.toHaveBeenCalled();
  expect(await sync()).toBe(1);
  expect(localStorage.getItem(key)).toBe(draft(4));
  localStorage.setItem(key, draft(5));
  await sync();
  expect(row.value).toBe(draft(5));
  localStorage.removeItem(key);
  markChange(key);
  await sync();
  expect(row.value).toBeNull();
  disconnectRepertorio();
  expect(await sync()).toBeUndefined();
});
