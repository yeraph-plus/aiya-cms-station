/**
 * Client-side notification feed plumbing shared by the header bubble and
 * the /notifications/ page (0.96.0): the wire fetch rides the same-origin
 * proxy (guests included — the backend answers its guest-level broadcast
 * slice), and read state stays a client-owned last-seen marker per the
 * notification contract. No server imports: both islands import this.
 */

import { notificationSchema } from './core/contracts';

export interface NotificationFeedItem {
  id: number;
  /** Notification HTML: the escaped message wrapped in the backend's soft
      reference anchor (data-aiya-ref, zero-routing) when the target
      resolves — render through `sanitizeNotificationHtml`, never as text. */
  title: string;
  /** Plain-text excerpt. */
  body: string;
  createdAt: string;
}

export interface NotificationPagination {
  page: number;
  totalPages: number;
  hasNext: boolean;
}

export interface NotificationFeed {
  ok: true;
  items: NotificationFeedItem[];
  pagination: NotificationPagination;
}

/** Read state is client-owned per the notification contract: the newest
    createdAt is compared against the locally stored last-seen marker. */
export const SEEN_KEY = 'aiya-notifications-seen';

/** Marks everything currently known as seen (both surfaces write the same
    marker, so opening either one clears the unread dot). */
export function markSeen(items: NotificationFeedItem[]): void {
  const max = newest(items);
  if (max !== '') {
    try {
      const previous = localStorage.getItem(SEEN_KEY) ?? '';
      if (max > previous) localStorage.setItem(SEEN_KEY, max);
    } catch {
      /* storage unavailable: the dot just stays */
    }
  }
}

export const newest = (items: NotificationFeedItem[]): string =>
  items.reduce<string>((max, item) => (item.createdAt > max ? item.createdAt : max), '');

export async function fetchFeed(
  page = 1,
  perPage?: number,
  request: typeof fetch = fetch,
): Promise<NotificationFeed | null> {
  try {
    const params = new URLSearchParams();
    if (page > 1) params.set('page', String(page));
    if (perPage) params.set('perPage', String(perPage));
    const query = params.toString();
    const response = await request(`/api/notifications/${query ? `?${query}` : ''}`);
    const json = (await response.json().catch(() => null)) as NotificationFeed | null;
    if (
      !response.ok ||
      json?.ok !== true ||
      !notificationSchema.array().safeParse(json.items).success ||
      typeof json.pagination?.hasNext !== 'boolean' ||
      json.pagination.page !== page ||
      !Number.isInteger(json.pagination.totalPages)
    )
      return null;
    // Validate without decoding the proxy's display text a second time.
    return json;
  } catch {
    return null;
  }
}
