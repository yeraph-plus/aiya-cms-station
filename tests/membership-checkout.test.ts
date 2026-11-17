import { describe, expect, it, vi } from 'vitest';
import { createMembershipCheckout, type CheckoutSelection } from '@/lib/membership-checkout';

const selection = (): Extract<CheckoutSelection, { kind: 'epay' }> => ({
  kind: 'epay',
  tierKey: 'monthly',
  channel: 'alipay',
  cycles: 3,
  returnUrl: 'https://front.example/resources/sample/',
});
const reply = (body: unknown, status = 200) => Response.json(body, { status });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function setup(request: typeof fetch) {
  const navigate = vi.fn();
  const onPending = vi.fn();
  const onError = vi.fn();
  const start = createMembershipCheckout({ request, navigate, onPending, onError });
  return { start, navigate, onPending, onError };
}

describe('membership checkout lifecycle', () => {
  it('takes one synchronous lock across plans and channels, holding it through navigation', async () => {
    const response = deferred<Response>();
    const request = vi.fn<typeof fetch>().mockReturnValue(response.promise);
    const checkout = setup(request);
    const first = selection();
    const inFlight = checkout.start(first);
    // Same event turn, before any React disabled state can render.
    const repeated = checkout.start(first);
    const otherPlan = checkout.start({ kind: 'afdian', tierKey: 'other' });
    expect(request).toHaveBeenCalledTimes(1);
    expect(checkout.onPending).toHaveBeenCalledExactlyOnceWith(first);
    expect(JSON.parse(String(request.mock.calls[0]?.[1]?.body))).toEqual({
      tierKey: 'monthly',
      channel: 'alipay',
      cycles: 3,
      returnUrl: 'https://front.example/resources/sample/',
    });
    first.tierKey = 'mutated';
    expect(checkout.onPending.mock.calls[0]?.[0]?.tierKey).toBe('monthly');
    response.resolve(reply({ ok: true, order: { submitUrl: 'https://cashier.example/pay/1' } }));
    await Promise.all([inFlight, repeated, otherPlan]);
    expect(checkout.navigate).toHaveBeenCalledExactlyOnceWith('https://cashier.example/pay/1');
    await checkout.start(selection());
    expect(request).toHaveBeenCalledTimes(1);
    expect(checkout.onPending).not.toHaveBeenCalledWith(null);
    expect(checkout.onError.mock.calls).toEqual([[null]]);
  });

  it('releases a refused order and clears its error before a new attempt', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        reply({ ok: false, code: 'aiya_rate_limited', message: 'private' }, 429),
      )
      .mockResolvedValueOnce(
        reply({ ok: true, order: { submitUrl: 'https://cashier.example/pay/2' } }),
      );
    const checkout = setup(request);
    await checkout.start(selection());
    expect(checkout.onError).toHaveBeenLastCalledWith({
      tierKey: 'monthly',
      code: 'aiya_rate_limited',
    });
    expect(checkout.onPending).toHaveBeenLastCalledWith(null);
    expect(checkout.navigate).not.toHaveBeenCalled();
    await checkout.start({ ...selection(), tierKey: 'yearly', cycles: 12 });
    expect(request).toHaveBeenCalledTimes(2);
    expect(checkout.onError.mock.calls).toEqual([
      [null],
      [{ tierKey: 'monthly', code: 'aiya_rate_limited' }],
      [null],
    ]);
    expect(JSON.parse(String(request.mock.calls[1]?.[1]?.body)).cycles).toBe(12);
  });

  it.each([
    ['network exception', () => Promise.reject(new Error('offline'))],
    ['invalid JSON', () => Promise.resolve(new Response('not json'))],
    ['missing redirect', () => Promise.resolve(reply({ ok: true, order: {} }))],
    [
      'unsafe redirect',
      () => Promise.resolve(reply({ ok: true, order: { submitUrl: 'javascript:alert(1)' } })),
    ],
    [
      'HTTP rejection with a misleading body',
      () =>
        Promise.resolve(reply({ ok: true, order: { submitUrl: 'https://cashier.example/' } }, 503)),
    ],
  ])('allows retry after %s', async (_name, response) => {
    const request = vi.fn<typeof fetch>().mockImplementation(response);
    const checkout = setup(request);
    await checkout.start(selection());
    expect(checkout.onPending).toHaveBeenLastCalledWith(null);
    expect(checkout.onError).toHaveBeenLastCalledWith({ tierKey: 'monthly', code: undefined });
    expect(checkout.navigate).not.toHaveBeenCalled();
    await checkout.start(selection());
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('uses the Afdian endpoint and keeps its successful handoff locked', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValue(reply({ ok: true, url: 'https://afdian.com/order/sample' }));
    const checkout = setup(request);
    await checkout.start({ kind: 'afdian', tierKey: 'plan & name' });
    expect(request).toHaveBeenCalledExactlyOnceWith(
      '/api/membership/afdian-order-url/?tierKey=plan%20%26%20name',
    );
    expect(checkout.navigate).toHaveBeenCalledExactlyOnceWith('https://afdian.com/order/sample');
    await checkout.start(selection());
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('releases the lock when navigation itself fails', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValue(reply({ ok: true, url: 'https://afdian.com/order/sample' }));
    const checkout = setup(request);
    checkout.navigate.mockImplementation(() => {
      throw new Error('blocked navigation');
    });
    await checkout.start({ kind: 'afdian', tierKey: 'sample' });
    expect(checkout.onError).toHaveBeenLastCalledWith({ tierKey: 'sample' });
    expect(checkout.onPending).toHaveBeenLastCalledWith(null);
    await checkout.start(selection());
    expect(request).toHaveBeenCalledTimes(2);
  });
});
