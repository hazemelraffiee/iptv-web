import React from 'react'
import { createRoot } from 'react-dom/client'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { queryClient, persister } from './queryClient.js'
import { credsBuster } from './creds.js'
import App from './App.jsx'
import './styles.css'

createRoot(document.getElementById('root')).render(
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
  </React.StrictMode>,
)
