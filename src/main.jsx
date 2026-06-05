import React from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { queryClient, persister } from './queryClient.js'
import { credsBuster } from './creds.js'
import App from './App.jsx'
import './styles.css'

const tree = (
  <React.StrictMode>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        maxAge: 24 * 60 * 60 * 1000, // survive overnight
        // Scope the persisted cache to the logged-in account: switching users
        // (different url+username) busts it so A's catalog never shows for B.
        buster: `${import.meta.env.VITE_CACHE_BUSTER ?? '1'}:${credsBuster()}`,
      }}
    >
      <App />
      <ReactQueryDevtools initialIsOpen={false} />
    </PersistQueryClientProvider>
  </React.StrictMode>
)

// `/` is prerendered (the landing is baked into #root), so hydrate to reuse
// that markup. Every other route was served the same shell as an SPA fallback
// with no matching tree — discard the markup and render fresh to avoid a
// hydration mismatch.
const root = document.getElementById('root')
if (window.location.pathname === '/' && root.firstChild) {
  hydrateRoot(root, tree)
} else {
  createRoot(root).render(tree)
}

// Register the PWA service worker — production only, so it never interferes
// with Vite's dev server / HMR. It caches just the static shell (see public/sw.js).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
