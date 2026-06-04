import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { Readable } from 'node:stream'
import { handleApi, handleStream } from './shared/proxy.js'

// ---------------------------------------------------------------------------
// Dev adapter for the shared proxy core (shared/proxy.js).
//
// The app is GENERIC: it carries no provider credentials. Each request from the
// browser brings its own `__base` (provider URL) + username/password straight
// from the user's localStorage. This middleware just bridges Node's req/res to
// the runtime-agnostic Web `Request`/`Response` handlers — the exact same core
// that runs as a Cloudflare Pages Function in production (functions/).
// ---------------------------------------------------------------------------
function iptvProxy(env) {
  return {
    name: 'iptv-proxy',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = req.url.split('?')[0]
        let handler
        if (pathname.startsWith('/api/')) handler = handleApi
        else if (pathname.startsWith('/stream/')) handler = handleStream
        else return next()

        try {
          const fullUrl =
            'http://' + (req.headers.host || 'localhost') + req.url
          const request = new Request(fullUrl, {
            method: req.method,
            headers: req.headers, // forwards Range for VOD seeking
          })
          const response = await handler(request, env)

          res.statusCode = response.status
          response.headers.forEach((value, key) => res.setHeader(key, value))
          if (response.body) {
            Readable.fromWeb(response.body).pipe(res)
          } else {
            res.end()
          }
        } catch (err) {
          res.statusCode = 502
          res.end(`proxy error: ${err.message}`)
        }
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  // Only non-secret config now (e.g. optional ALLOWED_HOSTS). No provider creds.
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [react(), iptvProxy(env)],
    server: {
      host: true,
      port: 5173,
    },
  }
})
