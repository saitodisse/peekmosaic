import { publicUrl } from './source-page.js';

export const ARTIST_SIMILARITY_FILE = 'artist-similarity.v1.json';
export const MAX_ARTIST_SIMILARITY_BYTES = 128 * 1024 * 1024;

export function parseArtistSimilarity(bytes) {
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (data?.schemaVersion !== 1 || data.kind !== 'artist-similarity'
    || data.catalogue !== 'artist-portal-scraper' || !Array.isArray(data.artists)
    || data.artists.length < 2 || !Array.isArray(data.pairs)) {
    throw new Error(`Expected the ${ARTIST_SIMILARITY_FILE} format.`);
  }

  const profiles = new Map();
  for (const artist of data.artists) {
    if (typeof artist?.slug !== 'string' || !/^[a-z0-9-]{1,160}$/u.test(artist.slug)
      || typeof artist.name !== 'string' || !artist.name.trim() || profiles.has(artist.slug)) {
      throw new Error('Invalid or duplicate artist.');
    }
    const imageUrl = publicUrl(artist.imageUrl);
    profiles.set(artist.slug, { slug: artist.slug, name: artist.name.trim(), ...(imageUrl ? { imageUrl } : {}), related: [] });
  }

  const seen = new Set();
  let scoredPairs = 0;
  for (const pair of data.pairs) {
    const a = profiles.get(pair?.a);
    const b = profiles.get(pair?.b);
    if (!a || !b || a === b) throw new Error('Invalid artists in a similarity pair.');
    const key = a.slug < b.slug ? `${a.slug}/${b.slug}` : `${b.slug}/${a.slug}`;
    if (seen.has(key)) throw new Error('Duplicate similarity pair.');
    seen.add(key);

    const { similarity, status } = pair;
    if (status === 'insufficient' && similarity === null) continue;
    if (status !== 'scored' || !Number.isFinite(similarity) || similarity < 0 || similarity > 100) {
      throw new Error('Invalid similarity score or pair status.');
    }
    a.related.push({ slug: b.slug, name: b.name, similarity });
    b.related.push({ slug: a.slug, name: a.name, similarity });
    scoredPairs++;
  }

  if (seen.size !== profiles.size * (profiles.size - 1) / 2) {
    throw new Error('The similarity matrix is missing artist pairs.');
  }
  return { profiles: [...profiles.values()], scoredPairs };
}
