// Minimal history-based router. The app has only a handful of routes (landing,
// login, the catalog) so we avoid pulling in react-router and reuse the exact
// useSyncExternalStore pattern from creds.js. getServerSnapshot returns '/' so
// the build-time prerender (src/prerender.jsx) renders the landing safely.
import { useSyncExternalStore } from 'react'

const listeners = new Set()

function getSnapshot() {
  return window.location.pathname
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
export function navigate(path) {
  if (path === window.location.pathname) return
  window.history.pushState(null, '', path)
  emit()
}

// Replace (no new history entry) — used for redirects from the route gate so a
// bounced /login → /app doesn't leave a dead entry in the back stack.
export function replace(path) {
  if (path === window.location.pathname) return
  window.history.replaceState(null, '', path)
  emit()
}

// Reactive hook: current pathname, re-renders on navigate/back/forward.
export function useRoute() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
