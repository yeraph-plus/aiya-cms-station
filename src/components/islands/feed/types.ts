import type { Locale } from '@/lib/i18n';
import type { Pagination, PostSummary } from '@/lib/core/contracts';

/** Route shapes computed by the Astro page — the island never invents URLs. */
export interface FeedRoute {
  /** Page-1 path (no query). */
  index: string;
  /** Path pattern for pages ≥ 2 with a "{page}" slot. */
  pagePattern?: string;
  /** Query keys carried through pagination hrefs (e.g. ["q"]). */
  carry?: string[];
}

/** One taxonomy term as the toolbar chips and the panel rows render it: the
    label plus the term icon meta the server resolved through the lucide
    lookup. Both surfaces share the shape, so a term moves between them (the
    category table's split) without being re-projected. */
export interface TermItem {
  slug: string;
  name: string;
  /** Inner SVG of the term's icon meta; null/absent renders the label only. */
  icon?: string | null;
}

/** One category chip of the inline filter toolbar (Astro-built). */
export interface LoopChip extends TermItem {
  /** Crawlable single-term target (the entry page) for the non-JS
      fallback; a click toggles the query URL instead (single-select). */
  href: string;
  /** Published content count of the term (WP's own per-term count, direct
      relationships only, unfiltered by the visitor's NSFW preference — a
      total-volume figure) — marked beside the name; absent renders none. */
  count?: number;
}

export interface PageMeta {
  page: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

export type LoopView = 'list' | 'grid';

/** One vocabulary group of the collapsible tag filter panel (Astro-built):
    posts ship a single flat group, resources one per tag vocabulary. */
export interface TagGroup {
  /** Stable group id (the WP taxonomy code). */
  key: string;
  /** Localized group heading; shown only when several groups exist. */
  label: string;
  items: Array<{
    slug: string;
    name: string;
    /** Server-resolved lucide inner SVG for the term's icon meta. */
    icon?: string | null;
  }>;
}

export interface PostLoopProps {
  /** Same-origin JSON feed, e.g. "/api/feed/posts/". */
  endpoint: string;
  /** Initial items + state: server-fetched, SSR-rendered. */
  items: PostSummary[];
  pagination: Pick<Pagination, 'page' | 'totalPages' | 'hasNext' | 'hasPrevious'>;
  page: number;
  /** Current filter state (q / category / author). */
  query: Record<string, string>;
  route: FeedRoute;
  perPage?: number;
  /** Taxonomy chips rendered left of the view toggle in one toolbar row;
      clicks filter the loop client-side (筛选重置页码). Only the "all" chip
      plus the busiest categories reach the row (lib/filters splits the table
      at CATEGORY_CHIP_CAP); the terms left over render in the panel's
      category row — both sides write the same single-select `category`
      param, so the table stays one filter. */
  chips?: LoopChip[];
  /** Label of the category taxonomy the chips list: the toolbar row's
      aria-label and the heading of the panel's category row. */
  categoryLabel?: string;
  /** Standing label of the toolbar's left slot for the filter-less mode
      (author archives and other lists that carry no chips): it takes the
      place the chips row would occupy, so the row keeps a visible section
      title and the view toggle stays anchored right. Ignored when chips
      render — the two never share the slot. */
  heading?: string;
  /** Inner SVG of the heading's lucide icon, resolved server-side through
      the lucide lookup; null/absent renders the label only. */
  headingIcon?: string | null;
  /** Tag filter groups for the collapsible panel under the toolbar (toggled
      multi-select); absent (or all empty) hides their rows. The panel's
      category row comes from `chips`, not from here. */
  tagGroups?: TagGroup[];
  /** Summary feeds (homepage sections) set false: their toggle row would
      dangle under the section header — the preference still applies from
      any full list page. */
  showViewToggle?: boolean;
  /** Archive target linked by the heading text (homepage sections); its presence
      selects the compact header pager instead of the full footer pager:
      the archive target the section's window summarizes. Rendered only
      when provided; pages with a view toggle never pass it. */
  more?: { href: string; label: string };
  /** Initial layout; the visitor's toggle persists over it (localStorage).
      Summary feeds pin their own: pass `stickyView={false}` there. */
  defaultView?: LoopView;
  /** When false the stored layout preference is ignored and defaultView
      stands — homepage sections fix their card-grid look regardless of
      what the visitor chose on a full list page. */
  stickyView?: boolean;
  emptyText: string;
  errorText: string;
  locale: Locale;
}
