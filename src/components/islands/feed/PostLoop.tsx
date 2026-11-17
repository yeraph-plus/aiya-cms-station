import { useEffect, useRef, useState } from 'react';
import { AlignLeftIcon, ChevronDownIcon, LayoutGridIcon, XIcon } from 'lucide-react';
import EmptyNote from '@/components/islands/EmptyNote';
import { Button } from '@/components/ui/button';
import Spinner from '@/components/islands/Spinner';
import { nextCategorySelection, splitCategoryChips } from '@/lib/filters';
import { t } from '@/lib/i18n';
import type { PostSummary } from '@/lib/core/contracts';
import { useInfiniteScroll } from '@/lib/use-infinite-scroll';
import type { FeedRoute, PageMeta, LoopView, PostLoopProps } from './types';
import { splitSlugs, queryParams, hrefForPage } from './navigation';
import { TermIcon, FilterPill, FilterRow } from './FilterControls';
import { FeedCard } from './FeedCard';
import { LoopPager } from './LoopPager';

/** Visitor-sticky layout choice; islands share one key across pages. */
const VIEW_KEY = 'aiya-loop-view';

function readStoredView(): LoopView | null {
  try {
    const stored = localStorage.getItem(VIEW_KEY);
    return stored === 'list' || stored === 'grid' ? stored : null;
  } catch {
    return null;
  }
}

/**
 * Generic article loop island (posts / resources / author & category
 * archives share the PostSummary projection). Astro owns parameter
 * parsing, the initial request, route shapes (FeedRoute) and design
 * params; this island renders the toolbar (taxonomy chips on the left;
 * the filter chevron, clear-filter and view toggles pinned right), the
 * collapsible filter panel (sort + the categories the toolbar window left
 * out + tag groups), the list, and serves subsequent states from the
 * same-origin JSON feed. Two navigation modes ride the toolbar's left
 * slot: the filter bar (chips) appends the next page as the visitor
 * scrolls, anything else (the standing heading, a bare archive) shows the
 * pager buttons — see the `autoLoad` derivation below. URL state: every client-side
 * update pushState's the canonical URL (cloning the ClientRouter's
 * history state), so back/forward stays owned by the router's full SSR
 * swap and hard loads / deep links keep working through the path routes.
 */
