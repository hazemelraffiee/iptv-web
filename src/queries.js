import { useQuery } from '@tanstack/react-query'
import { iptv } from './queryKeys.js'
import * as api from './api.js'

// Sentinel category id for the virtual "★ Favorites" view (client-only data).
export const FAV_CAT = '__fav__'

const asArray = (d) => (Array.isArray(d) ? d : [])

const catLoaders = {
  live: api.getLiveCategories,
  movies: api.getVodCategories,
  series: api.getSeriesCategories,
}

const streamLoaders = {
  live: api.getLiveStreams,
  movies: api.getVodStreams,
  series: api.getSeries,
}

// ---------------------------------------------------------------------------
// Account — never changes mid-session.
export function useAccount() {
  return useQuery({
    queryKey: iptv.account(),
    queryFn: ({ signal }) => api.getAccount(undefined, { signal }),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: 1,
  })
}

// Category lists per tab.
export function useCategories(kind) {
  return useQuery({
    queryKey: iptv.categories(kind),
    queryFn: ({ signal }) => catLoaders[kind]({ signal }),
    select: asArray,
  })
}

// Streams for the active category. Disabled for the Favorites virtual category.
export function useStreams(kind, categoryId) {
  return useQuery({
    queryKey: iptv.streams(kind, categoryId),
    queryFn: ({ signal }) => streamLoaders[kind](categoryId, { signal }),
    enabled: categoryId != null && categoryId !== FAV_CAT,
    select: asArray,
    placeholderData: (prev) => prev, // keep previous list visible on switch
  })
}

// All streams for a tab (no category) — powers global cross-category search.
// Only fires when `active` (the debounced search box is non-empty).
export function useAllStreams(kind, active) {
  return useQuery({
    queryKey: iptv.streams(kind, 'ALL'),
    queryFn: ({ signal }) => streamLoaders[kind](undefined, { signal }),
    enabled: Boolean(active),
    select: asArray,
  })
}

// Series detail (seasons + episodes). Stable; cached for the session.
export function useSeriesInfo(seriesId) {
  return useQuery({
    queryKey: iptv.seriesInfo(seriesId),
    queryFn: ({ signal }) => api.getSeriesInfo(seriesId, { signal }),
    enabled: Boolean(seriesId),
    staleTime: 20 * 60 * 1000,
  })
}

// EPG — the one time-sensitive query: short staleTime, refetch on focus, and a
// short gcTime so it is never written to the persisted cache.
export function useShortEpg(streamId, limit = 8) {
  return useQuery({
    queryKey: iptv.shortEpg(streamId),
    queryFn: ({ signal }) => api.getShortEpg(streamId, limit, { signal }),
    enabled: Boolean(streamId),
    select: (d) => d?.epg_listings ?? [],
    staleTime: 2 * 60 * 1000,
    gcTime: 5 * 60 * 1000,
    refetchOnWindowFocus: true,
    retry: 1,
  })
}

// Prefetch helpers (used for hover / first-category warming).
export function prefetchStreams(queryClient, kind, categoryId) {
  if (categoryId == null || categoryId === FAV_CAT) return
  queryClient.prefetchQuery({
    queryKey: iptv.streams(kind, categoryId),
    queryFn: ({ signal }) => streamLoaders[kind](categoryId, { signal }),
  })
}

export function prefetchSeriesInfo(queryClient, seriesId) {
  if (!seriesId) return
  queryClient.prefetchQuery({
    queryKey: iptv.seriesInfo(seriesId),
    queryFn: ({ signal }) => api.getSeriesInfo(seriesId, { signal }),
    staleTime: 20 * 60 * 1000,
  })
}
