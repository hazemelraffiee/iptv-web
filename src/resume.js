// Remembers where you stopped watching a VOD/series stream, so reopening it
// picks up where you left off. Live has no meaningful position, so it's excluded.
// Stored as a plain { streamKey: seconds } map in localStorage; keys are the
// stream's URL *path* (creds/query stripped) so the same episode keys stably.
const KEY = 'iptv:resume'
const CAP = 300 // keep the map bounded — drop least-recently-updated beyond this
const MIN_SECONDS = 30 // don't resume a clip barely watched — just start over
const END_PAD = 15 // within this many seconds of the end counts as "finished"

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}')
  } catch {
    return {}
  }
}

function save(map) {
  try {
    localStorage.setItem(KEY, JSON.stringify(map))
  } catch {
    /* ignore — storage may be full or unavailable */
  }
}

// Stable identity for a stream. Xtream routes everything through the same
// `/stream/play` path with the real id in the query, so the path alone would
// collapse every title to one key. We keep the identifying params (type/id/ext)
// and drop the volatile ones (creds, __base) that rotate across sessions.
const ID_PARAMS = ['type', 'id', 'ext']
export function resumeKey(url) {
  try {
    const u = new URL(url, window.location.href)
    const id = ID_PARAMS.map((p) => u.searchParams.get(p))
      .filter(Boolean)
      .join(':')
    return id ? `${u.pathname}?${id}` : u.pathname + u.search
  } catch {
    return url
  }
}

// Saved position in seconds (0 = none / start from the beginning).
export function getResume(url) {
  const t = load()[resumeKey(url)]
  return typeof t === 'number' ? t : 0
}

// Record the current position. Clears the entry when finished or barely started
// so it doesn't linger. Re-inserting the key moves it to the end (recency), so
// trimming to CAP evicts the least-recently-watched streams.
export function setResume(url, seconds, duration) {
  const map = load()
  const k = resumeKey(url)
  delete map[k]
  const finished = duration && seconds > duration - END_PAD
  if (seconds >= MIN_SECONDS && !finished) map[k] = Math.floor(seconds)
  const keys = Object.keys(map)
  for (const old of keys.slice(0, Math.max(0, keys.length - CAP))) delete map[old]
  save(map)
}

// Forget a stream's position — used by the "Restart" action.
export function clearResume(url) {
  const map = load()
  delete map[resumeKey(url)]
  save(map)
}
