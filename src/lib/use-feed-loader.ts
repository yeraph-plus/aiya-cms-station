import { useEffect, useRef, useState } from 'react';
import { createFeedLoader, type FeedLoadState } from './feed-loader';

/** React boundary for the shared request coordinator; callbacks always see
 * the latest props without recreating the in-flight queue on every render. */
export function useFeedLoader<Intent, Result>(options: {
  request: (intent: Intent) => Promise<Result>;
  commit: (intent: Intent, result: Result) => void;
  fail?: (intent: Intent) => void;
}) {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const [state, setState] = useState<FeedLoadState<Intent>>({ loading: false, failed: null });
  const [loader] = useState(() =>
    createFeedLoader<Intent, Result>({
      request: (intent) => optionsRef.current.request(intent),
      commit: (intent, result) => optionsRef.current.commit(intent, result),
      fail: (intent) => optionsRef.current.fail?.(intent),
      change: setState,
    }),
  );
  useEffect(() => () => loader.cancel(), [loader]);
  return { ...state, ...loader };
}
