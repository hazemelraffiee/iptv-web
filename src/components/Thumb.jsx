import { useState } from 'react'

// Poster/logo thumbnail with a graceful fallback. On image error (dead CDN
// link) it swaps to the emoji tile instead of leaving an empty gap.
export default function Thumb({ src, kind }) {
  const [failed, setFailed] = useState(false)
  const portrait = kind === 'movies' || kind === 'series'

  if (!src || failed) {
    return (
      <div className="thumb-fallback">{kind === 'live' ? '📺' : '🎬'}</div>
    )
  }
  return (
    <img
      className={portrait ? 'thumb-img cover' : 'thumb-img'}
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
    />
  )
}
