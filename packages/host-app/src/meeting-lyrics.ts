import { extractLyrics } from '../../tab-renderer/core/extractLyricsPreview';
import { contentJsonUrlFromContentUrl, httpUrl, type SearchResultRow } from './search';
import { preferredChartVersion, type ChartDraftLookup } from './preferred-chart-version';
import type { RankingItem } from './repertorio-integration';

type Song = Pick<RankingItem, 'songId' | 'title' | 'artistName'>;
type ChartRecord = Record<string, unknown> & { text: string };
type SyncedChart = { songId: string; lyrics: string; chartRecord: ChartRecord; transpose?: number };

const isPrincipal = (label: unknown) => typeof label === 'string' && /^(principal|original)$/i.test(label.trim());

async function readSharedRecord(chartUrl: string, fetchLocalResource: typeof fetch, signal: AbortSignal, drafts?: ChartDraftLookup) {
  const preferred = await preferredChartVersion(chartUrl, fetchLocalResource, drafts, signal);
  let source = preferred ?? chartUrl;
  const response = await fetchLocalResource(contentJsonUrlFromContentUrl(source), { signal });
  if (!response.ok) return null;
  let metadata = await response.json();
  if (!preferred && !isPrincipal(metadata?.playableVersion?.label)) {
    const principal = Array.isArray(metadata?.contentVersions)
      ? metadata.contentVersions.find((version: { label?: unknown } | null) => isPrincipal(version?.label))
      : undefined;
    const principalUrl = httpUrl(principal?.url);
    if (!principalUrl || new URL(principalUrl).origin !== new URL(chartUrl).origin) return null;
    const main = await fetchLocalResource(contentJsonUrlFromContentUrl(principalUrl), { signal });
    if (!main.ok) return null;
    metadata = await main.json();
    source = principalUrl;
    if (!isPrincipal(metadata?.playableVersion?.label)) return null;
  }
  const recordUrl = httpUrl(metadata?.localChartRecordUrl);
  if (!recordUrl || new URL(recordUrl).origin !== new URL(chartUrl).origin) return null;
  const local = await fetchLocalResource(recordUrl, { signal });
  if (!local.ok) return null;
  const record: unknown = await local.json();
  if (!record || typeof record !== 'object' || Array.isArray(record)
    || !('text' in record) || typeof record.text !== 'string' || !record.text.trim()) return null;
  let chartRecord = record as ChartRecord;
  const draft = await drafts?.get({ sourceUrl: contentJsonUrlFromContentUrl(source) }).catch(() => undefined);
  if (draft?.found && draft.baseChecksum && draft.baseChecksum === metadata?.chordChart?.rawTextChecksum
    && typeof draft.text === 'string' && draft.text.trim() && draft.text !== chartRecord.text) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(draft.text));
    const checksum = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    chartRecord = { ...chartRecord, text: draft.text, checksum };
  }
  return { chartRecord, source };
}

export async function collectMeetingLyrics(
  songs: Song[],
  findChart: (song: Pick<RankingItem, 'songId' | 'title' | 'artist' | 'artistName'>, signal: AbortSignal) => Promise<SearchResultRow | null>,
  fetchLocalResource: typeof fetch | undefined,
  signal: AbortSignal,
  progress: (done: number) => void,
  readTranspose?: (url: string) => Promise<number | undefined>,
  drafts?: ChartDraftLookup,
): Promise<SyncedChart[]> {
  const result: SyncedChart[] = [];
  let done = 0;
  for (let start = 0; start < songs.length; start += 4) {
    const batch = await Promise.all(songs.slice(start, start + 4).map(async (song): Promise<SyncedChart | null> => {
      try {
        if (!fetchLocalResource) return null;
        const chart = await findChart({ ...song, artist: null }, signal);
        const local = chart ? await readSharedRecord(chart.url, fetchLocalResource, signal, drafts) : null;
        if (!local) return null;
        const { chartRecord, source } = local;
        const transpose = await readTranspose?.(source).catch(() => undefined);
        const lyrics = extractLyrics(chartRecord.text);
        const item = { songId: song.songId, lyrics: lyrics.length <= 64_000 ? lyrics : '', chartRecord,
          ...(typeof transpose === 'number' && Number.isInteger(transpose) && Math.abs(transpose) <= 11 ? { transpose } : {}) };
        return new TextEncoder().encode(JSON.stringify({ items: [item] })).byteLength <= 2 * 1024 * 1024 ? item : null;
      } catch {
        signal.throwIfAborted();
        return null;
      } finally {
        if (!signal.aborted) progress(++done);
      }
    }));
    result.push(...batch.filter((item): item is SyncedChart => item !== null));
  }
  return result;
}
