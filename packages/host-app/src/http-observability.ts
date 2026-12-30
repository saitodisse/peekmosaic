interface BrowserHttpExchange {
  source: string;
  method: string;
  url: string;
  request: unknown;
  response?: unknown;
  durationMs: number;
  error?: unknown;
}

const PRIVATE_FIELD = /^(?:authorization|body|bodytext|chartbody|content|lyrics?|password|passphrase|privatekey|secret|text|token)$/iu;

function scrubUrl(value: string) {
  try {
    const url = new URL(value);
    url.username = '';
    url.password = '';
    if (url.search) url.search = '?[redacted]';
    url.hash = '';
    return url.href;
  } catch { return '[redacted URL]'; }
}

function scrub(value: unknown, key = ''): unknown {
  if (PRIVATE_FIELD.test(key.replace(/[_-]/gu, '').toLowerCase())) return '[redacted]';
  if (typeof value === 'string') {
    if (key.toLowerCase().includes('url')) return scrubUrl(value);
    return value.replace(/Bearer\s+[A-Za-z0-9_-]{16,}/gu, 'Bearer [redacted]');
  }
  if (Array.isArray(value)) return value.map((item) => scrub(item));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([childKey, child]) => [childKey, scrub(child, childKey)]));
  }
  return value;
}

export function headersToObject(headers: Headers | undefined): Record<string, string> {
  if (!headers) return {};
  const result: Record<string, string> = {};
  headers.forEach((value, name) => { result[name] = value; });
  return result;
}

/**
 * Keeps the HTTP exchange expandable in DevTools, with separate request and
 * response objects so the complete body is not hidden in a string.
 */
export function logBrowserHttpExchange(exchange: BrowserHttpExchange): void {
  const safe = scrub(exchange) as BrowserHttpExchange;
  const label = `[addons-poc][HTTP] ${safe.method} ${safe.url}`;
  const browserConsole = globalThis.console;
  browserConsole.groupCollapsed?.(label);
  browserConsole.log('Request sent by the page', safe.request);
  if (safe.response !== undefined) browserConsole.log('Response received by the page', safe.response);
  if (safe.error !== undefined) browserConsole.error('HTTP exchange error', safe.error);
  browserConsole.log('Complete exchange', safe);
  browserConsole.groupEnd?.();
}

export function logBrowserDebugPayload({
  url,
  status,
  ok,
  headers,
  body,
  bodyText,
  durationMs,
}: {
  url: string;
  status: number;
  ok: boolean;
  headers: Record<string, string>;
  body: unknown;
  bodyText: string;
  durationMs: number;
}): void {
  const browserConsole = globalThis.console;
  browserConsole.groupCollapsed?.(`[addons-poc][DEBUG] GET ${scrubUrl(url)}`);
  browserConsole.log('Debug received by the host', scrub(body));
  browserConsole.log('Raw debug body', '[redacted]');
  browserConsole.log('Debug HTTP response', { status, ok, headers: scrub(headers), durationMs });
  browserConsole.groupEnd?.();
}
