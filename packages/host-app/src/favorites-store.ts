import { markChange } from './backup-changes';
import { peekMosaicManifestUrl, previousPublishedResourceBases } from './local-manifest-suggestions';

const DATABASE = 'addons:state:host:favorites:v1';
const STORE = 'favorites';

export const FAVORITE_CHARTS_SERVICE = 'peekmosaic.favorite-charts';

export interface FavoriteChart {
  url: string;
  title: string;
  createdAt: number;
}

function openFavorites(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'url' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function accessFavorites<T>(
  mode: IDBTransactionMode,
  access: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openFavorites();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = access(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? request.error);
    });
  } finally {
    database.close();
  }
}

export async function isFavorite(url: string): Promise<boolean> {
  return (await accessFavorites('readonly', (store) => store.getKey(url))) !== undefined;
}

export async function listFavorites(): Promise<FavoriteChart[]> {
  const favorites = await accessFavorites<FavoriteChart[]>('readonly', (store) => store.getAll());
  return favorites.sort((a, b) => b.createdAt - a.createdAt || a.title.localeCompare(b.title, 'pt-BR'));
}

export async function listFavoriteChartUrls({ baseUrl }: { baseUrl: string }): Promise<string[]> {
  const base = new URL('.', baseUrl).href;
  const manifestUrl = new URL('manifest.json', base).href;
  const brandedBase = new URL('.', peekMosaicManifestUrl(manifestUrl)).href;
  const bases = [base, brandedBase, ...previousPublishedResourceBases(manifestUrl)];
  const urls = await accessFavorites<IDBValidKey[]>('readonly', (store) => store.getAllKeys());
  return urls.flatMap((url) => {
    if (typeof url !== 'string') return [];
    const matchedBase = bases.find((candidate) => url.startsWith(candidate));
    return matchedBase ? [base + url.slice(matchedBase.length)] : [];
  });
}

export async function setFavorite(url: string, title: string, favorite: boolean): Promise<void> {
  if (favorite) {
    await accessFavorites('readwrite', (store) => store.put({ url, title, createdAt: Date.now() }));
  } else {
    await accessFavorites('readwrite', (store) => store.delete(url));
  }
  markChange('favorite:' + url);
}

export async function restoreFavorite(url: string, previous: string | null, value: string | null) {
  const favorite: FavoriteChart | null = value === null ? null : JSON.parse(value);
  if (value !== null && (!favorite || favorite.url !== url || typeof favorite.title !== 'string'
    || !Number.isSafeInteger(favorite.createdAt) || !/^https?:\/\//.test(url))) throw new Error('Favorito inválido.');
  let applied = false;
  await accessFavorites('readwrite', store => {
    const request = store.get(url);
    request.onsuccess = () => {
      if ((JSON.stringify(request.result) ?? null) !== previous) return;
      if (favorite) store.put(favorite);
      else store.delete(url);
      applied = true;
    };
    return request;
  });
  return applied;
}
