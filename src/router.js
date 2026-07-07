// Minimal history-based router. The app has only a handful of routes (landing,
// login, the catalog) so we avoid pulling in react-router and reuse the exact
// useSyncExternalStore pattern from creds.js. getServerSnapshot returns '/' so
// the build-time prerender (src/prerender.jsx) renders the landing safely.
import { useSyncExternalStore } from 'react'

const listeners = new Set()

// Path prefix the app is mounted under = the Vite base, minus the trailing slash.
// '' at the domain root (Cloudflare Pages); '/iptv' when built with VITE_BASE=/iptv/
// (served behind `tailscale serve --set-path /iptv`, which strips the prefix). All
// routing is expressed in app-space ('/', '/login', '/app/...'); we strip BASE when
// reading the URL and prepend it when writing, so the rest of the app stays
// base-agnostic. When BASE is '' every helper below is a no-op (root works as before).
const BASE = import.meta.env.BASE_URL.replace(/\/+$/, '')

// real URL path -> app-space path
export function toApp(pathname) {
  if (BASE && (pathname === BASE || pathname.startsWith(BASE + '/'))) {
    return pathname.slice(BASE.length) || '/'
  }
  return pathname
}

// app-space path -> real URL path
export function toUrl(path) {
  return BASE + path
}

function getSnapshot() {
  return toApp(window.location.pathname)
}

// During prerender there is no real location — the only route we bake is '/'.
function getServerSnapshot() {
  return '/'
}

function emit() {
  for (const l of listeners) l()
}

function subscribe(cb) {
  listeners.add(cb)
  window.addEventListener('popstate', cb) // back/forward
  return () => {
    listeners.delete(cb)
    window.removeEventListener('popstate', cb)
  }
}

// Imperative navigation — pushes a history entry and re-renders subscribers.
// `path` is app-space; toUrl() prepends the mount prefix before touching history.
export function navigate(path) {
  const url = toUrl(path)
  if (url === window.location.pathname) return
  window.history.pushState(null, '', url)
  emit()
}

// Replace (no new history entry) — used for redirects from the route gate so a
// bounced /login → /app doesn't leave a dead entry in the back stack.
export function replace(path) {
  const url = toUrl(path)
  if (url === window.location.pathname) return
  window.history.replaceState(null, '', url)
  emit()
}

// Reactive hook: current pathname, re-renders on navigate/back/forward.
export function useRoute() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
