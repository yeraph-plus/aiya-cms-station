import {
  ActionRow,
  ArticleBody,
  ArticleHeader,
  AuthorCard,
  CommentsBlock,
  DownloadSection,
  PrevNextNav,
  RelatedList,
  SiteNotice,
  useViewPing,
} from '@/components/islands/detail/parts';
import PostDiscussions from '@/components/islands/detail/PostDiscussions';
import { Card, CardContent } from '@/components/ui/card';
import type {
  Comment,
  FileList,
  PostDetail,
  PostSummary,
  SiteComments,
} from '@/lib/core/contracts';
import type { FeedThread } from '@/lib/community';
import type { Locale } from '@/lib/i18n';

export interface CommentsWindow {
  order: 'asc' | 'desc';
  perPage: number;
}

interface Pagination {
  page: number;
  totalPages: number;
  hasNext: boolean;
}

export interface DetailShellProps {
  post: PostDetail;
  comments: Comment[];
  commentsPagination: Pagination;
  settings: SiteComments;
  loggedIn: boolean;
  /** Author bio from the profile read; '' when the author is degenerate. */
  authorBio: string;
  /** Viewer is the author — the sidebar follow button disables. */
  isSelf: boolean;
  locale: Locale;
  /** Site calendar timezone (from /site); dates render in it. */
  timezone?: string;
  /** Term icons pre-resolved server-side (termIconMap) — keyed by term id;
      lucide-static must never enter the client bundle. */
  termIcons?: Record<string, string | null>;
  /** Site notice from /site defaults (settings-authored rich HTML);
      '' hides the bottom notice card. */
  siteNotice?: string;
}

/** Post detail shell: two columns — the article left, author + related right. */
export default function PostDetail({
  post,
  comments,
  commentsPagination,
  related,
  downloads,
  threads,
  threadsTotal,
  boards,
  settings,
  loggedIn,
  authorBio,
  isSelf,
  locale,
  timezone,
  termIcons,
  commentsWindow,
  siteNotice,
}: DetailShellProps & {
  related: PostSummary[];
  downloads: FileList[] | null;
  /** Community threads bound to this post (the sidebar feedback part). */
  threads: FeedThread[];
  threadsTotal: number;
  boards: { slug: string; name: string }[];
  commentsWindow: CommentsWindow;
}) {
  useViewPing(post.id);
  return (
    <article className="lg:grid lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start lg:gap-8">
      <div className="min-w-0">
        <Card className="overflow-hidden">
          <ArticleHeader
            post={post}
            locale={locale}
            basePath="/posts/"
            termIcons={termIcons}
            actions={<ActionRow post={post} locale={locale} variant="post" loggedIn={loggedIn} />}
          />
          <CardContent className="px-6 py-6">
            <ArticleBody post={post} locale={locale} />
            <DownloadSection
              lists={downloads}
              postId={post.id}
              loggedIn={loggedIn}
              locale={locale}
              timezone={timezone}
            />
            <SiteNotice notice={siteNotice ?? ''} />
          </CardContent>
        </Card>
        <PrevNextNav post={post} locale={locale} />
        <CommentsBlock
          post={post}
          comments={comments}
          commentsPagination={commentsPagination}
          settings={settings}
          loggedIn={loggedIn}
          locale={locale}
          timezone={timezone}
          commentsWindow={commentsWindow}
        />
      </div>
      <aside className="mt-10 flex flex-col gap-5 lg:mt-0">
        <AuthorCard post={post} bio={authorBio} isSelf={isSelf} locale={locale} />
        <RelatedList related={related} locale={locale} timezone={timezone} />
        <PostDiscussions
          postId={post.id}
          initialThreads={threads}
          initialTotal={threadsTotal}
          boards={boards}
          canPost={loggedIn}
          locale={locale}
          timezone={timezone}
        />
      </aside>
    </article>
  );
}
