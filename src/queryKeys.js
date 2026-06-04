// Hierarchical query-key factory. Keys are stringified so a numeric vs string
// id (Xtream returns both) never causes a cache miss. The shared 'iptv' root
// lets you invalidate everything at once if needed.
export const iptv = {
  all: ['iptv'],

  account: () => ['iptv', 'account'],

  categories: (kind) => ['iptv', 'categories', kind],

  // categoryId 'ALL' is used by global (cross-category) search.
  streams: (kind, categoryId) => ['iptv', 'streams', kind, String(categoryId)],
  streamsForKind: (kind) => ['iptv', 'streams', kind],

  vodInfo: (vodId) => ['iptv', 'vod', String(vodId)],
  seriesInfo: (seriesId) => ['iptv', 'series', String(seriesId)],

  // EPG lives on its own branch — short-lived, excluded from persistence.
  shortEpg: (streamId) => ['iptv', 'epg', String(streamId)],
}
