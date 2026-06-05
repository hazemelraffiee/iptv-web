import { useEffect, useState } from 'react'
import * as api from './api.js'
import { useSeriesInfo } from './queries.js'
import Modal from './components/Modal.jsx'
import DownloadButton from './components/DownloadButton.jsx'

// Season/episode picker. Loads series info via TanStack Query (cached), lets the
// user pick a season, lists its episodes, and plays the chosen one.
export default function SeriesModal({ series, onClose, onPlay }) {
  const { data: info, isLoading, error } = useSeriesInfo(series.series_id)
  const [season, setSeason] = useState(null)

  const name = series.name || series.title
  const seasons = info ? Object.keys(info.episodes || {}) : []
  const episodes = info?.episodes?.[season] || []
  const plot = info?.info?.plot
  const cover = info?.info?.cover || series.cover || series.cover_big

  // Select the first season once info loads.
  useEffect(() => {
    if (seasons.length && !season) setSeason(seasons[0])
  }, [seasons, season])

  function play(ep) {
    onPlay({
      kind: 'series',
      url: api.seriesEpisodeUrl(ep.id, ep.container_extension),
      title: `${name} — S${String(season).padStart(2, '0')}E${String(
        ep.episode_num,
      ).padStart(2, '0')}`,
    })
  }

  return (
    <Modal titleId="series-title" className="series-modal" onClose={onClose}>
      <div className="player-head">
        <span className="player-title" id="series-title" dir="auto">
          {name}
        </span>
        <button className="close-btn" aria-label="Close" onClick={onClose}>
          ✕
        </button>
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
            {seasons.map((s) => (
              <button
                key={s}
                className={s === season ? 'season active' : 'season'}
                onClick={() => setSeason(s)}
              >
                Season {s}
              </button>
            ))}
            {seasons.length === 0 && (
              <span className="muted">No episodes listed for this series.</span>
            )}
          </div>

          <ul className="episodes">
            {episodes.map((ep) => {
              const epExt = ep.container_extension || 'mp4'
              const epName = `${name} S${String(season).padStart(2, '0')}E${String(
                ep.episode_num,
              ).padStart(2, '0')}`
              return (
                <li key={ep.id} className="episode-row">
                  <button className="episode" onClick={() => play(ep)}>
                    <span className="ep-num">{ep.episode_num}</span>
                    <span className="ep-title" dir="auto">
                      {ep.title || `Episode ${ep.episode_num}`}
                    </span>
                    {ep.info?.duration && (
                      <span className="ep-dur">{ep.info.duration}</span>
                    )}
                    <span className="ep-play">▶</span>
                  </button>
                  <DownloadButton
                    className="ep-dl"
                    href={api.seriesEpisodeUrl(ep.id, epExt)}
                    name={epName}
                    ext={epExt}
                    label={`Download ${epName}`}
                  />
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </Modal>
  )
}
