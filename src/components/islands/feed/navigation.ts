import type { FeedRoute } from './types';

/** Comma-list ↔ slug array for the multi-select term params. */
export const splitSlugs = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((slug) => slug.trim())
    .filter(Boolean);

/** The non-empty entries of a query dict as URL params, insertion order
    kept. `keys` narrows it to a route's carry list, so a paginated link
    never drops a filter the address bar carries. */
export function queryParams(query: Record<string, string>, keys?: string[]): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of keys ?? Object.keys(query)) {
    const value = query[key];
    if (value) params.set(key, value);
  }
  return params;
}

/** Page-1 → index path; later pages → the page pattern; carry list rides along. */
export function hrefForPage(route: FeedRoute, query: Record<string, string>, page: number): string {
  const base =
    page === 1 || !route.pagePattern
      ? route.index
      : route.pagePattern.replace('{page}', String(page));
  const qs = queryParams(query, route.carry ?? []).toString();
  return qs ? `${base}?${qs}` : base;
}

/**
 * Full pager window: 1 and total always visible, the current page with one
 * neighbour each side, ellipsis markers wherever the sequence jumps.
 */
export function pageItems(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const wanted = new Set(
    [1, 2, current - 1, current, current + 1, total - 1, total].filter((n) => n >= 1 && n <= total),
  );
  const out: (number | 'ellipsis')[] = [];
  let prev = 0;
  for (const n of [...wanted].sort((a, b) => a - b)) {
    if (n - prev > 1) out.push('ellipsis');
    out.push(n);
    prev = n;
  }
  return out;
}
