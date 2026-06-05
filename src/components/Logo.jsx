// IPTVibe wordmark — a glowing gradient play-tile + the name. Used in the
// header, the login card, and the landing top bar. Pure/presentational and
// SSR-safe (no hooks, no browser globals) so it can be prerendered.
//
// Scale the whole lockup by setting font-size via a class (e.g. `lg`): the SVG
// mark is sized in `em`, so it tracks the text.
export default function Logo({ className = '', markOnly = false }) {
  return (
    <span className={`logo ${className}`.trim()} aria-label="IPTVibe">
      <svg
        className="logo-mark"
        width="1.5em"
        height="1.5em"
        viewBox="0 0 32 32"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="ivb-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#4f8cff" />
            <stop offset="1" stopColor="#a855f7" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="28" height="28" rx="8" fill="url(#ivb-grad)" />
        <path d="M13 11l8 5-8 5z" fill="#fff" />
      </svg>
      {!markOnly && (
        <span className="logo-word">
          IPTV<span className="logo-word-accent">ibe</span>
        </span>
      )}
    </span>
  )
}
