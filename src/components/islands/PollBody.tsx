import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { PollCard } from '@/components/islands/PollCard';
import type { Locale } from '@/lib/i18n';

interface PollMount {
  pollId: number;
  el: HTMLElement;
}

/**
 * A body renderer that mounts poll islands onto the `<aiya-poll>` markers
 * the backend bakes into the HTML: after the sanitized blob lands, every
 * marker is located by its data-poll-id and a PollCard portal renders into
 * it — the poll sits exactly where the editor put the block, and the
 * marker's own (empty) element stays the portal's host.
 *
 * The portal elements render as siblings of the blob container in the
 * React tree: dangerouslySetInnerHTML owns the container's children, so
 * the portals never join that JSX — they only borrow its DOM nodes. A
 * re-render with the same html string re-writes nothing (React skips an
 * identical __html), so the portals and the listeners above them survive;
 * a genuinely new blob replaces the markers, the effect re-scans, and the
 * portals follow.
 *
 * `onNode` hands the container element to the caller — the prose bindings
 * (clipboard, lightbox, outbound) live above and scan the same subtree.
 */
export function PollBody({
  html,
  locale,
  className,
  onNode,
}: {
  html: string;
  locale: Locale;
  className?: string;
  onNode?: (node: HTMLDivElement | null) => void;
}) {
  const [mounts, setMounts] = useState<PollMount[]>([]);
  const [node, setNode] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = node;
    if (!container) return;
    const found: PollMount[] = [];
    const seen = new Set<HTMLElement>();
    container.querySelectorAll('aiya-poll[data-poll-id]').forEach((marker) => {
      if (!(marker instanceof HTMLElement) || seen.has(marker)) return;
      seen.add(marker);
      const pollId = Number(marker.getAttribute('data-poll-id'));
      if (!Number.isInteger(pollId) || pollId < 1) return;
      found.push({ pollId, el: marker });
    });
    setMounts(found);
  }, [node, html]);

  return (
    <>
      <div
        ref={(el) => {
          setNode(el);
          onNode?.(el);
        }}
        className={className}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {mounts.map((mount, index) => (
        <PollPortal key={index} mount={mount} locale={locale} />
      ))}
    </>
  );
}

/** One portal, keyed by scan order so a re-scan (a changed blob) unmounts
    the cards that no longer have a marker instead of re-parenting stale
    ones. */
function PollPortal({ mount, locale }: { mount: PollMount; locale: Locale }): ReactNode {
  return createPortal(<PollCard pollId={mount.pollId} locale={locale} />, mount.el);
}
