import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchFeaturedMeeting, normalizeRepertorioOrigin, readRepertorioOrigin } from './repertorio-integration';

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
});
