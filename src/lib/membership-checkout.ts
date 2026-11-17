import { httpUrlSchema } from '@/lib/core/contracts';

/** One checkout across every plan in a membership modal, including reopenings. */
export type CheckoutSelection =
  | { kind: 'epay'; tierKey: string; channel: string; cycles: number; returnUrl: string }
  | { kind: 'afdian'; tierKey: string };

export interface CheckoutFailure {
  tierKey: string;
  code?: string;
}

interface CheckoutOptions {
  request: typeof fetch;
  navigate: (url: string) => void;
  onPending: (selection: CheckoutSelection | null) => void;
  onError: (failure: CheckoutFailure | null) => void;
}

/**
 * The lock is synchronous (React's disabled update happens later). Retain it
 * after a successful handoff; releasing before the browser leaves would
 * permit another order while the next page is still loading.
 */
export function createMembershipCheckout(options: CheckoutOptions) {
  let pending = false;
  return async (selection: CheckoutSelection): Promise<void> => {
    if (pending) return;
    pending = true;
    const snapshot = { ...selection };
    options.onError(null);
    options.onPending(snapshot);
    let navigating = false;
    try {
      const response =
        snapshot.kind === 'epay'
          ? await options.request('/api/membership/orders/', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                tierKey: snapshot.tierKey,
                channel: snapshot.channel,
                cycles: snapshot.cycles,
                returnUrl: snapshot.returnUrl,
              }),
            })
          : await options.request(
              `/api/membership/afdian-order-url/?tierKey=${encodeURIComponent(snapshot.tierKey)}`,
            );
      const json = (await response.json().catch(() => null)) as {
        ok?: boolean;
        url?: unknown;
        order?: { submitUrl?: unknown };
        code?: unknown;
      } | null;
      const url = snapshot.kind === 'epay' ? json?.order?.submitUrl : json?.url;
      const target = httpUrlSchema.safeParse(url);
      if (response.ok && json?.ok === true && target.success) {
        options.navigate(target.data);
        navigating = true;
      } else {
        options.onError({
          tierKey: snapshot.tierKey,
          code: typeof json?.code === 'string' ? json.code : undefined,
        });
      }
    } catch {
      options.onError({ tierKey: snapshot.tierKey });
    } finally {
      if (!navigating) {
        pending = false;
        options.onPending(null);
      }
    }
  };
}
