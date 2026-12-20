import { useCallback, useEffect, useMemo, useState } from 'react';

/** The loader stays up at least this long, so it reads as a moment rather than a flicker. */
export const MIN_LOADER_MS = 2000;

/** Settles like `p`, but no sooner than `ms` from now. */
export function atLeast<T>(p: Promise<T>, ms = MIN_LOADER_MS): Promise<T> {
  const wait = new Promise((r) => setTimeout(r, ms));
  return Promise.allSettled([p, wait]).then(() => p);
}

export type Load<T> = { status: 'loading' } | { status: 'error'; error: unknown } | { status: 'ready'; data: T };

/** Runs `fn` on mount (and when deps change), showing the loader for at least MIN_LOADER_MS; `reload` runs it again. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []): Load<T> & { reload: () => void } {
  const [state, setState] = useState<Load<T>>({ status: 'loading' });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    atLeast(fn()).then(
      (data) => live && setState({ status: 'ready', data }),
      (error) => live && setState({ status: 'error', error }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  // The same object until the state changes, so effects that depend on it run only when it does.
  return useMemo(() => ({ ...state, reload }), [state, reload]);
}
