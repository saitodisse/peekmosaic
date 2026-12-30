import { extractLyrics } from '../../tab-renderer/core/extractLyricsPreview';
import { contentJsonUrlFromContentUrl, httpUrl, type SearchResultRow } from './search';
import { AmbiguousMeetingChartError } from './meeting-chart';
import { preferredChartVersion, type ChartDraftLookup } from './preferred-chart-version';
import type { LyricsRecoveryCompletion, LyricsRecoveryReservation, RankingItem } from './repertorio-integration';

type Song = Pick<RankingItem, 'songId' | 'title' | 'artistName'>;
type ChartRecord = Record<string, unknown> & { text: string };
export type SyncedChart = {
  songId: string;
  lyrics: string;
  chartRecord: ChartRecord;
  source: { url: string; version: string; checksum: string };
  transpose?: number;
};
export type MeetingLyricsResult =
  | { outcome: 'ready'; chart: SyncedChart }
  | { outcome: 'absent' | 'ambiguous' | 'too_large' };

export async function collectReservedMeetingLyrics(
  reservation: LyricsRecoveryReservation,
  findChart: (song: Pick<RankingItem, 'songId' | 'title' | 'artist' | 'artistName'>, signal: AbortSignal) => Promise<SearchResultRow | null>,
  fetchLocalResource: typeof fetch | undefined,
  signal: AbortSignal,
  readTranspose?: (url: string) => Promise<number | undefined>,
  drafts?: ChartDraftLookup,
): Promise<LyricsRecoveryCompletion> {
  const base = { requestId: reservation.requestId, revision: reservation.revision,
    generation: reservation.generation, reservationToken: reservation.reservationToken };
  const result = await collectMeetingLyricsRequest({ ...reservation.song,
    artistName: reservation.song.artistName ?? undefined }, findChart, fetchLocalResource,
    signal, readTranspose, drafts);
  return result.outcome === 'ready' ? { ...base, outcome: 'ready', source: result.chart.source,
    lyrics: result.chart.lyrics, chartRecord: result.chart.chartRecord,
    ...(result.chart.transpose === undefined ? {} : { transpose: result.chart.transpose }) }
    : { ...base, outcome: result.outcome };
}

const isPrincipal = (label: unknown) => typeof label === 'string' && /^(principal|original)$/i.test(label.trim());
const MAX_RECOVERY_BYTES = 2 * 1024 * 1024;

function isTransient(response: Response) {
  return response.status === 408 || response.status === 425 || response.status === 429 || response.status >= 500;
}

