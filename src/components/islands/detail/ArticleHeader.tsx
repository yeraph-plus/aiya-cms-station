import { CalendarIcon, EyeIcon, HeartIcon, MessageCircleIcon, StarIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import FavoriteButton from '@/components/islands/FavoriteButton';
import LikeButton from '@/components/islands/LikeButton';
import RatingRow from '@/components/islands/RatingRow';
import { displayDate } from '@/lib/format';
import Avatar from '@/components/islands/Avatar';
import { t, type Locale } from '@/lib/i18n';
import type { PostDetail, Term } from '@/lib/core/contracts';

/**
 * Shared sub-islands of the three detail layout shells (posts, resources,
 * pages). Each part is a plain component — the type shells compose them,
 * and only the shell itself carries the hydration boundary. The header
 * follows the layered (hamburger) card structure: title + badges, the
 * author/date/counters row, per-vocabulary term lines, then the excerpt
 * strip — with the featured image behind the top rows when set.
 */

/** Display-state badges of one post, md scale, shadcn Badge in the inherited palette. */
export function BadgeRow({ post, locale }: { post: PostDetail; locale: Locale }) {
  const copy = t(locale).posts;
  const badges = [
    ['sticky', copy.badgeSticky],
    ['password', copy.badgePassword],
    ['private', copy.badgePrivate],
    ['member', copy.badgeMember],
    ['login', copy.badgeLogin],
  ] as const;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {badges
        .filter(([key]) => post.badges.includes(key))
        .map(([, label]) => (
          <Badge key={label} variant="secondary" className="text-sm">
            {label}
          </Badge>
        ))}
    </div>
  );
}

