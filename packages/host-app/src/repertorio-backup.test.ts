// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { syncBackup } from './repertorio-backup';
import { integrationOptions, lastRankingLink, RANKING_KEY, INVITE_KEY, disconnectRepertorio, saveRepertorioOrigin } from './repertorio-integration';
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

it('migrates the tab token, reconnects after closing it and forgets the links on disconnect', () => {
  const origin = 'http://localhost:5290';
  const token = 'x'.repeat(40);
  sessionStorage.setItem('peekmosaic:repertorio-token:v1', JSON.stringify({ origin, token }));
  const auth = (url = origin) => new Headers(integrationOptions(url).headers).get('Authorization');
  expect(auth()).toBe('Bearer ' + token);
  sessionStorage.clear();
  expect(auth()).toBe('Bearer ' + token);
  expect(auth('https://other.example')).toBeNull();
  localStorage.setItem(RANKING_KEY, origin + '/r/test');
  localStorage.setItem(INVITE_KEY, 'invite');
  expect(lastRankingLink(origin)).toBe(origin + '/r/test');
  expect(lastRankingLink('https://other.example')).toBeUndefined();
  disconnectRepertorio();
  expect(auth()).toBeNull();
  expect(lastRankingLink(origin)).toBeUndefined();
  expect(localStorage.getItem(INVITE_KEY)).toBeNull();
});
