import { listFavorites } from './favorites-store';
import { audioSnapshot, audioKey } from './backup-audio';
import { allowed } from './repertorio-backup';
import { integrationOptions, normalizeRepertorioOrigin } from './repertorio-integration';

type RecordItem = { key: string; value: string | null; updatedAt?: number };

async function localRecords() {
  const records: RecordItem[] = Object.keys(localStorage).filter(allowed)
    .map(key => ({ key, value: localStorage.getItem(key) }));
  for (const item of await listFavorites()) {
    records.push({ key: 'favorite:' + item.url, value: JSON.stringify(item), updatedAt: item.createdAt });
  }
  const audio = await audioSnapshot();
  if (audio) {
    records.push({ key: audioKey, value: audio.value });
    await audio.upload(async input => {
      records.push({ ...input, value: input.value! });
      return { value: input.value! };
    }, new Map());
  }
  return records;
}

async function serverRecords(origin: string) {
  const base = normalizeRepertorioOrigin(origin);
  const options = integrationOptions(base);
  const headers = new Headers(options.headers);
  if (!headers.has('Authorization')) throw new Error('Conecte a instância com o token antes de baixar.');
  headers.set('Content-Type', 'application/json');
  const endpoint = new URL('/api/v1/integration/backup', base);
  const response = await fetch(endpoint, options);
  if (!response.ok) throw new Error('Confira o token e a conexão.');
  const records: RecordItem[] = [];
  for (const { key, updatedAt } of await response.json()) {
    if (!allowed(key) && !key.startsWith('favorite:') && key !== audioKey && !key.startsWith('peekmosaic:audio-part:')) continue;
    const result = await fetch(endpoint, { ...options, headers, method: 'POST', body: JSON.stringify({ key }) });
    if (!result.ok) throw new Error('Falha ao baixar o backup completo.');
    const item = await result.json();
    if (item?.key !== key || item.updatedAt !== updatedAt) throw new Error('O backup mudou. Tente novamente.');
    records.push(item);
  }
  return records;
}

export async function downloadBackup(origin: string, format: 'json' | 'zip') {
  const records = origin ? await serverRecords(origin) : await localRecords();
  const exportedAt = new Date().toISOString();
  const source = origin ? 'servidor' : 'local';
  const json = JSON.stringify({ version: 1, exportedAt, source, records }, null, 2);
  const name = 'peekmosaic-' + source + '-' + exportedAt.slice(0, 10);
  let blob: Blob;
  if (format === 'zip') {
    const { zip, strToU8 } = await import('fflate');
    blob = await new Promise<Blob>((resolve, reject) => {
      zip({ [name + '.json']: strToU8(json) }, (error, data) => {
        if (error) reject(error);
        else resolve(new Blob([new Uint8Array(data)], { type: 'application/zip' }));
      });
    });
  } else blob = new Blob([json], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name + '.' + format;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
