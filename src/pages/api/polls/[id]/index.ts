import { defineProxy, jsonResponse } from '@/lib/api-auth';

/**
 * GET /api/polls/{id}: the poll tally and the viewer's own ballot (empty
 * for guests — the read is open to every viewer; the write is the
 * login-only surface). The body's marker carries the id only, so this read
 * is the island's data source.
 */
export const GET = defineProxy({}, async ({ client, params }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id < 1) return jsonResponse({ ok: false }, 400);
  const result = await client.poll(id);
  return jsonResponse({ ok: true, ...result.data });
});
