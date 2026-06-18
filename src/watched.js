import { useCallback, useEffect, useState } from 'react'

// Watched episodes are stored in localStorage as a flat set of episode ids
// (an episode's `id` is unique per provider, so no per-series nesting needed).
// Mirrors the favorites.js pattern, including cross-tab/component sync.
const KEY = 'iptv:watched'

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]')
  } catch {
    return []
  }
}

function save(ids) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids))
  } catch {
    /* ignore — storage may be full or unavailable */
  }
  window.dispatchEvent(new Event('iptv:watched'))
}

// Hook: returns watched-state helpers, kept in sync across components and tabs
// via a storage event (cross-tab) + a custom iptv:watched event (same tab).
export function useWatched() {
  const [list, setList] = useState(() => load())

  useEffect(() => {
    const refresh = () => setList(load())
    window.addEventListener('storage', refresh)
    window.addEventListener('iptv:watched', refresh)
    return () => {
      window.removeEventListener('storage', refresh)
      window.removeEventListener('iptv:watched', refresh)
    }
  }, [])

  const has = useCallback((id) => list.includes(String(id)), [list])

  // Idempotent — used when an episode starts playing.
  const mark = useCallback((id) => {
    const cur = load()
    const sid = String(id)
    if (cur.includes(sid)) return
    const next = [...cur, sid]
    save(next)
    setList(next)
  }, [])

  // Flip watched/unwatched — used by the manual toggle.
  const toggle = useCallback((id) => {
    const cur = load()
    const sid = String(id)
    const next = cur.includes(sid)
      ? cur.filter((x) => x !== sid)
      : [...cur, sid]
    save(next)
    setList(next)
  }, [])

  // Bulk add/remove (a whole season) in a single write — used by "mark season".
  const setMany = useCallback((ids, value) => {
    const set = new Set(load())
    for (const id of ids) {
      if (value) set.add(String(id))
      else set.delete(String(id))
    }
    const next = [...set]
    save(next)
    setList(next)
  }, [])

  return { list, has, mark, toggle, setMany }
}
