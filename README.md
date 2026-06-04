# IPTV Web

A small React + Vite app to browse and play **any** Xtream Codes IPTV
subscription (Live TV / Movies / Series) in the browser. It's **generic and
multi-user**: each visitor enters their own provider URL + username/password on
a login screen; credentials live only in **that browser's `localStorage`** and
are never stored server-side. Deployable to **Cloudflare Pages**.

## Features

- **Live TV / Movies / Series** with category sidebar, poster grid, and search.
- **Player**: HLS (hls.js) with automatic fallback to raw MPEG-TS (mpegts.js)
  for live channels, plus a now/next EPG panel.
- **Series**: season/episode picker with cover art and plot.
- **Favorites**: per-tab, stored in `localStorage` (a virtual ★ category).
- **Heavy caching** via TanStack Query — the catalog is cached for the session
  and persisted to `localStorage` (scoped per account), so revisiting categories
  and reloading are instant. EPG is the deliberate exception (short-lived, never
  persisted). Hover-prefetch warms categories and series.
- **Global search** across all channels/movies/series in a tab.
- **Multi-user**: log in / log out; switching accounts clears the previous
  account's cached catalog.

## How it works

The browser only ever talks to **relative paths** on its own origin
(`/api/...`, `/stream/...`). A small **proxy** forwards those to the user's
provider. The credentials ride along **per request** (from localStorage) — the
provider URL as `__base` (base64url), plus username/password — so nothing is
stored on the server.

```
browser ─/api/player_api.php?…&username&password&__base=<b64>─► proxy ─► provider
browser ─/stream/play?type=live&id=…&u&p&__base=<b64>────────► proxy ─► provider
manifest segments ─/stream/seg?u=<b64url(abs url)>───────────► proxy ─► CDN
```

One **shared core** (`shared/proxy.js`) implements the proxy; two thin adapters
host it, verbatim:

- **Dev** — a custom middleware in `vite.config.js` (Node).
- **Prod** — Cloudflare **Pages Functions** in `functions/` (Workers).

### Why proxy the media bytes too?

Cloudflare Pages serves **HTTPS**, but Xtream providers/CDNs are usually
**HTTP-only** (their HTTPS port is self-signed). An HTTPS page fetching
`http://host:8080` is blocked as **mixed content** — unfixable in pure frontend
JS. So the proxy makes the HTTP hop server-side, and HLS manifests are rewritten
so **every** segment + nested playlist is fetched back through the proxy
(`/stream/seg`). VOD/series are streamed through range-aware (seeking works).

> Trade-off: on Pages, **all media bytes flow through the edge Function**. Fine
> for personal/small use — watch Cloudflare bandwidth/request limits at scale.

## Setup (dev)

```bash
npm install
npm run dev
```

Open http://localhost:5173, enter your provider URL / username / password.

(`.env` only holds non-secret config — a cache buster and an optional
`ALLOWED_HOSTS`. There are no provider credentials in config.)

## Deploy to Cloudflare Pages

```bash
npm run build                 # → dist/ (static) + functions/ deployed alongside
npx wrangler pages deploy dist
```

`public/_routes.json` routes `/api/*` and `/stream/*` to the Functions and
serves everything else as static assets. `wrangler.toml` sets the project name
and output dir.

### Prod-shape local testing

```bash
npm run build
npm run pages:dev             # wrangler pages dev dist — exercises the Functions
```

> Note: local wrangler serves over HTTP, so it validates the **Function logic**,
> not the HTTPS mixed-content fix (that's inherent to real Pages hosting).

## Security

The proxy is a stateless forwarder with always-on, in-core guards
(`shared/proxy.js`):

- **SSRF guard** — refuses `__base`/segment hosts that are localhost or
  private/reserved IP literals (`127.*`, `10.*`, `192.168.*`, `172.16–31.*`,
  `169.254.*`, `::1`, ULA/link-local), on every redirect hop.
- **Method/path allow-list** — GET only; `/api` limited to `player_api.php` &
  `xmltv.php`; `/stream/play` constrained to the `live|movie|series` enum.
- **Optional `ALLOWED_HOSTS`** — comma-separated hostnames; when set, the proxy
  only forwards to those hosts. Set it as a **Pages env var** in production.

For any **public** deploy, also gate the site with **Cloudflare Access**
(Zero-Trust, no code) so only authorized users can reach the proxy, and consider
a WAF rate-limit rule. Note that **localStorage creds are readable by page JS**
(XSS) — keep the app free of third-party scripts.

## Notes / limitations

- **Connection limit**: most subscriptions allow few concurrent streams. Close
  one player before opening another.
- **Playback formats**: live tries HLS (`.m3u8`) then falls back to raw MPEG-TS
  (`.ts`); movies/episodes play as `.mp4`. Some channels use codecs (HEVC) or
  containers (`.mkv`/`.avi`) the browser can't decode — those show a playback
  error (would need server-side transcoding).
- **CORS**: works whether or not the provider sends CORS headers, because the
  **proxy** (not the browser) makes the upstream call.
