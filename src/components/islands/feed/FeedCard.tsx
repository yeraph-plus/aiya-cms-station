import { useId } from 'react';
import { postRoute } from '@/lib/content';
import {
  EyeIcon,
  EyeOffIcon,
  HeartIcon,
  KeyRoundIcon,
  MessageCircleIcon,
  PinIcon,
  StarIcon,
} from 'lucide-react';
import Avatar from '@/components/islands/Avatar';
import { Card } from '@/components/ui/card';
import { t, type Locale } from '@/lib/i18n';
import type { PostSummary } from '@/lib/core/contracts';

/** Lucide star outline path (viewBox 0 0 24 24) — inlined so the half star
    can carry its own gradient fill. */
const STAR_PATH =
  'M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.123 2.123 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z';

/** Five-star display of the stored 1-10 whole-point average, computed star
    by star: every full 2 points is a whole (yellow) star, a leftover 1 is a
    half star (gradient fill over a dim base), empty stars pad to five. No
    numbers on screen; the ratings count lives in the tooltip. */
function Stars({ score, label }: { score: number | null; label: string }) {
  // useId contains colons which are unsafe inside url(#…) references.
  const gradId = `star-half-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  let rest = score === null ? 0 : Math.min(10, Math.max(0, score));
  let full = 0;
  while (rest >= 2) {
    full += 1;
    rest -= 2;
  }
  const half = rest >= 1;
  const empty = 5 - full - (half ? 1 : 0);
  return (
    <span className="relative inline-flex" role="img" aria-label={label}>
      {Array.from({ length: full }, (_, i) => (
        <StarIcon key={`f${i}`} fill="currentColor" className="size-[13px] text-star" />
      ))}
      {half && (
        <span className="relative inline-flex">
          <StarIcon className="size-[13px] text-body-muted/40" />
          <svg viewBox="0 0 24 24" className="absolute inset-0 size-[13px] text-star">
            <defs>
              <linearGradient id={gradId}>
                <stop offset="50%" stopColor="currentColor" />
                <stop offset="50%" stopColor="transparent" />
              </linearGradient>
            </defs>
            <path
              d={STAR_PATH}
              fill={`url(#${gradId})`}
              stroke={`url(#${gradId})`}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      )}
      {Array.from({ length: empty }, (_, i) => (
        <StarIcon key={`e${i}`} className="size-[13px] text-body-muted/40" />
      ))}
    </span>
  );
}

/** Row 1 + 2 + 3 of the card info block; shared by both layouts. Both modes
    lock their height: list mode pins the whole card to one fixed height and
    clips, card view reserves the text rows (title two lines everywhere;
    excerpt two lines at every width — each row holds its slot
    even when empty) and keeps the meta row to a single clipped line —
    every card in a row ends at the same baseline. */
