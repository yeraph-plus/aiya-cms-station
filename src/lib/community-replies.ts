import type { FeedReply } from './community';
import { appendUnique, createFeedLoader } from './feed-loader';

export interface ReplyCache {
  items: FeedReply[];
  page: number;
  hasNext: boolean;
  loading: boolean;
  loaded: boolean;
  failedPage: number | null;
}

export const emptyReplyCache = (): ReplyCache => ({
  items: [],
  page: 0,
  hasNext: false,
  loading: false,
  loaded: false,
  failedPage: null,
});

/** Each thread owns a read lock and precise retry. Functional updates keep
 * successful local reply writes/deletes when a later page arrives. */
export function createReplyReader(
  threadId: number,
  update: (change: (previous: ReplyCache) => ReplyCache) => void,
  request: typeof fetch = fetch,
) {
  return createFeedLoader<number, { items: FeedReply[]; hasNext: boolean }>({
    request: async (page) => {
      const response = await request(`/api/discussions/${threadId}/replies/?page=${page}`);
      const json = (await response.json().catch(() => null)) as {
        ok?: boolean;
        items?: FeedReply[];
        pagination?: { hasNext?: boolean };
      } | null;
      if (
        !response.ok ||
        !json?.ok ||
        !Array.isArray(json.items) ||
        typeof json.pagination?.hasNext !== 'boolean'
      ) {
        throw new Error('Replies unavailable');
      }
      return { items: json.items, hasNext: json.pagination.hasNext };
    },
    commit: (page, result) =>
      update((previous) => ({
        ...previous,
        items:
          page === 1 ? result.items : appendUnique(previous.items, result.items, (item) => item.id),
        page,
        hasNext: result.hasNext,
        loaded: true,
      })),
    change: ({ loading, failed }) =>
      update((previous) => ({
        ...previous,
        loading,
        failedPage: failed,
      })),
  });
}