export default function PostLoop({
  endpoint,
  items,
  pagination,
  page,
  query,
  route,
  perPage,
  chips,
  categoryLabel,
  heading,
  headingIcon,
  tagGroups,
  showViewToggle = true,
  more,
  defaultView = 'list',
  stickyView = true,
  emptyText,
  errorText,
  locale,
}: PostLoopProps) {
  const [state, setState] = useState({ items, pagination, page, query, route });
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  // SSR and the first client render agree on defaultView; the stored
  // choice (if any) lands in an effect — no hydration mismatch.
  const [view, setView] = useState<LoopView>(defaultView);
  // Incremented on every explicit view toggle: keys the list container so
  // the layout switch replays a one-shot fade (never on initial mount —
  // epoch 0 renders without the animation class).
  const [viewEpoch, setViewEpoch] = useState(0);
  // Length of the non-appended prefix of state.items: indexes from here on
  // entered through infinite scroll and ride the entrance animation.
  // Replacements (filter / sort / pager) reset it to the new list length.
  const [enterBaseline, setEnterBaseline] = useState(items.length);
  // Optimistic chip highlight; SSR props win again after any router swap.
  const [activeCategories, setActiveCategories] = useState<string[] | null>(null);
  // Tag panel: open/closed is session-local; the selected tag set mirrors
  // the query optimistically (same pattern as activeCategories).
  const [panelOpen, setPanelOpen] = useState(false);
  const [activeTags, setActiveTags] = useState<string[] | null>(null);
  useEffect(() => {
    if (!stickyView) return;
    const stored = readStoredView();
    if (stored && stored !== defaultView) setView(stored);
  }, [defaultView, stickyView]);
  const toggleView = (next: LoopView) => {
    setView(next);
    setViewEpoch((epoch) => epoch + 1);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      /* storage unavailable: session-only choice */
    }
  };
  // Refs mirror the latest state for event handlers (which must not
  // re-bind per render) and guard against overlapping fetches.
  const stateRef = useRef(state);
  stateRef.current = state;
  const busyRef = useRef(false);
  // Single-flight: a state change landing mid-fetch queues itself here and
  // re-runs when the in-flight request settles — fast multi-select clicks
  // are coalesced (latest wins) instead of being dropped.
  const queuedRef = useRef<{
    next: { pagination: PageMeta; page: number; query: Record<string, string>; route: FeedRoute };
    historyUrl: string;
  } | null>(null);
  const copy = t(locale);
  const vertical = view === 'grid';
  const groups = (tagGroups ?? []).filter((group) => group.items.length > 0);
  const hasTags = groups.length > 0;
  // The category table is split by volume: the busiest terms ride the
  // toolbar row, the tail waits in the panel's category row (same
  // single-select param on either side).
  const { toolbar: toolbarChips, panel: panelCategoryChips } = splitCategoryChips(chips ?? []);
  const hasChips = toolbarChips.length > 0;
  const hasCategoryRow = panelCategoryChips.length > 0;
  // Either row justifies the chevron: the tag groups and the category tail
  // both live behind it (a chips-only list with a short table has neither).
  const hasPanel = hasTags || hasCategoryRow;
  // The heading takes the left slot only in the filter-less mode: chips win
  // it whenever they render, so a page never shows both.
  const hasHeading = !hasChips && Boolean(heading);
  // Navigation mode follows that left slot, never the page: while the filter
  // bar owns the row the visitor is reading a stream, so the next page
  // appends itself; without it — the standing heading, or a bare archive —
  // the loop hands over to the pager buttons. One derivation, so no route
  // can hand this island a mode its own toolbar contradicts.
  const autoLoad = hasChips;
  const categorySet = activeCategories ?? splitSlugs(state.query.category);
  const tagSet = activeTags ?? splitSlugs(state.query.tag);
  // A term chosen from the panel's category row has no chip in the toolbar
  // (it sits below the cut), so the chevron itself has to carry the state —
  // otherwise a filtered list would show no selected control at all.
  const panelCategoryActive = panelCategoryChips.some((term) => categorySet.includes(term.slug));
  const chipActive = (slug: string) =>
    slug === '' ? categorySet.length === 0 : categorySet.includes(slug);
  // Literal classes only — Tailwind's scanner cannot see interpolated names.
  // Card view never drops below two columns (through sm): on phones the
  // single-column grid degenerated into a wall of aspect-video images with
  // no scan grid.
  const listClass = vertical
    ? 'grid grid-cols-2 gap-5 @2xl:grid-cols-3 @4xl:grid-cols-4 @6xl:grid-cols-5'
    : 'flex flex-col gap-4';

  /** The one feed GET both pager paths share: query dict + page → the
      parsed envelope, or null when the response is unusable. */
  const requestFeed = async (query: Record<string, string>, page: number) => {
    const target = new URL(endpoint, window.location.origin);
    for (const [key, value] of queryParams(query)) target.searchParams.set(key, value);
    target.searchParams.set('page', String(page));
    if (perPage) target.searchParams.set('perPage', String(perPage));
    const response = await fetch(target, { headers: { Accept: 'application/json' } });
    return (await response.json().catch(() => null)) as {
      ok?: boolean;
      items?: PostSummary[];
      pagination?: PageMeta;
    } | null;
  };

  const fetchState = (
    next: {
      pagination: PageMeta;
      page: number;
      query: Record<string, string>;
      route: FeedRoute;
    },
    historyUrl: string,
  ) => {
    if (busyRef.current) {
      queuedRef.current = { next, historyUrl };
      return;
    }
    busyRef.current = true;
    setLoading(true);
    setFailed(false);
    void (async () => {
      try {
        const json = await requestFeed(next.query, next.page);
        if (json?.ok && json.items && json.pagination) {
          setState({
            items: json.items,
            pagination: json.pagination,
            page: next.page,
            query: next.query,
            route: next.route,
          });
          // A replacement list carries no appended tail — every item is
          // "already there" and must not play the entrance animation.
          setEnterBaseline(json.items.length);
          // Clone the ClientRouter's history state so router-owned
          // back/forward keeps working for this entry.
          window.history.pushState(history.state, '', historyUrl);
        } else {
          // The optimistic chip/pill highlights derive from query state
          // that was never committed — roll them back so a failed fetch
          // doesn't leave a phantom selection behind.
          setActiveCategories(null);
          setActiveTags(null);
          setFailed(true);
        }
      } catch {
        setActiveCategories(null);
        setActiveTags(null);
        setFailed(true);
      } finally {
        busyRef.current = false;
        const queued = queuedRef.current;
        queuedRef.current = null;
        if (queued) fetchState(queued.next, queued.historyUrl);
        else setLoading(false);
      }
    })();
  };

  /**
   * Auto-load: appends the next page without touching history. Sentinel
   * observation and re-arm live in the shared hook; this island owns the
   * fetch itself (single-flight + queue). The loop stops itself once hasNext
   * turns false.
   */
  const appendNext = () => {
    if (busyRef.current) return;
    const s = stateRef.current;
    if (!s.pagination.hasNext) return;
    busyRef.current = true;
    setLoading(true);
    void (async () => {
      let ok = false;
      try {
        const json = await requestFeed(s.query, s.page + 1);
        if (json?.ok && json.items && json.pagination) {
          ok = true;
          const { items, pagination } = json;
          setState((prev) => ({
            items: [...prev.items, ...items],
            pagination,
            page: prev.page + 1,
            query: prev.query,
            route: prev.route,
          }));
        }
      } catch {
        /* silent: the sentinel retriggers on the next scroll */
      } finally {
        busyRef.current = false;
        const queued = queuedRef.current;
        queuedRef.current = null;
        if (queued) {
          // A chip/tag/sort/pager click landed while this append was in
          // flight — it queued through fetchState and is the authoritative
          // next fetch (same drain as fetchState's own finally). Skip this
          // append's re-arm: its page belongs to the superseded query.
          fetchState(queued.next, queued.historyUrl);
        } else {
          setLoading(false);
          rearm(ok);
        }
      }
    })();
  };

  const { sentinelRef, rearm } = useInfiniteScroll({ enabled: autoLoad, start: appendNext });

  /** Canonical pushState URL for a query dict: every non-empty param
      (carry keys, term lists, sort) rides along, keeping the address bar
      shareable. */
  const historyUrlFor = (query: Record<string, string>): string => {
    const qs = queryParams(query).toString();
    const { index } = stateRef.current.route;
    return qs ? `${index}?${qs}` : index;
  };

  /** Commit a page-1 change of the filter state (sort / category / tag):
      optimistic highlight, single-flight fetch, canonical URL. The pager's
      gotoPage is the only caller that keeps its page number. */
  const applyQuery = (nextQuery: Record<string, string>) => {
    const s = stateRef.current;
    fetchState(
      {
        pagination: s.pagination,
        page: 1,
        query: nextQuery,
        route: s.route,
      },
      historyUrlFor(nextQuery),
    );
  };

  const applySort = (next: 'newest' | 'oldest') =>
    applyQuery({ ...stateRef.current.query, sort: next });

  /** Category selection is single-select on both rows (0.96.0): a click makes
      the term the only chosen category — clicking the active one (or "all")
      clears the filter, and the toolbar chips and the panel's category row
      share the rule through lib/filters. Multi-select stays the tag panel's
      job. The "all" chip normalizes to an empty selection so its own
      highlight rule (chipActive on an empty set) stays truthful. */
  const applyCategory = (slug: string) => {
    const current = activeCategories ?? splitSlugs(stateRef.current.query.category);
    const next = nextCategorySelection(current, slug);
    setActiveCategories(next);
    applyQuery({ ...stateRef.current.query, category: next.join(',') });
  };

  /** Tag filter: toggling slugs in the comma list (multi-select). The
      panel stays open so several tags can be combined in a row. */
  const applyTag = (slug: string) => {
    const current = activeTags ?? splitSlugs(stateRef.current.query.tag);
    const next = current.includes(slug)
      ? current.filter((value) => value !== slug)
      : [...current, slug];
    setActiveTags(next);
    applyQuery({ ...stateRef.current.query, tag: next.join(',') });
  };

  /** Clears every selected tag (toolbar button next to the chevron). */
  const clearTagFilter = () => {
    setActiveTags([]);
    applyQuery({ ...stateRef.current.query, tag: '' });
  };

  const gotoPage = (next: number) => {
    fetchState(
      {
        pagination: stateRef.current.pagination,
        page: next,
        query: stateRef.current.query,
        route: stateRef.current.route,
      },
      hrefForPage(stateRef.current.route, stateRef.current.query, next),
    );
  };

  return (
    // `@container`: the column count follows the *content* width, not the
    // viewport. With the 190px shell sidebar taking a bite out of every
    // desktop width, viewport breakpoints over-packed the grid (1280px viewport
    // → 4 columns in a 988px column). Container queries keep the card measure
    // stable at ~210–270px across 992/1280/1440/1920 and when the sidebar
    // collapses.
    <div aria-busy={loading} className="@container">
      {/* Toolbar: the left slot holds the taxonomy chips (filter mode) or,
          for filter-less lists, the standing heading the page passed; it
          scrolls horizontally when it overflows (no visible scrollbar). The
          separator, filter chevron, clear-filter button and view toggles sit
          pinned right. */}
      <div className="mb-3 flex items-center gap-3">
        {hasChips && (
          <nav
            className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            aria-label={categoryLabel}
          >
            {toolbarChips.map((chip) => {
              const active = chipActive(chip.slug);
              return (
                <Button
                  key={chip.slug || 'all'}
                  asChild
                  variant={active ? 'default' : 'outline'}
                  size="sm"
                  className="shrink-0"
                >
                  <a
                    href={chip.href}
                    aria-current={active ? 'page' : undefined}
                    className="inline-flex items-center gap-1.5"
                    onClick={(event) => {
                      event.preventDefault();
                      applyCategory(chip.slug);
                    }}
                  >
                    <TermIcon icon={chip.icon} size={14} />
                    {chip.name}
                    {chip.count !== undefined && (
                      <span className="text-2xs font-normal opacity-70">{chip.count}</span>
                    )}
                  </a>
                </Button>
              );
            })}
          </nav>
        )}
        {hasHeading && (
          <h2 className="relative flex min-w-0 flex-1 items-center gap-2 pb-3 font-display text-lg font-medium text-foreground after:absolute after:bottom-0 after:left-0 after:h-0.5 after:w-[50px] after:bg-foreground after:content-['']">
            {headingIcon && (
              <svg
                viewBox="0 0 24 24"
                width={20}
                height={20}
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="shrink-0"
                dangerouslySetInnerHTML={{ __html: headingIcon }}
              />
            )}
            <span className="truncate">{heading}</span>
          </h2>
        )}
        {more && (
          <a
            href={more.href}
            className="ml-auto shrink-0 text-sm font-medium text-body-muted transition-colors hover:text-primary"
          >
            {more.label} →
          </a>
        )}
        {showViewToggle && (
          <div className="ml-auto flex shrink-0 items-center gap-3">
            {/* Leading separator only when the left slot is occupied —
                archives without chips or heading would otherwise show a
                dangling line. */}
            {(hasChips || hasHeading) && (
              <div aria-hidden="true" className="h-5 w-px shrink-0 bg-border" />
            )}
            {hasTags && tagSet.length > 0 && (
              <Button variant="outline" size="sm" className="shrink-0" onClick={clearTagFilter}>
                <XIcon aria-hidden="true" />
                {copy.posts.clearFilter}
              </Button>
            )}
            {hasPanel && (
              <Button
                variant={
                  panelOpen || tagSet.length > 0 || panelCategoryActive ? 'default' : 'outline'
                }
                size="icon"
                className="size-8"
                aria-expanded={panelOpen}
                aria-label={copy.posts.filter}
                title={copy.posts.filter}
                onClick={() => setPanelOpen((open) => !open)}
              >
                <ChevronDownIcon
                  aria-hidden="true"
                  className={`transition-transform ${panelOpen ? 'rotate-180' : ''}`}
                />
                <span className="sr-only">{copy.posts.filter}</span>
              </Button>
            )}
            {/* Second separator: keeps the filter controls and the view
                toggles visually apart (only when the chevron exists). */}
            {hasPanel && <div aria-hidden="true" className="h-5 w-px shrink-0 bg-border" />}
            <div
              className="flex shrink-0 gap-1.5"
              role="group"
              aria-label={`${copy.posts.viewList} / ${copy.posts.viewGrid}`}
            >
              <Button
                variant={!vertical ? 'default' : 'outline'}
                size="icon"
                className="size-8"
                aria-pressed={!vertical}
                title={copy.posts.viewList}
                onClick={() => toggleView('list')}
              >
                <AlignLeftIcon aria-hidden="true" />
                <span className="sr-only">{copy.posts.viewList}</span>
              </Button>
              <Button
                variant={vertical ? 'default' : 'outline'}
                size="icon"
                className="size-8"
                aria-pressed={vertical}
                title={copy.posts.viewGrid}
                onClick={() => toggleView('grid')}
              >
                <LayoutGridIcon aria-hidden="true" />
                <span className="sr-only">{copy.posts.viewGrid}</span>
              </Button>
            </div>
          </div>
        )}
      </div>
      {panelOpen && hasPanel && (
        <div className="mb-3 animate-in fade-in slide-in-from-top-2 border-y border-border py-2.5 duration-base">
          <div className="space-y-1.5">
            {/* Sort row: moved out of the chips nav into the panel. */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="shrink-0 text-sm text-body-muted">{copy.posts.sort}</span>
              <FilterPill
                active={(state.query.sort ?? 'newest') !== 'oldest'}
                onClick={() => applySort('newest')}
              >
                {copy.posts.sortNewest}
              </FilterPill>
              <FilterPill
                active={(state.query.sort ?? 'newest') === 'oldest'}
                onClick={() => applySort('oldest')}
              >
                {copy.posts.sortOldest}
              </FilterPill>
            </div>
            {/* Category row: the terms the toolbar window left out, carrying
                the toolbar's own single-select rule — one choice across both
                rows, so the split never splits the filter. */}
            {hasCategoryRow && (
              <FilterRow
                label={categoryLabel}
                items={panelCategoryChips}
                active={categorySet}
                onToggle={applyCategory}
              />
            )}
            {groups.map((group) => (
              <FilterRow
                key={group.key}
                label={group.label}
                items={group.items}
                active={tagSet}
                onToggle={applyTag}
              />
            ))}
          </div>
        </div>
      )}
      {state.items.length > 0 ? (
        <div
          key={viewEpoch}
          className={
            listClass +
            (viewEpoch > 0 ? ' animate-in fade-in duration-base' : '') +
            (loading ? ' opacity-60 transition-opacity' : ' transition-opacity')
          }
        >
          {state.items.map((item, index) => (
            <FeedCard
              key={item.id}
              item={item}
              vertical={vertical}
              locale={locale}
              enter={index >= enterBaseline}
            />
          ))}
        </div>
      ) : (
        <EmptyNote className="px-6 py-8">{emptyText}</EmptyNote>
      )}
      {/* Append sentinel: stays mounted in the chips mode even while the list
          is empty — the observer is armed once, so unmounting it would kill
          auto-load for the rest of the session. Its text belongs to a list
          that actually has items (an empty result wears the empty note
          alone). */}
      {autoLoad && (
        <div
          ref={sentinelRef}
          aria-hidden="true"
          className="py-6 text-center text-xs text-body-muted"
        >
          {loading ? (
            <Spinner label={copy.posts.loading} />
          ) : state.items.length > 0 && !state.pagination.hasNext ? (
            copy.posts.noMore
          ) : null}
        </div>
      )}
      {failed && (
        <p role="alert" className="mt-3 text-sm text-error">
          {errorText}
        </p>
      )}
      {!autoLoad && (
        <LoopPager
          pagination={state.pagination}
          page={state.page}
          route={state.route}
          query={state.query}
          copy={copy}
          onGoto={gotoPage}
        />
      )}
    </div>
  );
}

export type { FeedRoute, TermItem, LoopChip, LoopView, TagGroup, PostLoopProps } from './types';
