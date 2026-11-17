import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchFeed, markSeen, SEEN_KEY } from '@/lib/notifications';
import { readCreditEntries } from '@/lib/credit-entries';

const notification = {
  id: 7,
  type: 'announcement',
  title: '&amp;lt;完整通知&amp;gt;',
  body: 'body',
  createdAt: '2026-11-18T00:00:00Z',
};
const entry = {
  id: 7,
  direction: 'in',
  source: 'test',
  ref: 'long-ref',
  amount: 5,
  remaining: 5,
  createdAt: '2026-11-18T00:00:00Z',
  expiresAt: null,
};
const feed = () => ({
  ok: true,
  items: [notification],
  pagination: { page: 2, totalPages: 3, hasNext: true },
});
const ledger = () => ({ ok: true, entries: [entry], pagination: { page: 2, hasNext: true } });
afterEach(() => vi.unstubAllGlobals());

describe('notification read boundary', () => {
  it('requests the exact page and preserves text already decoded by the proxy', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json(feed()));
    expect(await fetchFeed(2, 20, request)).toEqual(feed());
    expect(request).toHaveBeenCalledExactlyOnceWith('/api/notifications/?page=2&perPage=20');
  });
  it.each(['http', 'business', 'missing-page', 'wrong-page', 'bad-row', 'json', 'network'])(
    'rejects %s without returning a successful empty feed',
    async (failure) => {
      const payload = feed();
      const request = vi.fn<typeof fetch>();
      if (failure === 'network') request.mockRejectedValue(new TypeError('offline'));
      else if (failure === 'json') request.mockResolvedValue(new Response('invalid'));
      else {
        const json =
          failure === 'business'
            ? { ...payload, ok: false }
            : failure === 'missing-page'
              ? { ok: true, items: [] }
              : failure === 'wrong-page'
                ? { ...payload, pagination: { ...payload.pagination, page: 1 } }
                : failure === 'bad-row'
                  ? { ...payload, items: [{ ...notification, id: '7' }] }
                  : payload;
        request.mockResolvedValue(Response.json(json, { status: failure === 'http' ? 503 : 200 }));
      }
      expect(await fetchFeed(2, 20, request)).toBeNull();
    },
  );
  it('advances the shared seen watermark without an older surface moving it backwards', () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: vi.fn((key: string, value: string) => {
        data.set(key, value);
      }),
    };
    vi.stubGlobal('localStorage', storage);
    markSeen([notification]);
    markSeen([{ ...notification, createdAt: '2026-11-17T00:00:00Z' }]);
    markSeen([]);
    expect(data.get(SEEN_KEY)).toBe(notification.createdAt);
    expect(storage.setItem).toHaveBeenCalledTimes(1);
  });
  it('continues rendering when local storage is unavailable', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('private');
      },
    });
    expect(() => markSeen([notification])).not.toThrow();
  });
});

describe('credit ledger read boundary', () => {
  it('returns only a complete successful page with the requested cursor', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json(ledger()));
    expect(await readCreditEntries(2, request)).toEqual({ entries: [entry], hasNext: true });
    expect(request).toHaveBeenCalledExactlyOnceWith('/api/credits/entries/?page=2');
  });
  it.each(['http', 'business', 'missing-page', 'wrong-page', 'bad-row', 'json', 'network'])(
    'rejects %s so the coordinator can preserve the committed page',
    async (failure) => {
      const payload = ledger();
      const request = vi.fn<typeof fetch>();
      if (failure === 'network') request.mockRejectedValue(new TypeError('offline'));
      else if (failure === 'json') request.mockResolvedValue(new Response('invalid'));
      else {
        const json =
          failure === 'business'
            ? { ...payload, ok: false }
            : failure === 'missing-page'
              ? { ok: true, entries: [] }
              : failure === 'wrong-page'
                ? { ...payload, pagination: { ...payload.pagination, page: 1 } }
                : failure === 'bad-row'
                  ? { ...payload, entries: [{ ...entry, amount: '5' }] }
                  : payload;
        request.mockResolvedValue(Response.json(json, { status: failure === 'http' ? 503 : 200 }));
      }
      await expect(readCreditEntries(2, request)).rejects.toThrow();
    },
  );
});
