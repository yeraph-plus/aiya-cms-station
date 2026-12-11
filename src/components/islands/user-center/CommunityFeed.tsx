import React, { useEffect, useId, useRef, useState } from 'react';

import {
  ChevronDownIcon,
  HeartIcon,
  LoaderCircleIcon,
  MessageSquareIcon,
  PencilIcon,
  SearchIcon,
  SquarePenIcon,
  Trash2Icon,
} from 'lucide-react';

import Lightbox from 'yet-another-react-lightbox';

import { lightboxChrome, lightboxPlugins } from '@/lib/lightbox';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import EmptyNote from '@/components/islands/EmptyNote';
import Spinner from '@/components/islands/Spinner';
import Avatar from '@/components/islands/Avatar';
import ConfirmPopover from '@/components/islands/ConfirmPopover';
import { PollBody } from '@/components/islands/PollBody';
import RichEditor, {
  AttachmentStrip,
  PostEditorBlock,
} from '@/components/islands/user-center/RichEditor';
import { apiErrorCopy, toastApiError } from '@/lib/feedback';
import { t, type Locale } from '@/lib/i18n';
import MediaGallery from '@/components/islands/MediaGallery';
import { createReplyReader, emptyReplyCache, type ReplyCache } from '@/lib/community-replies';
import type { FeedThread, FeedReply } from '@/lib/community';
import type { Pagination } from '@/lib/core/contracts';
import { htmlHasContent } from '@/lib/content';
import { displayDate } from '@/lib/format';
import { useInfiniteScroll } from '@/lib/use-infinite-scroll';
import { useFeedLoader } from '@/lib/use-feed-loader';
import { appendUnique } from '@/lib/feed-loader';
import { readCommunityFeed, type CommunityFilter } from '@/lib/community-feed';
import { uploadImage } from '@/lib/upload';

type PageMeta = Pick<Pagination, 'page' | 'totalPages' | 'hasNext' | 'hasPrevious'>;

export interface FeedBoard {
  id: number;
  slug: string;
  name: string;
  threads: number;
}

interface Props {
  initialThreads: FeedThread[];
  initialPagination: PageMeta;
  boards: FeedBoard[];
  initialBoard: string;
  canPost: boolean;
  /** Signed-in visitor (name + avatar) for the reply composer identity. */
  user: { name: string; avatarUrl: string | null } | null;
  locale: Locale;
  /** Site calendar timezone (from /site); displayDate renders dates in it. */
  timezone?: string;
}

type Sort = CommunityFilter['sort'];

class FeedErrorBoundary extends React.Component<
  { children: React.ReactNode; locale: Locale },
  { error: unknown; detail: string | null }
> {
  state = { error: null as unknown, detail: null as string | null };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  componentDidCatch(error: unknown) {
    // The stack rides along in dev only — production visitors should not
    // see internal paths, and the browser console keeps it regardless.
    if (!import.meta.env.DEV) return;
    this.setState((prev) => ({
      detail:
        (prev.detail ?? '') +
        '\n--- stack ---\n' +
        String((error as Error)?.stack ?? '').slice(0, 800),
    }));
  }
  render() {
    if (this.state.error !== null) {
      // Production visitors get the shared generic line; the raw error text
      // is a dev-only detail (internal paths live in messages and stacks).
      return (
        <pre
          style={{
            whiteSpace: 'pre-wrap',
            color: 'var(--destructive)',
            padding: 16,
            border: '1px solid var(--destructive)',
          }}
        >
          {import.meta.env.DEV
            ? `${this.state.error instanceof Error ? `${this.state.error.name}: ${this.state.error.message}` : String(this.state.error)}${this.state.detail ?? ''}`
            : apiErrorCopy(null, this.props.locale)}
        </pre>
      );
    }
    return this.props.children;
  }
}

/**
 * The community feed island: composer (Tiptap) + full-inline thread cards +
 * collapsible reply sections. Astro only forwards data — board switching,
 * publishing, replies, and moderation all run client-side through the
 * /api/discussions proxies.
 */
