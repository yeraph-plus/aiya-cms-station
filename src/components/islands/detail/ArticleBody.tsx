import { memo, useCallback, useEffect, useRef, useState } from 'react';
import Lightbox from 'yet-another-react-lightbox';
import { lightboxChrome, lightboxPlugins } from '@/lib/lightbox';
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
} from '@/components/ui/empty';
import { Button } from '@/components/ui/button';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import UnlockGate from '@/components/islands/UnlockGate';
import { PollBody } from '@/components/islands/PollBody';
import { safeContent } from '@/lib/content';
import { isCrossOrigin, linkDisplay } from '@/lib/links';
import { PROSE_CLASS } from '@/lib/prose';
import { t, type Locale } from '@/lib/i18n';
import type { PostDetail } from '@/lib/core/contracts';

/**
 * Row 5+ — the body region with its three states: the visibility gate
 * outranks the password lock (an unqualified viewer cannot unlock their way
 * past it — the backend keeps the body empty either way), and the unlocked
 * body is the same prose path as the normal one. All three states start at the
 * card's own inset (the shell's `CardContent` padding), so the body's first
 * line sits on the same line whatever the state. `ProseBody` below is the one
 * renderer: same container recipe, same clipboard/lightbox/outbound bindings.
 */
/** One lightbox gallery, shared with the community surface's component. */
export interface DetailGallery {
  open: boolean;
  index: number;
  slides: { src: string; alt?: string }[];
}

/** Slides payload one DOM binding hands to the gallery. */
type GallerySlides = { src: string; alt?: string }[];

export function ArticleBody({ post, locale }: { post: PostDetail; locale: Locale }) {
  const [gallery, setGallery] = useState<DetailGallery>({ open: false, index: 0, slides: [] });
  // The outbound safety bubble (UX.md §7): the prose anchor that was
  // activated plus its resolved target. It lives here, outside the memoized
  // body, for the same reason the gallery does — ProseBody has to bail out of
  // re-renders, or a re-set innerHTML would wipe the very listeners this
  // state exists to serve.
  const [outbound, setOutbound] = useState<OutboundTarget | null>(null);
  // Stable across renders: the memoized ProseBody must never see a new
  // callback, or its bail-out would break and a gallery re-render would
  // re-set the prose innerHTML (wiping the bound listeners with it).
  const openGallery = useCallback(
    (index: number, slides: GallerySlides) => setGallery({ open: true, index, slides }),
    [],
  );
  const closeGallery = useCallback(() => setGallery((prev) => ({ ...prev, open: false })), []);
  const openOutbound = useCallback((anchor: HTMLAnchorElement, href: string) => {
    // The rect is read at activation, not at render: the popover then mounts
    // with its stand-in already on the link (a later move would be a frame
    // behind the reader).
    const rect = anchor.getBoundingClientRect();
    setOutbound({ anchor, href, x: rect.left + rect.width / 2, y: rect.top });
  }, []);
  const closeOutbound = useCallback(() => setOutbound(null), []);
  // The in-place unlock (ARCHITECTURE 详情页约定): the gate hands the unlocked
  // HTML up so the body keeps one render path — same container recipe, same
  // clipboard/lightbox/outbound bindings — instead of a second, bare one.
  const [unlocked, setUnlocked] = useState<string | null>(null);
  const copy = t(locale);

  if (post.gated) {
    return (
      <Empty className="border border-dashed border-border bg-surface">
        <EmptyHeader>
          <EmptyTitle>
            {post.visibility === 'member'
              ? copy.posts.gatedMemberTitle
              : copy.posts.gatedLoginTitle}
          </EmptyTitle>
          <EmptyDescription>
            {post.visibility === 'member'
              ? copy.posts.gatedMemberDescription
              : copy.posts.gatedLoginDescription}
          </EmptyDescription>
        </EmptyHeader>
        {post.visibility === 'login' && (
          <EmptyContent>
            <Button
              type="button"
              size="touch"
              onClick={() => window.dispatchEvent(new CustomEvent('aiya:open-auth'))}
            >
              {copy.shell.login}
            </Button>
          </EmptyContent>
        )}
      </Empty>
    );
  }

  return (
    <>
      {post.locked && unlocked === null ? (
        <UnlockGate
          postId={post.id}
          locale={locale}
          onUnlocked={setUnlocked}
          labels={{
            title: copy.posts.lockedTitle,
            description: copy.posts.lockedDescription,
            placeholder: copy.posts.lockedPlaceholder,
            submit: copy.posts.lockedSubmit,
            failed: copy.posts.lockedFailed,
          }}
        />
      ) : (
        <ProseBody
          html={unlocked ?? post.content.html}
          locale={locale}
          onOpenGallery={openGallery}
          onOpenOutbound={openOutbound}
        />
      )}
      <Lightbox
        open={gallery.open}
        index={gallery.index}
        slides={gallery.slides}
        close={closeGallery}
        plugins={lightboxPlugins(gallery.slides.length)}
        {...lightboxChrome}
      />
      <OutboundBubble target={outbound} locale={locale} onClose={closeOutbound} />
    </>
  );
}

/**
 * The memoized body DOM. A gallery open/close re-renders ArticleBody but
 * bails out here — React must not touch this subtree, because a re-set
 * `dangerouslySetInnerHTML` would replace the very image/clipboard nodes
 * this component's effect bound (the "lightbox opens once" bug).
 */
