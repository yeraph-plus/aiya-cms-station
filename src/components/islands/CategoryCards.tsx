import { Card } from '@/components/ui/card';

/** Cloaked image shape (url already /media/-rewritten by the Astro side). */
export interface CategoryCardImage {
  url: string;
  alt: string;
  width: number | null;
  height: number | null;
}

export interface CategoryCardData {
  slug: string;
  /** Owning public type ('posts' | 'resources' | 'pages') — picks the badge. */
  type: string;
  name: string;
  description: string;
  cover: CategoryCardImage | null;
  count: number;
  /** Preformatted counter ("共有 3 篇") — island props cannot carry
      functions, so the locale-aware formatting happens Astro-side. */
  countText: string;
  /** Preformatted public-type badge text ("文章"). */
  typeLabel: string;
  /** Term icon meta resolved to inner SVG (null when unresolvable). */
  icon: string | null;
}

interface CardProps {
  card: CategoryCardData;
  /** Site default preview image — shown when the term has no cover. */
  defaultCover: CategoryCardImage | null;
  /** Target path; omit when the card represents the current page. */
  href?: string;
}

/** One category card: with a cover the title/count/description ride on the
    image over the shared scrim; without one the card stays compact — the
    empty 3:1 cover slot is not rendered as a dead color band. The type
    label is quiet text in both variants (one accent per screen, not a
    repeated pill). Shared by the /categories/ hub grid and the category
    page header. */
export function CategoryCard({ card, defaultCover, href }: CardProps) {
  const cover = card.cover ?? defaultCover;
  const meta = (
    <span className="shrink-0 text-sm tabular-nums text-white/85">{card.countText}</span>
  );
  /** JSX must be built only when cover exists — element creation evaluates
      eagerly, so a stored `cover!.url` element would crash the null branch. */
  const coverBody = (cover: CategoryCardImage) => (
    <div className="relative">
      <img
        src={cover.url}
        alt={cover.alt}
        width={cover.width ?? 640}
        height={cover.height ?? 214}
        className="aspect-[3/1] max-h-64 w-full object-cover"
        loading="lazy"
        decoding="async"
      />
      {/* Dark fade: text legibility over any cover */}
      <div className="hero-scrim absolute inset-0" aria-hidden="true" />
      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1 p-3">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2">
            {card.icon && (
              <svg
                viewBox="0 0 24 24"
                width={18}
                height={18}
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="shrink-0 text-white/90"
                dangerouslySetInnerHTML={{ __html: card.icon }}
              />
            )}
            <span className="truncate font-display text-xl font-semibold text-white">
              {card.name}
            </span>
            <span className="shrink-0 text-xs leading-4 text-white/85">{card.typeLabel}</span>
          </span>
          {meta}
        </div>
        {card.description !== '' && (
          <p className="line-clamp-2 text-sm leading-5 text-white/80">{card.description}</p>
        )}
      </div>
    </div>
  );
  const compact = (
    <div className="flex flex-col gap-1 p-4">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          {card.icon && (
            <svg
              viewBox="0 0 24 24"
              width={18}
              height={18}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="shrink-0 text-body-muted"
              dangerouslySetInnerHTML={{ __html: card.icon }}
            />
          )}
          <span className="truncate font-display text-lg font-medium text-foreground group-hover:text-primary">
            {card.name}
          </span>
          <span className="shrink-0 text-xs leading-4 text-body-muted">{card.typeLabel}</span>
        </span>
        <span className="shrink-0 text-sm tabular-nums text-body-muted">{card.countText}</span>
      </div>
      {card.description !== '' && (
        <p className="line-clamp-2 text-sm leading-5 text-body">{card.description}</p>
      )}
    </div>
  );
  const body = cover ? coverBody(cover) : compact;

  return (
    <Card className="group overflow-hidden rounded-lg transition-shadow duration-base hover:shadow-sm">
      {href ? (
        <a href={href} className="block">
          {body}
        </a>
      ) : (
        body
      )}
    </Card>
  );
}

export interface CategoryCardsProps {
  cards: CategoryCardData[];
  defaultCover: CategoryCardImage | null;
}

/** /categories/ hub grid: one row of three on desktop. */
export default function CategoryCards({ cards, defaultCover }: CategoryCardsProps) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {cards.map((card) => (
        <CategoryCard
          key={`${card.type}-${card.slug}`}
          card={card}
          defaultCover={defaultCover}
          href={`/categories/${card.slug}/`}
        />
      ))}
    </div>
  );
}
