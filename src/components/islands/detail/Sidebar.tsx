import { CalendarIcon, NewspaperIcon, EyeIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { FollowButton } from '@/components/islands/user-center/FollowButton';
import { postRoute } from '@/lib/content';
import { displayDate } from '@/lib/format';
import Avatar from '@/components/islands/Avatar';
import EmptyNote from '@/components/islands/EmptyNote';
import { t, type Locale } from '@/lib/i18n';
import type { PostDetail, PostSummary } from '@/lib/core/contracts';

/**
 * Adjacent posts — a posts-only affordance (the contract nulls the pair
 * elsewhere). shadcn Card shells with the card-pipeline cover.
 */
export function PrevNextNav({ post, locale }: { post: PostDetail; locale: Locale }) {
  const copy = t(locale).posts;
  if (!post.previous && !post.next) return null;
  const card = (item: PostSummary, rel: 'prev' | 'next', label: string) => (
    <Card className="overflow-hidden transition-shadow duration-base hover:shadow-sm">
      <a href={postRoute(item.type, item.slug)} rel={rel} className="flex items-center gap-3 p-3">
        {item.thumbnail ? (
          <img
            src={item.thumbnail.url}
            alt=""
            width={96}
            height={54}
            className="h-[54px] w-24 flex-none rounded object-cover"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <span className="h-[54px] w-24 flex-none rounded bg-secondary" aria-hidden="true" />
        )}
        <span className="min-w-0">
          <span className="block text-xs text-body-muted">
            {rel === 'prev' ? `← ${label}` : `${label} →`}
          </span>
          <span className="mt-0.5 line-clamp-2 min-h-[2.5em] font-medium text-foreground">
            {item.title}
          </span>
        </span>
      </a>
    </Card>
  );
  return (
    <nav className="mt-10 grid gap-3 sm:grid-cols-2">
      {post.previous ? card(post.previous, 'prev', copy.prevLabel) : <span aria-hidden="true" />}
      {post.next ? card(post.next, 'next', copy.nextLabel) : <span aria-hidden="true" />}
    </nav>
  );
}

/**
 * Sidebar related list: an xl icon heading over a vertical one-per-row
 * list — bare rows (no card shells), cover left, title + date stacked to
 * its right. The section is permanent: an empty result renders a dashed
 * placeholder, so the layout holds one shape regardless of matches.
 */
export function RelatedList({
  related,
  locale,
  timezone,
  heading,
  emptyText,
}: {
  related: PostSummary[];
  locale: Locale;
  timezone?: string;

  /** Heading override (the resource shell answers "相关资源", not "相关文章"). */
  heading?: string;
  emptyText?: string;
}) {
  const copy = t(locale);
  const items = related.slice(0, 6);
  return (
    <section>
      <h2 className="mb-3 flex items-center gap-1.5 font-display text-lg font-semibold text-foreground">
        <NewspaperIcon className="size-5" aria-hidden="true" />
        {heading ?? copy.posts.related}
      </h2>
      {items.length === 0 ? (
        <EmptyNote>{emptyText ?? copy.posts.relatedEmpty}</EmptyNote>
      ) : (
        <div className="flex flex-col gap-4">
          {items.map((item) => (
            <a
              key={item.id}
              href={postRoute(item.type, item.slug)}
              className="group flex items-start gap-3"
            >
              {item.thumbnail ? (
                <img
                  src={item.thumbnail.url}
                  alt=""
                  width={96}
                  height={56}
                  className="h-14 w-24 flex-none rounded object-cover"
                  loading="lazy"
                  decoding="async"
                />
              ) : (
                <span className="h-14 w-24 flex-none rounded bg-secondary" aria-hidden="true" />
              )}
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 min-h-[2.75em] text-sm font-medium leading-snug text-foreground group-hover:text-primary">
                  {item.title}
                </span>
                <span className="mt-1 flex items-center gap-2.5 text-xs text-body-muted">
                  <span className="inline-flex items-center gap-1">
                    <CalendarIcon className="size-3" aria-hidden="true" />
                    {displayDate(item.publishedAt, locale, timezone)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <EyeIcon className="size-3" aria-hidden="true" />
                    {item.metrics.views}
                  </span>
                </span>
              </span>
            </a>
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * Sidebar author card: shadcn Card shell — avatar, the bold username as
 * the profile link, the author's bio, and the follow button pinned right
 * (disabled on one's own articles).
 */
export function AuthorCard({
  post,
  bio,
  isSelf,
  locale,
}: {
  post: PostDetail;
  bio: string;
  isSelf: boolean;
  locale: Locale;
}) {
  const copy = t(locale);
  const profile = post.author.slug ? `/profile/${post.author.slug}/` : null;
  return (
    <Card className="p-4">
      <div className="flex items-center gap-3">
        <Avatar
          url={post.author.avatar?.url ?? null}
          name={post.author.name}
          className="size-12 flex-none text-lg text-body-muted"
        />
        <div className="min-w-0 flex-1">
          {profile ? (
            <a
              href={profile}
              className="block truncate text-sm font-bold text-foreground hover:text-primary"
            >
              {post.author.name}
            </a>
          ) : (
            <p className="truncate text-sm font-bold text-foreground">{post.author.name}</p>
          )}
        </div>
        {post.author.id > 0 && (
          <div className="flex-none">
            <FollowButton
              userId={post.author.id}
              self={isSelf || !profile}
              copy={{
                follow: copy.profile.follow,
                unfollow: copy.profile.unfollow,
                loginToFollow: copy.profile.loginToFollow,
              }}
            />
          </div>
        )}
      </div>
      <p
        className={`mt-2.5 line-clamp-3 text-xs leading-relaxed ${
          bio !== '' ? 'text-body-muted' : 'text-body-muted/60'
        }`}
      >
        {bio !== '' ? bio : copy.profile.bioPlaceholder}
      </p>
    </Card>
  );
}

/** Shared section heading for sidebar panels. */
export function SidebarHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-3 text-xs font-medium uppercase tracking-wide text-body-muted">{children}</h2>
  );
}
