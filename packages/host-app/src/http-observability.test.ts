import { afterEach, describe, expect, it, vi } from 'vitest';
import { logBrowserDebugPayload, logBrowserHttpExchange } from './http-observability';

describe('logBrowserDebugPayload', () => {
  afterEach(() => vi.restoreAllMocks());

  it('redacts lyrics, credentials, raw bodies, and URL query secrets from debug logs', () => {
    const groupCollapsed = vi.spyOn(console, 'groupCollapsed').mockImplementation(() => undefined);
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const groupEnd = vi.spyOn(console, 'groupEnd').mockImplementation(() => undefined);
    const body = { addon: 'text-wikipedia', entries: [{ sequence: 1 }], lyrics: 'private verse', token: 'secret-token' };
    const bodyText = JSON.stringify(body);

    logBrowserDebugPayload({
      url: 'http://localhost:5294/debug/traffic.json',
      status: 200,
      ok: true,
      headers: { 'content-type': 'application/json', authorization: 'Bearer abcdefghijklmnop' },
      body,
      bodyText,
      durationMs: 12,
    });

    expect(groupCollapsed).toHaveBeenCalledWith('[addons-poc][DEBUG] GET http://localhost:5294/debug/traffic.json');
    expect(log).toHaveBeenCalledWith('Debug received by the host', {
      addon: 'text-wikipedia', entries: [{ sequence: 1 }], lyrics: '[redacted]', token: '[redacted]',
    });
    expect(log).toHaveBeenCalledWith('Raw debug body', '[redacted]');
    expect(log).toHaveBeenCalledWith('Debug HTTP response', {
      status: 200,
      ok: true,
      headers: { 'content-type': 'application/json', authorization: '[redacted]' },
      durationMs: 12,
    });
    expect(groupEnd).toHaveBeenCalledOnce();
  });

  it('redacts chart content and signed query parameters from browser exchange traces', () => {
    const groupCollapsed = vi.spyOn(console, 'groupCollapsed').mockImplementation(() => undefined);
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const groupEnd = vi.spyOn(console, 'groupEnd').mockImplementation(() => undefined);
    logBrowserHttpExchange({
      source: 'test', method: 'GET', url: 'https://catalog.example/chart/content.json?sig=private',
      request: { headers: { Authorization: 'Bearer abcdefghijklmnop' }, body: null },
      response: { status: 200, body: { text: 'private verse', lyrics: 'private verse' } }, durationMs: 1,
    });
    expect(groupCollapsed).toHaveBeenCalledWith('[addons-poc][HTTP] GET https://catalog.example/chart/content.json?[redacted]');
    expect(JSON.stringify(log.mock.calls)).not.toContain('private verse');
    expect(JSON.stringify(log.mock.calls)).not.toContain('abcdefghijklmnop');
    expect(groupEnd).toHaveBeenCalledOnce();
  });
});
