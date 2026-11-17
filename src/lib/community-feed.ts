import { z } from 'zod';
import {
  authorSchema,
  discussionSchema,
  imageSchema,
  linkTargetSchema,
  paginationSchema,
} from './core/contracts';
import type { FeedThread } from './community';

export interface CommunityFilter {
  board: string;
  sort: 'last_activity' | 'newest';
  q: string;
}

export interface CommunityIntent extends CommunityFilter {
  mode: 'replace' | 'append';
  page: number;
}

// Same-origin projection: HTML is already sanitized and media URLs cloaked.
// Validate without returning parsed text: the proxy already decoded entities.
const threadSchema = discussionSchema.omit({ contentHtml: true }).extend({
  contentSafe: z.string(),
  author: authorSchema.extend({
    avatar: imageSchema.extend({ url: linkTargetSchema }).nullable(),
  }),
});

export async function readCommunityFeed(intent: CommunityIntent, request: typeof fetch = fetch) {
  const params = new URLSearchParams({ page: String(intent.page) });
  if (intent.board) params.set('board', intent.board);
  if (intent.sort !== 'last_activity') params.set('sort', intent.sort);
  if (intent.q) params.set('q', intent.q);
  const response = await request(`/api/discussions/?${params}`);
  const json = await response.json();
  const pagination = paginationSchema.safeParse(json?.pagination);
  if (
    !response.ok ||
    json?.ok !== true ||
    !threadSchema.array().safeParse(json.items).success ||
    !pagination.success ||
    pagination.data.page !== intent.page
  ) {
    throw new Error('Community feed unavailable');
  }
  return { items: json.items as FeedThread[], pagination: pagination.data };
}
