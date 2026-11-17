import { useEffect, useMemo, useRef, useState } from 'react';

import { SearchIcon } from 'lucide-react';

import Lightbox from 'yet-another-react-lightbox';

import { lightboxChrome, lightboxPlugins } from '@/lib/lightbox';

import MediaGallery from '@/components/islands/MediaGallery';
import EmptyNote from '@/components/islands/EmptyNote';
import Spinner from '@/components/islands/Spinner';
import { Button } from '@/components/ui/button';
import { appendUnique } from '@/lib/feed-loader';
import { useFeedLoader } from '@/lib/use-feed-loader';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  channelGroupTexts,
  estimateChannelCardHeight,
  mergeChannelOptions,
  packColumns,
  resolveChannelBlocks,
  type ChannelGroup,
  type ChannelLeaf,
  type ChannelPostMedia,
  type ChannelTextEntity,
} from '@/lib/channels';
import type { Pagination } from '@/lib/core/contracts';
import { displayDate } from '@/lib/format';
import { t, type Locale } from '@/lib/i18n';
import { useInfiniteScroll } from '@/lib/use-infinite-scroll';

type ChannelFilter = { channelId: string; search: string };
type ChannelIntent = ChannelFilter & { mode: 'replace' | 'append'; page: number };

type PageMeta = Pick<Pagination, 'page' | 'totalPages' | 'hasNext' | 'hasPrevious'>;

interface Props {
  /** Page 1 as album groups, media already cloaked (Astro shapes the
   *  data; this island only renders and appends). */
  initialGroups: ChannelGroup[];
  initialPagination: PageMeta;
  locale: Locale;
  /** Site calendar timezone (from /site); displayDate renders dates in it. */
  timezone: string;
  /** The visitor's NSFW soft switch (SSR cookie state): on, sensitive
   *  channel media renders unblurred; off (default), blurred behind a
   *  click-to-reveal cover. */
  showNsfw: boolean;
}

/** One styling span's utility classes — kept visually identical to the
 *  community renderer's inline marks (native strong/em/u/s semantics, the
 *  shell's shared .spoiler recipe, bare font-mono code — preflight parity,
 *  no channel-local chip). The link-ish types (link / url / mention)
 *  resolve to hrefs in the resolver and render through the anchor branch,
 *  which carries the accent color itself; hashtags render as the
 *  search-box fill buttons below. */
const LEAF_CLASS: Record<string, string> = {
  bold: 'font-bold',
  italic: 'italic',
  underline: 'underline',
  strikethrough: 'line-through',
  code: 'font-mono',
  spoiler: 'spoiler',
};

const BLOCK_CLASS = {
  p: 'whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground',
  pre: 'whitespace-pre-wrap break-words rounded-md bg-canvas p-3 font-mono text-sm text-foreground',
  // Community quote recipe: full-strength --border edge, soft text.
  blockquote: 'border-l-2 border-border pl-3 text-sm text-body-muted',
} as const;

function Leaf({ leaf, onTag }: { leaf: ChannelLeaf; onTag?: (tag: string) => void }) {
  // Hashtags are in-page search fills, never navigation: blue button that
  // drops the tag into the toolbar's search box (resolver keeps them
  // linkless, so a covering link's href can never be hijacked here).
  if (leaf.styles.includes('hashtag')) {
    if (onTag !== undefined) {
      return (
        <button
          type="button"
          onClick={() => onTag(leaf.text)}
          className="text-focus-blue hover:underline focus-visible:outline-2 focus-visible:outline-focus-blue"
        >
          {leaf.text}
        </button>
      );
    }
    return <span className="text-focus-blue">{leaf.text}</span>;
  }
  const cls = [...new Set(leaf.styles)]
    .map((style) => LEAF_CLASS[style] ?? '')
    .filter(Boolean)
    .join(' ');
  if (leaf.href !== null) {
    return (
      <a
        href={leaf.href}
        target="_blank"
        rel="noreferrer"
        className={`${cls} text-focus-blue hover:underline focus-visible:outline-2 focus-visible:outline-focus-blue`}
      >
        {leaf.text}
      </a>
    );
  }
  if (cls !== '') {
    return (
      <span className={cls} {...(leaf.styles.includes('spoiler') ? { tabIndex: 0 } : {})}>
        {leaf.text}
      </span>
    );
  }
  return <>{leaf.text}</>;
}

