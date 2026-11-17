import { useEffect, useRef } from 'react';
import CommentSection from '@/components/islands/CommentSection';
import { type Locale } from '@/lib/i18n';
import type { Comment, PostDetail, SiteComments } from '@/lib/core/contracts';

/**
 * The comment block shared by all three shells: a gated/locked body hides
 * its comments too (WP 404s reads behind the lock — the loader already
 * skipped the fetch for those states).
 */
export function CommentsBlock({
  post,
  comments,
  commentsPagination,
  settings,
  loggedIn,
  locale,
  timezone,
  commentsWindow,
}: {
  post: PostDetail;
  comments: Comment[];
  commentsPagination: { page: number; totalPages: number; hasNext: boolean };
  settings: SiteComments;
  loggedIn: boolean;
  locale: Locale;
  timezone?: string;

  commentsWindow: { order: 'asc' | 'desc'; perPage: number };
}) {
  if (post.gated || post.locked) return null;
  return (
    <CommentSection
      postId={post.id}
      initial={comments}
      pagination={commentsPagination}
      total={post.metrics.comments}
      order={commentsWindow.order}
      perPage={commentsWindow.perPage}
      settings={settings}
      loggedIn={loggedIn}
      closed={!post.commentsOpen}
      locale={locale}
      timezone={timezone}
    />
  );
}

/** One anonymous view ping per detail mount; dedup is the backend's job. */
export function useViewPing(postId: number): void {
  const fired = useRef(false);
  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    void fetch(`/api/content/${postId}/view/`, { method: 'POST', keepalive: true }).catch(() => {});
  }, [postId]);
}
