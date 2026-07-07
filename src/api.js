// Thin wrapper around the Xtream Codes "player_api.php".
//
// The app is generic: there are no baked-in credentials. Every request appends
// the current user's `username`/`password` and `__base` (base64url of their
// provider URL) from localStorage (creds.js). The same-origin proxy
// (dev: vite.config.js · prod: functions/) forwards them upstream and strips
// `__base`. See shared/proxy.js for the contract.
import { getCreds, credsBase } from './creds.js'

// Same-origin proxy endpoints, rooted at the app's mount prefix (Vite base). At the
// domain root BASE_URL is '/', so these are '/api/...' and '/stream/...' exactly as
// before; under a sub-path build (VITE_BASE=/iptv/) they become '/iptv/api/...' etc.,
// which the fronting proxy strips back to '/api/...' before the function sees them.
const BASE_URL = import.meta.env.BASE_URL
const API = `${BASE_URL}api/player_api.php`

// Auth params attached to every API request. Pass explicit `creds` to validate
// a candidate login before it is stored (Login.jsx); otherwise read localStorage.
function authParams(creds) {
  const c = creds || getCreds()
  if (!c) throw new Error('No credentials')
  return {
    username: c.username,
    password: c.password,
    __base: credsBase(c),
  }
}

// The optional `{ signal }` lets TanStack Query abort in-flight requests when a
// query is no longer needed (rapid tab/category switching).
async function call(action, params = {}, { signal } = {}) {
  const qs = new URLSearchParams({ action, ...params, ...authParams() })
  const res = await fetch(`${API}?${qs.toString()}`, { signal })
  if (!res.ok) throw new Error(`API ${res.status} for ${action}`)
  return res.json()
}

// Account / server info (no `action` param). Pass `creds` to validate a login.
export const getAccount = async (creds, { signal } = {}) => {
  const qs = new URLSearchParams(authParams(creds))
  const res = await fetch(`${API}?${qs.toString()}`, { signal })
  if (!res.ok) throw new Error(`API ${res.status}`)
  return res.json()
}

// Live TV
export const getLiveCategories = (opts) => call('get_live_categories', {}, opts)
export const getLiveStreams = (categoryId, opts) =>
  call('get_live_streams', categoryId ? { category_id: categoryId } : {}, opts)

// Movies (VOD)
export const getVodCategories = (opts) => call('get_vod_categories', {}, opts)
export const getVodStreams = (categoryId, opts) =>
  call('get_vod_streams', categoryId ? { category_id: categoryId } : {}, opts)
export const getVodInfo = (vodId, opts) =>
  call('get_vod_info', { vod_id: vodId }, opts)

// Series
export const getSeriesCategories = (opts) =>
  call('get_series_categories', {}, opts)
export const getSeries = (categoryId, opts) =>
  call('get_series', categoryId ? { category_id: categoryId } : {}, opts)
export const getSeriesInfo = (seriesId, opts) =>
  call('get_series_info', { series_id: seriesId }, opts)

// EPG (TV guide) — short "now/next" listing for a live channel.
export const getShortEpg = (streamId, limit = 8, opts) =>
  call('get_short_epg', { stream_id: streamId, limit }, opts)

// Stream URL builders → the same-origin `/stream/play` proxy endpoint, which
// rebuilds `${base}/${type}/${user}/${pass}/${id}.${ext}` upstream.
function playUrl(type, id, ext) {
  const c = getCreds()
  if (!c) return ''
  const qs = new URLSearchParams({
    type,
    id: String(id),
    ext,
    u: c.username,
    p: c.password,
    __base: credsBase(c),
  })
  return `${BASE_URL}stream/play?${qs.toString()}`
}

export const liveStreamUrl = (id) => playUrl('live', id, 'm3u8') // HLS
export const liveTsUrl = (id) => playUrl('live', id, 'ts') // raw MPEG-TS (mpegts.js)
export const vodStreamUrl = (id, ext) => playUrl('movie', id, ext || 'mp4')
export const seriesEpisodeUrl = (id, ext) => playUrl('series', id, ext || 'mp4')

// Xtream EPG titles/descriptions are base64 of UTF-8 (often Arabic). Decode safely.
export function decodeB64(str) {
  if (!str) return ''
  try {
    const bytes = Uint8Array.from(atob(str), (c) => c.charCodeAt(0))
    return new TextDecoder('utf-8').decode(bytes)
  } catch {
    return str
  }
}
