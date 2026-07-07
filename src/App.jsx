import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import * as api from './api.js'
import {
  FAV_CAT,
  useAccount,
  useCategories,
  useStreams,
  useAllStreams,
  prefetchStreams,
  prefetchSeriesInfo,
} from './queries.js'
import { useDebounce } from './hooks/useDebounce.js'
import Thumb from './components/Thumb.jsx'
import Logo from './components/Logo.jsx'
import DownloadButton from './components/DownloadButton.jsx'
import Player from './Player.jsx'
import SeriesPage from './SeriesPage.jsx'
import Login from './Login.jsx'
import Landing from './Landing.jsx'
import { useFavorites, favId } from './favorites.js'
import { useCreds, clearCreds, QUERY_CACHE_KEY } from './creds.js'
import { useRoute, navigate, replace, toUrl } from './router.js'
import { useHead } from './hooks/useHead.js'

const TABS = [
  { key: 'live', label: '📺 Live TV' },
  { key: 'movies', label: '🎬 Movies' },
  { key: 'series', label: '📡 Series' },
]

export default function App() {
  const creds = useCreds()
  const path = useRoute()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState('live')
  useHead(path)

  // Route guards run as a side effect — never navigate during render. The
  // public landing (/) is always allowed; /login bounces to /app once creds
  // exist; any in-app route bounces to /login without creds.
  useEffect(() => {
    if (path === '/login' && creds) replace('/app')
    else if (path !== '/' && path !== '/login' && !creds) replace('/login')
  }, [path, creds])

  // PWA launch marker: the manifest's start_url is static (/?app=1), so route
  // the install based on auth state — authed users land in the player, everyone
  // else stays on the landing page with a clean / URL. Runs once on launch.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search)
    if (!p.has('app')) return
    if (creds) replace('/app')
    else window.history.replaceState(null, '', toUrl('/')) // strip marker, stay on landing
  }, []) // run once on launch


  function logout() {
    clearCreds()
    queryClient.clear() // drop in-memory cache
    try {
      localStorage.removeItem(QUERY_CACHE_KEY) // drop persisted catalog
    } catch {
      /* ignore */
    }
    navigate('/')
  }

  if (path === '/') return <Landing />
  // While the guard effect redirects, render nothing to avoid a flash of the
  // wrong screen (login form when already authed, or catalog when not).
  if (path === '/login') return creds ? null : <Login />
  if (!creds) return null
  // A series sub-route (/app/series/:id) renders the full Series page in place
  // of the catalog grid; everything else is the normal tabbed browser.
  const seriesId = path.match(/^\/app\/series\/(.+)$/)?.[1] ?? null
  return (
    <Authed tab={tab} setTab={setTab} onLogout={logout} seriesId={seriesId} />
  )
}

function Authed({ tab, setTab, onLogout, seriesId }) {
  const { data: account, error: accountErr } = useAccount()

  return (
    <div className="app">
      <Header account={account} accountErr={accountErr} onLogout={onLogout} />
      <nav className="tabs">
        {TABS.map((t) => (
          <button
            key={t.key}
            className={t.key === tab ? 'tab active' : 'tab'}
            onClick={() => {
              if (seriesId) navigate('/app') // leave the series page back to the grid
              setTab(t.key)
            }}
          >
            {t.label}
          </button>
        ))}
      </nav>
      {seriesId ? <SeriesPage seriesId={seriesId} /> : <Browser kind={tab} />}
    </div>
  )
}

function Header({ account, accountErr, onLogout }) {
  const info = account?.user_info
  const exp = info?.exp_date
    ? new Date(Number(info.exp_date) * 1000).toLocaleDateString()
    : '—'
  return (
    <header className="header">
      <Logo />
      {accountErr && <span className="badge err">offline</span>}
      {info && (
        <div className="account">
          <span className={`badge ${info.status === 'Active' ? 'ok' : 'err'}`}>
            {info.status}
          </span>
          <span className="muted hide-sm">{info.username}</span>
          <span className="muted hide-sm">expires {exp}</span>
          <span className="muted hide-sm">
            {info.active_cons}/{info.max_connections} conn
          </span>
        </div>
      )}
      <button className="logout-btn" onClick={onLogout} title="Log out">
        Log out
      </button>
    </header>
  )
}

