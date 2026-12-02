import { VOICINGS } from './data/voicings.js';
import { chartCategory, chartSections } from './catalog.js';
import { chartVersionRecord } from './chart-versions.js';
import { scraperAlbumCover, sourcePageMetadata, youtubeVideo } from './source-page.js';

/** Content type used by every chart in this catalogue. */
export const CHART_TYPE = 'chart';
/** Path segment of the content routes, kept in one place for the manifest. */
export const CONTENT_PATH = 'text';

export const CONTENT_LICENSE = 'MIT';
/** Versions of the parser and of the AST that the text is published against. */
export const PARSER_VERSION = '1.0.0';
export const AST_VERSION = '1.0.0';

function absolute(baseUrl, path, query) {
  const url = new URL(path, baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  return url.href;
}

export function contentPath(chart, extension) {
  return `${CONTENT_PATH}/${CHART_TYPE}/${encodeURIComponent(chart.id)}/content.${extension}`;
}

/** Short description reused by the search rows and by the structured payload. */
export function chartDescription(chart) {
  return [chart.artist?.name ?? 'Unknown artist', chart.key ? `key ${chart.key}` : '', chart.capo ? `capo ${chart.capo}` : '', chart.tempo ? `${chart.tempo} BPM` : ''].filter(Boolean).join(' · ');
}

/** One-line summary of the notation, used where the host renders plain text. */
export function chartSummary(chart) {
  const sections = chartSections(chart.text);
  const names = sections.map((section) => section.title).join(', ');
  const shapes = chart.chords?.length ? ` and shapes ${chart.chords.join(', ')}` : '';
  return `Chord chart in ${chart.key} with ${sections.length} section${sections.length === 1 ? '' : 's'}${names ? ` (${names})` : ''}${shapes}.`;
}

export function artistPortraitUrl(chart, baseUrl) {
  // Scraper page metadata puts both artist portraits and album covers in imageUrl.
  const scraperPortrait = chart.sourceId === 'artist-portal-scraper'
    && /^https:\/\/[^/]+\.sscdn\.co\/letras\/[^/]+\/fotos\//i.test(chart.imageUrl ?? '');
  return chart.artist?.image
    ? absolute(baseUrl, chart.artist.image)
    : scraperPortrait ? chart.imageUrl : undefined;
}

export function chartAlbumCover(chart) {
  return chart.album?.coverImage ?? (chart.sourceId === 'artist-portal-scraper'
    ? scraperAlbumCover(chart.imageUrl) : undefined);
}

/** Row shape shared by the `catalog` and `search` resources. */
export function toMeta(chart, baseUrl, versionCount = chart.versionCount ?? 1) {
  const artistImage = artistPortraitUrl(chart, baseUrl);
  const albumCover = chartAlbumCover(chart);
  return {
    id: chart.id,
    type: CHART_TYPE,
    name: chart.title,
    artist: chart.artist?.name,
    image: artistImage ?? chart.imageUrl,
    displayFields: [
      { id: 'artist', label: 'Artist', value: chart.artist?.name ?? 'Unknown artist', image: artistImage },
      { id: 'song', label: 'Song', value: chart.title, image: albumCover ?? chart.imageUrl, url: absolute(baseUrl, contentPath(chart, 'txt')) },
      { id: 'versions', label: 'Versions', value: String(versionCount) },
      { id: 'category', label: 'Category', value: chartCategory(chart) },
      {
        id: 'album',
        label: 'Album · First released',
        value: chart.album?.title ?? '—',
        image: albumCover,
        detail: chart.album?.firstReleasedYear ? String(chart.album.firstReleasedYear) : undefined,
      },
    ],
    description: chartDescription(chart),
    url: absolute(baseUrl, contentPath(chart, 'txt')),
    emoji: '🎼',
  };
}

/** Voicing shapes of the chart, so a renderer never needs a second lookup. */
export function chartVoicings(chart) {
  return (chart.chords ?? []).map((symbol) => {
    // Imported charts retain their declared chord symbols.
    if (chart.sourceRoot) return { symbol };
    const voicing = VOICINGS[symbol];
    if (!voicing) return { symbol };
    return { symbol, frets: voicing.frets, fingers: voicing.fingers, position: voicing.position };
  });
}

/** Options returned by the `text` resource; the host fetches content on demand. */
export function toTextOption(chart, baseUrl) {
  return {
    id: chart.id,
    name: `${chart.title} — ${chart.artist?.name ?? 'Unknown artist'}`,
    description: chartSummary(chart),
    url: absolute(baseUrl, contentPath(chart, 'txt')),
    contentJsonUrl: absolute(baseUrl, contentPath(chart, 'json')),
    key: chart.key,
    capo: chart.capo,
    tempo: chart.tempo,
    time: chart.time,
    difficulty: chart.difficulty,
    updatedAt: chart.updatedAt,
  };
}

/**
 * Structured payload of one chart.
 *
 * The vocabulary follows the AC archive: a musical work (title and artist), a
 * playable version (key, capo, tempo), and the chord chart itself (`text`).
 * `content`, `source`, and `observability` reuse the shape of the Wikipedia
 * add-on so both add-ons are read the same way.
 */
export function toContentJson(chart, options) {
  const { baseUrl, requestId, durationMs, generatedAt, catalogueMaxViews } = options;
  const text = chart.text;
  const contentUrl = absolute(baseUrl, contentPath(chart, 'json'));
  const genre = chart.genre;
  const statistics = chart.statistics;
  const sourceUrl = chart.sourceUrl ?? chart.sourceRoot ?? contentUrl;
  const query = `${chart.artist?.name ?? ''} ${chart.title}`.trim();
  const musicVideo = youtubeVideo(chart.videos?.music)?.url;
  const lessonVideo = youtubeVideo(chart.videos?.lesson)?.url;
  return {
    id: chart.id,
    type: CHART_TYPE,
    title: chart.title,
    description: chartDescription(chart),
    externalLinks: [
      { label: 'YouTube', url: musicVideo ?? `https://www.youtube.com/results?${new URLSearchParams({ search_query: query })}` },
      ...(lessonVideo && lessonVideo !== musicVideo ? [{ label: 'Aula no YouTube', url: lessonVideo }] : []),
      { label: 'YouTube Music', url: `https://music.youtube.com/search?${new URLSearchParams({ q: query })}` },
    ],
    extract: chartSummary(chart),
    musicalWork: {
      title: chart.title,
      artistSlug: chart.artist?.slug,
      artistName: chart.artist?.name,
      artistId: chart.artist?.id,
      artistSourceUrl: chart.artist?.sourceUrl,
      artistImage: artistPortraitUrl(chart, baseUrl) ?? options.artistImage,
      albumTitle: chart.album?.title,
      firstReleasedYear: chart.album?.firstReleasedYear,
      composers: chart.composers ?? [],
      ...(genre && typeof genre === 'object' && !Array.isArray(genre) ? { genre } : {}),
    },
    playableVersion: {
      id: `${chart.id}-original`,
      label: chartVersionRecord(chart)?.label ?? chart.versionLabel ?? 'Original',
      key: chart.key,
      capo: chart.capo,
      tempo: chart.tempo,
      time: chart.time,
      difficulty: chart.difficulty,
      ...(statistics && typeof statistics === 'object' && !Array.isArray(statistics) ? {
        statistics: {
          ...statistics,
          ...(catalogueMaxViews > 0 ? { catalogueMaxViews } : {}),
        },
      } : {}),
    },
    notation: {
      format: 'chord-over-lyrics',
      sectionMarkers: 'square-brackets',
      annotationLines: 'parentheses',
      tuning: 'E A D G B E',
    },
    /**
     * The chart as a record, in the vocabulary of the AC archive: a playable
     * version points at one chart, the text is the canonical body, and a
     * checksum plus parser versions make a change detectable.
     */
    chordChart: {
      id: `${chart.id}-chart`,
      playableVersionId: `${chart.id}-original`,
      rawFormat: 'chord-over-lyrics',
      rawText: text,
      rawTextChecksum: options.checksum,
      sourceKey: chart.key,
      capo: chart.capo,
      instrumentId: 'guitar',
      tuningId: 'guitar-standard',
      parserVersion: PARSER_VERSION,
      astVersion: AST_VERSION,
      verifiedStatus: 'community',
      updatedAt: chart.updatedAt,
    },
    sections: chartSections(text),
    chords: chartVoicings(chart),
    tags: chart.tags ?? [],
    content: {
      text,
      charCount: Array.from(text).length,
      lineCount: text.split('\n').length,
      contentType: 'text/plain',
      encoding: 'utf-8',
    },
    source: {
      name: chart.sourceName ?? 'Chord chart catalogue',
      provider: chart.sourceRoot ? 'chord-catalog' : 'addon-chord-catalog',
      origin: new URL(sourceUrl).origin,
      url: sourceUrl,
      ...sourcePageMetadata({ ...chart.page, canonicalUrl: chart.canonicalUrl, imageUrl: chart.imageUrl }, sourceUrl),
      ...(chart.sourceRoot ? { catalogueUrl: chart.sourceRoot } : { license: CONTENT_LICENSE }),
    },
    observability: {
      requestId: requestId ?? 'not-recorded',
      durationMs: Number.isFinite(durationMs) ? durationMs : 0,
      collectedAt: generatedAt ?? new Date(0).toISOString(),
    },
  };
}
