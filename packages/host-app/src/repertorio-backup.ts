import { clockPrefix } from './backup-changes';
import { audioKey, audioSnapshot, restoreAudio } from './backup-audio';
import { listFavorites, restoreFavorite } from './favorites-store';
import { integrationOptions, normalizeRepertorioOrigin } from './repertorio-integration';


const preferences = new Set([
  'addons:state:chords-viewer:settings', 'addons:state:host:catalogue-layout:v1',
  'addons:state:host:search-page-size:v1', 'addons:state:chord-catalog:search-order:v1',
  'peekmosaic:meeting-view', 'peekmosaic:meeting-voters', 'peekmosaic:meeting-qr', 'peekmosaic:reading-sidebar',
]);
const draft = 'addons:state:chords-editor:draft:';
const favorite = 'favorite:';
export const allowed = (key: string) => preferences.has(key) || key.startsWith(draft)
  || key.startsWith('peekmosaic:meeting-unknown:') || key.startsWith('addons:state:chords-viewer:song:');

interface Stamp { updatedAt: number; digest: string; synced: boolean }
interface Entry { key: string; value: string | null; updatedAt: number }

async function digest(value: string | null) {
  if (value === null) return '-';
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

function modificationTime(key: string, value: string | null, previous?: Stamp) {
  if (value !== null && key.startsWith(favorite)) return JSON.parse(value).createdAt;
  if (value !== null && key.startsWith(draft)) return Date.parse(JSON.parse(value).updatedAt);
  const modified = Number(localStorage.getItem(clockPrefix + key));
  if (modified > 0) return modified;
  // Untimed legacy preferences yield to the server on initial connection.
  return previous ? Math.max(Date.now(), previous.updatedAt + 1) : 1;
}

export async function syncBackup(origin: string, signal: AbortSignal) {
  const base = normalizeRepertorioOrigin(origin);
  const metadataKey = 'peekmosaic:backup-index:v1:' + base;
  const options = integrationOptions(base, signal);
  if (!new Headers(options.headers).has('Authorization')) return;
  const endpoint = new URL('/api/v1/integration/backup', base);
  async function exchange(input?: Partial<Entry>) {
    const response = await fetch(endpoint, input ? {
      ...options, method: 'POST', body: JSON.stringify(input),
      headers: { ...options.headers, 'Content-Type': 'application/json' },
    } : options);
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  }

  const index: { key: string; updatedAt: number }[] = await exchange();
  const remote = new Map(index.map(item => [item.key, item.updatedAt]));
  const pending = new Map(Object.keys(localStorage).filter(key => key.startsWith(clockPrefix))
    .map(key => [key.slice(clockPrefix.length), localStorage.getItem(key)]));
  const local = new Map<string, string>();
  for (const item of await listFavorites()) local.set(favorite + item.url, JSON.stringify(item));
  for (const key of Object.keys(localStorage).filter(allowed)) local.set(key, localStorage.getItem(key)!);
  const audio = await audioSnapshot();
  if (audio) local.set(audioKey, audio.value);
  const stamps: Record<string, Stamp> = JSON.parse(localStorage.getItem(metadataKey) ?? '{}');
  const keys = new Set([...remote.keys(), ...local.keys(), ...Object.keys(stamps), ...pending.keys()]);
  let restored = 0;
  async function reconcile(key: string) {
    signal.throwIfAborted();
    const isFavorite = key.startsWith(favorite);
    if (!isFavorite && key !== audioKey && !allowed(key)) return;
    const value = local.get(key) ?? null;
    const hash = await digest(value);
    const old = stamps[key];
    const clock = pending.get(key) ?? null;
    if (clock !== localStorage.getItem(clockPrefix + key)) return;
    const changed = old?.digest !== hash || clock !== null;
    const updatedAt = changed ? modificationTime(key, value, old) : old.updatedAt;
    const serverTime = remote.get(key);
    if (!changed && old.synced && serverTime === updatedAt) return;
    const send = (value !== null || old || clock) && (!serverTime || updatedAt > serverTime);
    if (changed && send) {
      stamps[key] = { updatedAt, digest: hash, synced: false };
      localStorage.setItem(metadataKey, JSON.stringify(stamps));
    }
    if (send && key === audioKey) await audio?.upload(exchange, remote);
    const row: Entry = await exchange(send ? { key, value, updatedAt } : { key });
    if (row?.key !== key || !Number.isSafeInteger(row.updatedAt)
      || (row.value !== null && typeof row.value !== 'string')) throw new Error('Backup inválido.');
    const nextHash = await digest(row.value);
    signal.throwIfAborted();
    if (clock !== localStorage.getItem(clockPrefix + key)) return;
    if (row.value !== value) {
      if (key === audioKey) {
        if (!await restoreAudio(exchange, row.value, value, signal)) return;
      } else if (isFavorite) {
        if (!await restoreFavorite(key.slice(favorite.length), value, row.value)) return;
      } else {
        if (localStorage.getItem(key) !== value) return;
        if (row.value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, row.value);
      }
      restored++;
    }
    if (clock && localStorage.getItem(clockPrefix + key) === clock) localStorage.removeItem(clockPrefix + key);
    stamps[key] = { updatedAt: row.updatedAt, digest: nextHash, synced: true };
    localStorage.setItem(metadataKey, JSON.stringify(stamps));
  }
  let failures = 0;
  for (const key of keys) {
    try {
      await reconcile(key);
    } catch (error) {
      if (signal.aborted || error instanceof TypeError || (error instanceof Error && ['401', '503'].includes(error.message))) throw error;
      failures++;
    }
  }
  if (restored) window.dispatchEvent(new Event('peekmosaic:backup-restored'));
  if (failures) throw new Error(`Registros pendentes: ${failures}`);
  return restored;
}
