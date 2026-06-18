import { useEffect, useState } from 'react'
import * as api from './api.js'
import { useSeriesInfo } from './queries.js'
import { navigate } from './router.js'
import { useWatched } from './watched.js'
import Player from './Player.jsx'
import Thumb from './components/Thumb.jsx'
import DownloadButton from './components/DownloadButton.jsx'

// Full-page season/episode picker (route /app/series/:id). Loads series info via
// TanStack Query (cached), lets the user pick a season, lists its episodes, and
// plays the chosen one — owning its own Player. Tracks watched episodes.
export default function SeriesPage({ seriesId }) {
  const { data: info, isLoading, error } = useSeriesInfo(seriesId)
  const [season, setSeason] = useState(null)
  const [playing, setPlaying] = useState(null)
  const watched = useWatched()

  // Name/cover/plot come from get_series_info so deep-links work without the
  // catalog item that was clicked.
  const name = info?.info?.name || info?.info?.title || 'Series'
  const seasons = info ? Object.keys(info.episodes || {}) : []
  const episodes = info?.episodes?.[season] || []
  const plot = info?.info?.plot
  const cover = info?.info?.cover

  // Watched progress for the current season (drives the "mark season" control).
  const seenCount = episodes.filter((e) => watched.has(e.id)).length
  const allSeen = episodes.length > 0 && seenCount === episodes.length

  // Select the first season once info loads.
  useEffect(() => {
    if (seasons.length && !season) setSeason(seasons[0])
  }, [seasons, season])

  function play(ep) {
    watched.mark(ep.id) // playing an episode marks it watched
    setPlaying({
      kind: 'series',
      url: api.seriesEpisodeUrl(ep.id, ep.container_extension),
      title: `${name} — S${String(season).padStart(2, '0')}E${String(
        ep.episode_num,
      ).padStart(2, '0')}`,
    })
  }

  return (
    <div className="series-page">
      <div className="player-head">
        <button className="series-back" onClick={() => navigate('/app')}>
          ← Back
        </button>
        <span className="player-title" dir="auto">
          {name}
        </span>
      </div>

      {error && <div className="badge err pad">Error loading episodes</div>}
      {isLoading && <div className="muted pad">Loading episodes…</div>}

      {info && (
        <div className="series-body">
          <div className="series-meta">
            {cover && (
              <img className="series-cover" src={cover} alt="" loading="lazy" />
            )}
            {plot && (
              <p className="series-plot" dir="auto">
                {plot}
              </p>
            )}
          </div>

          <div className="season-tabs">
            {seasons.map((s) => {
              const eps = info.episodes[s] || []
              const seen = eps.filter((e) => watched.has(e.id)).length
              return (
                <button
                  key={s}
                  className={s === season ? 'season active' : 'season'}
                  onClick={() => setSeason(s)}
                >
                  Season {s}
                  {eps.length > 0 && (
                    <span className="season-count">
                      {' '}
                      {seen}/{eps.length}
                    </span>
                  )}
                </button>
              )
            })}
            {seasons.length === 0 && (
              <span className="muted">No episodes listed for this series.</span>
            )}
          </div>

          {episodes.length > 0 && (
            <div className="season-actions">
              <span className="muted">
                {seenCount}/{episodes.length} watched
              </span>
              <button
                className="season-mark"
                onClick={() =>
                  watched.setMany(
                    episodes.map((e) => e.id),
                    !allSeen,
                  )
                }
              >
                {allSeen ? 'Mark season unwatched' : 'Mark season watched'}
              </button>
            </div>
          )}

          <div className="episode-grid">
            {episodes.map((ep) => {
              const epExt = ep.container_extension || 'mp4'
              const epName = `${name} S${String(season).padStart(2, '0')}E${String(
                ep.episode_num,
              ).padStart(2, '0')}`
              const seen = watched.has(ep.id)
              const epImg = ep.info?.movie_image || cover
              return (
                <button
                  key={ep.id}
                  className={seen ? 'card ep-card watched' : 'card ep-card'}
                  onClick={() => play(ep)}
                  aria-label={`Play ${epName}`}
                >
                  <DownloadButton
                    className="card-dl"
                    href={api.seriesEpisodeUrl(ep.id, epExt)}
                    name={epName}
                    ext={epExt}
                    label={`Download ${epName}`}
                  />
                  <span
                    className={seen ? 'ep-check on' : 'ep-check'}
                    role="button"
                    tabIndex={0}
                    aria-label={seen ? 'Mark unwatched' : 'Mark watched'}
                    aria-pressed={seen}
                    onClick={(e) => {
                      e.stopPropagation()
                      watched.toggle(ep.id)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        e.stopPropagation()
                        watched.toggle(ep.id)
                      }
                    }}
                  >
                    {seen ? '✓' : '○'}
                  </span>
                  <div className="thumb ep-thumb">
                    <Thumb src={epImg} kind="series" />
                    <span className="ep-num-overlay">{ep.episode_num}</span>
                    <span className="ep-play-overlay">▶</span>
                    {ep.info?.duration && (
                      <span className="ep-dur-badge">{ep.info.duration}</span>
                    )}
                  </div>
                  <span className="card-name ep-card-name" dir="auto">
                    {ep.title || `Episode ${ep.episode_num}`}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {playing && (
        <Player
          kind={playing.kind}
          url={playing.url}
          title={playing.title}
          onClose={() => setPlaying(null)}
        />
      )}
    </div>
  )
}
