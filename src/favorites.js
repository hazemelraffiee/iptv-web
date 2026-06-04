import { useCallback, useEffect, useState } from 'react'

// Favorites are stored in localStorage, separately per kind (live/movies/series).
// Each entry keeps just enough of the item to render its card and play it.
const KEY = (kind) => `iptv:favs:${kind}`

export const favId = (item) => String(item.stream_id ?? item.series_id ?? item.id)

function load(kind) {
  try {
    return JSON.parse(localStorage.getItem(KEY(kind)) || '[]')
  } catch {
    return []
  }
}

// Hook: returns the favorites list for a kind plus toggle/has helpers.
// Syncs across components (and tabs) via a storage event + custom event.
export function useFavorites(kind) {
  const [list, setList] = useState(() => load(kind))

  useEffect(() => {
    setList(load(kind))
    const refresh = () => setList(load(kind))
    window.addEventListener('storage', refresh)
    window.addEventListener('iptv:favs', refresh)
    return () => {
      window.removeEventListener('storage', refresh)
      window.removeEventListener('iptv:favs', refresh)
    }
  }, [kind])

  const has = useCallback((item) => list.some((f) => favId(f) === favId(item)), [list])

  const toggle = useCallback(
    (item) => {
      const cur = load(kind)
      const id = favId(item)
      const exists = cur.some((f) => favId(f) === id)
      const next = exists
        ? cur.filter((f) => favId(f) !== id)
        : [...cur, slim(item)]
      localStorage.setItem(KEY(kind), JSON.stringify(next))
      setList(next)
      window.dispatchEvent(new Event('iptv:favs'))
    },
    [kind],
  )

  return { list, has, toggle }
}

// Keep only fields needed to render + play, so localStorage stays small.
function slim(item) {
  return {
    stream_id: item.stream_id,
    series_id: item.series_id,
    name: item.name || item.title,
    stream_icon: item.stream_icon,
    cover: item.cover,
    cover_big: item.cover_big,
    container_extension: item.container_extension,
  }
}
