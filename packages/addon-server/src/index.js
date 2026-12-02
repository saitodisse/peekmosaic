import { createServer } from 'node:http';
import { validateManifest as validateProtocolManifest } from '@addons-poc/protocol';
export { createTrafficRecorder } from './traffic.js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const CONTENT_TYPES = {
  json: 'application/json',
  txt: 'text/plain; charset=utf-8',
};

const DEBUG_TRAFFIC_PATH = '/debug/traffic.json';
const SENSITIVE_HEADERS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'proxy-authorization',
  'x-api-key',
  'x-client-ip',
  'x-forwarded-for',
  'x-real-ip',
  'forwarded',
  'cf-connecting-ip',
  'true-client-ip',
]);

function headersToObject(headers) {
  return Object.fromEntries(
    Object.entries(headers ?? {}).map(([name, value]) => [
      name,
      SENSITIVE_HEADERS.has(name.toLowerCase()) ? '[redacted]' : Array.isArray(value) ? value.join(', ') : String(value ?? ''),
    ]),
  );
}

function pageRequest(searchParams) {
  const rawLimit = searchParams.get('limit');
  const cursor = searchParams.get('cursor') ?? undefined;
  const lang = searchParams.get('lang') ?? undefined;
  const categories = searchParams.getAll('category');
  if (rawLimit === null && cursor === undefined && lang === undefined && categories.length === 0) return undefined;

  let limit;
  if (rawLimit !== null) {
    limit = Number(rawLimit);
    if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Invalid limit parameter');
  }
  return {
    ...(limit === undefined ? {} : { limit }),
    ...(cursor === undefined ? {} : { cursor }),
    ...(lang === undefined ? {} : { lang }),
    ...(categories.length ? { categories } : {}),
  };
}

/**
 * Builds an HTTP server for a Stremio-style text add-on.
 *
 * Served routes:
 *   GET /manifest.json                     → validated manifest
 *   GET /catalog/<type>/<catalogId>.json   → { metas: [...], pagination? }
 *   GET /search/<type>/<query>.json        → { metas: [...], pagination? }
 *   GET /text/<type>/<id>.json             → { texts: [{ id, url, lang, name }] }
 *   GET /text/<type>/<id>/content.txt      → plain text content
 *   GET /text/<type>/<id>/content.json     → structured content and metadata
 *   GET /debug/traffic.json                → local request and response history
 *
 * The add-on identity is the manifest URL (the same rule used by Stremio).
 *
 * @param {object} options
 * @param {Record<string, unknown>} options.manifest Stremio-style manifest.
 * @param {number} options.port HTTP port.
 * @param {Record<string, { body: Uint8Array, contentType: string, cacheControl?: string }>} [options.assets] Public static files keyed by URL path.
 * @param {{
 *   catalog(type: string, catalogId: string, page?: { limit?: number, cursor?: string, lang?: string, categories?: string[] }): Promise<{ metas: unknown[], categories?: string[], pagination?: { limit: number, total?: number, next?: string } }>,
 *   search(type: string, query: string, page?: { limit?: number, cursor?: string, lang?: string, categories?: string[] }): Promise<{ metas: unknown[], categories?: string[], pagination?: { limit: number, total?: number, next?: string } }>,
 *   text(type: string, id: string, options?: { lang?: string }): Promise<{ texts: unknown[] }>,
 *   content(type: string, id: string, options?: { lang?: string }): Promise<string>,
 *   contentJson?(type: string, id: string, options?: { lang?: string }): Promise<unknown | { body: unknown, headers?: Record<string, string> }>,
 *   debugTraffic?(): unknown | Promise<unknown>,
 * }} options.handlers Resource handlers.
 * @param {string} [options.name] Name used in logs.
 * @param {(event: Record<string, unknown>) => void} [options.onTraffic] Local traffic observer.
 * @returns {Promise<{ url: string, manifestUrl: string, close(): Promise<void> }>}
 */