function CommunityFeedInner({
  initialThreads,
  initialPagination,
  boards,
  initialBoard,
  canPost,
  user,
  locale,
  timezone,
}: Props) {
  const copy = t(locale).community;
  const [threads, setThreads] = useState(initialThreads);
  const [pagination, setPagination] = useState(initialPagination);
  /** Composer target board — defaults to the first board (never empty). */
  const [composerBoard, setComposerBoard] = useState(boards[0]?.slug ?? initialBoard);
  /** Feed filter — '' means all boards. Set once from the SSR route; board
   * switching itself happens through the server-rendered rail links. */
  const board = initialBoard;
  const [sort, setSort] = useState<Sort>('last_activity');
  const [publishing, setPublishing] = useState(false);
  const [title, setTitle] = useState('');
  /** Reply drafts hold editor HTML; images ride the attachment strip and
   *  merge into the submitted content. */
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [replyImages, setReplyImages] = useState<Record<number, string[]>>({});
  const [replyUploadingId, setReplyUploadingId] = useState<number | null>(null);
  const [replyBusy, setReplyBusy] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [replies, setReplies] = useState<Record<number, ReplyCache>>({});
  const [editingId, setEditingId] = useState<number | null>(null);
  /** Replies render 5 by default; 加载更多 reveals the rest (and pulls the
   *  next page when the backend's 50-per-page window has more). */
  const [revealAll, setRevealAll] = useState<Record<number, boolean>>({});
  /** Shared lightbox gallery: images stay mounted while closing so the
   *  fade-out animation has content. */
  const [lightbox, setLightbox] = useState<{
    open: boolean;
    index: number;
    images: { src: string; alt?: string }[];
  }>({ open: false, index: 0, images: [] });
  const openLightbox = (images: FeedThread['images'], index: number) =>
    setLightbox({
      open: true,
      index,
      images: images.map((im) => ({ src: im.url, alt: im.alt || undefined })),
    });
  /** Keyword filter — typed in the loop toolbar, debounced fetch. */
  const [search, setSearch] = useState('');
  const searchTimer = useRef<number | null>(null);
  /** The thread whose like toggle is in flight (one at a time per card). */
  const [likeBusyId, setLikeBusyId] = useState<number | null>(null);
  const stateRef = useRef({ threads, pagination, board, sort, search });
  stateRef.current = { threads, pagination, board, sort, search };
  const desiredRef = useRef<CommunityFilter>({ board, sort, q: search });
  const committedRef = useRef<CommunityFilter>({ board, sort, q: search });
  const paginationRef = useRef(pagination);
  paginationRef.current = pagination;
  const { loading, failed, run, retry, blocked } = useFeedLoader({
    request: readCommunityFeed,
    commit: (intent, result) => {
      setThreads((previous) =>
        intent.mode === 'append'
          ? appendUnique(previous, result.items, (item) => item.id)
          : result.items,
      );
      paginationRef.current = result.pagination;
      setPagination(result.pagination);
      committedRef.current = { board: intent.board, sort: intent.sort, q: intent.q };
      if (intent.mode === 'append') rearm(true);
    },
  });

  const fetchFeed = (board: string, sort: Sort, q: string) => {
    if (searchTimer.current !== null) window.clearTimeout(searchTimer.current);
    searchTimer.current = null;
    return run({ board, sort, q, mode: 'replace', page: 1 });
  };

  /** The timer reads the latest intent; explicit sorting cancels it. */
  const onSearchInput = (value: string) => {
    setSearch(value);
    desiredRef.current = { ...desiredRef.current, q: value };
    if (searchTimer.current !== null) window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => {
      const filter = desiredRef.current;
      void fetchFeed(filter.board, filter.sort, filter.q);
    }, 400);
  };

  useEffect(
    () => () => {
      if (searchTimer.current !== null) window.clearTimeout(searchTimer.current);
    },
    [],
  );

  const switchSort = (next: Sort) => {
    if (next === desiredRef.current.sort) return;
    setSort(next);
    desiredRef.current = { ...desiredRef.current, sort: next };
    const filter = desiredRef.current;
    void fetchFeed(filter.board, filter.sort, filter.q);
  };

  const appendNext = () => {
    if (blocked() || searchTimer.current !== null || !paginationRef.current.hasNext) return;
    void run({ ...committedRef.current, mode: 'append', page: paginationRef.current.page + 1 });
  };
  const { sentinelRef, rearm } = useInfiniteScroll({ enabled: true, start: appendNext });

  // ---------- composer ----------
  const [draftHtml, setDraftHtml] = useState('');
  /** True while an upload is in flight (spinner tile in the strip). */
  const [uploadingImage, setUploadingImage] = useState(false);
  const [draftKey, setDraftKey] = useState(0);
  /** Uploaded attachment srcs — merged into the content on publish. */
  const [composerImages, setComposerImages] = useState<string[]>([]);
  const hasDraft = composerImages.length > 0 || htmlHasContent(draftHtml);

  const onPickImage = (file: File) => {
    setUploadingImage(true);
    void uploadImage(file).then((url) => {
      if (url) setComposerImages((prev) => [...prev, url]);
      else toastApiError(null, locale);
      setUploadingImage(false);
    });
  };

  const removeComposerImage = (index: number) => {
    setComposerImages((prev) => prev.filter((_, i) => i !== index));
  };

  const publish = async () => {
    if (publishing || !hasDraft) return;
    setPublishing(true);
    try {
      const content = draftHtml + composerImages.map((url) => `<img src="${url}">`).join('');
      const response = await fetch('/api/discussions/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), board: composerBoard, content }),
      });
      const json = (await response.json().catch(() => null)) as {
        ok?: boolean;
        code?: string;
      } | null;
      if (json?.ok) {
        // Remount the editor empty (key bump) and refresh the SSR feed.
        setDraftHtml('');
        setDraftKey((k) => k + 1);
        setTitle('');
        setComposerImages([]);
        await fetchFeed(stateRef.current.board, stateRef.current.sort, stateRef.current.search);
      } else {
        toastApiError(json?.code ?? null, locale);
      }
    } catch {
      // Network-level rejection: the fetch itself threw — same user message.
      toastApiError(null, locale);
    } finally {
      setPublishing(false);
    }
  };

  // ---------- replies ----------
  const replyReaders = useRef(new Map<number, ReturnType<typeof createReplyReader>>());
  const replyRegionId = useId();
  const replyReader = (threadId: number) => {
    let reader = replyReaders.current.get(threadId);
    if (!reader) {
      reader = createReplyReader(threadId, (change) => {
        setReplies((previous) => ({
          ...previous,
          [threadId]: change(previous[threadId] ?? emptyReplyCache()),
        }));
      });
      replyReaders.current.set(threadId, reader);
    }
    return reader;
  };
  useEffect(
    () => () => {
      for (const reader of replyReaders.current.values()) reader.cancel();
    },
    [],
  );

  const toggleReplies = (thread: FeedThread) => {
    const open = !!expanded[thread.id];
    setExpanded((previous) => ({ ...previous, [thread.id]: !open }));
    if (open || replies[thread.id]?.loaded) return;
    const reader = replyReader(thread.id);
    if (!reader.blocked()) void reader.run(1);
  };

  /** Reveal the cached tail, then request only the next uncommitted page. */
  const loadMoreReplies = (threadId: number) => {
    setRevealAll((previous) => ({ ...previous, [threadId]: true }));
    const cache = replies[threadId];
    const reader = replyReader(threadId);
    if (!cache?.hasNext || reader.blocked()) return;
    void reader.run(cache.page + 1);
  };

  /** Reply editor has content when its HTML carries text or attachments. */
  const replyHasContent = (threadId: number) => {
    const html = replyDrafts[threadId] ?? '';
    return htmlHasContent(html) || (replyImages[threadId]?.length ?? 0) > 0;
  };

  const onReplyImage = (threadId: number, file: File) => {
    setReplyUploadingId(threadId);
    void uploadImage(file).then((url) => {
      if (url)
        setReplyImages((prev) => ({ ...prev, [threadId]: [...(prev[threadId] ?? []), url] }));
      else toastApiError(null, locale);
      setReplyUploadingId(null);
    });
  };

  const removeReplyImage = (threadId: number, index: number) => {
    setReplyImages((prev) => ({
      ...prev,
      [threadId]: (prev[threadId] ?? []).filter((_, i) => i !== index),
    }));
  };

  const submitReply = async (thread: FeedThread) => {
    if (replyBusy === thread.id || !replyHasContent(thread.id)) return;
    setReplyBusy(thread.id);
    try {
      const images = replyImages[thread.id] ?? [];
      const content =
        (replyDrafts[thread.id] ?? '') + images.map((url) => `<img src="${url}">`).join('');
      const response = await fetch(`/api/discussions/${thread.id}/replies/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });
      const json = (await response.json().catch(() => null)) as {
        ok?: boolean;
        reply?: FeedReply;
        code?: string;
      } | null;
      if (json?.ok && json.reply) {
        setReplyDrafts((prev) => ({ ...prev, [thread.id]: '' }));
        setReplyImages((prev) => ({ ...prev, [thread.id]: [] }));
        // Show the visitor their own reply even when the list was truncated.
        setRevealAll((prev) => ({ ...prev, [thread.id]: true }));
        setThreads((prev) =>
          prev.map((item) =>
            item.id === thread.id ? { ...item, replies: item.replies + 1 } : item,
          ),
        );
        setReplies((previous) => {
          const cache = previous[thread.id] ?? emptyReplyCache();
          return {
            ...previous,
            [thread.id]: { ...cache, items: [...cache.items, json.reply as FeedReply] },
          };
        });
      } else {
        toastApiError(json?.code ?? null, locale);
      }
    } catch {
      toastApiError(null, locale);
    } finally {
      setReplyBusy(null);
    }
  };

  const deleteReply = async (threadId: number, replyId: number): Promise<boolean> => {
    try {
      const response = await fetch(`/api/discussions/${threadId}/replies/${replyId}/`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        const json = (await response.json().catch(() => null)) as { code?: string } | null;
        toastApiError(json?.code ?? null, locale);
        return false;
      }
    } catch {
      // Network-level failure: same feedback as a refused delete, and the
      // confirm popover stays open for a retry instead of an unhandled
      // rejection.
      toastApiError(null, locale);
      return false;
    }
    setReplies((prev) => ({
      ...prev,
      [threadId]: prev[threadId]
        ? { ...prev[threadId], items: prev[threadId].items.filter((r) => r.id !== replyId) }
        : prev[threadId],
    }));
    // The footer count mirrors thread.replies — keep it in step locally.
    setThreads((prev) =>
      prev.map((item) =>
        item.id === threadId ? { ...item, replies: Math.max(0, item.replies - 1) } : item,
      ),
    );
    return true;
  };

  /** Thread like toggle: login-only upstream, so guests are handed the
   *  login dialog through the bridge; a duplicate like is the idempotent
   *  "already" path whose answer just refreshes the count. */
  const toggleLike = async (thread: FeedThread) => {
    if (!user) {
      window.dispatchEvent(new CustomEvent('aiya:open-auth'));
      return;
    }
    setLikeBusyId(thread.id);
    try {
      const response = await fetch(`/api/discussions/${thread.id}/like/`, {
        method: thread.viewerLiked ? 'DELETE' : 'POST',
      });
      const json = (await response.json().catch(() => null)) as {
        ok?: boolean;
        likes?: number;
        viewerLiked?: boolean;
        code?: string;
      } | null;
      if (json?.ok && typeof json.likes === 'number' && typeof json.viewerLiked === 'boolean') {
        const { likes, viewerLiked } = json;
        setThreads((prev) =>
          prev.map((item) => (item.id === thread.id ? { ...item, likes, viewerLiked } : item)),
        );
      } else {
        toastApiError(json?.code ?? null, locale);
      }
    } catch {
      toastApiError(null, locale);
    } finally {
      setLikeBusyId(null);
    }
  };

  const deleteThread = async (thread: FeedThread): Promise<boolean> => {
    try {
      const response = await fetch(`/api/discussions/${thread.id}/`, { method: 'DELETE' });
      if (!response.ok) {
        const json = (await response.json().catch(() => null)) as { code?: string } | null;
        toastApiError(json?.code ?? null, locale);
        return false;
      }
    } catch {
      toastApiError(null, locale);
      return false;
    }
    setThreads((prev) => prev.filter((item) => item.id !== thread.id));
    return true;
  };

  // ---------- render ----------
  return (
    <div>
      {/* Composer: the shared title+body editor block, actions below. The
          Card wraps the layout only — the editor block keeps its own single
          border so edit mode (inside a thread card) never nests two. */}
      {canPost ? (
        <Card className="p-3 sm:p-4">
          <PostEditorBlock
            mode="composer"
            title={title}
            onTitleChange={setTitle}
            initialHtml={draftHtml}
            onHtmlChange={setDraftHtml}
            editorKey={draftKey}
            bodyPlaceholder={copy.composerPlaceholder}
            onImageFile={onPickImage}
            images={composerImages}
            onRemoveImage={removeComposerImage}
            uploading={uploadingImage}
            labels={{
              title: copy.titleLabel,
              titleOptional: copy.titleOptional,
              removeImage: copy.removeAttachment,
              bold: copy.bold,
              italic: copy.italic,
              underline: copy.underline,
              strike: copy.strike,
              quote: copy.quote,
              spoiler: copy.spoiler,
              image: copy.imageUpload,
              smile: copy.smilies,
            }}
          />
          <div className="mt-3 flex items-center justify-between gap-3">
            {boards.length > 0 ? (
              <Select value={composerBoard} onValueChange={setComposerBoard}>
                <SelectTrigger
                  size="sm"
                  className="w-[150px] bg-surface text-xs font-normal"
                  aria-label={copy.boardFilter}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {boards.map((candidate) => (
                    <SelectItem key={candidate.slug} value={candidate.slug}>
                      {candidate.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <span className="text-xs text-body-muted">{copy.noBoardNotice}</span>
            )}
            <Button size="sm" onClick={() => void publish()} disabled={publishing || !hasDraft}>
              {publishing ? (
                <LoaderCircleIcon className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <SquarePenIcon className="size-3.5" aria-hidden="true" />
              )}
              {copy.publish}
            </Button>
          </div>
        </Card>
      ) : (
        <EmptyNote onClick={() => window.dispatchEvent(new CustomEvent('aiya:open-auth'))}>
          {copy.loginToPost}
        </EmptyNote>
      )}

      {/* Feed toolbar: titled brand mark on the left; sort sits immediately
          left of the search box on the right. */}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-1.5 font-display text-base font-semibold text-foreground">
          <MessageSquareIcon className="size-5 text-primary" aria-hidden="true" />
          {copy.title}
        </h2>
        <div className="ml-auto flex items-center gap-2">
          <Select value={sort} onValueChange={(value) => switchSort(value as Sort)}>
            <SelectTrigger
              size="sm"
              className="w-[92px] shrink-0 bg-surface text-xs font-normal"
              aria-label={`${copy.sortLastActivity} / ${copy.sortNewest}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="last_activity">{copy.sortLastActivity}</SelectItem>
              <SelectItem value="newest">{copy.sortNewest}</SelectItem>
            </SelectContent>
          </Select>
          <div className="relative w-full sm:w-44 lg:w-52">
            <SearchIcon
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-body-muted"
              aria-hidden="true"
            />
            <Input
              value={search}
              onChange={(event) => onSearchInput(event.target.value)}
              placeholder={copy.searchPlaceholder}
              aria-label={copy.searchPlaceholder}
              className="h-8 bg-surface pl-8 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Feed */}
      <div
        aria-busy={loading}
        className={
          loading
            ? 'mt-3 flex flex-col gap-4 opacity-60 transition-opacity'
            : 'mt-3 flex flex-col gap-4 transition-opacity'
        }
      >
        {threads.map((thread) => {
          const open = !!expanded[thread.id];
          const cache = replies[thread.id];
          return (
            <Card key={thread.id}>
              {/* Weibo-style card. Mobile: avatar + author/meta header row,
                  then title/body full-width below (no reserved avatar-column
                  indent, no edge-hugging avatar). Desktop (sm+): the body
                  indents back into the name column (sm:pl-[68px] = 16px card
                  padding + 40px avatar + 12px gap). */}
              <div className="flex items-start gap-2.5 px-3 pt-3 sm:gap-3 sm:px-4 sm:pt-4">
                <Avatar
                  name={thread.author.name}
                  url={thread.author.avatar?.url ?? null}
                  className="size-8 text-sm sm:size-10 sm:text-base"
                />
                <div className="min-w-0 flex-1">
                  <span className="break-words text-sm font-medium text-foreground sm:text-base">
                    {thread.author.name}
                  </span>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-body-muted">
                    {thread.board && (
                      <span className="rounded-full bg-secondary px-1.5 py-px text-2xs text-body-muted">
                        {thread.board.name}
                      </span>
                    )}
                    <time dateTime={thread.publishedAt}>
                      {displayDate(thread.publishedAt, locale, timezone)}
                    </time>
                  </div>
                </div>
              </div>
              {editingId === thread.id ? (
                /* Edit mode swaps the rendered text for the shared editor
                   block, in place — no dropdown involvement. */
                <div className="px-3 pt-2 pb-3 sm:px-4 sm:pb-4 sm:pl-[68px]">
                  <ThreadEditForm
                    thread={thread}
                    locale={locale}
                    onSaved={() => {
                      setEditingId(null);
                      void fetchFeed(
                        stateRef.current.board,
                        stateRef.current.sort,
                        stateRef.current.search,
                      );
                    }}
                    onCancel={() => setEditingId(null)}
                  />
                </div>
              ) : (
                <div className="px-3 pb-3 sm:px-4 sm:pb-4 sm:pl-[68px]">
                  {thread.title !== '' && (
                    <h3 className="mt-2 break-words font-display text-base font-medium leading-snug text-foreground">
                      {thread.title}
                    </h3>
                  )}
                  {thread.tags.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                      {thread.tags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          className="text-sm text-primary hover:underline"
                          title={copy.searchPlaceholder}
                          onClick={() => onSearchInput(`#${tag}#`)}
                        >
                          #{tag}
                        </button>
                      ))}
                    </div>
                  )}
                  <PollBody
                    html={thread.contentSafe}
                    locale={locale}
                    className="prose-community mt-1.5 text-sm leading-relaxed text-foreground"
                  />
                  {thread.images.length > 0 && (
                    <div className="mt-2.5">
                      <MediaGallery
                        images={thread.images}
                        locale={locale}
                        className="w-full sm:w-[68%]"
                        onOpen={(index) => openLightbox(thread.images, index)}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Action bar: replies toggle on the left; tags and the
                  text-labelled edit/delete actions on the right. */}
              <div className="flex items-center gap-2 border-t border-border px-3 py-1.5 text-xs text-body-muted">
                <button
                  type="button"
                  className="-ml-1 inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 transition-colors hover:bg-secondary hover:text-foreground"
                  aria-expanded={open}
                  id={`${replyRegionId}-${thread.id}-toggle`}
                  aria-controls={`${replyRegionId}-${thread.id}-replies`}
                  aria-label={`${open ? copy.collapseReplies : copy.repliesTitle}${thread.replies > 0 ? ` ${thread.replies}` : ''} · ${thread.title || thread.author.name}`}
                  onClick={() => toggleReplies(thread)}
                >
                  <MessageSquareIcon className="size-3.5" aria-hidden="true" />
                  {open ? copy.collapseReplies : copy.repliesTitle}
                  {thread.replies > 0 && <span className="tabular-nums">{thread.replies}</span>}
                  <ChevronDownIcon
                    className={`size-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                <div className="ml-auto flex items-center gap-1">
                  <button
                    type="button"
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 tabular-nums transition-colors hover:bg-secondary ${
                      thread.viewerLiked ? 'text-like' : 'hover:text-foreground'
                    }`}
                    disabled={likeBusyId === thread.id}
                    aria-pressed={thread.viewerLiked}
                    aria-label={`${copy.like} ${thread.likes}`}
                    onClick={() => void toggleLike(thread)}
                  >
                    {likeBusyId === thread.id ? (
                      <LoaderCircleIcon className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <HeartIcon
                        className="size-3.5"
                        fill={thread.viewerLiked ? 'currentColor' : 'none'}
                        aria-hidden="true"
                      />
                    )}
                    {thread.likes}
                  </button>
                  {/* Hidden while editing — the editor block already has its
                      own cancel button; showing a second one misleads. */}
                  {thread.canEdit && editingId !== thread.id && (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 transition-colors hover:bg-secondary hover:text-foreground"
                      onClick={() => setEditingId(thread.id)}
                    >
                      <PencilIcon className="size-3.5" aria-hidden="true" />
                      {copy.edit}
                    </button>
                  )}
                  {thread.canDelete && (
                    <ConfirmPopover
                      text={copy.deleteConfirmDesc}
                      cancelLabel={copy.cancel}
                      confirmLabel={copy.delete}
                      onConfirm={() => deleteThread(thread)}
                    >
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-error transition-colors hover:bg-secondary hover:text-error"
                      >
                        <Trash2Icon className="size-3.5" aria-hidden="true" />
                        {copy.delete}
                      </button>
                    </ConfirmPopover>
                  )}
                </div>
              </div>

              {open && (
                <section
                  id={`${replyRegionId}-${thread.id}-replies`}
                  aria-labelledby={`${replyRegionId}-${thread.id}-toggle`}
                  className="px-3 py-3 sm:px-4"
                >
                  {!cache?.loaded && cache?.failedPage == null && <Spinner label={copy.loading} />}
                  {cache?.failedPage != null && (
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <p role="alert" className="text-sm text-error">
                        {copy.repliesLoadFailed}
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void replyReader(thread.id).retry()}
                      >
                        {t(locale).common.retry}
                      </Button>
                    </div>
                  )}
                  {cache?.loaded && (
                    <>
                      {cache.items.length === 0 && (
                        <p className="py-2 text-xs text-body-muted">{copy.repliesEmpty}</p>
                      )}
                      <ul className="flex flex-col gap-4">
                        {(revealAll[thread.id] ? cache.items : cache.items.slice(0, 5)).map(
                          (reply) => (
                            <li key={reply.id} className="flex items-start gap-2.5">
                              <Avatar
                                name={reply.author.name}
                                url={reply.author.avatar?.url ?? null}
                                className="size-9 text-sm"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-body-muted">
                                  <span className="min-w-0 break-words font-medium text-foreground">
                                    {reply.author.name}
                                  </span>
                                  <time dateTime={reply.publishedAt}>
                                    {displayDate(reply.publishedAt, locale, timezone)}
                                  </time>
                                  {reply.canDelete && (
                                    <ConfirmPopover
                                      text={copy.deleteConfirmDesc}
                                      cancelLabel={copy.cancel}
                                      confirmLabel={copy.delete}
                                      onConfirm={() => deleteReply(thread.id, reply.id)}
                                    >
                                      <button type="button" className="text-error hover:opacity-80">
                                        {copy.delete}
                                      </button>
                                    </ConfirmPopover>
                                  )}
                                </div>
                                {/* Light-gray text bubble for the reply body
                                    (secondary at half strength keeps it soft).
                                    Rich HTML via the sanitizer; legacy
                                    plain-text replies keep their newlines. */}
                                <div className="mt-1 rounded-lg bg-secondary/50 px-3 py-2">
                                  <div
                                    className="prose-community whitespace-pre-line text-sm leading-relaxed text-foreground"
                                    dangerouslySetInnerHTML={{ __html: reply.contentSafe }}
                                  />
                                  {reply.images.length > 0 && (
                                    <div className="mt-1.5">
                                      <MediaGallery
                                        images={reply.images}
                                        locale={locale}
                                        className="w-full sm:w-[68%]"
                                        onOpen={(index) => openLightbox(reply.images, index)}
                                      />
                                    </div>
                                  )}
                                </div>
                              </div>
                            </li>
                          ),
                        )}
                      </ul>
                      {cache.failedPage === null &&
                        (revealAll[thread.id]
                          ? cache.hasNext
                          : cache.items.length > 5 || cache.hasNext) && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="mt-2 w-full"
                            disabled={cache.loading}
                            onClick={() => loadMoreReplies(thread.id)}
                          >
                            {cache.loading && (
                              <LoaderCircleIcon className="animate-spin" aria-hidden="true" />
                            )}
                            {copy.loadMore}
                          </Button>
                        )}
                      {/* Separate composer: the visitor's own identity on the
                          left, the shared Tiptap editor + attachment strip on
                          the right — same experience as the feed composer. */}
                      {thread.canReply && (
                        <div className="mt-3 flex items-start gap-2.5 border-t border-border pt-3">
                          <Avatar
                            name={user?.name ?? ''}
                            url={user?.avatarUrl ?? null}
                            className="size-9 text-sm"
                          />
                          <div className="min-w-0 flex-1">
                            <RichEditor
                              initialHtml={replyDrafts[thread.id] ?? ''}
                              onChange={(html) =>
                                setReplyDrafts((prev) => ({
                                  ...prev,
                                  [thread.id]: html,
                                }))
                              }
                              placeholder={copy.replyPlaceholder}
                              onImageFile={(file) => onReplyImage(thread.id, file)}
                              labels={{
                                bold: copy.bold,
                                italic: copy.italic,
                                underline: copy.underline,
                                strike: copy.strike,
                                quote: copy.quote,
                                spoiler: copy.spoiler,
                                image: copy.imageUpload,
                                smile: copy.smilies,
                              }}
                            />
                            <AttachmentStrip
                              images={replyImages[thread.id] ?? []}
                              onRemove={(index) => removeReplyImage(thread.id, index)}
                              uploading={replyUploadingId === thread.id}
                              removeLabel={copy.removeAttachment}
                            />
                            <div className="mt-2 flex justify-end">
                              <Button
                                size="sm"
                                disabled={replyBusy === thread.id || !replyHasContent(thread.id)}
                                onClick={() => void submitReply(thread)}
                              >
                                {replyBusy === thread.id ? (
                                  <LoaderCircleIcon
                                    className="size-3.5 animate-spin"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <SquarePenIcon className="size-3.5" aria-hidden="true" />
                                )}
                                {copy.publish}
                              </Button>
                            </div>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </section>
              )}
            </Card>
          );
        })}
        {threads.length === 0 && <EmptyNote className="px-6 py-8">{copy.listEmpty}</EmptyNote>}
      </div>

      {failed && searchTimer.current === null && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-error">
            {copy.feedLoadFailed}
          </p>
          <Button variant="outline" size="sm" onClick={() => void retry()}>
            {t(locale).common.retry}
          </Button>
        </div>
      )}
      <div className="py-6 text-center">
        {loading ? (
          <Spinner label={copy.loading} />
        ) : (
          !failed &&
          !pagination.hasNext &&
          threads.length > 0 && <span className="text-xs text-body-muted">{copy.noMore}</span>
        )}
      </div>
      <div ref={sentinelRef} aria-hidden="true" />

      {/* Shared image lightbox: zoom + counter (counter only for galleries).
          Viewer.js-like defaults — natural size when it fits, slight downscale
          (4% slide padding) when it exceeds the viewport; tinted, non-black
          backdrop that closes on click. */}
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

export default function CommunityFeed(props: Props) {
  return (
    <FeedErrorBoundary locale={props.locale}>
      <CommunityFeedInner {...props} />
    </FeedErrorBoundary>
  );
}

/** Inline title+body edit for the author/admins (PATCH proxy). */
function ThreadEditForm({
  thread,
  locale,
  onSaved,
  onCancel,
}: {
  thread: FeedThread;
  locale: Locale;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const copy = t(locale).community;
  const [title, setTitle] = useState(thread.title);
  const [content, setContent] = useState(thread.contentSafe);
  const [busy, setBusy] = useState(false);
  /** Existing thread images preloaded; uploads append here. On save the
   *  whole strip is merged back into the content HTML. */
  const [images, setImages] = useState<string[]>(thread.images.map((image) => image.url));
  const [uploading, setUploading] = useState(false);

  const onPickImage = (file: File) => {
    setUploading(true);
    void uploadImage(file).then((url) => {
      if (url) setImages((prev) => [...prev, url]);
      else toastApiError(null, locale);
      setUploading(false);
    });
  };

  const removeImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
  };

  const save = async () => {
    setBusy(true);
    try {
      const contentWithImages = content + images.map((url) => `<img src="${url}">`).join('');
      const response = await fetch(`/api/discussions/${thread.id}/`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, content: contentWithImages }),
      });
      const json = (await response.json().catch(() => null)) as {
        ok?: boolean;
        code?: string;
      } | null;
      if (json?.ok) {
        // The parent refetches with its own board/sort/search context.
        onSaved();
      } else {
        toastApiError(json?.code ?? null, locale);
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <PostEditorBlock
        mode="edit"
        title={title}
        onTitleChange={setTitle}
        initialHtml={content}
        onHtmlChange={setContent}
        images={images}
        onRemoveImage={removeImage}
        uploading={uploading}
        onImageFile={onPickImage}
        labels={{
          title: copy.titleLabel,
          titleOptional: copy.titleOptional,
          removeImage: copy.removeAttachment,
          bold: copy.bold,
          italic: copy.italic,
          underline: copy.underline,
          strike: copy.strike,
          quote: copy.quote,
          spoiler: copy.spoiler,
          image: copy.imageUpload,
          smile: copy.smilies,
        }}
      />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          {copy.cancel}
        </Button>
        <Button size="sm" disabled={busy} onClick={() => void save()}>
          {busy ? (
            <LoaderCircleIcon className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <SquarePenIcon className="size-3.5" aria-hidden="true" />
          )}
          {copy.publish}
        </Button>
      </div>
    </div>
  );
}
