import {
  ActionRow,
  ArticleBody,
  SimpleHeader,
  CommentsBlock,
  DownloadSection,
  SiteNotice,
  useViewPing,
} from '@/components/islands/detail/parts';
import { Card, CardContent } from '@/components/ui/card';
import type { CommentsWindow, DetailShellProps } from '@/components/islands/detail/PostDetail';
import type { FileList } from '@/lib/core/contracts';

/**
 * Independent-page detail shell: the only full-width layout — no sidebar,
 * no adjacency, no rating; page carries just the body, the like/favorite
 * row, the download module and its comment section.
 */
export default function PageDetail({
  post,
  comments,
  commentsPagination,
  downloads,
  settings,
  loggedIn,
  locale,
  timezone,
  termIcons,
  commentsWindow,
  siteNotice,
}: DetailShellProps & { downloads: FileList[] | null; commentsWindow: CommentsWindow }) {
  useViewPing(post.id);
  return (
    <article>
      <Card className="overflow-hidden">
        <SimpleHeader
          post={post}
          locale={locale}
          basePath="/pages/"
          termIcons={termIcons}
          actions={<ActionRow post={post} locale={locale} variant="page" loggedIn={loggedIn} />}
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
    </article>
  );
}
