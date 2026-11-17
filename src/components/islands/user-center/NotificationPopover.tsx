import { useEffect, useRef, useState } from 'react';

import { BellIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import Spinner from '@/components/islands/Spinner';
import { notificationTime } from '@/lib/format';
import { sanitizeNotificationHtml } from '@/lib/content';
import { fetchFeed, markSeen, SEEN_KEY, type NotificationFeedItem } from '@/lib/notifications';
import { useFeedLoader } from '@/lib/use-feed-loader';
import { t, type Locale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { UserCenterCopy } from './types';

/** The full-feed page this bubble links into (0.96.0). */
export const NOTIFICATIONS_PAGE_PATH = '/notifications/';

/**
 * Notification bubble: bell trigger + popover feed + unread dot. Mounted
 * OUTSIDE the session gate (next to the color-mode toggle, 0.96.0):
 * guests read the backend's guest-level broadcast slice through the same
 * proxy, signed-in visitors additionally get their targeted rows.
 */
export function NotificationPopover({
  copy,
  locale,
  localeTag,
  timezone,
}: {
  copy: UserCenterCopy;
  locale: Locale;
  localeTag: string;
  /** Site calendar timezone (from /site); dates render in it. */
  timezone?: string;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationFeedItem[]>([]);
  const [unread, setUnread] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const { run, retry, cancel, loading, failed } = useFeedLoader({
    request: async (visible: boolean) => {
      const feed = await fetchFeed();
      if (!feed) throw new Error('Notifications unavailable');
      return { visible, items: feed.items };
    },
    commit: (_visible, result) => {
      setItems(result.items);
      if (result.visible) {
        markSeen(result.items);
        setUnread(false);
      } else {
        let seen = '';
        try {
          seen = localStorage.getItem(SEEN_KEY) ?? '';
        } catch {
          /* storage unavailable */
        }
        setUnread(result.items.some((item) => item.createdAt > seen));
      }
    },
  });

  // Background unread check; the result also primes the panel content. The
  // island mounts once per shell (desktop + mobile) and the shell CSS hides
  // exactly one — a display:none instance skips the fetch; opening the
  // popover always refreshes, so a viewport cross-over self-heals.
  useEffect(() => {
    if (rootRef.current && rootRef.current.getClientRects().length === 0) return;
    void run(false);
  }, []);

  const handleOpen = (next: boolean) => {
    setOpen(next);
    if (!next) {
      cancel();
      return;
    }
    void run(true);
  };

  return (
    <span ref={rootRef}>
      <Popover open={open} onOpenChange={handleOpen}>
        {/* Tooltip context wraps from OUTSIDE the trigger chain: the two
            Radix triggers must nest directly (PopoverTrigger >
            TooltipTrigger > button) or the popover's click/ref dies in the
            non-spreading Tooltip.Root. */}
        <Tooltip>
          <PopoverTrigger asChild>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={copy.notifications}
                className="relative text-foreground"
              >
                <BellIcon className="size-[18px]" />
                {unread && (
                  <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-primary" />
                )}
              </Button>
            </TooltipTrigger>
          </PopoverTrigger>
          <TooltipContent>{copy.notifications}</TooltipContent>
        </Tooltip>
        <PopoverContent align="end" sideOffset={8} className="w-80 overflow-hidden p-0">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <span className="text-sm font-semibold">{copy.notifications}</span>
            <a
              href={NOTIFICATIONS_PAGE_PATH}
              className="text-xs text-body-muted transition-colors hover:text-primary"
            >
              {copy.notificationsViewAll} →
            </a>
          </div>
          <div className="max-h-80 overflow-y-auto">
            {failed !== null && (
              <div className="flex flex-col items-center gap-3 px-4 py-8">
                <p role="alert" className="text-sm text-error">
                  {copy.notificationsError}
                </p>
                <Button variant="outline" size="sm" onClick={() => void retry()}>
                  {t(locale).common.retry}
                </Button>
              </div>
            )}
            {loading && (
              <div className="px-4 py-8 text-center">
                <Spinner label={copy.notificationsLoading} />
              </div>
            )}
            {!loading && failed === null && items.length === 0 && (
              <p className="px-4 py-8 text-center text-sm text-body-muted">
                {copy.notificationsEmpty}
              </p>
            )}
            {!loading &&
              failed === null &&
              items
                .slice(0, 20)
                .map((item) => (
                  <FeedRow key={item.id} item={item} localeTag={localeTag} timezone={timezone} />
                ))}
          </div>
        </PopoverContent>
      </Popover>
    </span>
  );
}

/** One notification row (title / date / excerpt) — shared shape with the
    full-feed page island. The title ships as notification HTML (the
    backend's soft reference anchor, zero-routing): the sanitizer resolves
    it into a routed href and strips the transport data attributes, so a
    resolvable row reads as a plain link into the content. */
export function FeedRow({
  item,
  localeTag,
  timezone,
  full = false,
}: {
  item: NotificationFeedItem;
  localeTag: string;
  timezone?: string;
  full?: boolean;
}) {
  const created = item.createdAt ? new Date(item.createdAt) : null;
  const valid = created !== null && !Number.isNaN(created.getTime());
  return (
    <article className="border-b border-border px-4 py-3 last:border-b-0">
      <p
        className={cn(
          'text-sm font-medium [&_a]:text-foreground [&_a]:transition-colors hover:[&_a]:text-primary',
          full ? 'break-words' : 'truncate',
        )}
        dangerouslySetInnerHTML={{ __html: sanitizeNotificationHtml(item.title) }}
      />
      {valid && (
        <time dateTime={item.createdAt} className="mt-0.5 block text-2xs text-body-muted">
          {/* localeTag is the BCP 47 tag the shells convert from page.locale;
              notificationTime degrades a malformed tag instead of throwing
              (a throw inside this row unmounts the whole island). */}
          {notificationTime(item.createdAt, localeTag, timezone)}
        </time>
      )}
      <p
        className={cn(
          'mt-1 break-words text-xs leading-5 text-body-muted',
          !full && 'line-clamp-2',
          full && 'whitespace-pre-line',
        )}
      >
        {item.body}
      </p>
    </article>
  );
}