export async function createAddonServer(options) {
  const { manifest, port, handlers, name, onTraffic, assets = {} } = options;

  for (const [path, asset] of Object.entries(assets)) {
    if (!path.startsWith('/') || path.startsWith('//') || path.includes('..')
      || !(asset?.body instanceof Uint8Array) || typeof asset.contentType !== 'string' || !asset.contentType.trim()
      || (asset.cacheControl !== undefined && (typeof asset.cacheControl !== 'string' || !asset.cacheControl.trim()))) {
      throw new Error(`Invalid static asset configuration for ${path}`);
    }
  }

  const validation = validateProtocolManifest(manifest);
  if (!validation.valid) {
    throw new Error(`Invalid manifest: ${validation.errors.join(', ')}`);
  }

  let requestSequence = 0;
  const server = createServer(async (req, res) => {
    const requestUrl = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const url = requestUrl.pathname;
    const requestId = `${name ?? manifest.id}-http-${++requestSequence}`;
    const observed = url !== DEBUG_TRAFFIC_PATH;
    const startedAt = Date.now();

    const record = (event) => {
      if (!observed) return;
      try {
        onTraffic?.({
          source: name ?? manifest.id,
          requestId,
          method: req.method,
          url: requestUrl.href,
          path: url,
          ...event,
        });
      } catch (error) {
        console.error(`[${name ?? manifest.id}] could not record traffic`, error);
      }
    };

    const requestBody = {
      method: req.method,
      url: requestUrl.href,
      path: url,
      queryString: requestUrl.search,
      query: Object.fromEntries(requestUrl.searchParams.entries()),
      headers: headersToObject(req.headers),
      body: null,
    };
    record({ direction: 'incoming', phase: 'request', request: requestBody });

    const respond = (status, body, contentType, extraHeaders = {}) => {
      const bodyText = typeof body === 'string' ? body : JSON.stringify(body) ?? '';
      const customHeaders = Object.fromEntries(
        Object.entries(extraHeaders ?? {})
          .filter(([, value]) => value != null)
          .map(([name, value]) => [name, String(value)]),
      );
      const headers = {
        ...CORS_HEADERS,
        ...customHeaders,
        'Content-Type': contentType,
        'Content-Length': String(Buffer.byteLength(bodyText, 'utf8')),
      };
      res.writeHead(status, headers);
      res.end(status === 204 ? undefined : bodyText);
      record({
        direction: 'outgoing',
        phase: 'response',
        status,
        ok: status >= 200 && status < 300,
        headers,
        response: { status, ok: status >= 200 && status < 300, headers, body, bodyText },
        durationMs: Date.now() - startedAt,
      });
    };

    const respondJson = (body, status = 200, extraHeaders = {}) => respond(status, body, CONTENT_TYPES.json, extraHeaders);
    const respondText = (body, status = 200, extraHeaders = {}) => respond(status, body, CONTENT_TYPES.txt, extraHeaders);
    const respondAsset = (asset) => {
      const headers = {
        ...CORS_HEADERS,
        'Cache-Control': asset.cacheControl ?? 'public, max-age=86400',
        'Content-Length': String(asset.body.byteLength),
        'Content-Type': asset.contentType,
      };
      res.writeHead(200, headers);
      res.end(req.method === 'HEAD' ? undefined : asset.body);
      record({
        direction: 'outgoing',
        phase: 'response',
        status: 200,
        ok: true,
        headers,
        response: { status: 200, ok: true, headers, body: { byteLength: asset.body.byteLength } },
        durationMs: Date.now() - startedAt,
      });
    };

    if (req.method === 'OPTIONS') {
      respond(204, '', 'text/plain; charset=utf-8');
      return;
    }

    try {
      // Manifest
      if (url === '/manifest.json') {
        respondJson(manifest, 200, { 'Cache-Control': 'no-store' });
        return;
      }

      // Local history for the host observability terminal.
      if (url === DEBUG_TRAFFIC_PATH) {
        if (typeof handlers.debugTraffic !== 'function') {
          respondText('Add-on: observability is not enabled', 404);
          return;
        }
        respondJson(await handlers.debugTraffic());
        return;
      }

      if ((req.method === 'GET' || req.method === 'HEAD') && Object.hasOwn(assets, url)) {
        respondAsset(assets[url]);
        return;
      }

      // /catalog/<type>/<catalogId>.json
      let match = url.match(/^\/catalog\/([^/]+)\/([^/]+)\.json$/);
      if (match) {
        const [, type, catalogId] = match;
        respondJson(await handlers.catalog(decodeURIComponent(type), decodeURIComponent(catalogId), pageRequest(requestUrl.searchParams)));
        return;
      }

      // /search/<type>/<query>.json
      match = url.match(/^\/search\/([^/]+)\/([^/]+)\.json$/);
      if (match) {
        const [, type, query] = match;
        respondJson(await handlers.search(decodeURIComponent(type), decodeURIComponent(query), pageRequest(requestUrl.searchParams)));
        return;
      }

      // /text/<type>/<id>/content.txt
      match = url.match(/^\/text\/([^/]+)\/([^/]+)\/content\.txt$/);
      if (match) {
        const [, type, id] = match;
        respondText(await handlers.content(decodeURIComponent(type), decodeURIComponent(id), { lang: requestUrl.searchParams.get('lang') ?? undefined }));
        return;
      }

      // /text/<type>/<id>/content.json
      match = url.match(/^\/text\/([^/]+)\/([^/]+)\/content\.json$/);
      if (match) {
        const [, type, id] = match;
        if (typeof handlers.contentJson !== 'function') {
          respondJson({ error: 'NOT_IMPLEMENTED', message: 'This add-on does not publish structured content.' }, 404);
          return;
        }
        const result = await handlers.contentJson(decodeURIComponent(type), decodeURIComponent(id), { lang: requestUrl.searchParams.get('lang') ?? undefined });
        if (result && typeof result === 'object' && Object.prototype.hasOwnProperty.call(result, 'body')) {
          respondJson(result.body, 200, result.headers);
        } else {
          respondJson(result);
        }
        return;
      }

      // /text/<type>/<id>.json
      match = url.match(/^\/text\/([^/]+)\/([^/]+)\.json$/);
      if (match) {
        const [, type, id] = match;
        const payload = await handlers.text(decodeURIComponent(type), decodeURIComponent(id), { lang: requestUrl.searchParams.get('lang') ?? undefined });
        // Relative content URLs become absolute URLs for this server
        // (the same behavior Stremio uses for subtitle files).
        const texts = (payload.texts ?? []).map((item) => {
          const t = item;
          for (const field of ['url', 'contentJsonUrl']) {
            if (typeof t[field] === 'string' && t[field].startsWith('/')) {
              t[field] = `${base}${t[field]}`;
            }
          }
          return t;
        });
        respondJson({ texts });
        return;
      }

      respondText('Add-on: route not found', 404);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const status = Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599
        ? error.status
        : 500;
      if (status === 404 && url.endsWith('.json')) {
        respondJson({ error: error?.code ?? 'NOT_FOUND', message, status }, status);
      } else {
        respondText(status === 404 ? message : `Internal error: ${message}`, status);
      }
    }
  });

  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(port, () => {
      server.removeListener('error', rejectListen);
      resolveListen();
    });
  });

  // Effective port (important when port = 0 and Node chooses a free port).
  const address = server.address();
  const effectivePort = typeof address === 'object' && address ? address.port : port;
  const base = `http://localhost:${effectivePort}`;

  return {
    url: base,
    manifestUrl: `${base}/manifest.json`,
    close: () =>
      new Promise((done) => {
        server.close(() => done());
      }),
  };
}