/** Author + date + reading time + counter enumeration (hero tone inverts). */
export function MetaRow({
  post,
  locale,
  timezone,
  tone = 'plain',
  withReadingTime = true,
}: {
  post: PostDetail;
  locale: Locale;
  timezone?: string;

  tone?: 'plain' | 'hero';
  withReadingTime?: boolean;
}) {
  const copy = t(locale).posts;
  const muted = tone === 'hero' ? 'text-white/80' : 'text-body-muted';
  const item = `inline-flex items-center gap-1 ${muted}`;
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs ${muted}`}>
      <Avatar
        url={post.author.avatar?.url ?? null}
        name={post.author.name}
        className="size-[22px] text-2xs text-body-muted"
      />
      <span className="font-medium">{post.author.name}</span>
      <span className={item}>
        <CalendarIcon className="size-3" aria-hidden="true" />
        {displayDate(post.publishedAt, locale, timezone)}
      </span>
      {withReadingTime && <span>{copy.readingMinutes(post.readingMinutes)}</span>}
      <span className={item}>
        <EyeIcon className="size-3" aria-hidden="true" />
        {post.metrics.views}
      </span>
      {/* Counter feature matrix: like covers post/page, rating covers
          resource — a type's disabled counters stay unlisted. */}
      {post.type !== 'resource' && (
        <span className={item}>
          <HeartIcon className="size-3" aria-hidden="true" />
          {post.metrics.likes}
        </span>
      )}
      <span className={item}>
        <MessageCircleIcon className="size-3" aria-hidden="true" />
        {post.metrics.comments}
      </span>
      {post.type === 'resource' &&
        post.metrics.ratingScore !== null &&
        post.metrics.ratingScore > 0 && (
          <span className={item}>
            <StarIcon className="size-3" aria-hidden="true" />
            {post.metrics.ratingScore}
          </span>
        )}
    </div>
  );
}

function TermChip({
  term,
  icon,
  href,
  title,
  locale,
}: {
  term: Term;
  /** Inner SVG pre-resolved server-side (termIconMap) — the lucide table
      must never enter the client bundle. */
  icon: string | null;
  href: string;
  title?: string;
  locale: Locale;
}) {
  return (
    <a
      href={href}
      title={title}
      lang={locale}
      className="inline-flex items-center gap-1 rounded bg-secondary px-2 py-0.5 text-body-muted hover:text-foreground"
    >
      {icon && (
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: icon }}
        />
      )}
      {term.name}
    </a>
  );
}

/**
 * Row 3 — terms, one line per vocabulary: categories first, then each tag
 * vocabulary that carries terms (posts have a single tag line; resources
 * label their five custom vocabularies).
 */
export function TermRows({
  post,
  locale,
  basePath,
  tagVocabLabels,
  termIcons,
}: {
  post: PostDetail;
  locale: Locale;
  basePath: string;
  tagVocabLabels?: Record<string, string>;
  /** Server-resolved icons keyed by term id (termIconMap). */
  termIcons?: Record<string, string | null>;
}) {
  const copy = t(locale).posts;
  const groups = new Map<string, Term[]>();
  for (const tag of post.tags) {
    const list = groups.get(tag.vocabulary) ?? [];
    list.push(tag);
    groups.set(tag.vocabulary, list);
  }
  if (post.categories.length === 0 && groups.size === 0) return null;
  return (
    <div className="flex flex-col gap-1.5 text-sm text-body-muted">
      {post.categories.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="flex-none">{copy.category}</span>
          {post.categories.map((term) => (
            <TermChip
              key={term.id}
              term={term}
              icon={termIcons?.[String(term.id)] ?? null}
              href={`${basePath}?category=${term.slug}`}
              locale={locale}
            />
          ))}
        </div>
      )}
      {[...groups.entries()].map(([vocab, terms]) => (
        <div key={vocab} className="flex flex-wrap items-center gap-1.5">
          <span className="flex-none">{tagVocabLabels?.[vocab] ?? copy.tags}</span>
          {terms.map((term) => (
            <TermChip
              key={term.id}
              term={term}
              icon={termIcons?.[String(term.id)] ?? null}
              href={`${basePath}?tag=${term.slug}`}
              locale={locale}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Title + badges + action bar, no wrapping, actions locked right. */
function TitleRow({
  post,
  locale,
  hero,
  actions,
}: {
  post: PostDetail;
  locale: Locale;
  hero: boolean;
  actions?: React.ReactNode;
}) {
  return (
    // On phones the title gets its own line: the action bar (~270px) would
    // otherwise squeeze a long title down to zero width. From sm: up the
    // single-line layout returns — the title truncates and the action bar
    // keeps its locked spot at the right edge.
    <div className="flex w-full flex-col gap-y-2.5 sm:flex-row sm:flex-nowrap sm:items-center sm:justify-between sm:gap-x-4">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 sm:flex-nowrap">
        <h1
          className={`min-w-0 truncate font-display text-2xl font-semibold leading-tight tracking-tight ${
            hero ? 'text-white drop-shadow' : 'text-foreground'
          } ${post.title === '' ? 'text-body-muted' : ''}`}
        >
          {post.title === '' ? t(locale).posts.untitled : post.title}
        </h1>
        <BadgeRow post={post} locale={locale} />
      </div>
      {actions && <div className="flex-none">{actions}</div>}
    </div>
  );
}

/**
 * The POST header: the hero area ALWAYS renders — the backend's featured
 * chain resolves the post cover or the site fallback cover, so the image
 * is practically always present; the
 * meta/title block rides the gradient at its bottom edge.
 */
export function ArticleHeader({
  post,
  locale,
  timezone,
  basePath,
  tagVocabLabels,
  termIcons,
  actions,
}: {
  post: PostDetail;
  locale: Locale;
  timezone?: string;

  basePath: string;
  tagVocabLabels?: Record<string, string>;
  /** Server-resolved icons keyed by term id (termIconMap). */
  termIcons?: Record<string, string | null>;
  /** The action bar (like/rating + favorite) at the title row's right. */
  actions?: React.ReactNode;
}) {
  const hero = post.featured;
  return (
    <header>
      <div className="relative">
        {hero && (
          <>
            {/* In flow, so the block keeps the backend's 1000x240 hero ratio. */}
            <img
              src={hero.url}
              alt={hero.alt}
              width={hero.width ?? 1000}
              height={hero.height ?? 240}
              className="h-auto min-h-40 w-full object-cover"
              decoding="async"
            />
            <div className="hero-scrim absolute inset-0" aria-hidden="true" />
          </>
        )}
        <div
          className={
            hero
              ? 'absolute inset-x-0 bottom-0 flex flex-col gap-2.5 px-6 pb-5'
              : 'relative flex flex-col gap-2.5 px-6 pt-5'
          }
        >
          <MetaRow post={post} locale={locale} timezone={timezone} tone={hero ? 'hero' : 'plain'} />
          <TitleRow post={post} locale={locale} hero={hero !== null} actions={actions} />
        </div>
      </div>
      <div className="px-6 pt-4">
        <TermRows
          post={post}
          locale={locale}
          basePath={basePath}
          tagVocabLabels={tagVocabLabels}
          termIcons={termIcons}
        />
      </div>
      {post.hasManualExcerpt && post.excerpt !== '' && !post.gated && !post.locked && (
        <p className="mt-4 bg-muted/60 px-6 py-3 text-center text-sm leading-relaxed text-body-muted">
          {post.excerpt}
        </p>
      )}
    </header>
  );
}

/**
 * The PAGE/RESOURCE header: no hero — pages and resources keep no hero
 * settings and the backend answers no site cover defaults for them, so
 * this fork renders the meta row, the title row and the term lines
 * directly on the card surface.
 */
export function SimpleHeader({
  post,
  locale,
  timezone,
  basePath,
  tagVocabLabels,
  termIcons,
  actions,
}: {
  post: PostDetail;
  locale: Locale;
  timezone?: string;

  basePath: string;
  tagVocabLabels?: Record<string, string>;
  /** Server-resolved icons keyed by term id (termIconMap). */
  termIcons?: Record<string, string | null>;
  actions?: React.ReactNode;
}) {
  return (
    <header>
      <div className="flex flex-col gap-2.5 px-6 pt-5">
        <TitleRow post={post} locale={locale} hero={false} actions={actions} />
        <MetaRow post={post} locale={locale} timezone={timezone} />
      </div>
      <div className="px-6 pt-4">
        <TermRows
          post={post}
          locale={locale}
          basePath={basePath}
          tagVocabLabels={tagVocabLabels}
          termIcons={termIcons}
        />
      </div>
      {post.hasManualExcerpt && post.excerpt !== '' && !post.gated && !post.locked && (
        <p className="mt-4 bg-muted/60 px-6 py-3 text-center text-sm leading-relaxed text-body-muted">
          {post.excerpt}
        </p>
      )}
    </header>
  );
}

/**
 * The header action bar: like (post/page) or rating (resource) plus the
 * favorite toggle, at the title row's right edge. Buttons carry their own
 * solid surfaces (rose like, white favorite) — no tone switching over
 * hero images.
 */
export function ActionRow({
  post,
  locale,
  variant,
  loggedIn,
}: {
  post: PostDetail;
  locale: Locale;
  variant: 'post' | 'resource' | 'page';
  /** Guests cannot write interactions; the controls disable upfront. */
  loggedIn: boolean;
}) {
  const copy = t(locale);
  const hint = copy.posts.interactHint;
  return (
    <div className="flex items-center gap-2">
      <FavoriteButton
        postId={post.id}
        initialFavorited={post.viewerFavorited}
        labels={{
          favorite: copy.common.favorite,
          favorited: copy.common.favorited,
          removed: copy.posts.unfavorited,
        }}
        loggedIn={loggedIn}
        hint={hint}
        locale={locale}
      />
      {variant === 'resource' ? (
        <RatingRow
          postId={post.id}
          initialScore={post.metrics.ratingScore}
          initialCount={post.metrics.ratingCount}
          initialRating={post.viewerRating}
          labels={{
            rating: copy.posts.rating,
            // The formatter rides along so a successful rating re-renders
            // the "n raters" line with the fresh count immediately.
            countText: copy.posts.ratingCount,
            thanks: copy.posts.ratingThanks,
          }}
          loggedIn={loggedIn}
          hint={hint}
          locale={locale}
        />
      ) : (
        <LikeButton
          postId={post.id}
          initialLikes={post.metrics.likes}
          initialLiked={post.viewerLiked}
          labels={{
            sr: copy.posts.likes,
            success: copy.posts.likeSuccess,
          }}
          loggedIn={loggedIn}
          hint={hint}
          locale={locale}
        />
      )}
    </div>
  );
}
