import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import {
  Pagination as PaginationRoot,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
} from '@/components/ui/pagination';
import type { Dictionary } from '@/lib/i18n';
import type { FeedRoute, PageMeta } from './types';
import { hrefForPage, pageItems } from './navigation';

/**
 * The pager buttons — the navigation mode of every list whose toolbar has no
 * filter bar: term archives, search, author profiles, and any page past the
 * first. Hrefs stay real paths, so a middle-click (or a click before the
 * island hydrates) still lands on the SSR page; a plain click swaps the list
 * in place. Renders nothing for a single-page list.
 */
export function LoopPager({
  pagination,
  page,
  route,
  query,
  copy,
  onGoto,
  label,
  compact = false,
  loading = false,
}: {
  pagination: PageMeta;
  page: number;
  route: FeedRoute;
  query: Record<string, string>;
  copy: Dictionary;
  onGoto: (page: number) => void;
  label?: string;
  /** Summary sections keep just the two directions beside their heading. */
  compact?: boolean;
  loading?: boolean;
}) {
  if (pagination.totalPages <= 1) return null;
  if (compact) {
    return (
      <PaginationRoot className="m-0 w-auto shrink-0" aria-label={label ?? copy.common.pagination}>
        <PaginationContent>
          {(['prev', 'next'] as const).map((direction) => {
            const previous = direction === 'prev';
            const hasPage = previous ? pagination.hasPrevious : pagination.hasNext;
            const enabled = !loading && hasPage;
            const target = page + (previous ? -1 : 1);
            const name = `${label ?? copy.common.pagination} · ${previous ? copy.common.previousPage : copy.common.nextPage}`;
            const icon = previous ? (
              <ChevronLeftIcon aria-hidden="true" />
            ) : (
              <ChevronRightIcon aria-hidden="true" />
            );
            return (
              <PaginationItem key={direction}>
                <PaginationLink
                  href={hasPage ? hrefForPage(route, query, target) : undefined}
                  role="link"
                  aria-disabled={!enabled || undefined}
                  tabIndex={hasPage ? undefined : -1}
                  className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
                  rel={direction}
                  aria-label={name}
                  title={name}
                  onClick={(event) => {
                    event.preventDefault();
                    if (enabled) onGoto(target);
                  }}
                >
                  {icon}
                </PaginationLink>
              </PaginationItem>
            );
          })}
        </PaginationContent>
      </PaginationRoot>
    );
  }
  /** One end cap: a link while the step exists, a dimmed stand-in otherwise
      (the row keeps its width). The icon leads on the previous side and
      trails on the next. */
  const cap = (
    rel: 'prev' | 'next',
    enabled: boolean,
    target: number,
    label: string,
    icon: React.ReactNode,
  ) => {
    const content = (
      <>
        {rel === 'prev' && icon}
        <span className="hidden sm:inline">{label}</span>
        {rel === 'next' && icon}
      </>
    );
    return enabled ? (
      <PaginationLink
        href={hrefForPage(route, query, target)}
        rel={rel}
        aria-label={label}
        size="default"
        className="h-8 px-2.5 text-xs"
        onClick={(event) => {
          event.preventDefault();
          onGoto(target);
        }}
      >
        {content}
      </PaginationLink>
    ) : (
      <span className="inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs opacity-40">
        {content}
      </span>
    );
  };
  return (
    <PaginationRoot className="mt-8 text-xs" aria-label={label ?? copy.common.pagination}>
      <PaginationContent>
        <PaginationItem>
          {cap(
            'prev',
            pagination.hasPrevious,
            page - 1,
            copy.common.previousPage,
            <ChevronLeftIcon aria-hidden="true" />,
          )}
        </PaginationItem>
        {pageItems(page, pagination.totalPages).map((item, index) =>
          item === 'ellipsis' ? (
            <PaginationItem key={`gap-${index}`}>
              <PaginationEllipsis />
            </PaginationItem>
          ) : (
            <PaginationItem key={item}>
              <PaginationLink
                href={hrefForPage(route, query, item)}
                isActive={item === page}
                className="size-8 text-xs"
                onClick={(event) => {
                  event.preventDefault();
                  onGoto(item);
                }}
              >
                {item}
              </PaginationLink>
            </PaginationItem>
          ),
        )}
        <PaginationItem>
          {cap(
            'next',
            pagination.hasNext,
            page + 1,
            copy.common.nextPage,
            <ChevronRightIcon aria-hidden="true" />,
          )}
        </PaginationItem>
      </PaginationContent>
    </PaginationRoot>
  );
}
