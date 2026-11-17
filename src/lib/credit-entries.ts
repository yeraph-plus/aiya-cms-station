import { creditEntrySchema } from './core/contracts';

/** Only a complete successful page may advance the ledger cursor. */
export async function readCreditEntries(page: number, request: typeof fetch = fetch) {
  const response = await request(`/api/credits/entries/?page=${page}`);
  const json = await response.json();
  const entries = creditEntrySchema.array().safeParse(json?.entries);
  if (
    !response.ok ||
    json?.ok !== true ||
    !entries.success ||
    json.pagination?.page !== page ||
    typeof json.pagination?.hasNext !== 'boolean'
  ) {
    throw new Error('Ledger unavailable');
  }
  return { entries: entries.data, hasNext: json.pagination.hasNext as boolean };
}