const ProseBody = memo(function ProseBody({
  html,
  locale,
  onOpenGallery,
  onOpenOutbound,
}: {
  /** Sanitized body HTML — the normal content or the in-place unlock's. */
  html: string;
  locale: Locale;
  onOpenGallery: (index: number, slides: GallerySlides) => void;
  onOpenOutbound: (anchor: HTMLAnchorElement, href: string) => void;
}) {
  const copy = t(locale);
  const [prose, setProse] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!prose) return;
    const copyLabel = copy.common.copy;
    const copiedLabel = copy.common.copied;
    prose.querySelectorAll('span[data-clipboard-slot]').forEach((slot) => {
      if (!(slot instanceof HTMLElement) || slot.querySelector('.clipboard-copy-btn')) return;
      const text = (slot.textContent ?? '').trim();
      if (text === '') return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'clipboard-copy-btn';
      button.textContent = copyLabel;
      button.addEventListener('click', () => {
        void navigator.clipboard?.writeText(text).then(() => {
          button.textContent = copiedLabel;
          button.dataset.copied = 'true';
          window.setTimeout(() => {
            button.textContent = copyLabel;
            button.dataset.copied = 'false';
          }, 2000);
        });
      });
      slot.appendChild(button);
    });

    // Lightbox: the backend stamps content imgs with `aiya-lightbox`
    // (smilies excluded there). Clicking opens the shared
    // yet-another-react-lightbox gallery — same viewer chrome as the
    // community feed — over the stamped images as slides. The `src`
    // attribute is the full original through the /media proxy, so the
    // viewer shows more than the inline rendition.
    const slides: { src: string; alt?: string }[] = [];
    prose.querySelectorAll('img.aiya-lightbox').forEach((img) => {
      if (!(img instanceof HTMLImageElement)) return;
      const index = slides.length;
      slides.push({
        src: img.getAttribute('src') ?? '',
        alt: img.getAttribute('alt') || undefined,
      });
      if (img.dataset.lightboxBound === '1') return;
      img.dataset.lightboxBound = '1';
      img.addEventListener('click', () => onOpenGallery(index, slides));
    });

    // Outbound links (UX.md §7): activating a cross-origin link opens the
    // safety bubble instead of leaving at once. The href stays untouched, so
    // middle clicks, modified clicks and no-JS visitors keep working — only
    // the plain left click is gated. These anchors are not React nodes (they
    // live in the sanitized blob), so the bubble hangs from a stand-in that
    // is positioned over the link at activation.
    prose.querySelectorAll('a[href]').forEach((node) => {
      if (!(node instanceof HTMLAnchorElement) || node.dataset.outbound === '1') return;
      // A template-part button carries its own affordance, and a link around
      // an image belongs to the lightbox.
      if (node.classList.contains('part-button') || node.querySelector('img')) return;
      const target = node.href;
      if (!isCrossOrigin(target, window.location.origin)) return;
      node.dataset.outbound = '1';
      node.addEventListener('click', (event) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        event.preventDefault();
        onOpenOutbound(node, target);
      });
    });
  }, [html, prose, copy.common.copy, copy.common.copied, onOpenGallery, onOpenOutbound]);

  return (
    <PollBody html={safeContent(html)} locale={locale} className={PROSE_CLASS} onNode={setProse} />
  );
});

/** One pending outbound navigation: the prose anchor that asked for it, its
    resolved target, and the viewport point the bubble hangs from. */
interface OutboundTarget {
  anchor: HTMLAnchorElement;
  href: string;
  x: number;
  y: number;
}

/**
 * The outbound safety bubble (UX.md §7): one line of notice, the target and a
 * real link button — real, so the keyboard reaches it, middle-click and
 * copy-link behave, and no popup blocker is involved. Radix anchors the panel
 * to a zero-size stand-in kept on the trigger's rect: the prose anchor is not
 * a React node, and this Radix line has no virtual anchor, so the stand-in is
 * how a node inside the sanitized blob gets a popover.
 */
function OutboundBubble({
  target,
  locale,
  onClose,
}: {
  target: OutboundTarget | null;
  locale: Locale;
  onClose: () => void;
}) {
  const copy = t(locale);
  const standInRef = useRef<HTMLDivElement>(null);

  // While a target is live the stand-in rides its anchor's rect — the reader
  // may scroll (inner scrollers included, hence the capture listener) before
  // deciding. The position is re-read on the next frame, not on every event.
  useEffect(() => {
    if (!target) return;
    const place = () => {
      const node = standInRef.current;
      if (!node) return;
      const rect = target.anchor.getBoundingClientRect();
      node.style.left = `${rect.left + rect.width / 2}px`;
      node.style.top = `${rect.top}px`;
    };
    let frame = 0;
    const queue = () => {
      if (frame !== 0) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        place();
      });
    };
    window.addEventListener('scroll', queue, true);
    window.addEventListener('resize', queue);
    return () => {
      if (frame !== 0) window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', queue, true);
      window.removeEventListener('resize', queue);
    };
  }, [target]);

  if (!target) return null;

  return (
    <Popover
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <PopoverAnchor
        ref={standInRef}
        aria-hidden="true"
        className="pointer-events-none fixed size-0"
        style={{ left: target.x, top: target.y }}
      />
      <PopoverContent
        side="top"
        sideOffset={8}
        aria-label={copy.common.leavingSite}
        className="w-auto max-w-[calc(100vw-2rem)] p-3"
        onCloseAutoFocus={(event) => {
          // A dismissal hands the reader back to the link they were on.
          event.preventDefault();
          target.anchor.focus();
        }}
      >
        <p className="text-xs text-body-muted">{copy.common.leavingSite}</p>
        <p className="mt-1 text-sm break-all text-foreground">{linkDisplay(target.href)}</p>
        <div className="mt-3 flex justify-end">
          <Button asChild size="sm" className="h-11 px-5">
            <a href={target.href} target="_blank" rel="noopener noreferrer" onClick={onClose}>
              {copy.common.openExternal}
            </a>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
