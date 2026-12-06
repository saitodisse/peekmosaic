export const REPERTORIO_ORIGIN_KEY = 'peekmosaic:repertorio-origin:v1';

export interface FeaturedMeeting {
  id: string;
  name: string;
  rankingUrl: string;
  rankingApiUrl: string;
  items: RankingItem[];
}

export interface RankingItem {
  position: number;
  songId: string;
  title: string;
  artist: { name: string; imageUrl: string | null } | null;
  votes: number;
  vetoes: number;
  points: number;
}

export function normalizeRepertorioOrigin(value: string): string {
  const url = new URL(value.trim());
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
    || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Informe o endereço raiz da instância usando HTTPS.');
  }
  return url.origin;
}

export function readRepertorioOrigin(): string {
  try {
    const value = window.localStorage.getItem(REPERTORIO_ORIGIN_KEY);
    return value ? normalizeRepertorioOrigin(value) : '';
  } catch {
    return '';
  }
}

export function saveRepertorioOrigin(value: string): string {
  const origin = normalizeRepertorioOrigin(value);
  window.localStorage.setItem(REPERTORIO_ORIGIN_KEY, origin);
  return origin;
}

export async function fetchFeaturedMeeting(origin: string, signal?: AbortSignal): Promise<FeaturedMeeting | null> {
  const base = normalizeRepertorioOrigin(origin);
  const response = await fetch(new URL('/api/v1/integration/featured-meeting', base), {
    cache: 'no-store', signal,
  });
  if (!response.ok) throw new Error(`A instância respondeu com ${response.status}.`);
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== 'object' || !('meeting' in payload)) {
    throw new Error('A resposta da instância não é válida.');
  }
  const meeting = payload.meeting;
  if (meeting === null) return null;
  if (!meeting || typeof meeting !== 'object') throw new Error('A resposta da instância não é válida.');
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
  const rankingQuery = new URL(rankingApiUrl);
  rankingQuery.searchParams.set('limit', '10');
  const rankingResponse = await fetch(rankingQuery, { cache: 'no-store', signal });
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
      position: song.position as number,
      songId: song.songId,
      title: song.title,
      artist,
      votes: song.votes as number,
      vetoes: song.vetoes as number,
      points: song.points,
    };
  });
  return {
    id: candidate.id,
    name: candidate.name,
    rankingUrl: rankingUrl.href,
    rankingApiUrl: rankingApiUrl.href,
    items,
  };
}
