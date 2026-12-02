import { categorizeListing, findChart, listCatalog, maximumChartViews, paginate, searchCharts } from './catalog.js';
import { CHART_TYPE, artistPortraitUrl, contentPath, toContentJson, toMeta, toTextOption } from './payloads.js';

/** Default dependencies; tests replace them without touching the network. */
const DEFAULT_DEPENDENCIES = {
  charts: [],
  baseUrl: 'http://localhost:5295',
  now: () => new Date(),
  requestId: () => undefined,
};

function withDefaults(dependencies) {
  return { ...DEFAULT_DEPENDENCIES, ...(dependencies ?? {}) };
}

function chartNotFound(id) {
  const error = new Error(`Chart not found: ${id}`);
  error.status = 404;
  error.code = 'CHART_NOT_FOUND';
  return error;
}

function assertChart(charts, id) {
  const chart = findChart(charts, id);
  if (!chart) throw chartNotFound(id);
  return chart;
}

/** `GET /catalog/chart/<catalogId>.json` */
export async function catalog(type, catalogId, page, dependencies) {
  const { charts, baseUrl } = withDefaults(dependencies);
  if (type !== CHART_TYPE) return { metas: [] };
  const listing = categorizeListing(listCatalog(charts, catalogId), page?.categories);
  const { items, pagination } = paginate(listing.items, page);
  return { metas: items.map((chart) => toMeta(chart, baseUrl)), pagination, categories: listing.categories };
}

/** `GET /search/chart/<query>.json` */
export async function search(type, query, page, dependencies) {
  const { charts, baseUrl } = withDefaults(dependencies);
  if (type !== CHART_TYPE) return { metas: [] };
  const listing = categorizeListing(searchCharts(charts, query), page?.categories);
  const { items, pagination } = paginate(listing.items, page);
  return { metas: items.map((chart) => toMeta(chart, baseUrl)), pagination, categories: listing.categories };
}

/** `GET /text/chart/<id>.json` */
export async function text(type, id, options, dependencies) {
  const { charts, baseUrl } = withDefaults(dependencies);
  if (type !== CHART_TYPE) throw chartNotFound(id);
  const chart = assertChart(charts, id);
  return { texts: [toTextOption(chart, baseUrl)] };
}

/** `GET /text/chart/<id>/content.txt` */
export async function content(type, id, options, dependencies) {
  const { charts } = withDefaults(dependencies);
  if (type !== CHART_TYPE) throw chartNotFound(id);
  return assertChart(charts, id).text;
}

/** `GET /text/chart/<id>/content.json` */
export async function contentJson(type, id, options, dependencies) {
  const { charts, baseUrl, now, requestId } = withDefaults(dependencies);
  if (type !== CHART_TYPE) throw chartNotFound(id);
  const chart = assertChart(charts, id);
  const artistSlug = chart.artist?.slug;
  let artistImage;
  if (artistSlug && !artistPortraitUrl(chart, baseUrl)) {
    for (const candidate of charts) {
      if (candidate.artist?.slug !== artistSlug) continue;
      artistImage = artistPortraitUrl(candidate, baseUrl);
      if (artistImage) break;
    }
  }
  return {
    body: toContentJson(chart, {
      baseUrl,
      artistImage,
      requestId: requestId(),
      durationMs: 0,
      generatedAt: now().toISOString(),
      catalogueMaxViews: maximumChartViews(charts),
    }),
  };
}

/** Absolute content URL of one chart, used by the traffic panel and the tests. */
export function chartContentUrl(baseUrl, id, extension = 'txt') {
  return new URL(contentPath({ id }, extension), baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`).href;
}
