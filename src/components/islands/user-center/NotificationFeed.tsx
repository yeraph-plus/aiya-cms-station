import { useEffect, useState } from 'react';
import { LoaderCircleIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import Spinner from '@/components/islands/Spinner';
import { FeedRow } from '@/components/islands/user-center/NotificationPopover';
import { fetchFeed, markSeen, type NotificationFeedItem } from '@/lib/notifications';
import { appendUnique } from '@/lib/feed-loader';
import { useFeedLoader } from '@/lib/use-feed-loader';
import { t, type Locale } from '@/lib/i18n';

interface FeedCopy {
  notifications: string;
  notificationsLoading: string;
  notificationsEmpty: string;
  notificationsError: string;
  notificationsLoadMore: string;
}

interface Props {
  locale: Locale;
  copy: FeedCopy;
  localeTag: string;
  /** Site calendar timezone (from /site); dates render in it. */
  timezone?: string;
}

const PER_PAGE = 20;

/**
 * Full notification feed page (`/notifications/`, 0.96.0): the same
 * same-origin proxy and client-owned read state as the header bubble —
 * visiting the page marks everything currently known as seen, which
 * clears the bell's unread dot. Guests read the backend's guest-level
 * broadcast slice; signed-in visitors additionally get their targeted
 * rows. Pagination appends in place until the backend says the feed is
 * exhausted.
 */
export default function NotificationFeed({ copy, locale, localeTag, timezone }: Props) {
  const [items, setItems] = useState<NotificationFeedItem[]>([]);
  const [page, setPage] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const { run, retry, blocked, loading, failed } = useFeedLoader({
    request: async (nextPage: number) => {
      const feed = await fetchFeed(nextPage, PER_PAGE);
      if (!feed) throw new Error('Notifications unavailable');
      return feed;
    },
    commit: (nextPage, feed) => {
      const list = feed.items;
      setItems((previous) =>
        nextPage === 1 ? list : appendUnique(previous, list, (item) => item.id),
      );
      setPage(nextPage);
      setHasNext(feed.pagination?.hasNext ?? false);
      if (nextPage === 1) markSeen(list);
    },
  });

  useEffect(() => {
    void run(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadMore = () => {
    if (!blocked() && hasNext) void run(page + 1);
  };

  return (
    <div className="rounded-lg border border-border bg-surface">
      {page === 0 && failed === null && (
        <div className="px-6 py-12 text-center">
          <Spinner label={copy.notificationsLoading} />
        </div>
      )}
      {page > 0 && items.length === 0 && (
        <p className="px-6 py-12 text-center text-sm text-body-muted">{copy.notificationsEmpty}</p>
      )}
      {items.length > 0 && (
        <div>
          {items.map((item) => (
            <FeedRow key={item.id} item={item} localeTag={localeTag} timezone={timezone} full />
          ))}
        </div>
      )}
      {failed !== null && (
        <div className="flex flex-col items-center gap-3 px-6 py-6">
          <p role="alert" className="text-sm text-error">
            {copy.notificationsError}
          </p>
          <Button variant="outline" size="sm" onClick={() => void retry()}>
            {t(locale).common.retry}
          </Button>
        </div>
      )}
      {page > 0 && hasNext && failed === null && (
        <div className="border-t border-border p-4 text-center">
          <Button variant="outline" size="sm" disabled={loading} onClick={loadMore}>
            {loading && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
            {copy.notificationsLoadMore}
          </Button>
        </div>
      )}
    </div>
  );
}
