import { useCallback, useLayoutEffect, useRef } from 'react';

// A callback that never changes but always runs the latest version of itself, for effects and
// memoized rows that shouldn't start over with every render
export const useStable = <Args extends unknown[], Result>(
  callback: (...args: Args) => Result,
): ((...args: Args) => Result) => {
  const latest = useRef(callback);
  useLayoutEffect(() => {
    latest.current = callback;
  });
  return useCallback((...args: Args) => latest.current(...args), []);
};