/** One row's text + entity spans as flat styled blocks. `text` is plain
    text — entities decorate it, nothing renders as HTML. */
function ChannelText({
  text,
  entities,
  onTag,
}: {
  text: string;
  entities: ChannelTextEntity[];
  onTag?: (tag: string) => void;
}) {
  const blocks = resolveChannelBlocks(text, entities);
  return (
    <>
      {blocks.map((block, index) => {
        const Tag = block.block;
        return (
          <Tag
            key={index}
            className={[BLOCK_CLASS[block.block], index > 0 && 'mt-2'].filter(Boolean).join(' ')}
          >
            {block.leaves.map((leaf, leafIndex) => (
              <Leaf key={leafIndex} leaf={leaf} onTag={onTag} />
            ))}
          </Tag>
        );
      })}
    </>
  );
}

/** Column count mirrors the shell's Tailwind breakpoints exactly (sm
 *  40rem / lg 64rem) so the JS split and the CSS scale can never drift —
 *  rem units keep user font-size scaling in lockstep. Null until measured:
 *  SSR and the first client render mask the wall behind the loading
 *  spinner instead of flashing the one-column stack that the real layout
 *  would immediately re-pack. */
function useColumnCount(): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    const sm = window.matchMedia('(min-width: 40rem)');
    const lg = window.matchMedia('(min-width: 64rem)');
    const compute = () => setCount(lg.matches ? 3 : sm.matches ? 2 : 1);
    compute();
    sm.addEventListener('change', compute);
    lg.addEventListener('change', compute);
    return () => {
      sm.removeEventListener('change', compute);
      lg.removeEventListener('change', compute);
    };
  }, []);
  return count;
}

/** One message card: every row's styled text (an album's caption rides
 *  whichever message carried it — rows[0] alone drops a later caption) plus
 *  the group's merged media area. Header: the bold channel name linking to
 *  the t.me permalink on the left, the post date on the right (a
 *  not-yet-filled title degrades to a bare date). NSFW-channel media renders
 *  blurred (unless the visitor's soft switch is on) behind a click-to-reveal
 *  cover. */
export function ChannelCard({
  group,
  locale,
  timezone,
  showNsfw,
  onOpen,
  onTag,
}: {
  group: ChannelGroup;
  locale: Locale;
  timezone: string;
  showNsfw: boolean;
  onOpen: (media: ChannelPostMedia[], index: number) => void;
  onTag: (tag: string) => void;
}) {
  const copy = t(locale).channels;
  const head = group.rows[0]!;
  const media = group.rows.flatMap((row) => row.media);
  const [revealed, setRevealed] = useState(false);
  const sensitive = head.channel.nsfw && !showNsfw;
  return (
    <article className="flex flex-col rounded-lg border border-border bg-surface p-4">
      <header className="mb-2 flex flex-wrap items-start justify-between gap-x-3 gap-y-1 text-sm text-body-muted">
        {head.channel.title !== '' ? (
          <a
            href={head.tgLink}
            target="_blank"
            rel="noreferrer"
            title={copy.viewOnTelegram}
            className="min-w-0 flex-1 break-words font-medium text-foreground hover:text-primary focus-visible:outline-2 focus-visible:outline-focus-blue"
          >
            {head.channel.title}
          </a>
        ) : (
          <span />
        )}
        <time dateTime={head.postedAt} className="shrink-0 text-xs">
          {displayDate(head.postedAt, locale, timezone)}
        </time>
      </header>
      <div className="min-w-0">
        {/* Every row's text, not just rows[0]: an album's caption rides
            whichever message carried it. */}
        {channelGroupTexts(group).map((row, index) => (
          <div key={row.id} className={index > 0 ? 'mt-2' : undefined}>
            <ChannelText text={row.text} entities={row.entities} onTag={onTag} />
          </div>
        ))}
        {media.length > 0 && (
          <MediaGallery
            images={media}
            locale={locale}
            className="mt-3"
            concealed={sensitive && !revealed}
            revealLabel={copy.revealSensitive}
            onOpen={(index) => onOpen(media, index)}
            onReveal={() => setRevealed(true)}
          />
        )}
      </div>
    </article>
  );
}

