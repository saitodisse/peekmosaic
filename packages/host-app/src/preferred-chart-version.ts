import { listFavorites } from './favorites-store';
import { contentJsonUrlFromContentUrl, httpUrl } from './search';

export const CHART_DRAFTS_SERVICE = 'addons.chords.drafts';

export interface ChartDraftLookup {
  get(request: { sourceUrl: string }): Promise<{ found: boolean; baseChecksum?: string; updatedAt?: string; text?: string }>;
}

interface ChartMetadata {
  contentVersions?: { url?: unknown }[];
  chordChart?: { rawTextChecksum?: string };
}

async function readMetadata(url: string, fetchResource: typeof fetch, signal: AbortSignal): Promise<ChartMetadata | undefined> {
  try {
    const response = await fetchResource(contentJsonUrlFromContentUrl(url), { signal, headers: { Accept: 'application/json' } });
    return response.ok ? await response.json() : undefined;
  } catch {
    return undefined;
  }
}

function versionKey(url: string): string {
  const json = contentJsonUrlFromContentUrl(url);
  const parsed = new URL(json);
  const match = /\/text\/chart\/([^/]+)\/content\.json$/.exec(parsed.pathname);
  if (match) {
    try {
      const source = /^source:.*:scraper:(.+)$/.exec(decodeURIComponent(match[1]!));
      if (source) return `scraper:${source[1]}`;
    } catch { /* Use the original URL for unknown identifiers. */ }
  }
  return json;
}

export async function preferredChartVersion(
  url: string, fetchResource: typeof fetch, drafts: ChartDraftLookup | undefined, signal: AbortSignal,
): Promise<string | undefined> {
  const favorites = await listFavorites().catch(() => []);
  if ((!favorites.length && !drafts) || signal.aborted) return undefined;

  const metadata = await readMetadata(url, fetchResource, signal);
  if (!metadata || signal.aborted) return undefined;
  const candidates = new Set([url]);
  for (const version of Array.isArray(metadata.contentVersions) ? metadata.contentVersions : []) {
    const candidate = httpUrl(version?.url);
    if (candidate) candidates.add(candidate);
  }

  const byKey = new Map([...candidates].map((candidate) => [versionKey(candidate), candidate]));
  for (const favorite of favorites) {
    const key = httpUrl(favorite.url);
    const match = key && byKey.get(versionKey(key));
    if (match) return match;
  }
  if (!drafts) return undefined;

  const edits = await Promise.all([...candidates].map(async (candidate) => {
    try {
      const draft = await drafts.get({ sourceUrl: contentJsonUrlFromContentUrl(candidate) });
      const date = Date.parse(draft.updatedAt ?? '');
      return draft.found && draft.baseChecksum && Number.isFinite(date)
        ? { candidate, date, checksum: draft.baseChecksum } : undefined;
    } catch {
      return undefined;
    }
  }));
  for (const edit of edits.filter((value) => value !== undefined).sort((a, b) => b.date - a.date)) {
    if (signal.aborted) return undefined;
    const source = edit.candidate === url ? metadata : await readMetadata(edit.candidate, fetchResource, signal);
    if (source?.chordChart?.rawTextChecksum === edit.checksum) return edit.candidate;
  }
  return undefined;
}