function Browser({ kind }) {
  const queryClient = useQueryClient()
  const favs = useFavorites(kind)

  const [activeCat, setActiveCat] = useState(null)
  const [search, setSearch] = useState('')
  const [catSearch, setCatSearch] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [playing, setPlaying] = useState(null)

  const debouncedSearch = useDebounce(search, 200)
  const searching = debouncedSearch.trim().length >= 2

  const { data: cats = [], isLoading: catsLoading } = useCategories(kind)
  const { data: streamData, isLoading: streamsLoading } = useStreams(kind, activeCat)
  const { data: allData, isLoading: allLoading } = useAllStreams(kind, searching)

  // Reset per-tab UI state when switching tabs.
  useEffect(() => {
    setActiveCat(null)
    setSearch('')
    setCatSearch('')
    setSidebarOpen(false)
  }, [kind])

  // Auto-select the first category once categories load.
  useEffect(() => {
    if (activeCat == null && cats.length) setActiveCat(cats[0].category_id)
  }, [cats, activeCat])

  const onFav = activeCat === FAV_CAT

  // Source list: global search results > favorites > active category streams.
  const catItems = onFav ? favs.list : streamData ?? []
  const sourceItems = searching ? allData ?? [] : catItems

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase()
    if (q.length < 2) return sourceItems
    return sourceItems.filter((i) =>
      (i.name || i.title || '').toLowerCase().includes(q),
    )
  }, [sourceItems, debouncedSearch])

  const loading = searching
    ? allLoading
    : onFav
      ? false
      : streamsLoading || (activeCat == null && catsLoading)

  const visibleCats = useMemo(() => {
    const q = catSearch.trim().toLowerCase()
    if (!q) return cats
    return cats.filter((c) => (c.category_name || '').toLowerCase().includes(q))
  }, [cats, catSearch])

  function openItem(item) {
    if (kind === 'live') {
      setPlaying({ kind: 'live', streamId: item.stream_id, title: item.name })
    } else if (kind === 'movies') {
      setPlaying({
        kind: 'movie',
        url: api.vodStreamUrl(item.stream_id, item.container_extension || 'mp4'),
        title: item.name,
      })
    } else {
      navigate('/app/series/' + item.series_id) // open the dedicated Series page
    }
  }

  return (
    <div className="browser" data-sidebar-open={sidebarOpen || undefined}>
      {sidebarOpen && (
        <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />
      )}
      <aside className="sidebar">
        <input
          className="cat-search"
          placeholder="Filter categories…"
          aria-label="Filter categories"
          value={catSearch}
          onChange={(e) => setCatSearch(e.target.value)}
        />
        <button
          className={onFav ? 'cat fav active' : 'cat fav'}
          onClick={() => {
            setActiveCat(FAV_CAT)
            setSidebarOpen(false)
          }}
        >
          ★ Favorites{favs.list.length ? ` (${favs.list.length})` : ''}
        </button>
        <div className="cat-sep" />
        {visibleCats.map((c) => (
          <button
            key={c.category_id}
            dir="auto"
            className={c.category_id === activeCat ? 'cat active' : 'cat'}
            onClick={() => {
              setActiveCat(c.category_id)
              setSidebarOpen(false)
            }}
            onMouseEnter={() => prefetchStreams(queryClient, kind, c.category_id)}
            title={c.category_name}
          >
            {c.category_name}
          </button>
        ))}
        {visibleCats.length === 0 && !catsLoading && (
          <div className="muted pad">No categories</div>
        )}
      </aside>

      <main className="content">
        <div className="content-head">
          <button
            className="hamburger"
            aria-label="Toggle categories"
            onClick={() => setSidebarOpen((v) => !v)}
          >
            ☰
          </button>
          <input
            className="search"
            placeholder={`Search ${kind}…`}
            aria-label={`Search ${kind}`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {searching && (
          <div className="search-scope muted">
            Searching all {kind} — {filtered.length} result
            {filtered.length === 1 ? '' : 's'}
          </div>
        )}

        {loading ? (
          <SkeletonGrid kind={kind} />
        ) : (
          <div className="grid">
            {filtered.map((item) => (
              <Card
                key={favId(item)}
                item={item}
                kind={kind}
                isFav={favs.has(item)}
                onToggleFav={() => favs.toggle(item)}
                onOpen={() => openItem(item)}
                onPrefetch={() =>
                  kind === 'series' &&
                  prefetchSeriesInfo(queryClient, item.series_id)
                }
              />
            ))}
            {filtered.length === 0 && (
              <div className="empty-state">
                {searching ? (
                  <>
                    No results for “<strong>{debouncedSearch}</strong>”.
                  </>
                ) : onFav ? (
                  'No favorites yet — tap the ★ on any item.'
                ) : (
                  'This category appears to be empty.'
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {playing && (
        <Player
          kind={playing.kind}
          streamId={playing.streamId}
          url={playing.url}
          title={playing.title}
          onClose={() => setPlaying(null)}
        />
      )}
    </div>
  )
}

function SkeletonGrid({ kind }) {
  return (
    <div className="grid">
      {Array.from({ length: 12 }).map((_, i) => (
        <div className="card skeleton-card" key={i}>
          <div
            className={`thumb skeleton${kind !== 'live' ? ' thumb--portrait' : ''}`}
          />
          <div className="skeleton skeleton-line" />
        </div>
      ))}
    </div>
  )
}

function Card({ item, kind, isFav, onToggleFav, onOpen, onPrefetch }) {
  const name = item.name || item.title || 'Untitled'
  const icon = item.stream_icon || item.cover || item.cover_big
  const portrait = kind === 'movies' || kind === 'series'

  // Movies are a single progressive file → offer a direct download. Series are
  // a folder of episodes, so their download lives per-episode on the Series page.
  const ext = item.container_extension || 'mp4'
  const downloadUrl =
    kind === 'movies' ? api.vodStreamUrl(item.stream_id, ext) : null

  return (
    <button
      className="card"
      onClick={onOpen}
      onMouseEnter={onPrefetch}
      aria-label={name}
    >
      {downloadUrl && (
        <DownloadButton
          className="card-dl"
          href={downloadUrl}
          name={name}
          ext={ext}
          label={`Download ${name}`}
        />
      )}
      <span
        className={isFav ? 'star on' : 'star'}
        role="button"
        tabIndex={0}
        aria-label={isFav ? 'Remove favorite' : 'Add favorite'}
        aria-pressed={isFav}
        onClick={(e) => {
          e.stopPropagation()
          onToggleFav()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            e.stopPropagation()
            onToggleFav()
          }
        }}
      >
        {isFav ? '★' : '☆'}
      </span>
      <div className={portrait ? 'thumb thumb--portrait' : 'thumb'}>
        <Thumb src={icon} kind={kind} />
      </div>
      <span className="card-name" dir="auto">
        {name}
      </span>
    </button>
  )
}
