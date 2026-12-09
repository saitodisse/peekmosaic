export const ARTIST_SIMILARITY_MAX_BYTES = 128 * 1024 * 1024;

export interface SimilarityArtist {
  slug: string;
  name: string;
  source?: { url: string; collectedAt: string };
}

export interface SimilarityEvidence {
  kind: string;
  url: string;
  collectedAt?: string;
  detail?: string;
}

export interface SimilarityPair {
  a: string;
  b: string;
  similarity: number | null;
  status: 'scored' | 'insufficient';
  evidence?: SimilarityEvidence[];
}

export interface ArtistSimilarityMatrix {
  generatedAt: string;
  source: { model: string; modelVersion?: string };
  artists: SimilarityArtist[];
  artistsBySlug: Map<string, SimilarityArtist>;
  pairsByArtist: Map<string, SimilarityPair[]>;
  pairsByKey: Map<string, SimilarityPair>;
  scoredPairs: number;
  insufficientPairs: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function isHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password;
  } catch {
    return false;
  }
}

function requireValid(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function pairKey(first: string, second: string) {
  return first < second ? `${first}\u0000${second}` : `${second}\u0000${first}`;
}

export function parseArtistSimilarityMatrix(json: string): ArtistSimilarityMatrix {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error('O arquivo não contém um JSON válido.');
  }

  requireValid(isRecord(value) && value.schemaVersion === 1 && value.kind === 'artist-similarity'
    && value.catalogue === 'artist-portal-scraper', 'Este arquivo não segue o formato artist-similarity.v1.json.');
  requireValid(isDate(value.generatedAt), 'O arquivo não informa uma data de geração válida.');
  requireValid(isRecord(value.source) && typeof value.source.model === 'string' && value.source.model.trim().length > 0
    && (value.source.modelVersion === undefined || typeof value.source.modelVersion === 'string'),
  'O arquivo não identifica o modelo que gerou as comparações.');
  requireValid(Array.isArray(value.artists) && value.artists.length >= 2 && value.artists.length <= 5_000,
    'A matriz precisa incluir entre 2 e 5.000 artistas.');

  const artists: SimilarityArtist[] = [];
  const artistsBySlug = new Map<string, SimilarityArtist>();
  for (const candidate of value.artists) {
    requireValid(isRecord(candidate) && typeof candidate.slug === 'string'
      && /^[a-z0-9-]{1,160}$/u.test(candidate.slug) && typeof candidate.name === 'string' && candidate.name.trim().length > 0,
    'O arquivo contém uma identificação de artista inválida.');
    requireValid(!artistsBySlug.has(candidate.slug), `A matriz repete o artista “${candidate.slug}”.`);
    let source: SimilarityArtist['source'];
    if (candidate.source !== undefined) {
      requireValid(isRecord(candidate.source) && isHttpUrl(candidate.source.url) && isDate(candidate.source.collectedAt),
        `A origem do artista “${candidate.slug}” é inválida.`);
      source = { url: candidate.source.url, collectedAt: candidate.source.collectedAt };
    }
    const artist = { slug: candidate.slug, name: candidate.name.trim(), ...(source ? { source } : {}) };
    artists.push(artist);
    artistsBySlug.set(artist.slug, artist);
  }

  const expectedPairs = artists.length * (artists.length - 1) / 2;
  requireValid(Array.isArray(value.pairs) && value.pairs.length === expectedPairs,
    `Esta matriz está incompleta. Para ${artists.length} artistas, o modo full exige ${expectedPairs.toLocaleString('pt-BR')} pares.`);

  const pairsByArtist = new Map(artists.map(({ slug }) => [slug, [] as SimilarityPair[]]));
  const pairsByKey = new Map<string, SimilarityPair>();
  let scoredPairs = 0;
  let insufficientPairs = 0;
  for (const candidate of value.pairs) {
    requireValid(isRecord(candidate) && typeof candidate.a === 'string' && typeof candidate.b === 'string'
      && candidate.a < candidate.b && artistsBySlug.has(candidate.a) && artistsBySlug.has(candidate.b),
    'A matriz contém um par com artistas ausentes ou em ordem inválida.');
    requireValid(candidate.status === 'scored' || candidate.status === 'insufficient',
      'O modo full aceita somente pares concluídos.');
    requireValid(candidate.status === 'scored'
      ? typeof candidate.similarity === 'number' && Number.isFinite(candidate.similarity)
        && candidate.similarity >= 0 && candidate.similarity <= 100
      : candidate.similarity === null,
    'Uma nota de similaridade não corresponde ao estado do par.');
    const key = pairKey(candidate.a, candidate.b);
    requireValid(!pairsByKey.has(key), 'A matriz contém um par duplicado.');
    let evidence: SimilarityEvidence[] | undefined;
    if (candidate.evidence !== undefined) {
      requireValid(Array.isArray(candidate.evidence), 'A matriz contém vínculos documentados inválidos.');
      evidence = candidate.evidence.map((item) => {
        requireValid(isRecord(item) && typeof item.kind === 'string' && isHttpUrl(item.url)
          && (item.collectedAt === undefined || isDate(item.collectedAt))
          && (item.detail === undefined || typeof item.detail === 'string'), 'A matriz contém um vínculo documentado inválido.');
        return {
          kind: item.kind,
          url: item.url,
          ...(item.collectedAt ? { collectedAt: item.collectedAt } : {}),
          ...(item.detail ? { detail: item.detail } : {}),
        };
      });
    }
    const pair: SimilarityPair = {
      a: candidate.a,
      b: candidate.b,
      similarity: candidate.similarity as number | null,
      status: candidate.status as SimilarityPair['status'],
      ...(evidence?.length ? { evidence } : {}),
    };
    pairsByKey.set(key, pair);
    pairsByArtist.get(pair.a)!.push(pair);
    pairsByArtist.get(pair.b)!.push(pair);
    if (pair.status === 'scored') scoredPairs += 1;
    else insufficientPairs += 1;
  }

  return {
    generatedAt: value.generatedAt,
    source: { model: value.source.model, ...(value.source.modelVersion ? { modelVersion: value.source.modelVersion } : {}) },
    artists: artists.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR') || a.slug.localeCompare(b.slug)),
    artistsBySlug,
    pairsByArtist,
    pairsByKey,
    scoredPairs,
    insufficientPairs,
  };
}

export function similarityPair(matrix: ArtistSimilarityMatrix, first: string, second: string) {
  return matrix.pairsByKey.get(pairKey(first, second));
}

export function normalizeArtistSearch(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
}