/**
 * The channel mirror island: a masonry card wall (one column on mobile,
 * two at sm, three at lg) with sentinel auto-load. Each batch of card
 * heights is pre-computed (estimateChannelCardHeight — media exact from
 * the contract's aspect ratios, text width-weighted) and packed greedily
 * moves. Astro fetched and shaped page 1; further pages come pre-grouped
 * from the same-origin /api/channels proxy, so this component only
 * renders and appends. Read-only surface — the channel is the single
 * source of truth; hashtags fill the toolbar's search box in-page, and
 * sensitive (NSFW-channel) media blurs behind a click-to-reveal cover
 * unless the visitor's soft switch is on.
 */
export default function ChannelFeed({
  initialGroups,
  initialPagination,
  locale,
  timezone,
  showNsfw,
}: Props) {
  const copy = t(locale).channels;
  const [groups, setGroups] = useState(initialGroups);
  const [channels, setChannels] = useState(() => mergeChannelOptions([], initialGroups));
  const [pagination, setPagination] = useState(initialPagination);
  /** Filter toolbar state: Select value ('all' or the channel id string)
   *  plus the input text and its debounced effective keyword. */
  const [channelValue, setChannelValue] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const searchTimer = useRef<number | null>(null);
  // Appends always use the successfully displayed filter, never a failed
  // or still-debouncing toolbar value.
  const committedRef = useRef<ChannelFilter>({ channelId: '', search: '' });
  const desiredRef = useRef<ChannelFilter>({ channelId: '', search: '' });
  const paginationRef = useRef(pagination);
  const groupsRef = useRef(groups);
  const { loading, failed, run, retry, blocked } = useFeedLoader({
    request: async (intent: ChannelIntent) => {
      const params = new URLSearchParams({ page: String(intent.page) });
      if (intent.channelId) params.set('channelId', intent.channelId);
      if (intent.search) params.set('search', intent.search);
      const response = await fetch(`/api/channels/?${params}`);
      const json = (await response.json().catch(() => null)) as {
        ok?: boolean;
        groups?: ChannelGroup[];
        pagination?: PageMeta;
      } | null;
      if (!response.ok || !json?.ok || !json.groups || !json.pagination) {
        throw new Error('Channel feed unavailable');
      }
      return { groups: json.groups, pagination: json.pagination };
    },
    commit: (intent, result) => {
      const next =
        intent.mode === 'append'
          ? appendUnique(groupsRef.current, result.groups, (group) => group.rows[0]!.id)
          : result.groups;
      groupsRef.current = next;
      paginationRef.current = result.pagination;
      setGroups(next);
      setChannels((previous) => mergeChannelOptions(previous, result.groups));
      setPagination(result.pagination);
      committedRef.current = { channelId: intent.channelId, search: intent.search };
      if (intent.mode === 'append') rearm(true);
    },
  });
  const fetchFeed = (filter: ChannelFilter) => void run({ ...filter, mode: 'replace', page: 1 });

  const onChannelChange = (value: string) => {
    setChannelValue(value);
    // A channel change includes the latest typed keyword and cancels the
    // old timer; it cannot replay a channel captured 400ms earlier.
    if (searchTimer.current !== null) window.clearTimeout(searchTimer.current);
    searchTimer.current = null;
    desiredRef.current = {
      channelId: value === 'all' ? '' : value,
      search: desiredRef.current.search,
    };
    fetchFeed({ ...desiredRef.current });
  };

  const onSearchInput = (value: string) => {
    setSearchInput(value);
    desiredRef.current = { ...desiredRef.current, search: value };
    if (searchTimer.current !== null) window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => {
      searchTimer.current = null;
      fetchFeed({ ...desiredRef.current });
    }, 400);
  };

  const onTag = (tag: string) => {
    if (searchTimer.current !== null) window.clearTimeout(searchTimer.current);
    searchTimer.current = null;
    setSearchInput(tag);
    desiredRef.current = { ...desiredRef.current, search: tag };
    fetchFeed({ ...desiredRef.current });
  };

  useEffect(
    () => () => {
      if (searchTimer.current !== null) window.clearTimeout(searchTimer.current);
    },
    [],
  );

  const appendNext = () => {
    if (blocked() || searchTimer.current !== null || !paginationRef.current.hasNext) return;
    void run({ ...committedRef.current, mode: 'append', page: paginationRef.current.page + 1 });
  };
  const { sentinelRef, rearm } = useInfiniteScroll({ enabled: true, start: appendNext });
  const columnCount = useColumnCount();

  const [lightbox, setLightbox] = useState<{
    open: boolean;
    index: number;
    images: { src: string }[];
  }>({ open: false, index: 0, images: [] });
  const openLightbox = (media: ChannelPostMedia[], index: number) =>
    setLightbox({
      open: true,
      index,
      images: media.map((item) => ({ src: item.url })),
    });

  /** Estimated-height shortest-column packing: recomputes over the whole
   *  feed on append/resize, but the pure (estimate, pack) pair makes every
   *  earlier placement a fixed point — only new cards choose columns.
   *  Unmeasured viewports (pre-hydration) pack nothing — the wall stays
   *  masked until the real column count lands. */
  const columns = useMemo(() => {
    if (columnCount === null) return [];
    const assign = packColumns(
      groups.map((group) => estimateChannelCardHeight(group, columnCount)),
      columnCount,
    );
    const packed: ChannelGroup[][] = Array.from({ length: Math.max(1, columnCount) }, () => []);
    groups.forEach((group, index) => packed[assign[index]!]!.push(group));
    return packed;
  }, [groups, columnCount]);

  return (
    <div>
      {/* Filter toolbar, one row at the top: source-channel picker plus the
          keyword search box; both drive a fresh page-1 replace through the
          same-origin proxy. */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Select value={channelValue} onValueChange={onChannelChange}>
          <SelectTrigger
            size="sm"
            className="w-[150px] shrink-0 bg-surface text-xs font-normal"
            aria-label={copy.allChannels}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{copy.allChannels}</SelectItem>
            {channels.map((channel) => (
              <SelectItem key={channel.id} value={String(channel.id)}>
                {channel.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="relative w-full sm:w-52">
          <SearchIcon
            className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-body-muted"
            aria-hidden="true"
          />
          <Input
            value={searchInput}
            onChange={(event) => onSearchInput(event.target.value)}
            placeholder={copy.searchPlaceholder}
            aria-label={copy.searchPlaceholder}
            className="h-8 bg-surface pl-8 text-xs"
          />
        </div>
      </div>

      {columnCount === null ? (
        /* Masked until measured: the one-column stack the SSR fallback
           would show is exactly what the real layout re-packs away. */
        <div className="py-16 text-center">
          <Spinner label={copy.loading} />
        </div>
      ) : groups.length === 0 ? (
        <EmptyNote className="px-6 py-8">{copy.listEmpty}</EmptyNote>
      ) : (
        <div
          aria-busy={loading}
          className={
            loading
              ? 'flex items-start gap-4 opacity-60 transition-opacity'
              : 'flex items-start gap-4 transition-opacity'
          }
        >
          {columns.map((columnGroups, columnIndex) => (
            <div key={columnIndex} className="flex min-w-0 flex-1 flex-col gap-4">
              {columnGroups.map((group) => (
                <ChannelCard
                  key={group.rows[0]!.id}
                  group={group}
                  locale={locale}
                  timezone={timezone}
                  showNsfw={showNsfw}
                  onOpen={openLightbox}
                  onTag={onTag}
                />
              ))}
            </div>
          ))}
        </div>
      )}

      {failed && searchTimer.current === null && (
        <div className="flex flex-col items-center gap-2 py-4">
          <p role="alert" className="text-sm text-error">
            {copy.loadFailed}
          </p>
          <Button variant="outline" size="sm" onClick={() => void retry()}>
            {t(locale).common.retry}
          </Button>
        </div>
      )}
      <div ref={sentinelRef} aria-hidden="true" className="h-px" />
      <div className="py-6 text-center">
        {loading ? (
          <Spinner label={copy.loading} />
        ) : !failed && !pagination.hasNext && groups.length > 0 ? (
          <p role="status" className="text-xs text-body-muted">
            {copy.noMore}
          </p>
        ) : null}
      </div>

      {/* Shared image lightbox: zoom always, counter once the album has
          more than one slide, immersive scrim, backdrop click closes. */}
      <Lightbox
        open={lightbox.open}
        index={lightbox.index}
        slides={lightbox.images}
        close={() => setLightbox((prev) => ({ ...prev, open: false }))}
        plugins={lightboxPlugins(lightbox.images.length)}
        {...lightboxChrome}
      />
    </div>
  );
}
