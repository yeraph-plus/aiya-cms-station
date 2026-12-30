import { defineProxy, jsonResponse } from '@/lib/api-auth';
import { rewriteMediaUrl } from '@/lib/media';
import { sanitizeCommentHtml } from '@/lib/content';

/**
 * GET /api/content/{id}/comments/mine: the logged-in viewer's own held
 * comments on one post (`status: held` — the moderation-queue view), so a
 * moderated writer still sees what the site is holding, flagged 待审核.
 * Same bearer-forwarding rule as the main comments proxy; anonymous
 * viewers answer an empty list server-side (never a 401), so the island
 * can fetch unconditionally. Same read-path hardening as the list proxy:
 * avatar rewrite here, body sanitize here, browser never sees the WP origin.
 */
export const GET = defineProxy({}, async ({ client, params }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id < 1) return jsonResponse({ ok: false }, 400);
  const result = await client.myComments(id);
  return jsonResponse({
    ok: true,
    items: result.data.map((item) => ({
      ...item,
      author: {
        ...item.author,
        avatar: item.author.avatar ? rewriteMediaUrl(item.author.avatar) : null,
      },
      bodyHtml: sanitizeCommentHtml(item.bodyHtml),
    })),
  });
});
