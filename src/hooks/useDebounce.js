import { useEffect, useState } from 'react'

// Returns `value` after it has stopped changing for `delay` ms. Keeps the input
// responsive while throttling expensive work (filtering large lists, firing the
// global-search query).
export function useDebounce(value, delay = 200) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(id)
  }, [value, delay])
  return debounced
}
