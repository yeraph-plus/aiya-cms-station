import { mediaGridClass, mediaGridLayout } from '@/lib/channels';
import { t, type Locale } from '@/lib/i18n';
import { cn } from '@/lib/utils';

interface GalleryImage {
  url: string;
  width?: number | null;
  height?: number | null;
  alt?: string;
}

/** Community and channel media share geometry and keyboard access. The
 * concealed album exposes only its reveal button, never a focusable tile. */
export default function MediaGallery({
  images,
  locale,
  onOpen,
  className,
  concealed = false,
  revealLabel,
  onReveal,
}: {
  images: GalleryImage[];
  locale: Locale;
  onOpen: (index: number) => void;
  className?: string;
  concealed?: boolean;
  revealLabel?: string;
  onReveal?: () => void;
}) {
  if (images.length === 0) return null;
  const copy = t(locale).common;
  const { shown, leadSpan } = mediaGridLayout(images.length);
  const overflow = images.length - shown;
  return (
    <div
      className={cn(
        'relative grid gap-0.5 overflow-hidden rounded-lg border border-border',
        mediaGridClass(images.length),
        className,
      )}
    >
      {images.slice(0, shown).map((image, index) => {
        const hiddenTail = overflow > 0 && index === shown - 1;
        return (
          <button
            key={image.url + index}
            type="button"
            disabled={concealed}
            aria-hidden={concealed || undefined}
            aria-label={`${copy.openImage(index + 1, images.length)}${hiddenTail ? ` · ${copy.moreImages(overflow)}` : ''}`}
            onClick={() => onOpen(index)}
            className={cn(
              'relative block min-h-0 min-w-0 overflow-hidden text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-blue',
              !concealed && 'cursor-zoom-in',
              leadSpan && index === 0 && 'row-span-2',
            )}
          >
            <img
              src={image.url}
              width={image.width ?? undefined}
              height={image.height ?? undefined}
              alt={concealed ? '' : (image.alt ?? '')}
              loading="lazy"
              decoding="async"
              className={cn(
                shown === 1 ? 'block h-auto w-full' : 'block h-full w-full object-cover',
                concealed && 'pointer-events-none blur-2xl',
              )}
            />
            {hiddenTail && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center bg-scrim-modal text-base font-medium text-white"
              >
                +{overflow}
              </span>
            )}
          </button>
        );
      })}
      {concealed && (
        <button
          type="button"
          onClick={onReveal}
          aria-label={revealLabel}
          className="absolute inset-0 flex items-center justify-center focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-blue"
        >
          <span className="rounded-full border border-border bg-canvas/90 px-3 py-1 text-xs text-foreground">
            {revealLabel}
          </span>
        </button>
      )}
    </div>
  );
}
