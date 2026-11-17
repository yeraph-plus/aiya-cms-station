import { describe, expect, it, vi } from 'vitest';
import { appendUnique, createFeedLoader, type FeedLoadState } from '@/lib/feed-loader';

type Intent = { mode: 'replace' | 'append'; page: number; query: string; url?: string };
const replace = (query: string): Intent => ({
  mode: 'replace',
  page: 1,
  query,
  url: `/?q=${query}`,
});
const append: Intent = { mode: 'append', page: 3, query: 'old' };

function deferred<Value>() {
  let resolve!: (value: Value) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<Value>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function fixture() {
  const requests: { intent: Intent; response: ReturnType<typeof deferred<number[]>> }[] = [];
  const commit = vi.fn();
  const fail = vi.fn();
  const changes: FeedLoadState<Intent>[] = [];
  const loader = createFeedLoader<Intent, number[]>({
    request: (intent) => {
      const response = deferred<number[]>();
      requests.push({ intent, response });
      return response.promise;
    },
    commit,
    fail,
    change: (state) => changes.push(state),
  });
  return { loader, requests, commit, fail, changes };
}

describe('single-flight feed recovery', () => {
  it.each([append, replace('failed-filter')])(
    'retries the saved operation: $mode',
    async (intent) => {
      const f = fixture();
      const first = f.loader.run(intent);
      expect(f.loader.blocked()).toBe(true);
      f.requests[0]!.response.reject(new Error('offline'));
      await first;
      expect(f.commit).not.toHaveBeenCalled();
      expect(f.changes.at(-1)).toEqual({ loading: false, failed: intent });
      expect(f.loader.blocked()).toBe(true);
      const retried = f.loader.retry();
      expect(f.requests[1]!.intent).toEqual(intent);
      expect(f.changes.at(-1)).toEqual({ loading: true, failed: null });
      f.requests[1]!.response.resolve([7]);
      await retried;
      expect(f.commit).toHaveBeenCalledExactlyOnceWith(intent, [7]);
      expect(f.changes.at(-1)).toEqual({ loading: false, failed: null });
      expect(f.loader.blocked()).toBe(false);
    },
  );

  it.each(['success', 'failure'])(
    'drains a filter queued during append %s and discards the obsolete result',
    async (outcome) => {
      const f = fixture();
      const flight = f.loader.run(append);
      await f.loader.run(replace('middle'));
      await f.loader.run(replace('latest'));
      expect(f.requests).toHaveLength(1);
      if (outcome === 'success') f.requests[0]!.response.resolve([1]);
      else f.requests[0]!.response.reject(new Error('obsolete failure'));
      await Promise.resolve();
      expect(f.requests).toHaveLength(2);
      expect(f.requests[1]!.intent).toEqual(replace('latest'));
      expect(f.commit).not.toHaveBeenCalled();
      expect(f.fail).not.toHaveBeenCalled();
      f.requests[1]!.response.resolve([9]);
      await flight;
      expect(f.commit).toHaveBeenCalledExactlyOnceWith(replace('latest'), [9]);
      expect(f.changes.at(-1)).toEqual({ loading: false, failed: null });
    },
  );

  it('only retains the final failed filter for retry after a queue drains', async () => {
    const f = fixture();
    const flight = f.loader.run(replace('first'));
    await f.loader.run(replace('latest'));
    f.requests[0]!.response.reject(new Error('old'));
    await Promise.resolve();
    f.requests[1]!.response.reject(new Error('current'));
    await flight;
    expect(f.fail).toHaveBeenCalledExactlyOnceWith(replace('latest'));
    const retried = f.loader.retry();
    expect(f.requests[2]!.intent).toEqual(replace('latest'));
    f.requests[2]!.response.resolve([]);
    await retried;
    expect(f.commit).toHaveBeenCalledExactlyOnceWith(replace('latest'), []);
  });

  it('a new selection clears an old failure and cannot retry the stale filter', async () => {
    const f = fixture();
    const first = f.loader.run(replace('old'));
    f.requests[0]!.response.reject(new Error('offline'));
    await first;
    const next = f.loader.run(replace('new'));
    await f.loader.retry();
    expect(f.requests).toHaveLength(2);
    f.requests[1]!.response.resolve([2]);
    await next;
    await f.loader.retry();
    expect(f.requests).toHaveLength(2);
    expect(f.commit).toHaveBeenCalledExactlyOnceWith(replace('new'), [2]);
  });

  it('blocks automatic append attempts after failure and while a manual retry runs', async () => {
    const f = fixture();
    const autoAppend = () => {
      if (!f.loader.blocked()) return f.loader.run(append);
    };
    const first = autoAppend();
    autoAppend();
    expect(f.requests).toHaveLength(1);
    f.requests[0]!.response.reject(new Error('offline'));
    await first;
    for (let poll = 0; poll < 20; poll++) autoAppend();
    expect(f.requests).toHaveLength(1);
    const retried = f.loader.retry();
    autoAppend();
    await f.loader.retry();
    expect(f.requests).toHaveLength(2);
    f.requests[1]!.response.resolve([3]);
    await retried;
  });

  it('does not commit or drain queued work after unmount', async () => {
    const f = fixture();
    const flight = f.loader.run(append);
    await f.loader.run(replace('queued'));
    f.loader.cancel();
    f.requests[0]!.response.resolve([1]);
    await flight;
    expect(f.commit).not.toHaveBeenCalled();
    expect(f.requests).toHaveLength(1);
    expect(f.changes.every((state) => state.loading)).toBe(true);
  });

  it('an obsolete completion cannot unlock a new lifecycle request', async () => {
    const f = fixture();
    const old = f.loader.run(append);
    f.loader.cancel();
    const fresh = f.loader.run(replace('fresh'));
    f.requests[0]!.response.reject(new Error('old lifecycle'));
    await old;
    expect(f.loader.blocked()).toBe(true);
    f.requests[1]!.response.resolve([4]);
    await fresh;
    expect(f.commit).toHaveBeenCalledExactlyOnceWith(replace('fresh'), [4]);
    expect(f.loader.blocked()).toBe(false);
  });
});

describe('live pagination overlaps', () => {
  it('preserves existing rows and removes duplicates within the appended page', () => {
    const current = [
      { id: 1, text: 'keep' },
      { id: 2, text: 'second' },
    ];
    expect(
      appendUnique(
        current,
        [
          { id: 2, text: 'overlap' },
          { id: 3, text: 'new' },
          { id: 3, text: 'duplicate' },
        ],
        (item) => item.id,
      ),
    ).toEqual([...current, { id: 3, text: 'new' }]);
    expect(current).toHaveLength(2);
  });
});
