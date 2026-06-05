// Build-time prerender entry (vite-prerender-plugin). Renders ONLY the landing
// to a static HTML string that gets baked into #root of dist/index.html, so
// crawlers and social scrapers see full content with no JS. We deliberately do
// not render the full <App/> here — that would drag in the query persister,
// players and localStorage, none of which are safe or wanted at build time.
import { renderToString } from 'react-dom/server'
import Landing from './Landing.jsx'

export async function prerender() {
  return { html: renderToString(<Landing />) }
}
