import { QueryClient, dehydrate, hydrate, type DehydratedState } from '@tanstack/react-query';
import { isPasswordCurrent } from './api';

const STORAGE_KEY = 'notes-rq-cache-v2';
// Written by earlier versions of the app: other fields, and dates that can't be read
const OLD_KEY = 'notes-rq-cache-v1';

const loadPersistedState = (): DehydratedState | null => {
  try {
    localStorage.removeItem(OLD_KEY);
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as DehydratedState) : null;
  } catch {
    return null;
  }
};

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Use cached data immediately; refetch to stay fresh
      staleTime: 30 * 1000,
      gcTime: 30 * 60 * 1000, // 30 minutes
      refetchOnMount: 'always', // keep background refresh
      refetchOnReconnect: true,
      // Notes edited on another device show up when you come back to the tab
      refetchOnWindowFocus: true,
      retry: 1,
    },
    mutations: {
      retry: 0,
    },
  },
});

// Hydrate cache from localStorage (optimistic cache for instant UI)
const dehydrated = loadPersistedState();
if (dehydrated) {
  try {
    hydrate(queryClient, dehydrated);
  } catch {
    // ignore hydration errors from incompatible versions
  }
}

// Persist cache to localStorage with a tiny debounce to avoid excessive writes
let persistTimer: number | undefined;
const schedulePersist = () => {
  window.clearTimeout(persistTimer);
  persistTimer = window.setTimeout(() => {
    // Another tab signed out: these notes aren't to be kept on this device any more
    if (!isPasswordCurrent()) return;
    try {
      const state = dehydrate(queryClient, {
        // Search results go stale at once and would only fill the storage up
        shouldDehydrateQuery: (query) =>
          query.state.status === 'success' &&
          (query.queryKey[0] !== 'notes' || query.queryKey[1] === ''),
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, 250);
};

queryClient.getQueryCache().subscribe(schedulePersist);
