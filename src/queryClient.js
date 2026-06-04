import { QueryClient } from '@tanstack/react-query'
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister'

// Heavy-caching defaults. An IPTV catalog (categories, channel/movie/series
// lists) is effectively static for a session, so we keep data fresh for a long
// time and don't refetch on window focus. EPG is the exception and overrides
// these per-hook (short staleTime + refetchOnWindowFocus).
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * 60 * 1000, // 30 min — catalog rarely changes mid-session
      gcTime: 60 * 60 * 1000, // 60 min — keep unused data around for a session
      refetchOnWindowFocus: false, // alt-tabbing shouldn't refetch the catalog
      refetchOnReconnect: true, // after a real outage, the catalog may differ
      retry: 2,
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 10_000),
    },
  },
})

// localStorage persister so the catalog survives a page reload. Queries with a
// short gcTime (EPG) are never serialized, so stale guide data can't persist.
export const persister = createSyncStoragePersister({
  storage: window.localStorage,
  key: 'iptv-query-cache',
})
