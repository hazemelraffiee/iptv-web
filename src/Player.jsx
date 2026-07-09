import { useEffect, useRef, useState } from 'react'
import Hls from 'hls.js'
import mpegts from 'mpegts.js'
import * as api from './api.js'
import { useShortEpg } from './queries.js'
import { getResume, setResume, clearResume } from './resume.js'
import Modal from './components/Modal.jsx'

// JS can't read the true frame rate, so step by ~1 frame at an assumed 30fps.
const FRAME = 1 / 30
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]

const fmtClock = (s) => {
  s = Math.max(0, Math.floor(s || 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const pad = (n) => String(n).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`
}

// Plays a stream in a modal.
//   - Live:   tries MPEG-TS first (lower latency, no manifest issues on flaky
//             IPTV servers); falls back to HLS on unrecoverable error. Shows EPG.
//   - VOD/ep: plays the given url (HLS or progressive mp4). Remembers position,
//             supports resume + a full keyboard shortcut set.
export default function Player({ kind, streamId, url, title, onClose }) {
  const videoRef = useRef(null)
  const [error, setError] = useState(null)
  const isLive = kind === 'live'
  const seekable = !isLive // VOD/series are scrubbable; live is not

  const hlsUrl = isLive ? api.liveStreamUrl(streamId) : url
  const tsUrl = isLive ? api.liveTsUrl(streamId) : null

  const [mode, setMode] = useState(
    isLive ? 'mpegts' : url && url.includes('.m3u8') ? 'hls' : 'native',
  )
  // Incrementing this retriggers the effect for mpegts reconnects without
  // changing mode (setMode('mpegts') is a no-op when already in mpegts).
  const [retryCount, setRetryCount] = useState(0)
  // Bumped by the Retry button to force a fresh playback attempt.
  const [attempt, setAttempt] = useState(0)

  const [speed, setSpeed] = useState(1)
  // Position to resume from (VOD/series only), and whether to show the toast.
  const resumeRef = useRef(seekable ? getResume(url) : 0)
  const [resumeToast, setResumeToast] = useState(0)

  // ----- playback engine (unchanged reliability logic, + resume seek) -----
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    setError(null)
    let hls
    let mts

    // On VOD/series, jump to the remembered position once metadata is ready.
    const onLoaded = () => {
      const at = resumeRef.current
      if (seekable && at > 0 && video.duration && at < video.duration) {
        try {
          video.currentTime = at
        } catch {
          /* seek may fail before the media is seekable — ignored */
        }
      }
    }
    if (seekable) video.addEventListener('loadedmetadata', onLoaded)

    if (mode === 'mpegts') {
      if (mpegts.isSupported()) {
        mts = mpegts.createPlayer({ type: 'mpegts', isLive: true, url: tsUrl })
        mts.attachMediaElement(video)
        mts.on(mpegts.Events.ERROR, (errType) => {
          if (errType === mpegts.ErrorTypes.NETWORK_ERROR && retryCount < 3) {
            setRetryCount(c => c + 1)   // reconnect: re-runs this effect
          } else {
            setMode('hls')
          }
        })
        mts.load()
        video.play().catch(() => {})
      } else {
        // Safari / no MSE for TS — go straight to HLS
        setMode('hls')
      }
    } else if (mode === 'hls') {
      if (Hls.isSupported()) {
        hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          liveDurationInfinity: true,   // don't let the player think the stream ended
          backBufferLength: 0,          // free memory behind playhead
          nudgeMaxRetry: 20,            // default 3; prevents stall-death on slow segments
          startFragPrefetch: true,
          // Retry policy — IPTV servers are flaky; defaults are far too low
          manifestLoadingMaxRetry: 6,   // default 1 (!)
          manifestLoadingRetryDelay: 1000,
          levelLoadingMaxRetry: 6,      // default 4
          levelLoadingRetryDelay: 1000,
          fragLoadingMaxRetry: 10,      // default 6
          fragLoadingRetryDelay: 1000,
        })
        hls.loadSource(hlsUrl)
        hls.attachMedia(video)
        hls.on(Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => {}))
        hls.on(Hls.Events.ERROR, (_e, data) => {
          if (!data.fatal) return
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError()     // soft recovery before giving up
          } else if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            hls.startLoad()             // restart fetch on transient network blip
          } else {
            setError(`Playback error: ${data.details}`)
          }
        })
      } else {
        video.src = hlsUrl
        video.play().catch(() => {})
        video.onerror = () => setError('Cannot play this stream.')
      }
    } else {
      video.src = url
      video.play().catch(() => {})
      video.onerror = () => setError("This format can't be decoded in the browser.")
    }

    return () => {
      if (seekable) video.removeEventListener('loadedmetadata', onLoaded)
      if (hls) hls.destroy()
      if (mts) mts.destroy()
      video.removeAttribute('src')
      video.load()
    }
  }, [mode, retryCount, attempt, hlsUrl, tsUrl, url, isLive, seekable])

  // ----- persist resume position (VOD/series) — throttled + on unmount -----
  useEffect(() => {
    if (!seekable) return
    const video = videoRef.current
    if (!video) return
    let last = 0
    const onTime = () => {
      const now = video.currentTime
      if (Math.abs(now - last) < 5) return // write at most ~every 5s of playback
      last = now
      setResume(url, now, video.duration)
    }
    video.addEventListener('timeupdate', onTime)
    return () => {
      video.removeEventListener('timeupdate', onTime)
      // Final flush so a quick close still records where we stopped.
      if (video.currentTime > 0) setResume(url, video.currentTime, video.duration)
    }
  }, [seekable, url])

  // Show the resume toast briefly if we started mid-stream.
  useEffect(() => {
    if (seekable && resumeRef.current > 0) {
      setResumeToast(resumeRef.current)
      const t = setTimeout(() => setResumeToast(0), 6000)
      return () => clearTimeout(t)
    }
  }, [seekable])

  // ----- keyboard shortcuts -----
  useEffect(() => {
    const onKey = (e) => {
      const video = videoRef.current
      if (!video) return
      // Leave typing and the modal's own Tab/Escape handling alone.
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.key === 'Tab' || e.key === 'Escape') return
      if (e.altKey || e.ctrlKey || e.metaKey) return

      const clamp = (t) => Math.max(0, Math.min(t, video.duration || Infinity))
      const setRate = (dir) => {
        const i = SPEEDS.indexOf(video.playbackRate)
        const next = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, (i < 0 ? 2 : i) + dir))]
        video.playbackRate = next
        setSpeed(next)
      }
      const toggleFs = () => {
        const el = document.fullscreenElement
        if (el) document.exitFullscreen?.()
        else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen() // iOS
        else video.requestFullscreen?.()
      }

      let handled = true
      switch (e.key) {
        case ' ':
        case 'k':
          video.paused ? video.play().catch(() => {}) : video.pause()
          break
        case 'f':
          toggleFs()
          break
        case 'm':
          video.muted = !video.muted
          break
        case 'ArrowUp':
          video.volume = Math.min(1, video.volume + 0.1)
          break
        case 'ArrowDown':
          video.volume = Math.max(0, video.volume - 0.1)
          break
        default:
          handled = false
      }

      // Step one frame (paused): comma/period bare; shifted (< >) is speed.
      const step = (dir) => {
        video.pause()
        video.currentTime = clamp(video.currentTime + dir * FRAME)
      }

      // Seek-only shortcuts (meaningless for live).
      if (!handled && seekable) {
        handled = true
        if (e.key === 'ArrowLeft') video.currentTime = clamp(video.currentTime - 5)
        else if (e.key === 'ArrowRight') video.currentTime = clamp(video.currentTime + 5)
        else if (e.key === 'j') video.currentTime = clamp(video.currentTime - 10)
        else if (e.key === 'l') video.currentTime = clamp(video.currentTime + 10)
        else if (e.key >= '0' && e.key <= '9' && video.duration)
          video.currentTime = (Number(e.key) / 10) * video.duration
        else if (e.key === ',') step(-1)
        else if (e.key === '.') step(1)
        else if (e.key === '<') setRate(-1)
        else if (e.key === '>') setRate(1)
        else handled = false
      }

      if (handled) e.preventDefault() // suppress native double-handling + page scroll
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [seekable])

  const retry = () => {
    setError(null)
    if (isLive) {
      setMode('mpegts') // give the low-latency transport another go
      setRetryCount(0)
    }
    setAttempt(a => a + 1) // re-run the playback effect with fresh engine state
  }

  const restart = () => {
    resumeRef.current = 0
    clearResume(url)
    setResumeToast(0)
    const v = videoRef.current
    if (v) {
      try { v.currentTime = 0 } catch { /* ignore */ }
      v.play().catch(() => {})
    }
  }

  return (
    <Modal titleId="player-title" className="player" onClose={onClose}>
      <div className="player-head">
        <span className="player-title" id="player-title" dir="auto">
          {title}
        </span>
        {isLive && (
          <span className="player-mode" title="Active playback transport">
            {mode === 'mpegts' ? 'MPEG-TS' : 'HLS'}
          </span>
        )}
        {speed !== 1 && (
          <span className="player-mode" title="Playback speed">
            {speed}×
          </span>
        )}
        <button className="close-btn" aria-label="Close player" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="player-stage">
        <video ref={videoRef} controls autoPlay playsInline />
        {resumeToast > 0 && (
          <div className="resume-toast" role="status">
            <span>Resumed from {fmtClock(resumeToast)}</span>
            <button type="button" onClick={restart}>
              Start over
            </button>
          </div>
        )}
        {error && (
          <div className="player-overlay">
            <div className="player-overlay-title">Playback problem</div>
            <div className="player-overlay-hint">
              The channel may use a codec the browser can't decode, or your single
              connection slot is busy elsewhere.
            </div>
            <button className="retry-btn" type="button" onClick={retry}>
              ↻ Retry
            </button>
          </div>
        )}
      </div>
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
