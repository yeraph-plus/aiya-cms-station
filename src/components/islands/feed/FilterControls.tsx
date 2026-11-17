import { Button } from '@/components/ui/button';
import type { TermItem } from './types';

/** Term icon of a chip or panel pill: the server resolved the term's icon
    meta into an inner SVG (`iconInner`) — null/absent renders the label
    alone. One component so the toolbar and the panel cannot drift. */
export function TermIcon({ icon, size }: { icon?: string | null; size: number }) {
  if (!icon) return null;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: icon }}
    />
  );
}

/** Compact pill of the filter panel rows (sort options and tag terms) — the
    same shadcn Button the category chips wear, so panel and toolbar read as
    one control family: default variant when active, outline otherwise. */
export function FilterPill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      variant={active ? 'default' : 'outline'}
      size="sm"
      className="shrink-0"
      aria-pressed={active}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

/** One labelled row of filter pills: a vocabulary's heading plus its terms,
    the active ones highlighted. The panel's category row and every tag
    vocabulary wear the same row, so the two can never disagree on spacing or
    on what a term looks like. `label` is optional — the toolbar's own
    category row heading is passed only when the page has one. */
export function FilterRow({
  label,
  items,
  active,
  onToggle,
}: {
  label?: string;
  items: TermItem[];
  active: string[];
  onToggle: (slug: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {label && <span className="shrink-0 text-sm text-body-muted">{label}</span>}
      {items.map((term) => (
        <FilterPill
          key={term.slug}
          active={active.includes(term.slug)}
          onClick={() => onToggle(term.slug)}
        >
          <TermIcon icon={term.icon} size={13} />
          {term.name}
        </FilterPill>
      ))}
    </div>
  );
}
