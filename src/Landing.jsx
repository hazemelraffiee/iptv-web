import Logo from './components/Logo.jsx'
import { navigate } from './router.js'

// Public, indexable marketing page shown at `/`. Pure & SSR-safe (no browser
// globals at render, no localStorage, no player libs) so it is prerendered to
// static HTML at build time (src/prerender.jsx). CTAs are real <a href> for
// crawlers but intercept left-clicks for instant client-side navigation.
function go(e, path) {
  // Let modifier / middle clicks open a new tab natively.
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
  e.preventDefault()
  navigate(path)
}

const FEATURES = [
  {
    icon: '📺',
    title: 'Live TV',
    body: 'Every channel from your provider, with a now/next EPG guide while you watch.',
  },
  {
    icon: '🎬',
    title: 'Movies & Series',
    body: 'Browse your full VOD catalog with posters, plots, seasons and episodes.',
  },
  {
    icon: '★',
    title: 'Favorites',
    body: 'Star anything across Live, Movies and Series and jump back in a tap.',
  },
  {
    icon: '🔒',
    title: 'Private by design',
    body: 'Your provider credentials live only in your browser — never on our servers.',
  },
  {
    icon: '⚡',
    title: 'Fast & cached',
    body: 'Catalogs are cached locally so browsing stays instant between sessions.',
  },
  {
    icon: '📱',
    title: 'Any device',
    body: 'A responsive player that works on desktop, tablet and phone — nothing to install.',
  },
]

const STEPS = [
  {
    n: '1',
    title: 'Enter your provider',
    body: 'Paste your Xtream Codes URL, username and password. They stay in this browser.',
  },
  {
    n: '2',
    title: 'Browse your catalog',
    body: 'Live, Movies and Series load instantly with search, categories and favorites.',
  },
  {
    n: '3',
    title: 'Press play',
    body: 'Stream securely through our proxy — HLS with an automatic MPEG-TS fallback.',
  },
]

export default function Landing() {
  return (
    <div className="lp">
      <div className="lp-glow" aria-hidden="true" />

      <header className="lp-nav">
        <a href="/" className="lp-brand" onClick={(e) => go(e, '/')}>
          <Logo />
        </a>
        <nav className="lp-nav-links">
          <a href="#features">Features</a>
          <a href="#how">How it works</a>
        </nav>
        <a
          href="/login"
          className="btn btn-ghost"
          onClick={(e) => go(e, '/login')}
        >
          Log in
        </a>
      </header>

      <section className="lp-hero">
        <span className="lp-eyebrow">Bring your own provider</span>
        <h1 className="lp-title">
          Your IPTV, <span className="grad-text">beautifully watchable</span>.
        </h1>
        <p className="lp-sub">
          IPTVibe is a fast, private player for any Xtream Codes panel. No
          accounts, no installs — just your provider details and a polished way
          to watch Live TV, Movies and Series anywhere.
        </p>
        <div className="lp-cta">
          <a
            href="/login"
            className="btn btn-primary"
            onClick={(e) => go(e, '/login')}
          >
            Get started
          </a>
          <a href="#how" className="btn btn-ghost">
            How it works
          </a>
        </div>

        {/* Decorative product preview — purely presentational. */}
        <div className="lp-preview" aria-hidden="true">
          <div className="lp-preview-bar">
            <Logo className="sm" />
            <span className="lp-preview-tabs">
              <span className="on">Live TV</span>
              <span>Movies</span>
              <span>Series</span>
            </span>
          </div>
          <div className="lp-preview-grid">
            {Array.from({ length: 8 }).map((_, i) => (
              <div className="lp-preview-card" key={i} />
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section" id="features">
        <h2 className="lp-h2">Everything your panel offers — done right</h2>
        <div className="lp-features">
          {FEATURES.map((f) => (
            <div className="lp-feature" key={f.title}>
              <span className="lp-feature-icon">{f.icon}</span>
              <h3>{f.title}</h3>
              <p>{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="lp-section" id="how">
        <h2 className="lp-h2">Watching takes three steps</h2>
        <div className="lp-steps">
          {STEPS.map((s) => (
            <div className="lp-step" key={s.n}>
              <span className="lp-step-n">{s.n}</span>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="lp-band">
        <h2 className="lp-h2">Ready to watch?</h2>
        <p className="lp-sub">
          Connect your provider in seconds. Everything stays in your browser.
        </p>
        <a
          href="/login"
          className="btn btn-primary"
          onClick={(e) => go(e, '/login')}
        >
          Get started
        </a>
      </section>

      <footer className="lp-footer">
        <Logo className="sm" />
        <p className="lp-fine">
          IPTVibe is a player, not a content provider. It ships no channels and
          no credentials — you supply your own Xtream Codes provider. Your URL,
          username and password are stored only in this browser and are sent
          per-request to stream; we keep no accounts and no server-side copy.
        </p>
        <div className="lp-footer-links">
          <a href="#features" onClick={(e) => go(e, '/')}>
            Features
          </a>
          <a href="/login" onClick={(e) => go(e, '/login')}>
            Log in
          </a>
        </div>
      </footer>
    </div>
  )
}
