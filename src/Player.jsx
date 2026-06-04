import { useEffect, useRef, useState } from 'react'
import Hls from 'hls.js'
import mpegts from 'mpegts.js'
import * as api from './api.js'
import { useShortEpg } from './queries.js'
import Modal from './components/Modal.jsx'

// Plays a stream in a modal.
//   - Live:   tries HLS (.m3u8) first; on fatal error auto-falls back to
//             raw MPEG-TS via mpegts.js (.ts). Shows an EPG panel.
//   - VOD/ep: plays the given url (HLS or progressive mp4).
export default function Player({ kind, streamId, url, title, onClose }) {
  const videoRef = useRef(null)
  const [error, setError] = useState(null)
  const isLive = kind === 'live'

  const hlsUrl = isLive ? api.liveStreamUrl(streamId) : url
  const tsUrl = isLive ? api.liveTsUrl(streamId) : null

  const [mode, setMode] = useState(
    isLive || (url && url.includes('.m3u8')) ? 'hls' : 'native',
  )

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    setError(null)
    let hls
    let mts

    if (mode === 'hls') {
      if (Hls.isSupported()) {
        hls = new Hls({ enableWorker: true, lowLatencyMode: false })
        hls.loadSource(hlsUrl)
        hls.attachMedia(video)
        hls.on(Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => {}))
        hls.on(Hls.Events.ERROR, (_e, data) => {
          if (!data.fatal) return
          if (isLive) {
            setMode('mpegts')
          } else {
            setError(`Playback error: ${data.details}`)
          }
        })
      } else {
        video.src = hlsUrl
        video.play().catch(() => {})
        video.onerror = () =>
          isLive ? setMode('mpegts') : setError('Cannot play this stream.')
      }
    } else if (mode === 'mpegts') {
      if (mpegts.isSupported()) {
        mts = mpegts.createPlayer({ type: 'mpegts', isLive: true, url: tsUrl })
        mts.attachMediaElement(video)
        mts.on(mpegts.Events.ERROR, () =>
          setError('This channel could not be played as HLS or raw TS.'),
        )
        mts.load()
        video.play().catch(() => {})
      } else {
        setError('MPEG-TS playback is not supported in this browser.')
      }
    } else {
      video.src = url
      video.play().catch(() => {})
      video.onerror = () => setError("This format can't be decoded in the browser.")
    }

    return () => {
      if (hls) hls.destroy()
      if (mts) mts.destroy()
      video.removeAttribute('src')
      video.load()
    }
  }, [mode, hlsUrl, tsUrl, url, isLive])

  return (
    <Modal titleId="player-title" className="player" onClose={onClose}>
      <div className="player-head">
        <span className="player-title" id="player-title" dir="auto">
          {title}
        </span>
        {isLive && (
          <span className="player-mode" title="Active playback transport">
            {mode === 'hls' ? 'HLS' : 'MPEG-TS'}
          </span>
        )}
        <button className="close-btn" aria-label="Close player" onClick={onClose}>
          ✕
        </button>
      </div>
      <video ref={videoRef} controls autoPlay playsInline />
      {error && (
        <div className="player-error">
          {error}
          <div className="player-error-hint">
            The channel may use a codec the browser can't decode, or your single
            connection slot is busy elsewhere.
          </div>
        </div>
      )}
      {isLive && <EpgPanel streamId={streamId} />}
    </Modal>
  )
}

// Now/next guide for a live channel (TanStack Query — short-lived cache).
function EpgPanel({ streamId }) {
  const { data: listings, isLoading } = useShortEpg(streamId)

  const fmt = (ts) =>
    ts
      ? new Date(Number(ts) * 1000).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })
      : ''

  if (isLoading) return <div className="epg muted">Loading guide…</div>
  if (!listings?.length)
    return <div className="epg muted">No guide (EPG) data for this channel.</div>

  return (
    <div className="epg">
      {listings.map((p, i) => (
        <div
          className={`epg-row${Number(p.now_playing) ? ' now' : ''}`}
          key={p.id || i}
        >
          <span className="epg-time">
            {fmt(p.start_timestamp)}–{fmt(p.stop_timestamp)}
          </span>
          <span className="epg-title" dir="auto">
            {api.decodeB64(p.title)}
          </span>
          {Number(p.now_playing) ? <span className="epg-badge">NOW</span> : null}
        </div>
      ))}
    </div>
  )
}
