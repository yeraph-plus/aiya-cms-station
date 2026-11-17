import { useId, useRef, useState } from 'react';

import { LoaderCircleIcon, StarIcon } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { t } from '@/lib/i18n';
import { toastApiError } from '@/lib/feedback';
import type { Locale } from '@/lib/i18n';

export interface RatingRowProps {
  postId: number;
  initialScore: number | null;
  initialCount: number | null;
  /** The viewer's own rating vote from the detail payload; non-null freezes
      the track from the first render (the backend dedupes per visitor). */
  initialRating?: number | null;
  /** Localized labels: sr-only verb, the "n raters" formatter, thanks copy. */
  labels: { rating: string; countText: (n: number) => string; thanks: string };
  /** Guests cannot write interactions — clicks are intercepted with a toast. */
  loggedIn?: boolean;
  /** Toast copy for the guest intercept. */
  hint?: string;
  /** Resolves the failure toast copy through the shared errors dictionary. */
  locale: Locale;
}

const STARS = [1, 2, 3, 4, 5];

/** Five discrete votes on the 1–10 scale. Native radios let keyboard users
 * choose freely before confirming; the aggregate never masquerades as their
 * own selection. The confirmed vote remains readable after the write locks. */
export default function RatingRow({
  postId,
  initialScore,
  initialCount,
  initialRating = null,
  labels,
  loggedIn = true,
  hint,
  locale,
}: RatingRowProps) {
  const [score, setScore] = useState(initialScore);
  const [count, setCount] = useState(initialCount ?? 0);
  const [ownRating, setOwnRating] = useState(initialRating);
  const [draft, setDraft] = useState<number | null>(initialRating);
  const rated = ownRating !== null;
  const lockRef = useRef(false);
  const groupId = useId();
  const copy = t(locale).posts;
  const [busy, setBusy] = useState(false);
  const [hover, setHover] = useState<number | null>(null);

  const display = hover ?? draft ?? 0; // 0-10

  const rate = async (value: number) => {
    if (lockRef.current || rated) return;
    if (!loggedIn) {
      toast.error(hint);
      return;
    }
    lockRef.current = true;
    setBusy(true);
    let confirmed = false;
    try {
      const response = await fetch(`/api/content/${postId}/rating/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value }),
      });
      const json = (await response.json().catch(() => null)) as {
        ok?: boolean;
        score?: number;
        count?: number;
        code?: string;
      } | null;
      if (response.ok && json?.ok && typeof json.score === 'number') {
        setScore(json.score);
        setCount(json.count ?? count + 1);
        setOwnRating(value);
        confirmed = true;
        setHover(null);
        toast.success(labels.thanks);
      } else {
        toastApiError(json?.code ?? null, locale);
      }
    } catch {
      toastApiError(null, locale);
    } finally {
      if (!confirmed) lockRef.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 shadow-xs">
      <fieldset
        disabled={busy || rated}
        aria-busy={busy}
        aria-describedby={`${groupId}-result`}
        className="flex items-center"
        onMouseLeave={() => setHover(null)}
      >
        <legend className="sr-only">{labels.rating}</legend>
        {STARS.map((star) => {
          const value = star * 2;
          return (
            <label
              key={star}
              className="relative flex items-center justify-center pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            >
              <input
                type="radio"
                name={groupId}
                value={value}
                checked={draft === value}
                onChange={() => setDraft(value)}
                className="peer sr-only"
              />
              <span
                onMouseEnter={() => {
                  if (!busy && !rated) setHover(value);
                }}
                className="rounded-sm p-0.5 peer-focus-visible:outline-2 peer-focus-visible:outline-focus-blue"
              >
                <StarIcon
                  className={`size-[18px] ${value <= display ? 'text-star' : 'text-body-muted/40'}`}
                  fill={value <= display ? 'currentColor' : 'none'}
                  aria-hidden="true"
                />
              </span>
              <span className="sr-only">{copy.ratingOption(value)}</span>
            </label>
          );
        })}
      </fieldset>
      {!rated && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
          disabled={busy || draft === null}
          aria-busy={busy}
          onClick={() => {
            if (draft !== null) void rate(draft);
          }}
        >
          {busy && (
            <LoaderCircleIcon
              className="animate-spin"
              data-icon="inline-start"
              aria-hidden="true"
            />
          )}
          {labels.rating}
        </Button>
      )}
      <span
        id={`${groupId}-result`}
        role="status"
        className={rated ? 'text-xs text-foreground' : 'sr-only'}
      >
        {ownRating !== null ? copy.ratingOwn(ownRating) : copy.ratingUnrated}
      </span>
      <span className="text-sm font-medium text-foreground">{copy.ratingAverage(score)}</span>
      {count > 0 && <span className="text-xs text-body-muted">{labels.countText(count)}</span>}
    </div>
  );
}