function CardInfo({
  item,
  vertical,
  locale,
  headingLevel,
}: {
  item: PostSummary;
  vertical: boolean;
  locale: Locale;
  headingLevel: 2 | 3;
}) {
  const copy = t(locale);
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  const badge = (label: string, icon: React.ReactNode, cls: string) => (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-px text-xs leading-none ${cls}`}
    >
      {icon}
      {label}
    </span>
  );
  const badges = (
    <>
      {item.badges.includes('sticky') &&
        badge(
          copy.posts.badgeSticky,
          <PinIcon className="size-3" aria-hidden="true" />,
          'border-primary/40 bg-primary/10 text-primary',
        )}
      {item.badges.includes('password') &&
        badge(
          copy.posts.badgePassword,
          <KeyRoundIcon className="size-3" aria-hidden="true" />,
          'border-border bg-secondary text-body-muted',
        )}
      {item.badges.includes('private') &&
        badge(
          copy.posts.badgePrivate,
          <EyeOffIcon className="size-3" aria-hidden="true" />,
          'border-border bg-secondary text-body-muted',
        )}
    </>
  );
  // Counter feature matrix (0.18.0): like covers post/page, rating covers
  // resource — the last meta slot switches with the type.
  const counters =
    item.type === 'resource' ? (
      <span
        className="inline-flex shrink-0 items-center"
        title={
          item.metrics.ratingCount !== null && item.metrics.ratingCount > 0
            ? copy.posts.ratingCount(item.metrics.ratingCount)
            : undefined
        }
      >
        <Stars
          score={item.metrics.ratingScore}
          label={
            item.metrics.ratingScore !== null
              ? `${copy.posts.rating}: ${item.metrics.ratingScore}/10`
              : copy.posts.rating
          }
        />
      </span>
    ) : (
      <span className="inline-flex shrink-0 items-center gap-1">
        <HeartIcon className="size-[13px]" aria-hidden="true" />
        {item.metrics.likes}
      </span>
    );
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      {/* Row 1: badges + title. Card view wraps the title at a size one step
          above the excerpt; list mode stays a single truncated line led by
          every category name. */}
      <Heading
        className={`flex min-w-0 gap-x-1.5 font-display font-medium text-foreground group-hover:text-primary ${
          vertical
            ? 'min-h-12 items-start flex-wrap gap-y-1 text-base'
            : 'text-base items-center flex-nowrap overflow-hidden'
        }`}
      >
        {badges}
        {!vertical && item.categories.length > 0 && (
          <span className="max-w-1/3 shrink-0 truncate text-xs font-normal text-body-muted">
            {item.categories.map((category) => category.name).join(' / ')}
          </span>
        )}
        <span
          className={`min-w-0 ${vertical ? 'line-clamp-2' : 'truncate'} ${
            item.title === '' ? 'text-body-muted font-normal' : ''
          }`}
        >
          {item.title === '' ? copy.posts.untitled : item.title}
        </span>
      </Heading>
      {/* Row 1.5 (card view only): every category, on its own line. */}
      {vertical && item.categories.length > 0 && (
        <p className="flex flex-wrap gap-x-1.5 text-xs font-normal text-body-muted">
          {item.categories.map((c) => (
            <span key={c.slug}>{c.name}</span>
          ))}
        </p>
      )}
      {/* Row 2: excerpt — a fixed two-line block at every width so list rows
          and card heights stay locked; the bottom margin keeps the meta row
          off the text. */}
      <p className="mb-2 text-sm text-body-muted line-clamp-2 h-10">{item.excerpt}</p>
      {/* Row 3: views + comments + likes/rating, pinned to the card bottom
          (card view skips the author — at two-plus columns per row the name
          would eat the line; it stays first in list mode). */}
      <div
        className={`mt-auto flex flex-nowrap items-center overflow-hidden whitespace-nowrap text-xs tabular-nums text-body-muted ${
          vertical ? 'gap-x-2' : 'gap-x-2 sm:gap-x-3'
        }`}
      >
        {!vertical && item.author.name !== '' && (
          <span className="inline-flex shrink-0 items-center gap-1.5">
            <Avatar
              name={item.author.name}
              url={item.author.avatar?.url ?? null}
              className="size-4 text-2xs"
            />
            {item.author.name}
          </span>
        )}
        <span className="inline-flex shrink-0 items-center gap-1">
          <EyeIcon className="size-[13px]" aria-hidden="true" />
          {item.metrics.views}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1">
          <MessageCircleIcon className="size-[13px]" aria-hidden="true" />
          {item.metrics.comments}
        </span>
        {counters}
      </div>
    </div>
  );
}

/**
 * Loop card: edge-to-edge first image (no margin against the card border),
 * info beside (list) or below (grid) in three rows. Backend covers are
 * always 16:9 (640×360 pipeline), so both modes size the image as an
 * uncropped aspect-video box: grid stacks it full-width; list mode walks
 * four per-breakpoint thumb sizes (120 / 160 / 200 / 240 / 288px) so the
 * image never overwhelms small screens, and the text column stretches
 * top-aligned with the meta row pinned to the card bottom. Card view locks
 * its height by reserving the text rows (see CardInfo). `enter` rides only
 * on client-appended items (infinite scroll) — SSR HTML never carries it,
 * so first paint never plays an entrance.
 */
export function FeedCard({
  item,
  vertical,
  locale,
  enter = false,
  headingLevel = 2,
}: {
  item: PostSummary;
  vertical: boolean;
  locale: Locale;
  enter?: boolean;
  headingLevel?: 2 | 3;
}) {
  // The backend always resolves a card image (default placeholder included)
  // — the front end adds no fallback of its own.
  const thumbUrl = item.thumbnail?.url ?? null;
  return (
    <Card
      className={`group overflow-hidden rounded-lg transition-shadow duration-base hover:shadow-sm ${
        enter ? 'animate-in fade-in slide-in-from-bottom-2 duration-slow' : ''
      }`}
    >
      <a
        href={postRoute(item.type, item.slug)}
        className={
          // Card view stacks (image above info); list mode stays a row at
          // every width — on phones the thumb shrinks to a compact slot
          // instead of stacking, so list never collapses into the card look.
          // The 16:9 thumb is one of four per-breakpoint sizes; the text
          // column stretches (top-aligned) and pins its meta row to the
          // card bottom.
          vertical ? 'flex h-full flex-col' : 'flex h-full flex-row'
        }
      >
        {thumbUrl &&
          (vertical ? (
            // 16:10 (the magazine card ratio) inside a clipping box, so the
            // hover scale never bleeds into the text column.
            <div className="aspect-[16/10] w-full shrink-0 overflow-hidden">
              <img
                src={thumbUrl}
                alt={item.thumbnail?.alt ?? item.title}
                width={320}
                height={200}
                className="size-full object-cover transition-transform duration-slow group-hover:scale-[1.04]"
                loading="lazy"
                decoding="async"
              />
            </div>
          ) : (
            <img
              src={thumbUrl}
              alt={item.thumbnail?.alt ?? item.title}
              width={288}
              height={162}
              className="aspect-video w-[120px] shrink-0 self-center object-cover sm:w-[160px] md:w-[200px] lg:w-[240px] 2xl:w-[288px]"
              loading="lazy"
              decoding="async"
            />
          ))}
        <div className={`flex min-w-0 flex-1 flex-col gap-1.5 ${vertical ? 'p-4' : 'p-4 sm:p-5'}`}>
          <CardInfo item={item} vertical={vertical} locale={locale} headingLevel={headingLevel} />
        </div>
      </a>
    </Card>
  );
}
