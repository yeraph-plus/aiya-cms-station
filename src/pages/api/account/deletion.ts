import { defineProxy, jsonResponse, readJsonBody } from '@/lib/api-auth';

/**
 * `/api/account/deletion`: the self-service deletion countdown's three
 * faces — GET reads the status (pending false when nothing runs), POST
 * submits the request behind the current-password re-auth, DELETE
 * withdraws it. Every answer carries the fresh status so the island can
 * swap its danger-zone rendering in one round trip.
 */

export const GET = defineProxy({ auth: 'required' }, async ({ client }) => {
  const result = await client.accountDeletionStatus();
  return jsonResponse({ ok: true, ...result.data });
});

export const POST = defineProxy({ auth: 'required' }, async ({ client, request }) => {
  const body = await readJsonBody(request);
  if (body === null || typeof body !== 'object') return jsonResponse({ ok: false }, 400);
  const payload = body as { currentPassword?: unknown };
  const result = await client.requestAccountDeletion({
    currentPassword: String(payload.currentPassword ?? ''),
  });
  return jsonResponse({ ok: true, ...result.data });
});

export const DELETE = defineProxy({ auth: 'required' }, async ({ client }) => {
  const result = await client.cancelAccountDeletion();
  return jsonResponse({ ok: true, ...result.data });
});
