export const REPERTORIO_ORIGIN_KEY = 'peekmosaic:repertorio-origin:v1';
export const REPERTORIO_TOKEN_KEY = 'peekmosaic:repertorio-token:v1';
export const REPERTORIO_AUTH_EVENT = 'peekmosaic:repertorio-auth-change';

function notifyRepertorioAuthorizationChange() {
  window.dispatchEvent(new Event(REPERTORIO_AUTH_EVENT));
}

export interface FeaturedMeeting {
  inviteUrl?: string;
  id: string;
  name: string;
  rankingUrl: string;
  rankingApiUrl: string;
  items: RankingItem[];
}

export interface RankingContribution {
  name: string;
  choice: 'vote' | 'like' | 'dislike';
}

export function isRankingContribution(value: unknown): value is RankingContribution {
  return Boolean(value && typeof value === 'object' && 'name' in value && typeof value.name === 'string'
    && 'choice' in value && (value.choice === 'vote' || value.choice === 'like' || value.choice === 'dislike'));
}

export interface RankingItem {
  contributions?: RankingContribution[];
  hasLyrics?: boolean;
  position: number;
  songId: string;
  title: string;
  artist: { name: string; imageUrl: string | null } | null;
  artistName?: string;
  votes: number;
  vetoes: number;
  points: number;
}

export interface LyricsRecoveryReservation {
  requestId: string;
  revision: string;
  generation: number;
  reservationToken: string;
  attempt: number;
  baseRevision: string | null;
  leaseExpiresAt: string;
  round: number;
  automaticInitial: boolean;
  song: { songId: string; title: string; artistName: string | null };
}

export type LyricsRecoveryCompletion = {
  requestId: string;
  revision: string;
  generation: number;
  reservationToken: string;
} & ({ outcome: 'retry' | 'absent' | 'ambiguous' | 'too_large' } | {
  outcome: 'ready'; source: { url: string; version: string; checksum: string };
  lyrics: string; chartRecord: Record<string, unknown> & { text: string }; transpose?: number;
});

export function normalizeRepertorioOrigin(value: string): string {
  const url = new URL(value.trim());
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
    || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Informe o endereço raiz da instância usando HTTPS.');
  }
  return url.origin;
}

export function localRepertorioOrigin(hostname = window.location.hostname): string | null {
  return hostname === 'localhost' || hostname === '127.0.0.1' ? `http://${hostname}:5290` : null;
}

export function readRepertorioOrigin(): string {
  const local = localRepertorioOrigin();
  if (local) return local;
  try {
    const value = window.localStorage.getItem(REPERTORIO_ORIGIN_KEY);
    return value ? normalizeRepertorioOrigin(value) : '';
  } catch {
    return '';
  }
}

export const INVITE_KEY = 'peekmosaic:repertorio-invite:v1';
export const RANKING_KEY = 'peekmosaic:repertorio-ranking:v1';
export function disconnectRepertorio() {
  window.localStorage.removeItem(REPERTORIO_TOKEN_KEY);
  window.localStorage.removeItem(INVITE_KEY);
  window.localStorage.removeItem(RANKING_KEY);
  window.sessionStorage.removeItem(REPERTORIO_TOKEN_KEY);
  window.localStorage.removeItem(REPERTORIO_ORIGIN_KEY);
  notifyRepertorioAuthorizationChange();
}

export function readRepertorioToken(origin: string): string {
  if (!origin) return '';
  let token = '';
  try {
    const persistent = window.localStorage.getItem(REPERTORIO_TOKEN_KEY);
    const saved = JSON.parse(persistent ?? window.sessionStorage.getItem(REPERTORIO_TOKEN_KEY) ?? 'null');
    if (saved?.origin === origin && origin === readRepertorioOrigin()) {
      token = saved.token;
      if (!persistent && token) saveRepertorioOrigin(origin, token);
    }
  } catch { /* Storage can be unavailable. */ }
  return token;
}

export function integrationOptions(origin: string, signal?: AbortSignal): RequestInit {
  const token = readRepertorioToken(origin);
  return {
    cache: 'no-store', credentials: 'omit', redirect: 'error', signal,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  };
}

function validUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
}

function recoveryPostOptions(origin: string, signal: AbortSignal | undefined, body: unknown): RequestInit {
  const timeout = AbortSignal.timeout(15000);
  const options = integrationOptions(origin, signal ? AbortSignal.any([signal, timeout]) : timeout);
  return { ...options, method: 'POST', headers: { ...options.headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body) };
}

function responseError(response: Response, payload: any): never {
  if (response.status === 401 || payload?.error?.code === 'INVALID_TOKEN') throw new InvalidTokenError('Token inválido.');
  throw new Error(typeof payload?.error?.code === 'string' ? payload.error.code : `HTTP_${response.status}`);
}

export async function reserveLyricsRecovery(apiUrl: string, signal?: AbortSignal): Promise<LyricsRecoveryReservation | null> {
  const url = new URL(apiUrl);
  if (url.origin !== readRepertorioOrigin() || !readRepertorioToken(url.origin)) throw new InvalidTokenError('Token inválido.');
  const response = await fetch(`${apiUrl.replace(/\/+$/, '')}/lyrics/claim`, recoveryPostOptions(url.origin, signal, {}));
  const payload: any = await response.json().catch(() => null);
  if (!response.ok) responseError(response, payload);
  if (payload?.request === null) return null;
  const request = payload?.request;
  if (!request || !validUuid(request.requestId) || request.revision !== request.requestId
    || !validUuid(request.reservationToken) || !Number.isSafeInteger(request.generation)
    || !Number.isSafeInteger(request.attempt)
    || !Number.isSafeInteger(request.round) || typeof request.automaticInitial !== 'boolean'
    || !request.song || !validUuid(request.song.songId) || typeof request.song.title !== 'string'
    || !(request.song.artistName === null || typeof request.song.artistName === 'string')
    || !(request.baseRevision === null || validUuid(request.baseRevision))
    || typeof request.leaseExpiresAt !== 'string') throw new Error('Invalid recovery reservation response.');
  return request as LyricsRecoveryReservation;
}

export async function completeLyricsRecovery(
  apiUrl: string, completion: LyricsRecoveryCompletion, signal?: AbortSignal,
): Promise<{ state: string }> {
  const url = new URL(apiUrl);
  if (url.origin !== readRepertorioOrigin() || !readRepertorioToken(url.origin)) throw new InvalidTokenError('Token inválido.');
  const body = JSON.stringify(completion);
  if (new TextEncoder().encode(body).byteLength > 2 * 1024 * 1024) throw new Error('PAYLOAD_TOO_LARGE');
  const response = await fetch(`${apiUrl.replace(/\/+$/, '')}/lyrics/complete`, recoveryPostOptions(url.origin, signal, completion));
  const payload: any = await response.json().catch(() => null);
  if (!response.ok) responseError(response, payload);
  if (typeof payload?.state !== 'string') throw new Error('Invalid recovery completion response.');
  return payload as { state: string };
}

export async function reopenLyricsRecovery(
  apiUrl: string, songId: string, generation: number, signal?: AbortSignal,
): Promise<{ state: string; generation?: number }> {
  const url = new URL(apiUrl);
  if (url.origin !== readRepertorioOrigin() || !readRepertorioToken(url.origin)) throw new InvalidTokenError('Token inválido.');
  const response = await fetch(`${apiUrl.replace(/\/+$/, '')}/lyrics/catalog-changed`,
    recoveryPostOptions(url.origin, signal, { songId, generation }));
  const payload: any = await response.json().catch(() => null);
  if (!response.ok) responseError(response, payload);
  if (typeof payload?.state !== 'string') throw new Error('Invalid recovery catalog response.');
  return payload as { state: string; generation?: number };
}

function checkedOrigin(value: string, token: string): string {
  const origin = normalizeRepertorioOrigin(value);
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) throw new Error('Token inválido. Confira se você copiou o token completo.');
  return origin;
}

export class InvalidTokenError extends Error {}

export async function connectRepertorio(value: string, token: string) {
  const origin = checkedOrigin(value, token);
  await requestMeeting(origin, '/api/v1/integration/featured-meeting', {
    cache: 'no-store', credentials: 'omit', redirect: 'error',
    signal: AbortSignal.timeout(12000), headers: { Authorization: `Bearer ${token}` },
  });
  return saveRepertorioOrigin(origin, token);
}