async function checksum(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function readSharedRecord(
  chartUrl: string,
  fetchLocalResource: typeof fetch,
  signal: AbortSignal,
  drafts?: ChartDraftLookup,
): Promise<{ outcome: 'ready'; chartRecord: ChartRecord; sourceUrl: string; version: string } | { outcome: 'absent' | 'ambiguous' }> {
  const preferred = await preferredChartVersion(chartUrl, fetchLocalResource, drafts, signal);
  let source = preferred ?? chartUrl;
  let response = await fetchLocalResource(contentJsonUrlFromContentUrl(source), { signal, headers: { Accept: 'application/json' } });
  if (isTransient(response)) throw new Error('Local chart metadata is temporarily unavailable.');
  if (!response.ok) return { outcome: 'absent' };
  let metadata = await response.json();

  if (!preferred && !isPrincipal(metadata?.playableVersion?.label)) {
    const candidates = new Map<string, string>();
    for (const version of Array.isArray(metadata?.contentVersions) ? metadata.contentVersions : []) {
      if (!isPrincipal(version?.label)) continue;
      const principalUrl = httpUrl(version?.url);
      if (principalUrl && new URL(principalUrl).origin === new URL(chartUrl).origin) {
        candidates.set(contentJsonUrlFromContentUrl(principalUrl), principalUrl);
      }
    }
    if (!candidates.size) return { outcome: 'absent' };
    if (candidates.size > 1) return { outcome: 'ambiguous' };
    source = [...candidates.values()][0]!;
    response = await fetchLocalResource(contentJsonUrlFromContentUrl(source), { signal, headers: { Accept: 'application/json' } });
    if (isTransient(response)) throw new Error('Local chart metadata is temporarily unavailable.');
    if (!response.ok) return { outcome: 'absent' };
    metadata = await response.json();
    if (!isPrincipal(metadata?.playableVersion?.label)) return { outcome: 'absent' };
  }

  const sourceMetadataUrl = contentJsonUrlFromContentUrl(source);
  const safeSourceUrl = httpUrl(source);
  const recordUrl = httpUrl(metadata?.localChartRecordUrl);
  if (!safeSourceUrl || new URL(safeSourceUrl).origin !== new URL(chartUrl).origin
    || !recordUrl || new URL(recordUrl).origin !== new URL(chartUrl).origin) return { outcome: 'absent' };
  const recordResponse = await fetchLocalResource(recordUrl, { signal, headers: { Accept: 'application/json' } });
  if (isTransient(recordResponse)) throw new Error('Local chart text is temporarily unavailable.');
  if (!recordResponse.ok) return { outcome: 'absent' };
  const record: unknown = await recordResponse.json();
  if (!record || typeof record !== 'object' || Array.isArray(record)
    || !('text' in record) || typeof record.text !== 'string') return { outcome: 'absent' };

  let chartRecord = record as ChartRecord;
  const rawChecksum = typeof metadata?.chordChart?.rawTextChecksum === 'string'
    ? metadata.chordChart.rawTextChecksum : undefined;
  const draft = await drafts?.get({ sourceUrl: sourceMetadataUrl }).catch(() => undefined);
  if (draft?.found && draft.baseChecksum && rawChecksum === draft.baseChecksum
    && typeof draft.text === 'string' && draft.text !== chartRecord.text) {
    chartRecord = { ...chartRecord, text: draft.text, checksum: await checksum(draft.text) };
  }
  const label = typeof metadata?.playableVersion?.label === 'string' ? metadata.playableVersion.label.trim() : '';
  if (!label) return { outcome: 'absent' };
  return { outcome: 'ready', chartRecord, sourceUrl: safeSourceUrl,
    version: `${label}:${rawChecksum ?? await checksum(chartRecord.text)}` };
}

export async function collectMeetingLyricsRequest(
  song: Song,
  findChart: (song: Pick<RankingItem, 'songId' | 'title' | 'artist' | 'artistName'>, signal: AbortSignal) => Promise<SearchResultRow | null>,
  fetchLocalResource: typeof fetch | undefined,
  signal: AbortSignal,
  readTranspose?: (url: string) => Promise<number | undefined>,
  drafts?: ChartDraftLookup,
): Promise<MeetingLyricsResult> {
  signal.throwIfAborted();
  if (!fetchLocalResource) return { outcome: 'absent' };
  let chart: SearchResultRow | null;
  try {
    chart = await findChart({ ...song, artist: null }, signal);
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof AmbiguousMeetingChartError) return { outcome: 'ambiguous' };
    throw error;
  }
  if (!chart) return { outcome: 'absent' };
  const local = await readSharedRecord(chart.url, fetchLocalResource, signal, drafts);
  if (local.outcome !== 'ready') return local;
  const chartRecord = local.chartRecord;
  const lyrics = extractLyrics(chartRecord.text);
  if ([...lyrics].length > 64_000) return { outcome: 'too_large' };
  const source = { url: contentJsonUrlFromContentUrl(local.sourceUrl), version: local.version, checksum: await checksum(chartRecord.text) };
  const transpose = readTranspose ? await readTranspose(local.sourceUrl).catch(() => undefined) : undefined;
  const chartData: SyncedChart = {
    songId: song.songId, lyrics, chartRecord, source,
    ...(typeof transpose === 'number' && Number.isInteger(transpose) && Math.abs(transpose) <= 11 ? { transpose } : {}),
  };
  if (new TextEncoder().encode(JSON.stringify(chartData)).byteLength > MAX_RECOVERY_BYTES) return { outcome: 'too_large' };
  return { outcome: 'ready', chart: chartData };
}

export async function collectMeetingLyrics(
  songs: Song[],
  findChart: (song: Pick<RankingItem, 'songId' | 'title' | 'artist' | 'artistName'>, signal: AbortSignal) => Promise<SearchResultRow | null>,
  fetchLocalResource: typeof fetch | undefined,
  signal: AbortSignal,
  progress: (done: number) => void,
  readTranspose?: (url: string) => Promise<number | undefined>,
  drafts?: ChartDraftLookup,
): Promise<Omit<SyncedChart, 'source'>[]> {
  const result: Omit<SyncedChart, 'source'>[] = [];
  let done = 0;
  for (let start = 0; start < songs.length; start += 4) {
    const batch = await Promise.all(songs.slice(start, start + 4).map(async (song) => {
      try {
        const collected = await collectMeetingLyricsRequest(song, findChart, fetchLocalResource, signal, readTranspose, drafts);
        return collected.outcome === 'ready' ? {
          songId: collected.chart.songId, lyrics: collected.chart.lyrics,
          chartRecord: collected.chart.chartRecord, ...(collected.chart.transpose === undefined ? {} : { transpose: collected.chart.transpose }),
        } : null;
      } catch {
        signal.throwIfAborted();
        return null;
      } finally {
        if (!signal.aborted) progress(++done);
      }
    }));
    result.push(...batch.filter((item): item is Omit<SyncedChart, 'source'> => item !== null));
  }
  return result;
}
