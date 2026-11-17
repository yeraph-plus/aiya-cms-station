import { useEffect, useId, useRef, useState } from 'react';
import { AlignLeftIcon, ChevronDownIcon, LayoutGridIcon, XIcon } from 'lucide-react';
import EmptyNote from '@/components/islands/EmptyNote';
import { Button } from '@/components/ui/button';
import Spinner from '@/components/islands/Spinner';
import { nextCategorySelection, splitCategoryChips } from '@/lib/filters';
import { t } from '@/lib/i18n';
import type { PostSummary } from '@/lib/core/contracts';
import { appendUnique } from '@/lib/feed-loader';
import { useFeedLoader } from '@/lib/use-feed-loader';
import { useInfiniteScroll } from '@/lib/use-infinite-scroll';
import type { FeedRoute, PageMeta, LoopView, PostLoopProps } from './types';
import { splitSlugs, queryParams, hrefForPage } from './navigation';
import { TermIcon, FilterPill, FilterRow } from './FilterControls';
import { FeedCard } from './FeedCard';
import { LoopPager } from './LoopPager';

/** Visitor-sticky layout choice; islands share one key across pages. */
const VIEW_KEY = 'aiya-loop-view';

type FeedIntent = {
  page: number;
  query: Record<string, string>;
  route: FeedRoute;
} & ({ mode: 'replace'; historyUrl: string } | { mode: 'append' });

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
  const panelId = useId();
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
  const desiredQueryRef = useRef({ ...query });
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
  const sectionHeader = hasHeading && Boolean(more);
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
  const selectedPanelCategories = panelCategoryChips.filter((term) =>
    categorySet.includes(term.slug),
  );
  const tagNames = new Map(
    groups.flatMap((group) => group.items.map((term) => [term.slug, term.name])),
  );
  const oldestFirst = state.query.sort === 'oldest';
  const hasFilterSummary = tagSet.length > 0 || selectedPanelCategories.length > 0 || oldestFirst;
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
    const json = (await response.json().catch(() => null)) as {
      ok?: boolean;
      items?: PostSummary[];
      pagination?: PageMeta;
    } | null;
    if (!response.ok || !json?.ok || !json.items || !json.pagination) {
      throw new Error('Feed unavailable');
    }
    return { items: json.items, pagination: json.pagination };
  };

  const { loading, failed, run, retry, blocked } = useFeedLoader({
    request: (intent: FeedIntent) => requestFeed(intent.query, intent.page),
    commit: (intent, result) => {
      const next = {
        items:
          intent.mode === 'append'
            ? appendUnique(stateRef.current.items, result.items, (item) => item.id)
            : result.items,
        pagination: result.pagination,
        page: intent.page,
        query: intent.query,
        route: intent.route,
      };
      stateRef.current = next;
      setState(next);
      if (intent.mode === 'replace') {
        setEnterBaseline(result.items.length);
        setActiveCategories(null);
        setActiveTags(null);
        window.history.pushState(history.state, '', intent.historyUrl);
      } else rearm(true);
    },
    fail: (intent) => {
      if (intent.mode === 'replace') {
        desiredQueryRef.current = { ...stateRef.current.query };
        setActiveCategories(null);
        setActiveTags(null);
      }
    },
  });

  const fetchState = (
    next: { pagination: PageMeta; page: number; query: Record<string, string>; route: FeedRoute },
    historyUrl: string,
  ) => {
    desiredQueryRef.current = { ...next.query };
    void run({ mode: 'replace', ...next, query: { ...next.query }, historyUrl });
  };

  const appendNext = () => {
    if (blocked()) return;
    const current = stateRef.current;
    if (!current.pagination.hasNext) return;
    void run({
      mode: 'append',
      page: current.page + 1,
      query: { ...current.query },
      route: current.route,
    });
  };

  const { sentinelRef, rearm } = useInfiniteScroll({ enabled: autoLoad, start: appendNext });

  const retryFailed = () => {
    if (failed?.mode === 'replace') {
      desiredQueryRef.current = { ...failed.query };
      setActiveCategories(splitSlugs(failed.query.category));
      setActiveTags(splitSlugs(failed.query.tag));
    }
    void retry();
  };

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
    applyQuery({ ...desiredQueryRef.current, sort: next });

  /** Category selection is single-select on both rows (0.96.0): a click makes
      the term the only chosen category — clicking the active one (or "all")
      clears the filter, and the toolbar chips and the panel's category row
      share the rule through lib/filters. Multi-select stays the tag panel's
      job. The "all" chip normalizes to an empty selection so its own
      highlight rule (chipActive on an empty set) stays truthful. */
  const applyCategory = (slug: string) => {
    const current = splitSlugs(desiredQueryRef.current.category);
    const next = nextCategorySelection(current, slug);
    setActiveCategories(next);
    applyQuery({ ...desiredQueryRef.current, category: next.join(',') });
  };

  /** Tag filter: toggling slugs in the comma list (multi-select). The
      panel stays open so several tags can be combined in a row. */
  const applyTag = (slug: string) => {
    const current = splitSlugs(desiredQueryRef.current.tag);
    const next = current.includes(slug)
      ? current.filter((value) => value !== slug)
      : [...current, slug];
    setActiveTags(next);
    applyQuery({ ...desiredQueryRef.current, tag: next.join(',') });
  };

  /** Clears every selected tag (toolbar button next to the chevron). */
  const clearTagFilter = () => {
    setActiveTags([]);
    applyQuery({ ...desiredQueryRef.current, tag: '' });
  };

  const gotoPage = (next: number) => {
    fetchState(
      {
        pagination: stateRef.current.pagination,
        page: next,
        query: desiredQueryRef.current,
        route: stateRef.current.route,
      },
      hrefForPage(stateRef.current.route, desiredQueryRef.current, next),
    );
  };

  return (
    // `@container`: the column count follows the *content* width, not the
    // viewport. With the 190px shell sidebar taking a bite out of every
    // desktop width, viewport breakpoints over-packed the grid (1280px viewport
    // → 4 columns in a 988px column). Container queries keep the card measure
    // stable at ~210–270px across 992/1280/1440/1920 and when the sidebar
    // collapses.
    <div className="@container">
      {/* Toolbar: the left slot holds the taxonomy chips (filter mode) or,
          for filter-less lists, the standing heading the page passed; it
          scrolls horizontally when it overflows (no visible scrollbar). The
          separator, filter chevron, clear-filter button and view toggles sit
          pinned right. */}
      <div className={`mb-3 flex gap-3 ${sectionHeader ? 'items-start' : 'items-center'}`}>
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
          <div
            className={`relative min-w-0 flex-1 after:absolute after:w-[50px] after:content-[''] ${sectionHeader ? `min-h-12 pb-4 after:bottom-3.5 after:h-1 after:bg-primary ${headingIcon ? 'after:left-9' : 'after:left-0'}` : 'pb-3 after:bottom-0 after:left-0 after:h-0.5 after:bg-foreground'}`}
          >
            <div className={sectionHeader ? 'min-w-0' : 'flex min-h-8 min-w-0 items-center'}>
              <h2
                className={`flex min-w-0 items-start gap-2 font-display font-medium leading-6 text-inherit ${sectionHeader ? 'min-h-8 text-xl' : 'text-lg'}`}
              >
                {headingIcon && (
                  <span
                    className={`flex shrink-0 items-center ${sectionHeader ? 'h-8 self-end translate-y-1' : 'h-6'}`}
                    aria-hidden="true"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width={sectionHeader ? 28 : 20}
                      height={sectionHeader ? 28 : 20}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      dangerouslySetInnerHTML={{ __html: headingIcon }}
                    />
                  </span>
                )}
                {sectionHeader && more ? (
                  <a
                    href={more.href}
                    aria-label={`${heading} · ${more.label}`}
                    className="min-w-0 break-words py-1 outline-offset-4 transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {heading}
                  </a>
                ) : (
                  <span className="min-w-0 break-words">{heading}</span>
                )}
              </h2>
            </div>
          </div>
        )}
        {more && !hasHeading && (
          <a
            href={more.href}
            aria-label={more.label}
            className="ml-auto shrink-0 text-sm font-medium text-body-muted transition-colors hover:text-primary"
          >
            {more.label} →
          </a>
        )}
        {sectionHeader && (
          <LoopPager
            compact
            loading={loading}
            pagination={state.pagination}
            page={state.page}
            route={state.route}
            query={state.query}
            copy={copy}
            onGoto={gotoPage}
            label={`${heading} · ${copy.common.pagination}`}
          />
        )}
        {showViewToggle && (
          <div className="ml-auto flex shrink-0 items-center gap-3">
            {/* Leading separator only when the left slot is occupied —
                archives without chips or heading would otherwise show a
                dangling line. */}
            {(hasChips || hasHeading) && (
              <div aria-hidden="true" className="h-5 w-px shrink-0 bg-border" />
            )}
            {hasPanel && (
              <Button
                variant={
                  panelOpen || tagSet.length > 0 || panelCategoryActive || oldestFirst
                    ? 'default'
                    : 'outline'
                }
                size="icon"
                className="size-8"
                aria-expanded={panelOpen}
                aria-controls={panelOpen ? panelId : undefined}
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
      {hasFilterSummary && (
        <div
          className="mb-3 flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label={copy.posts.filter}
        >
          {selectedPanelCategories.map((term) => (
            <Button
              key={`category-${term.slug}`}
              variant="outline"
              size="sm"
              className="h-auto min-h-8 max-w-full py-1.5 whitespace-normal"
              aria-label={`${copy.posts.clearFilter}: ${categoryLabel ?? ''} ${term.name}`}
              onClick={() => {
                // Archive links can seed multiple categories even though a
                // normal category click is single-select. Remove this named
                // condition only, preserving the rest of that deep link.
                const next = splitSlugs(desiredQueryRef.current.category).filter(
                  (slug) => slug !== term.slug,
                );
                setActiveCategories(next);
                applyQuery({ ...desiredQueryRef.current, category: next.join(',') });
              }}
            >
              <span className="min-w-0 break-words">{term.name}</span>
              <XIcon aria-hidden="true" data-icon="inline-end" />
            </Button>
          ))}
          {tagSet.map((slug) => {
            const name = tagNames.get(slug) ?? slug;
            return (
              <Button
                key={`tag-${slug}`}
                variant="outline"
                size="sm"
                className="h-auto min-h-8 max-w-full py-1.5 whitespace-normal"
                aria-label={`${copy.posts.clearFilter}: ${name}`}
                onClick={() => applyTag(slug)}
              >
                <span className="min-w-0 break-words">{name}</span>
                <XIcon aria-hidden="true" data-icon="inline-end" />
              </Button>
            );
          })}
          {oldestFirst && (
            <Button
              variant="outline"
              size="sm"
              aria-label={`${copy.posts.clearFilter}: ${copy.posts.sortOldest}`}
              onClick={() => applySort('newest')}
            >
              {copy.posts.sortOldest}
              <XIcon aria-hidden="true" data-icon="inline-end" />
            </Button>
          )}
          {tagSet.length > 1 && (
            <Button variant="ghost" size="sm" onClick={clearTagFilter}>
              {copy.posts.clearTags}
            </Button>
          )}
        </div>
      )}
      {panelOpen && hasPanel && (
        <div
          id={panelId}
          className="mb-3 animate-in fade-in slide-in-from-top-2 border-y border-border py-2.5 duration-base"
        >
          <div className="flex flex-col gap-1.5">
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
          aria-busy={loading}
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
              headingLevel={hasHeading ? 3 : 2}
            />
          ))}
        </div>
      ) : (
        <EmptyNote className="px-6 py-8">{emptyText}</EmptyNote>
      )}
      {/* Keep the observer mounted; all announcements live outside it. */}
      {autoLoad && <div ref={sentinelRef} aria-hidden="true" className="h-px" />}
      {(loading ||
        (!failed && autoLoad && state.items.length > 0 && !state.pagination.hasNext)) && (
        <div className="py-6 text-center text-xs text-body-muted">
          {loading ? (
            <Spinner label={copy.posts.loading} />
          ) : !failed && autoLoad && state.items.length > 0 && !state.pagination.hasNext ? (
            <p role="status">{copy.posts.noMore}</p>
          ) : null}
        </div>
      )}
      {failed && (
        <div className="mt-3 flex flex-col items-start gap-2">
          <p role="alert" className="text-sm text-error">
            {errorText}
          </p>
          <Button variant="outline" size="sm" onClick={retryFailed}>
            {copy.common.retry}
          </Button>
        </div>
      )}
      {!autoLoad && !sectionHeader && (
        <LoopPager
          pagination={state.pagination}
          page={state.page}
          route={state.route}
          query={state.query}
          copy={copy}
          onGoto={gotoPage}
          label={hasHeading ? `${heading} · ${copy.common.pagination}` : undefined}
        />
      )}
    </div>
  );
}

export type { FeedRoute, TermItem, LoopChip, LoopView, TagGroup, PostLoopProps } from './types';
