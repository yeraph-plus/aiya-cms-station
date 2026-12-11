import { defineProxy, jsonResponse, readJsonBody } from '@/lib/api-auth';

/**
 * POST /api/polls/{id}/vote: the poll write — login-only (auth gate), the
 * ballot rides the JSON body as `value: number[]` (one option id per
 * choice; an empty list withdraws on a multi-select poll). The answer is
 * the fresh tally with the viewer's resulting state, so the island
 * re-renders from one round trip.
 */
export const POST = defineProxy({ auth: 'required' }, async ({ client, params, request }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id < 1) return jsonResponse({ ok: false }, 400);
  const body = (await readJsonBody(request)) as { value?: unknown } | null;
  const value = Array.isArray(body?.value) ? body?.value : null;
  if (value === null) return jsonResponse({ ok: false }, 400);
  const optionIds = value
    .map((item) => (typeof item === 'number' && Number.isSafeInteger(item) && item > 0 ? item : 0))
    .filter((item) => item > 0);
  const result = await client.votePoll(id, optionIds);
  return jsonResponse({ ok: true, ...result.data });
});
