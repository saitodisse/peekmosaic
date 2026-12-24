import { readBrandAudio, saveBrandAudio, type BrandAudioConfig } from './brand-audio';

export const audioKey = 'peekmosaic:logo-audio';
const chunkSize = 2_000_000;
type Exchange = (input: { key: string; value?: string; updatedAt?: number }) => Promise<{ value: string }>;

async function fingerprint(blob: Blob) {
  const bytes = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

export async function audioSnapshot() {
  const config = await readBrandAudio();
  if (!config) return null;
  const { audio, fileName, cues, duration } = config;
  const id = await fingerprint(audio);
  const parts = Math.ceil(audio.size / chunkSize);
  const value = JSON.stringify({ id, parts, fileName, cues, duration });
  async function upload(exchange: Exchange, existing: Map<string, number>) {
    for (let i = 0; i < parts; i++) {
      const key = `peekmosaic:audio-part:${id}:${i}`;
      if (existing.has(key)) continue;
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(reader.error);
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.readAsDataURL(audio.slice(i * chunkSize, (i + 1) * chunkSize));
      });
      const saved = await exchange({ key, value: data, updatedAt: 1 });
      if (saved.value !== data) throw new Error('Parte de áudio inválida.');
    }
  }
  return { value, upload };
}

export async function decodeAudio(exchange: Exchange, value: string | null) {
  let config: BrandAudioConfig | null = null;
  if (value !== null) {
    const { id, parts, fileName, cues, duration } = JSON.parse(value);
    if (!Number.isSafeInteger(parts) || parts < 1 || parts > 256 || !Array.isArray(cues)
      || typeof fileName !== 'string' || !Number.isFinite(duration)
      || !cues.every(cue => Number.isFinite(cue?.at) && ['od', 'oe', 'of'].includes(cue.eyes))) {
      throw new Error('Configuração de áudio inválida.');
    }
    const buffers = [];
    for (let i = 0; i < parts; i++) {
      const part = await exchange({ key: `peekmosaic:audio-part:${id}:${i}` });
      buffers.push(Uint8Array.from(atob(part.value), char => char.charCodeAt(0)));
    }
    const audio = new Blob(buffers, { type: 'audio/wav' });
    if (await fingerprint(audio) !== id) throw new Error('Áudio incompleto.');
    config = { audio, fileName, cues, duration };
  }
  return config;
}

export async function restoreAudio(exchange: Exchange, value: string | null, before: string | null, signal: AbortSignal) {
  const config = await decodeAudio(exchange, value);
  if (((await audioSnapshot())?.value ?? null) !== before) return false;
  signal.throwIfAborted();
  await saveBrandAudio(config);
  return true;
}