export function saveRepertorioOrigin(value: string, token: string): string {
  const origin = checkedOrigin(value, token);
  if (origin !== readRepertorioOrigin()) {
    window.localStorage.removeItem(INVITE_KEY);
    window.localStorage.removeItem(RANKING_KEY);
  }
  window.sessionStorage.removeItem(REPERTORIO_TOKEN_KEY);
  window.localStorage.setItem(REPERTORIO_TOKEN_KEY, JSON.stringify({ origin, token }));
  window.localStorage.setItem(REPERTORIO_ORIGIN_KEY, origin);
  notifyRepertorioAuthorizationChange();
  return origin;
}

export function fetchFeaturedMeeting(origin: string, signal?: AbortSignal): Promise<FeaturedMeeting | null> {
  return fetchMeeting(origin, '/api/v1/integration/featured-meeting', signal);
}

export function fetchMeetingFromInvite(invite: string, signal?: AbortSignal): Promise<FeaturedMeeting | null> {
  const { origin, pathname } = new URL(invite);
  const code = pathname.split('/')[2];
  return fetchMeeting(origin, `/api/v1/integration/meetings/${encodeURIComponent(code)}`, signal);
}

async function fetchMeeting(origin: string, path: string, signal?: AbortSignal): Promise<FeaturedMeeting | null> {
  const base = normalizeRepertorioOrigin(origin);
  const meeting = await requestMeeting(base, path, integrationOptions(base, signal));
  if (!meeting) return null;

  const candidate = meeting as Record<string, unknown>;
  if (typeof candidate.id !== 'string' || typeof candidate.name !== 'string'
    || typeof candidate.rankingUrl !== 'string' || typeof candidate.rankingApiUrl !== 'string') {
    throw new Error('A resposta do encontro em destaque não é válida.');
  }
  const rankingUrl = new URL(candidate.rankingUrl);
  const rankingApiUrl = new URL(candidate.rankingApiUrl);
  if (rankingUrl.origin !== base || rankingApiUrl.origin !== base
    || (rankingUrl.protocol !== 'https:' && rankingUrl.protocol !== 'http:')) {
    throw new Error('Os links do encontro apontam para outra instância.');
  }
  const { items } = await fetchRankingPage(rankingApiUrl.href, 10, null, signal);
  const inviteUrl = typeof candidate.inviteUrl === 'string' && candidate.inviteUrl.startsWith(base + '/e/')
    && /^[/]e[/][A-Za-z0-9_-]+$/.test(candidate.inviteUrl.slice(base.length)) ? candidate.inviteUrl : undefined;
  return { inviteUrl, id: candidate.id, name: candidate.name, rankingUrl: rankingUrl.href, rankingApiUrl: rankingApiUrl.href, items };
}

