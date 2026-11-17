export interface FeedLoadState<Intent> {
  loading: boolean;
  failed: Intent | null;
}

/** Single-flight feed reads: newest replacement wins, retries keep the exact
 * failed operation, and failed reads block automatic appends until user action. */
export function createFeedLoader<Intent, Result>(options: {
  request: (intent: Intent) => Promise<Result>;
  commit: (intent: Intent, result: Result) => void;
  fail?: (intent: Intent) => void;
  change: (state: FeedLoadState<Intent>) => void;
}) {
  let running = false;
  let queued: Intent | null = null;
  let failed: Intent | null = null;
  let epoch = 0;

  const run = async (intent: Intent): Promise<void> => {
    failed = null;
    if (running) {
      queued = intent;
      options.change({ loading: true, failed: null });
      return;
    }
    running = true;
    const currentEpoch = epoch;
    options.change({ loading: true, failed: null });
    let current: Intent | null = intent;
    while (current !== null) {
      const operation: Intent = current;
      try {
        const result = await options.request(operation);
        if (currentEpoch !== epoch) return;
        if (queued === null) options.commit(operation, result);
      } catch {
        if (currentEpoch !== epoch) return;
        if (queued === null) {
          failed = operation;
          options.fail?.(operation);
        }
      }
      current = queued;
      queued = null;
    }
    running = false;
    options.change({ loading: false, failed });
  };

  return {
    run,
    retry: () => (failed === null || running ? Promise.resolve() : run(failed)),
    blocked: () => running || failed !== null,
    /** Invalidate pending completions when the island unmounts. */
    cancel: () => {
      epoch++;
      running = false;
      queued = null;
      failed = null;
    },
  };
}

/** Preserve the loaded prefix when live pagination returns overlapping rows. */
export function appendUnique<Item, Key>(
  current: Item[],
  incoming: Item[],
  key: (item: Item) => Key,
): Item[] {
  const seen = new Set(current.map(key));
  return current.concat(
    incoming.filter((item) => {
      const id = key(item);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    }),
  );
}
