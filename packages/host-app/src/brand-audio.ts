export const brandEyeLabels = {
  od: 'Olhos à direita',
  oe: 'Olhos à esquerda',
  of: 'Olhos fechados',
};

export type BrandEyes = keyof typeof brandEyeLabels;

export interface BrandEyeCue {
  at: number;
  eyes: BrandEyes;
}

export interface BrandTrack {
  audio: Blob;
  fileName: string;
  duration: number;
}

export interface BrandAudioConfig extends BrandTrack {
  cues: BrandEyeCue[];
}

export function brandEyesAt(cues: readonly BrandEyeCue[], time: number): BrandEyes {
  for (let index = cues.length - 1; index >= 0; index--) {
    if (time >= cues[index].at) return cues[index].eyes;
  }
  return 'od';
}

export function parseBrandEyeTime(value: string, duration: number): number {
  const text = value.trim();
  const seconds = Number(text.replace(',', '.'));
  if (!/^\d+(?:[.,]\d{1,6})?$/.test(text) || !Number.isFinite(seconds) || seconds >= duration) {
    throw new Error('Use um tempo a partir de zero e antes do fim do áudio, com até seis casas decimais.');
  }
  return seconds;
}

export function parseBrandEyeLabels(text: string, duration: number): BrandEyeCue[] {
  const cues: BrandEyeCue[] = [];
  const times = new Set<number>();
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    try {
      const columns = line.trim().split(/\s+/);
      const [start, end, eyes] = columns;
      if (columns.length !== 3 || (eyes !== 'of' && eyes !== 'oe' && eyes !== 'od')) {
        throw new Error('Informe início, fim e um código válido (of, oe ou od).');
      }
      const at = parseBrandEyeTime(start, duration);
      if (parseBrandEyeTime(end, Infinity) < at) throw new Error('O fim deve ser igual ou posterior ao início.');
      if (times.has(at)) throw new Error('Já existe uma marcação neste instante.');
      times.add(at);
      cues.push({ at, eyes });
    } catch (error) {
      throw new Error(`Linha ${index + 1} — ${(error as Error).message}`);
    }
  }
  return cues.sort((a, b) => a.at - b.at);
}

const WAVE_SUBFORMAT_GUID_SUFFIX = [0, 0, 0, 0, 16, 0, 128, 0, 0, 170, 0, 56, 155, 113];

export async function readBrandTrack(file: File): Promise<BrandTrack> {
  const invalid = () => new Error('Selecione um WAV válido com áudio PCM sem compressão.');
  const read = async (offset: number, length: number) =>
    new DataView(await file.slice(offset, offset + length).arrayBuffer());
  const riff = await read(0, 12);
  if (riff.byteLength < 12 || riff.getUint32(0) !== 0x52494646 || riff.getUint32(8) !== 0x57415645) {
    throw invalid();
  }
  const end = 8 + riff.getUint32(4, true);
  if (end > file.size) throw invalid();
  let sampleRate = 0;
  let blockAlign = 0;
  let dataSize = 0;

  for (let offset = 12; offset + 8 <= end;) {
    const chunk = await read(offset, 8);
    const id = chunk.getUint32(0);
    const size = chunk.getUint32(4, true);
    const content = offset + 8;
    if (content + size > end) throw invalid();
    if (id === 0x666d7420 && sampleRate === 0) { // fmt
      if (size < 16) throw invalid();
      const fmt = await read(content, Math.min(size, 40));
      let encoding = fmt.getUint16(0, true);
      if (encoding === 0xfffe) {
        if (size < 40 || fmt.getUint16(16, true) < 22 ||
          !WAVE_SUBFORMAT_GUID_SUFFIX.every((byte, index) => fmt.getUint8(26 + index) === byte)) {
          throw invalid();
        }
        encoding = fmt.getUint16(24, true);
      }
      const channels = fmt.getUint16(2, true);
      const bits = fmt.getUint16(14, true);
      const validSample = (encoding === 1 && [8, 16, 24, 32].includes(bits)) ||
        (encoding === 3 && [32, 64].includes(bits));
      sampleRate = fmt.getUint32(4, true);
      blockAlign = fmt.getUint16(12, true);
      if (!validSample || !sampleRate || !channels || blockAlign !== channels * bits / 8 ||
        fmt.getUint32(8, true) !== sampleRate * blockAlign) throw invalid();
    }
    if (id === 0x64617461 && dataSize === 0) dataSize = size; // data
    if (sampleRate && dataSize) break;
    offset = content + size + (size % 2);
  }

  if (!sampleRate || !dataSize || dataSize % blockAlign !== 0) throw invalid();
  return {
    audio: file.slice(0, file.size, 'audio/wav'),
    fileName: file.name,
    duration: dataSize / blockAlign / sampleRate,
  };
}

const DATABASE = 'addons:state:host:brand-audio:v1';
const STORE = 'configuration';
const KEY = 'logo';

async function accessBrandAudio<T>(
  mode: IDBTransactionMode,
  access: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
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

export async function readBrandAudio(): Promise<BrandAudioConfig | null> {
  return await accessBrandAudio<BrandAudioConfig | undefined>('readonly', (store) => store.get(KEY)) ?? null;
}

export async function saveBrandAudio(config: BrandAudioConfig | null): Promise<void> {
  if (config) await accessBrandAudio('readwrite', (store) => store.put(config, KEY));
  else await accessBrandAudio('readwrite', (store) => store.delete(KEY));
}