async function fetchRankingPage(url: string, limit: number, cursor: string | null, signal?: AbortSignal) {
  const rankingQuery = new URL(url);
  rankingQuery.searchParams.set('limit', String(limit));
  if (limit === 100 && readRepertorioToken(rankingQuery.origin)) rankingQuery.searchParams.set('contributions', '1');
  if (cursor) rankingQuery.searchParams.set('cursor', cursor);
  const rankingResponse = await fetch(rankingQuery, integrationOptions(rankingQuery.origin, signal));
  if (rankingResponse.status === 409) throw new RankingChangedError();
  if (!rankingResponse.ok) throw new Error(`O ranking respondeu com ${rankingResponse.status}.`);
  const rankingPayload: unknown = await rankingResponse.json();
  if (!rankingPayload || typeof rankingPayload !== 'object' || !('items' in rankingPayload)
    || !Array.isArray(rankingPayload.items)) {
    throw new Error('A lista de músicas do encontro não é válida.');
  }
  const items: RankingItem[] = rankingPayload.items.map((item: unknown) => {
    if (!item || typeof item !== 'object') throw new Error('Uma música do ranking não é válida.');
    const song = item as Record<string, unknown>;
    if (!Number.isInteger(song.position) || typeof song.songId !== 'string' || typeof song.title !== 'string'
      || !Number.isInteger(song.votes) || !Number.isInteger(song.vetoes) || typeof song.points !== 'number') {
      throw new Error('Uma música do ranking não é válida.');
    }
    let artist: RankingItem['artist'] = null;
    if (song.artist !== null) {
      if (!song.artist || typeof song.artist !== 'object') throw new Error('O artista de uma música não é válido.');
      const candidateArtist = song.artist as Record<string, unknown>;
      if (typeof candidateArtist.name !== 'string'
        || candidateArtist.imageUrl !== null && typeof candidateArtist.imageUrl !== 'string') {
        throw new Error('O artista de uma música não é válido.');
      }
      artist = { name: candidateArtist.name, imageUrl: candidateArtist.imageUrl as string | null };
    }
    return {
      ...(Array.isArray(song.contributions) && song.contributions.every(isRankingContribution)
        ? { contributions: song.contributions.map(({ name, choice }) => ({ name, choice })) } : {}),
      ...(typeof song.hasLyrics === "boolean" ? { hasLyrics: song.hasLyrics } : {}),
      position: song.position as number,
      songId: song.songId,
      title: song.title,
      artist,
      ...(typeof song.artistName === 'string' ? { artistName: song.artistName } : {}),
      votes: song.votes as number,
      vetoes: song.vetoes as number,
      points: song.points,
    };
  });
  return {
    items,
    nextCursor: 'nextCursor' in rankingPayload && typeof rankingPayload.nextCursor === 'string'
      ? rankingPayload.nextCursor : null,
  };
}

class RankingChangedError extends Error {
  constructor() {
    super('O ranking mudou durante o carregamento. Tente novamente.');
  }
}

async function readFullRanking(url: string, signal: AbortSignal): Promise<RankingItem[]> {
  const items: RankingItem[] = [];
  const visited = new Set<string>();
  let cursor: string | null = null;
  do {
    const page = await fetchRankingPage(url, 100, cursor, signal);
    items.push(...page.items);
    cursor = page.nextCursor;
    if (cursor) {
      if (visited.has(cursor)) throw new Error('A paginação do ranking não é válida.');
      visited.add(cursor);
    }
  } while (cursor);
  return items.sort((a, b) => a.position - b.position);
}

export async function fetchFullRanking(url: string, signal: AbortSignal): Promise<RankingItem[]> {
  try {
    return await readFullRanking(url, signal);
  } catch (error) {
    if (!(error instanceof RankingChangedError)) throw error;
    return readFullRanking(url, signal);
  }
}

export function lastRankingLink(origin: string) {
  try {
    const link = new URL(localStorage.getItem(RANKING_KEY) ?? '');
    if (link.origin === origin && !link.username && !link.password && /^\/r\/[\w-]+\/?$/.test(link.pathname)) {
      return link.origin + link.pathname;
    }
  } catch { /* No saved ranking for this connection. */ }
  return undefined;
}

async function requestMeeting(base: string, path: string, options: RequestInit) {
  const response = await fetch(new URL(path, base), options);
  if (response.status === 404 && path.startsWith('/api/v1/integration/meetings/')) {
    const body = await response.json().catch(() => null);
    if (body?.error?.code === 'MEETING_NOT_FOUND') return null;
  }
  if (response.status === 503) {
    const body = await response.json().catch(() => null);
    if (body?.error?.code === "INTEGRATION_DISABLED") {
      throw new Error("Integração desativada. Configure PEEKMOSAIC_TOKEN no servidor do Repertório e reinicie o servidor.");
    }
  }
  if (response.status === 401 || response.status === 403) {
    throw new InvalidTokenError('Token inválido ou sem permissão. Confira o token e tente novamente.');
  }
  if (!response.ok) throw new Error(`A instância respondeu com ${response.status}.`);
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== 'object' || !('meeting' in payload)) {
    throw new Error('A resposta da instância não é válida.');
  }
  const meeting = payload.meeting;
  if (meeting === null) return null;
  if (!meeting || typeof meeting !== 'object') throw new Error('A resposta da instância não é válida.');
  return meeting;
}
