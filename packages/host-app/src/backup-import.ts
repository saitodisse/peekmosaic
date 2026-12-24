import { unzipSync } from 'fflate';
import { allowed } from './repertorio-backup';
import { listFavorites, restoreFavorite } from './favorites-store';
import { audioKey, decodeAudio } from './backup-audio';
import { readBrandAudio, saveBrandAudio } from './brand-audio';
import { markChange } from './backup-changes';

const limit = 256 * 1024 * 1024;
const draftPrefix = 'addons:state:chords-editor:draft:';

function invalid(): never {
  throw new Error('Selecione um backup JSON ou ZIP válido do PeekMosaic (até 256 MB descompactado).');
}

export function parseBackup(bytes: Uint8Array) {
  if (bytes.length > limit) invalid();
  if (bytes[0] === 80 && bytes[1] === 75) {
    let count = 0;
    const files = unzipSync(bytes, { filter(entry) {
      if (++count > 1 || !/^[^/\\]+\.json$/i.test(entry.name) || entry.originalSize > limit) invalid();
      return true;
    } });
    if (count !== 1) invalid();
    bytes = Object.values(files)[0];
  }
  const data = JSON.parse(new TextDecoder().decode(bytes));
  if (data?.version !== 1 || !Array.isArray(data.records) || !['local', 'servidor'].includes(data.source)) invalid();
  const values = new Map<string, string | null>();
  for (const { key, value } of data.records) {
    if (typeof key !== 'string' || values.has(key) || (value !== null && typeof value !== 'string')) invalid();
    if (!allowed(key) && key !== audioKey && !key.startsWith('favorite:') && !key.startsWith('peekmosaic:audio-part:')) invalid();
    values.set(key, value);
  }
  return values;
}

export async function prepareImport(file: File) {
  if (file.size > limit) invalid();
  const values = parseBackup(new Uint8Array(await file.arrayBuffer()));
  const favorites = new Map((await listFavorites()).map(item => [item.url, item]));
  const actions: Array<() => Promise<boolean>> = [];
  for (const [key, value] of values) {
    if (value === null || key.startsWith('peekmosaic:audio-part:')) continue;
    if (key === audioKey) {
      if (await readBrandAudio()) continue;
      const config = await decodeAudio(async ({ key }) => ({ value: values.get(key) || invalid() }), value);
      actions.push(async () => {
        if (await readBrandAudio()) return false;
        await saveBrandAudio(config);
        markChange(key);
        return true;
      });
    } else if (key.startsWith('favorite:')) {
      const url = key.slice(9);
      const item = JSON.parse(value);
      if (item.url !== url || !/^https?:\/\//.test(url) || typeof item.title !== 'string'
        || !Number.isSafeInteger(item.createdAt) || item.createdAt <= 0) invalid();
      if (favorites.has(url)) continue;
      actions.push(async () => {
        if (!await restoreFavorite(url, null, value)) return false;
        markChange(key);
        return true;
      });
    } else {
      const before = localStorage.getItem(key);
      if (key.startsWith(draftPrefix)) {
        const draft = JSON.parse(value);
        const time = Date.parse(draft.updatedAt);
        if (!Number.isFinite(time) || typeof draft.text !== 'string' || typeof draft.baseChecksum !== 'string'
          || typeof draft.sourceUrl !== 'string' || draftPrefix + encodeURIComponent(draft.sourceUrl) !== key) invalid();
        if (before !== null && !(time > Date.parse(JSON.parse(before).updatedAt))) continue;
      } else {
        if (before !== null) continue;
        if (key.startsWith('addons:state:chords-viewer:')) {
          const settings = JSON.parse(value);
          if (!settings || typeof settings !== 'object' || Array.isArray(settings)) invalid();
        }
      }
      actions.push(async () => {
        if (localStorage.getItem(key) !== before) return false;
        localStorage.setItem(key, value);
        markChange(key);
        return true;
      });
    }
  }
  return {
    name: file.name,
    count: actions.length,
    async apply() {
      let saved = 0;
      try {
        for (const action of actions) if (await action()) saved++;
        return saved;
      } finally {
        if (saved) window.dispatchEvent(new Event('peekmosaic:backup-restored'));
      }
    },
  };
}
