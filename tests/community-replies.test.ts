import { describe, expect, it, vi } from 'vitest';
import type { FeedReply } from '@/lib/community';
import { createReplyReader, emptyReplyCache } from '@/lib/community-replies';

const reply = (id: number): FeedReply => ({
  id,
  author: { id: 1, name: 'Reader', slug: 'reader', avatar: null },
  contentSafe: `<p>Reply ${id}</p>`,
  images: [],
  publishedAt: '2026-11-17T00:00:00Z',
  canDelete: false,
});
const response = (items: FeedReply[], hasNext = false) =>
  Response.json({ ok: true, items, pagination: { hasNext } });

function fixture() {
  let cache = emptyReplyCache();
  const request = vi.fn<typeof fetch>();
  const reader = createReplyReader(
    42,
    (change) => {
      cache = change(cache);
    },
    request,
  );
  return {
    request,
    reader,
    get cache() {
      return cache;
    },
    edit: (items: FeedReply[]) => {
      cache = { ...cache, items };
    },
  };
}

describe('community reply recovery', () => {
  it.each(['http', 'body', 'shape', 'json', 'network'])(
    'does not turn a first-page %s failure into an empty loaded thread; retries page one',
    async (failure) => {
      const f = fixture();
      if (failure === 'network') f.request.mockRejectedValueOnce(new TypeError('offline'));
      else
        f.request.mockResolvedValueOnce(
          failure === 'http'
            ? new Response('{}', { status: 503 })
            : failure === 'body'
              ? Response.json({ ok: false, items: [], pagination: { hasNext: false } })
              : failure === 'shape'
                ? Response.json({ ok: true, items: [] })
                : new Response('invalid json'),
        );
      await f.reader.run(1);
      expect(f.cache).toEqual({ ...emptyReplyCache(), failedPage: 1 });
      expect(f.reader.blocked()).toBe(true);
      f.request.mockResolvedValueOnce(response([reply(1)]));
      await f.reader.retry();
      expect(f.request.mock.calls.map(([url]) => url)).toEqual([
        '/api/discussions/42/replies/?page=1',
        '/api/discussions/42/replies/?page=1',
      ]);
      expect(f.cache).toEqual({
        items: [reply(1)],
        loaded: true,
        page: 1,
        hasNext: false,
        loading: false,
        failedPage: null,
      });
      expect(f.reader.blocked()).toBe(false);
    },
  );

  it('keeps the loaded prefix and page on append refusal, then retries that page without overlaps', async () => {
    const f = fixture();
    f.request.mockResolvedValueOnce(response([reply(1), reply(2)], true));
    await f.reader.run(1);
    f.request.mockRejectedValueOnce(new TypeError('offline'));
    await f.reader.run(2);
    expect(f.cache).toEqual({
      items: [reply(1), reply(2)],
      page: 1,
      hasNext: true,
      loaded: true,
      loading: false,
      failedPage: 2,
    });
    f.request.mockResolvedValueOnce(response([reply(2), reply(3), reply(3)]));
    await f.reader.retry();
    expect(f.request.mock.calls.at(-1)?.[0]).toBe('/api/discussions/42/replies/?page=2');
    expect(f.cache.items.map((item) => item.id)).toEqual([1, 2, 3]);
    expect(f.cache).toMatchObject({ page: 2, hasNext: false, failedPage: null });
  });

  it('locks immediately, preserves local writes/deletes during append, and ignores a late read after unmount', async () => {
    const f = fixture();
    f.request.mockResolvedValueOnce(response([reply(1), reply(2)], true));
    await f.reader.run(1);
    let resolve!: (response: Response) => void;
    f.request.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const flight = f.reader.run(2);
    expect(f.reader.blocked()).toBe(true);
    await f.reader.retry();
    expect(f.request).toHaveBeenCalledTimes(2);
    f.edit([reply(2), reply(9)]);
    resolve(response([reply(3)]));
    await flight;
    expect(f.cache.items.map((item) => item.id)).toEqual([2, 9, 3]);
    f.request.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const stale = f.reader.run(3);
    f.reader.cancel();
    resolve(response([reply(4)]));
    await stale;
    expect(f.cache.items.map((item) => item.id)).toEqual([2, 9, 3]);
    expect(f.cache.page).toBe(2);
  });
});
