# IPTV Web

[![React](https://img.shields.io/badge/React-18-149ECA?logo=react&logoColor=white)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white)](https://vitejs.dev)
[![TanStack Query](https://img.shields.io/badge/TanStack_Query-5-FF4154?logo=reactquery&logoColor=white)](https://tanstack.com/query)
[![Cloudflare Pages](https://img.shields.io/badge/Cloudflare_Pages-Functions-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/pages/functions/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](#contributing)

A small React + Vite app to browse and play **any** Xtream Codes IPTV
subscription (Live TV / Movies / Series) in the browser. It's **generic and
multi-user**: each visitor enters their own provider URL + username/password on
a login screen; credentials live only in **that browser's `localStorage`** and
are never stored server-side. Deployable to **Cloudflare Pages**.

> **Bring your own provider.** This project ships no credentials and no provider
> URLs — you connect to whatever Xtream-compatible panel you already subscribe
> to. It's a player, not a service.

## Contents

- [Features](#features)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Setup (dev)](#setup-dev)
- [Deploy to Cloudflare Pages](#deploy-to-cloudflare-pages)
- [Security](#security)
- [Contributing](#contributing)
- [Notes / limitations](#notes--limitations)
- [License](#license)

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
- **RTL-aware UI** for Arabic titles, responsive layout, loading skeletons, and
  keyboard-accessible cards with focus-trapped modals.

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

Both runtimes expose global `fetch()`, Web Streams, and `Request`/`Response`, so
the core is shared with **zero forks**. Keep it that way (see
[Contributing](#contributing)).

### Why proxy the media bytes too?

Cloudflare Pages serves **HTTPS**, but Xtream providers/CDNs are usually
**HTTP-only** (their HTTPS port is self-signed). An HTTPS page fetching
`http://host:8080` is blocked as **mixed content** — unfixable in pure frontend
JS. So the proxy makes the HTTP hop server-side, and HLS manifests are rewritten
so **every** segment + nested playlist is fetched back through the proxy
(`/stream/seg`). VOD/series are streamed through range-aware (seeking works).

> Trade-off: on Pages, **all media bytes flow through the edge Function**. Fine
> for personal/small use — watch Cloudflare bandwidth/request limits at scale.

## Tech stack

| Concern        | Choice                                              |
| -------------- | --------------------------------------------------- |
| UI             | React 18                                            |
| Build / dev    | Vite 5                                              |
| Data / caching | TanStack Query 5 (+ localStorage persistence)       |
| Live playback  | hls.js, with mpegts.js fallback                     |
| Proxy core     | Plain JS on Web `fetch` / Streams (runtime-agnostic)|
| Hosting        | Cloudflare Pages + Pages Functions                  |
| Local prod run | Wrangler (`wrangler pages dev`)                     |

No backend database, no server-side state — the proxy is a stateless forwarder.

## Project structure

```
shared/proxy.js          # the heart: handleApi/handleStream, manifest rewrite,
                         #   SSRF + path guards, base64url helpers (runtime-agnostic)
functions/
  api/[[path]].js        # CF Pages Function → /api/*   → shared core
  stream/[[path]].js     # CF Pages Function → /stream/* → shared core
public/_routes.json      # routes /api/* & /stream/* to Functions; rest is static
vite.config.js           # dev adapter: Node middleware → shared core
src/
  creds.js               # localStorage creds + per-account cache buster
  api.js                 # Xtream client; appends creds + __base to every request
  Login.jsx              # credential entry; validates before storing
  App.jsx                # creds gate, tabs, browser grid, logout
  Player.jsx             # HLS → MPEG-TS fallback, EPG panel
  SeriesModal.jsx        # season/episode picker
  queries.js queryKeys.js queryClient.js   # TanStack Query wiring
  favorites.js hooks/ components/ styles.css
```

## Setup (dev)

```bash
npm install
npm run dev
```

Open http://localhost:5173, enter your provider URL / username / password.

(`.env` only holds non-secret config — a cache buster and an optional
`ALLOWED_HOSTS`. There are no provider credentials in config; copy
`.env.example` if you want to tweak them.)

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

Found a vulnerability? Please open an issue (or a private security advisory on
GitHub) rather than a public PR with exploit details.

## Contributing

Contributions are very welcome — bug reports, feature ideas, and PRs all help. 🙌

**Good first issues:** broader codec support hints, more provider quirks handled
in the proxy, UI/accessibility polish, tests, and docs.

### Workflow

1. **Fork** the repo and create a branch: `git checkout -b feat/short-description`.
2. Run it locally (`npm install && npm run dev`) and test your change against a
   provider you control. For the production path, also try `npm run pages:dev`.
3. Keep PRs focused; describe **what** changed and **why**, with before/after
   notes or screenshots for UI work.
4. Open the PR against `main`.

### Ground rules (please read before touching the proxy)

- **One core, two runtimes.** `shared/proxy.js` must run unchanged as both Node
  (Vite) and Workers (Pages Functions) code. Use only Web-standard globals
  (`fetch`, `Request`/`Response`, `URL`, Web Streams, `TextEncoder`, `btoa`/
  `atob`). No Node-only or Worker-only APIs in the shared file.
- **Don't weaken the guards.** The SSRF block, method/path allow-list, and
  `ALLOWED_HOSTS` are security-critical. If a change touches them, explain the
  threat model in the PR.
- **Never commit credentials or a real provider URL.** They belong in the
  browser at runtime, not in the repo. `.env` is gitignored — keep it that way.
- **Match the surrounding style.** 2-space indent, single quotes, no semicolons
  (the existing Prettier-ish convention), and the same comment density — these
  files lean on short explanatory comments.

### Sanity-checking the proxy core

The core is plain JS with no DOM dependency, so you can exercise it directly in
Node (18+). For example, confirm the guards still reject private hosts:

```bash
node --input-type=module -e "
import { handleApi, b64urlEncode } from './shared/proxy.js'
const b = b64urlEncode('http://127.0.0.1:8080')
const r = await handleApi(new Request('http://app/api/player_api.php?__base='+b))
console.log('private host →', r.status)   // expect 403
"
```

PRs that change `shared/proxy.js` should include a note on how you verified the
SSRF / allow-list behavior still holds.

## Notes / limitations

- **Connection limit**: most subscriptions allow few concurrent streams. Close
  one player before opening another.
- **Playback formats**: live tries HLS (`.m3u8`) then falls back to raw MPEG-TS
  (`.ts`); movies/episodes play as `.mp4`. Some channels use codecs (HEVC) or
  containers (`.mkv`/`.avi`) the browser can't decode — those show a playback
  error (would need server-side transcoding).
- **CORS**: works whether or not the provider sends CORS headers, because the
  **proxy** (not the browser) makes the upstream call.

## License

Released under the [MIT License](./LICENSE). You're free to use, modify, and
distribute it — attribution appreciated, no warranty provided.
