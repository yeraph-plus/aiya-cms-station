import { describe, expect, it, vi } from 'vitest';
import type { FeedThread } from '@/lib/community';
import { readCommunityFeed, type CommunityIntent } from '@/lib/community-feed';
import { appendUnique, createFeedLoader, type FeedLoadState } from '@/lib/feed-loader';

const thread = (id: number): FeedThread => ({
  id,
  title: 'Literal &amp; title',
  board: null,
  status: 'open',
  author: {
    id: 1,
    name: 'Literal &lt;reader&gt;',
    slug: 'reader',
    avatar: {
      url: '/media/avatar.png',
      alt: 'Avatar',
      width: 80,
      height: 80,
    },
  },
  replies: 0,
  tags: [],
  images: [],
  lastReplyAt: '',
  publishedAt: '',
  canEdit: false,
  canDelete: false,
  canReply: true,
  contentSafe: '<p>Safe body</p>',
  likes: 0,
  viewerLiked: false,
});
const intent = (overrides: Partial<CommunityIntent> = {}): CommunityIntent => ({
  board: '',
  sort: 'last_activity',
  q: '',
  mode: 'replace',
  page: 1,
  ...overrides,
});
const body = (items = [thread(1)], page = 1, totalItems = 3) => ({
  ok: true,
  items,
  pagination: {
    page,
    perPage: 2,
    totalItems,
    totalPages: Math.ceil(totalItems / 2),
    hasNext: page < Math.ceil(totalItems / 2),
    hasPrevious: page > 1,
  },
});

function fixture() {
  const request = vi.fn<typeof fetch>();
  let rows = [thread(1)];
  let page = 1;
  let committed = intent();
  let state: FeedLoadState<CommunityIntent> = { loading: false, failed: null };
  const loader = createFeedLoader({
    request: (operation: CommunityIntent) => readCommunityFeed(operation, request),
    commit: (operation, result) => {
      rows =
        operation.mode === 'append'
          ? appendUnique(rows, result.items, (row) => row.id)
          : result.items;
      page = result.pagination.page;
      committed = operation;
    },
    change: (next) => {
      state = next;
    },
  });
  return {
    request,
    loader,
    get rows() {
      return rows;
    },
    get page() {
      return page;
    },
    get state() {
      return state;
    },
    get committed() {
      return committed;
    },
  };
}

describe('community main feed recovery', () => {
  it.each(['http', 'body', 'json', 'network', 'items', 'row', 'pagination', 'wrongPage', 'cursor'])(
    'keeps the loaded rows and exact failed query after %s failure',
    async (failure) => {
      const f = fixture();
      const operation = intent({ board: 'discussion', sort: 'newest', q: '#中文# &?' });
      const payload = body();
      if (failure === 'network') f.request.mockRejectedValueOnce(new TypeError('offline'));
      else if (failure === 'json') f.request.mockResolvedValueOnce(new Response('invalid'));
      else {
        const bad =
          failure === 'body'
            ? { ...payload, ok: false }
            : failure === 'items'
              ? { ...payload, items: {} }
              : failure === 'row'
                ? { ...payload, items: [{ ...thread(1), author: null }] }
                : failure === 'pagination'
                  ? { ...payload, pagination: null }
                  : failure === 'wrongPage'
                    ? body([thread(2)], 2)
                    : failure === 'cursor'
                      ? { ...payload, pagination: { ...payload.pagination, hasNext: false } }
                      : payload;
        f.request.mockResolvedValueOnce(
          Response.json(bad, { status: failure === 'http' ? 503 : 200 }),
        );
      }
      await f.loader.run(operation);
      expect(f.rows).toEqual([thread(1)]);
      expect(f.page).toBe(1);
      expect(f.committed).toEqual(intent());
      expect(f.state).toEqual({ loading: false, failed: operation });
      expect(f.loader.blocked()).toBe(true);
      f.request.mockResolvedValueOnce(Response.json(body([thread(2)])));
      await f.loader.retry();
      const urls = f.request.mock.calls.map(([url]) => String(url));
      expect(urls[0]).toBe(urls[1]);
      const query = new URL(urls[1]!, 'http://localhost').searchParams;
      expect(Object.fromEntries(query)).toEqual({
        page: '1',
        board: 'discussion',
        sort: 'newest',
        q: '#中文# &?',
      });
      expect(f.rows).toEqual([thread(2)]);
      expect(f.state).toEqual({ loading: false, failed: null });
    },
  );

  it('validates cloaked media but preserves already decoded proxy text', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(body()));
    const result = await readCommunityFeed(intent(), request);
    expect(result.items[0]).toEqual(thread(1));
    expect(request).toHaveBeenCalledWith('/api/discussions/?page=1');
  });

  it('retries the failed append before advancing, deduplicating overlapping IDs', async () => {
    const f = fixture();
    f.request.mockRejectedValueOnce(new TypeError('offline'));
    await f.loader.run(intent({ mode: 'append', page: 2 }));
    expect(f.page).toBe(1);
    f.request.mockResolvedValueOnce(Response.json(body([thread(1), thread(2), thread(2)], 2)));
    await f.loader.retry();
    expect(f.request.mock.calls.map(([url]) => url)).toEqual([
      '/api/discussions/?page=2',
      '/api/discussions/?page=2',
    ]);
    expect(f.rows.map((row) => row.id)).toEqual([1, 2]);
    expect(f.page).toBe(2);
  });

  it.each([false, true])(
    'newest replacement supersedes an in-flight append (old rejection=%s)',
    async (rejectOld) => {
      const f = fixture();
      let resolve!: (response: Response) => void;
      let reject!: (error: Error) => void;
      f.request.mockImplementationOnce(
        () =>
          new Promise((done, fail) => {
            resolve = done;
            reject = fail;
          }),
      );
      const flight = f.loader.run(intent({ mode: 'append', page: 2 }));
      await f.loader.run(intent({ q: 'old' }));
      const latest = intent({ sort: 'newest', q: 'latest' });
      await f.loader.run(latest);
      f.request.mockResolvedValueOnce(Response.json(body([thread(9)])));
      if (rejectOld) reject(new TypeError('offline'));
      else resolve(Response.json(body([thread(2)], 2)));
      await flight;
      expect(f.request).toHaveBeenCalledTimes(2);
      expect(f.rows).toEqual([thread(9)]);
      expect(f.committed).toEqual(latest);
      expect(f.state.failed).toBeNull();
    },
  );

  it('cancels late results on unmount', async () => {
    const f = fixture();
    let resolve!: (response: Response) => void;
    f.request.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const flight = f.loader.run(intent({ q: 'late' }));
    f.loader.cancel();
    resolve(Response.json(body([thread(7)])));
    await flight;
    expect(f.rows).toEqual([thread(1)]);
    expect(f.committed).toEqual(intent());
  });
});
