// Per-user Xtream credentials, kept in THIS browser's localStorage only. They
// are never stored server-side — every request to the proxy carries them along
// (see api.js / shared/proxy.js). The trade-off: localStorage is readable by
// page JS, so keep the app free of third-party scripts (see README security).
import { useSyncExternalStore } from 'react'
import { b64urlEncode } from '../shared/proxy.js'

const KEY = 'iptv:creds'
// The provider URL is remembered across logout (username/password are not) so
// the login form can prefill it — see getLastUrl / setCreds / clearCreds.
const LAST_URL_KEY = 'iptv:lastUrl'
const listeners = new Set()

// useSyncExternalStore needs getSnapshot to return a STABLE reference while
// nothing changed — so we memoise the parsed object against the raw string.
let cacheRaw = Symbol('unset')
let cacheVal = null

function readRaw() {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

function getSnapshot() {
  const raw = readRaw()
  if (raw === cacheRaw) return cacheVal
  cacheRaw = raw
  cacheVal = parse(raw)
  return cacheVal
}

function parse(raw) {
  if (!raw) return null
  try {
    const c = JSON.parse(raw)
    if (c && c.url && c.username && c.password) return c
  } catch {
    /* fall through */
  }
  return null
}

function emit() {
  for (const l of listeners) l()
}

function subscribe(cb) {
  listeners.add(cb)
  const onStorage = (e) => {
    if (e.key === KEY) cb() // sync across tabs
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(cb)
    window.removeEventListener('storage', onStorage)
  }
}

// Imperative accessors (used outside React, e.g. api.js).
export function getCreds() {
  return getSnapshot()
}

export function setCreds(creds) {
  const url = creds.url.trim().replace(/\/+$/, '')
  localStorage.setItem(
    KEY,
    JSON.stringify({ url, username: creds.username, password: creds.password }),
  )
  // Remember the URL for next time; harmless and far less sensitive than creds.
  try {
    localStorage.setItem(LAST_URL_KEY, url)
  } catch {
    /* ignore */
  }
  emit()
}

export function clearCreds() {
  // Logout: forget username/password (and the active session). Intentionally
  // keep iptv:lastUrl so the next login can prefill the provider URL.
  localStorage.removeItem(KEY)
  emit()
}

// Last provider URL used, or '' — used to prefill the login form after logout.
export function getLastUrl() {
  try {
    return localStorage.getItem(LAST_URL_KEY) || ''
  } catch {
    return ''
  }
}

// Optional build-time credentials for self-hosters who don't want to type their
// details each time. Set VITE_XTREAM_URL / _USERNAME / _PASSWORD in .env (they
// are baked into the bundle at build, so ONLY for a private single-user deploy —
// never the public app). Used purely to prefill the login form; the user still
// clicks Connect, and creds still validate + persist to localStorage as usual.
export function getEnvCreds() {
  const e = import.meta.env
  return {
    url: e.VITE_XTREAM_URL || '',
    username: e.VITE_XTREAM_USERNAME || '',
    password: e.VITE_XTREAM_PASSWORD || '',
  }
}

// Reactive hook: re-renders on login/logout (and cross-tab changes).
export function useCreds() {
  return useSyncExternalStore(subscribe, getSnapshot, () => null)
}

// base64url(provider URL) → the `__base` query param the proxy forwards to.
export function credsBase(creds) {
  const c = creds || getCreds()
  return c ? b64urlEncode(c.url.replace(/\/+$/, '')) : ''
}

// Stable short hash of url+username. Used to scope the persisted query cache so
// switching accounts can never serve user A's catalog to user B.
export function credsBuster() {
  const c = getCreds()
  if (!c) return 'anon'
  const s = `${c.url}|${c.username}`
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return 'u' + (h >>> 0).toString(36)
}

// localStorage key of the persisted TanStack Query cache (cleared on logout).
export const QUERY_CACHE_KEY = 'iptv-query-cache'
