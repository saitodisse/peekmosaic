import { afterEach, describe, expect, it, vi } from 'vitest';
import { completeLyricsRecovery, fetchFeaturedMeeting, fetchFullRanking, fetchMeetingFromInvite, normalizeRepertorioOrigin,
  readRepertorioOrigin, reserveLyricsRecovery } from './repertorio-integration';
import { chooserNamesBySong } from './integration-ranking';

const origin = 'https://repertorio.example.org';

afterEach(() => vi.unstubAllGlobals());

describe('Repertório integration', () => {
  it('normalizes a secure instance origin and permits localhost for development', () => {
    expect(normalizeRepertorioOrigin(`${origin}/`)).toBe(origin);
    expect(normalizeRepertorioOrigin('http://localhost:3000')).toBe('http://localhost:3000');
  });

  it('uses the local Repertório even if production is saved in local storage', () => {
    const getItem = vi.fn(() => origin);
    const localStorage = { getItem };
    vi.stubGlobal('window', { location: { hostname: 'localhost' }, localStorage });
    expect(readRepertorioOrigin()).toBe('http://localhost:5290');
    expect(getItem).not.toHaveBeenCalled();
    vi.stubGlobal('window', { location: { hostname: 'www.peekmosaic.com' }, localStorage });
    expect(readRepertorioOrigin()).toBe(origin);
  });

  it('rejects insecure public origins, paths, and credentials', () => {
    expect(() => normalizeRepertorioOrigin('http://repertorio.example.org')).toThrow();
    expect(() => normalizeRepertorioOrigin(`${origin}/admin`)).toThrow();
    expect(() => normalizeRepertorioOrigin('https://guest:password@repertorio.example.org')).toThrow();
  });

  it('returns no featured meeting without requesting a ranking', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ meeting: null })));
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchFeaturedMeeting(origin)).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reads and validates the first page of the public ranking', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        meeting: {
          id: 'meeting-id', name: 'Sábado',
          rankingUrl: `${origin}/r/long-read-code`,
          rankingApiUrl: `${origin}/api/v1/integration/rankings/long-read-code`,
        },
      })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [{
        position: 1, songId: 'song-id', title: 'Andar com Fé',
        artist: { name: 'Gilberto Gil', imageUrl: null }, votes: 2, vetoes: 0, points: 20,
      }] })));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchFeaturedMeeting(origin)).resolves.toMatchObject({
      name: 'Sábado',
      items: [{ position: 1, title: 'Andar com Fé', points: 20 }],
    });
    expect(String(fetchMock.mock.calls[1][0])).toContain('limit=10');
  });

  it('opens the local meeting from its invite independently of the featured meeting', async () => {
    const local = 'http://localhost:5290';
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ meeting: {
        id: 'local-meeting', name: 'Encontro local',
        rankingUrl: `${local}/r/read-code`,
        rankingApiUrl: `${local}/api/v1/integration/rankings/read-code`,
      } }))
      .mockResolvedValueOnce(Response.json({ items: [] }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchMeetingFromInvite(`${local}/e/invite-code`)).resolves.toMatchObject({ id: 'local-meeting' });
    expect(String(fetchMock.mock.calls[0][0])).toBe(`${local}/api/v1/integration/meetings/invite-code`);
  });

  it('recognizes an ended invite without treating a network failure as closure', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: { code: 'MEETING_NOT_FOUND' } }, { status: 404 }))
      .mockRejectedValueOnce(new Error('offline'));
    vi.stubGlobal('fetch', request);
    await expect(fetchMeetingFromInvite(origin + '/e/invite')).resolves.toBeNull();
    await expect(fetchMeetingFromInvite(origin + '/e/invite')).rejects.toThrow('offline');
  });

  it('rejects links that leave the configured instance', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      meeting: {
        id: 'meeting-id', name: 'Sábado',
        rankingUrl: 'https://other.example.org/r/long-read-code',
        rankingApiUrl: `${origin}/api/v1/integration/rankings/long-read-code`,
      },
    })));
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchFeaturedMeeting(origin)).rejects.toThrow('outra instância');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('requests chooser contributions with an Authorization header and never puts the token in the URL', async () => {
    const token = 'a'.repeat(40);
    const values = new Map<string, string>();
    const local = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    };
    vi.stubGlobal('window', { location: { hostname: 'www.peekmosaic.com' }, localStorage: local,
      sessionStorage: { getItem: () => null, removeItem: () => undefined }, dispatchEvent: vi.fn() });
    local.setItem('peekmosaic:repertorio-origin:v1', origin);
    local.setItem('peekmosaic:repertorio-token:v1', JSON.stringify({ origin, token }));
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ items: [{
      position: 1, songId: 'song', title: 'Canção', artist: null, votes: 2, vetoes: 0, points: 6,
      contributions: [{ name: 'Ana', choice: 'vote' }, { name: 'Ana', choice: 'vote' }, { name: 'Bia', choice: 'like' }],
    }] }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const rows = await fetchFullRanking(`${origin}/api/v1/integration/rankings/123456789012345678901234`, new AbortController().signal);
      expect(rows[0]?.contributions).toHaveLength(3);
      expect(String(fetchMock.mock.calls[0]?.[0])).toContain('contributions=1');
      expect(String(fetchMock.mock.calls[0]?.[0])).not.toContain(token);
      expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('Authorization')).toBe(`Bearer ${token}`);
    } finally {
      local.removeItem('peekmosaic:repertorio-origin:v1');
      local.removeItem('peekmosaic:repertorio-token:v1');
    }
  });

  it('claims and completes one reserved recovery using the configured token and no content in URLs', async () => {
    const token = 'k'.repeat(40);
    const localStorage = new Map<string, string>([
      ['peekmosaic:repertorio-origin:v1', origin],
      ['peekmosaic:repertorio-token:v1', JSON.stringify({ origin, token })],
    ]);
    vi.stubGlobal('window', { location: { hostname: 'www.peekmosaic.com' },
      localStorage: { getItem: (key: string) => localStorage.get(key) ?? null,
        setItem: (key: string, value: string) => localStorage.set(key, value),
        removeItem: (key: string) => localStorage.delete(key) },
      sessionStorage: { getItem: () => null, removeItem: () => undefined }, dispatchEvent: vi.fn() });
    const requestId = '37d7d48b-1e14-4121-8704-cc8f0bd964e2';
    const reservationToken = '1cb17dca-599b-43b8-a24e-8dab2b34a009';
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ request: { requestId, revision: requestId, generation: 2,
        reservationToken, attempt: 1, leaseExpiresAt: '2027-01-01T00:00:45.000Z', baseRevision: null,
        round: 3, automaticInitial: true, song: { songId: '6ab0d14b-d88e-4cc7-b2e9-3c4f4140d0a5',
          title: 'Canção', artistName: 'Artista' } } }))
      .mockResolvedValueOnce(Response.json({ state: 'complete' }));
    vi.stubGlobal('fetch', fetchMock);
    const apiUrl = `${origin}/api/v1/integration/rankings/123456789012345678901234`;
    const reservation = await reserveLyricsRecovery(apiUrl);
    expect(reservation?.generation).toBe(2);
    const result = await completeLyricsRecovery(apiUrl, { requestId, revision: requestId, generation: 2,
      reservationToken, outcome: 'ready', source: { url: 'https://catalog.example/chart/content.json',
        version: 'Principal:checksum', checksum: 'a'.repeat(64) }, lyrics: 'private verse', chartRecord: { text: 'private verse' } });
    expect(result).toEqual({ state: 'complete' });
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      apiUrl + '/lyrics/claim', apiUrl + '/lyrics/complete',
    ]);
    expect(String(fetchMock.mock.calls[0]?.[0])).not.toContain(token);
    expect(new Headers(fetchMock.mock.calls[1]?.[1]?.headers).get('Authorization')).toBe(`Bearer ${token}`);
  });

  it('derives only vote names, sorts them in Portuguese, preserves homonyms, and suppresses unauthenticated names', () => {
    const rows = [{ songId: 'song', contributions: [
      { name: 'Bia', choice: 'vote' as const }, { name: 'Ana', choice: 'vote' as const },
      { name: 'Ana', choice: 'vote' as const }, { name: 'Álvaro', choice: 'vote' as const },
      { name: 'Zeca', choice: 'dislike' as const },
    ] }];
    expect(chooserNamesBySong(rows, true).get('song')).toEqual(['Álvaro', 'Ana', 'Ana', 'Bia']);
    expect(chooserNamesBySong(rows, false).size).toBe(0);
  });
});
