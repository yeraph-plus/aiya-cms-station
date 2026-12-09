import { FeatherIcon } from 'lucide-react';
import { safeContent } from '@/lib/content';

/**
 * The site notice from the backend Frontend settings page (GET /site →
 * `defaults.postNotice`), rendered as the article-end ornament: a hairline
 * divider with a feather mark, the notice HTML centered under it in the
 * secondary text color. Sits at the end of the detail card (post, resource
 * and page). The backend sanitizes on save (tinymce field → wp_kses_post)
 * and again on read; this island re-runs the shared content boundary
 * (`safeContent`) as defense in depth — backend HTML is data, not trusted
 * markup, so a malicious or hand-edited option value can never ship
 * scripts, event handlers or off-origin media to the reader. Empty (or
 * whitespace-only) values render nothing.
 */
export function SiteNotice({ notice }: { notice: string }) {
  const html = notice.trim();
  if (html === '') return null;

  return (
    <div className="mt-8" data-slot="site-notice">
      <div aria-hidden="true" className="flex items-center gap-4">
        <span className="h-px flex-1 bg-border" />
        <FeatherIcon className="size-4 shrink-0 text-body-muted" aria-hidden="true" />
        <span className="h-px flex-1 bg-border" />
      </div>
      <div
        className="mt-4 text-center text-sm text-body-muted"
        dangerouslySetInnerHTML={{ __html: safeContent(html) }}
      />
    </div>
  );
}
