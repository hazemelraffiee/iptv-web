// Download control for a movie / episode. Renders a same-origin `<a download>`
// at the proxied /stream/play URL — movies & series stream straight through as
// a progressive file, so the browser saves it instead of playing. Stops click
// propagation so it doesn't also fire the surrounding card/row play handler.
//
// Note: like playback, the bytes flow through the edge proxy (see README's
// bandwidth trade-off) — we don't expose the provider URL to the browser.
function safeName(name, ext) {
  const base = (name || 'download').replace(/[\\/:*?"<>|]+/g, '_').trim()
  return ext ? `${base}.${ext}` : base
}

export default function DownloadButton({ href, name, ext, label, className = '' }) {
  if (!href) return null
  return (
    <a
      className={`dl-btn ${className}`.trim()}
      href={href}
      download={safeName(name, ext)}
      onClick={(e) => e.stopPropagation()}
      title="Download"
      aria-label={label || `Download ${name}`}
    >
      <svg
        viewBox="0 0 24 24"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 3v11m0 0l-4-4m4 4l4-4M5 20h14" />
      </svg>
    </a>
  )
}
