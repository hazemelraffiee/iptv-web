import { useEffect } from 'react'

// Per-route document head. Sets the title and — crucially — injects a
// `<meta name="robots" content="noindex">` on the private routes (/login,
// /app) while leaving the public landing (/) indexable. Google executes JS, so
// the dynamic tag is honored; robots.txt Disallow is the non-JS backstop.
const TITLES = {
  '/': 'IPTVibe — Watch your IPTV anywhere',
  '/login': 'Log in · IPTVibe',
  '/app': 'IPTVibe',
}

export function useHead(path) {
  useEffect(() => {
    document.title = TITLES[path] ?? TITLES['/app']

    const SEL = 'meta[name="robots"][data-dynamic]'
    let tag = document.head.querySelector(SEL)
    if (path !== '/') {
      if (!tag) {
        tag = document.createElement('meta')
        tag.setAttribute('name', 'robots')
        tag.setAttribute('data-dynamic', '')
        document.head.appendChild(tag)
      }
      tag.setAttribute('content', 'noindex, nofollow')
    } else if (tag) {
      tag.remove() // landing stays indexable
    }
  }, [path])
}
