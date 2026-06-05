# IPTVibe

[![React](https://img.shields.io/badge/React-18-149ECA?logo=react&logoColor=white)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white)](https://vitejs.dev)
[![TanStack Query](https://img.shields.io/badge/TanStack_Query-5-FF4154?logo=reactquery&logoColor=white)](https://tanstack.com/query)
[![Cloudflare Pages](https://img.shields.io/badge/Cloudflare_Pages-Functions-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/pages/functions/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](#contributing)

**IPTVibe** is a small React + Vite app to browse and play **any** Xtream Codes
IPTV subscription (Live TV / Movies / Series) in the browser. It's **generic and
multi-user**: each visitor enters their own provider URL + username/password on
a login screen; credentials live only in **that browser's `localStorage`** and
are never stored server-side. Deployable to **Cloudflare Pages**.

A public, indexable **landing page** lives at `/` (prerendered to static HTML at
build time); **Log in** routes to `/login` (the credentials form) and then to the
player at `/app`. The `/login` and `/app` routes are marked `noindex`.

**Live:** [iptvibe.elraffiee.com](https://iptvibe.elraffiee.com) (the previous
`iptv.elraffiee.com` 301-redirects there, path and query preserved).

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
- **Installable PWA**: "Add to Home Screen" to launch full-screen like a native
  app. A zero-dependency service worker caches only the static shell (never your
  credentials or media), and an install opens straight into the player when
  you're logged in. See [Installable (PWA)](#installable-pwa).

## How it works

The browser only ever talks to **relative paths** on its own origin
(`/api/...`, `/stream/...`). A small **proxy** forwards those to the user's
provider. The credentials ride along **per request** (from localStorage) — the
provider URL as `__base` (base64url), plus username/password — so nothing is
stored on the server.

```
browser ─/api/player_api.php?…&username&password&__base=<b64>─► proxy ─► provider
browser ─/stream/play?type=live&id=…&u&p&__base=<b64>────────► proxy ─► provider
manifest segments ─/stream/seg?u=<b64url(abs url)>&s=<hmac sig>► proxy ─► CDN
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
public/robots.txt        # allows /; disallows /login & /app
public/sitemap.xml       # lists / (the landing)
public/_redirects        # SPA fallback (/* → /index.html 200) for /login, /app
public/manifest.webmanifest  # PWA manifest (name, icons, start_url, standalone)
public/sw.js             # zero-dep service worker — caches static shell only
public/_headers          # no-cache on sw.js + manifest so deploys land promptly
public/icon-*.png apple-touch-icon.png   # PWA / home-screen icons (from favicon.svg)
src/
  creds.js               # localStorage creds + per-account cache buster
  api.js                 # Xtream client; appends creds + __base to every request
  router.js              # tiny history router (/, /login, /app) — no react-router
  Landing.jsx            # public, prerendered marketing page at /
  prerender.jsx          # build-time entry: renders <Landing> to static HTML
  Login.jsx              # credential entry; validates before storing
  App.jsx                # route gate, tabs, browser grid, logout
  Player.jsx             # HLS → MPEG-TS fallback, EPG panel
  SeriesModal.jsx        # season/episode picker
  queries.js queryKeys.js queryClient.js   # TanStack Query wiring
  favorites.js hooks/ (useHead, useDebounce) components/ (Logo, …) styles.css
```

### Routing, landing & SEO

- `/` → **landing** (public, indexable). It is **prerendered at build time** by
  `vite-prerender-plugin` (config in `vite.config.js`, entry `src/prerender.jsx`)
  so crawlers/social scrapers get full HTML with no JS. `src/main.jsx` *hydrates*
  at `/` and *client-renders* every other route.
- `/login` → credentials form; `/app` → the player (both gated on creds and
  marked `noindex` via `src/hooks/useHead.js` + `public/robots.txt`).
- **Domain.** The absolute URLs for canonical/Open Graph/JSON-LD live in
  `index.html`, and the site URL in `public/robots.txt` + `public/sitemap.xml`.
  They're set to the production domain `https://iptvibe.elraffiee.com`; forks
  should swap in their own. (Optional: drop a `public/og.png` social-share image;
  `index.html` already references `/og.png`.)

### Installable (PWA)

IPTVibe ships as an installable **Progressive Web App** — "Add to Home Screen"
on mobile or the install icon in a desktop browser launches it full-screen in a
standalone window. It's done with **no extra dependencies** (no Workbox /
`vite-plugin-pwa`): a hand-written `public/sw.js` and a `public/manifest.webmanifest`.

- **The service worker caches only the static app shell** (`/index.html`,
  hashed `/assets/*`, icons, CSS/JS). It **never touches `/api/*` or `/stream/*`** —
  those carry per-user credentials and live, HMAC-signed media, so they always
  stream straight from the network. Nothing private is ever cached, and range
  requests / seeking are preserved. Offline, you get the shell (content needs the
  network). It's registered **in production only** (`src/main.jsx`) so it never
  interferes with Vite dev/HMR.
- **Launch routing.** The manifest's `start_url` is the static marker `/?app=1`;
  a one-shot effect in `src/App.jsx` reads it and routes the install based on
  auth — **logged-in → the player (`/app`)**, otherwise the landing page (the
  marker is stripped, leaving a clean `/`).
- **Icons** are generated from `public/favicon.svg`: `icon-192/512.png` (purpose
  `any`, transparent corners), a full-bleed `icon-maskable-512.png` (play inside
  the mask safe zone), and an opaque `apple-touch-icon.png` for iOS.
- **Bumping the SW.** After changing cached behavior, bump `VERSION` in
  `public/sw.js` to evict old caches on next visit; `public/_headers` serves
  `sw.js` + the manifest with `Cache-Control: no-cache` so clients revalidate
  them promptly after a deploy.

## Setup (dev)

```bash
npm install
cp .env.example .env        # provides PROXY_SECRET (required for HLS)
npm run dev
```

Open http://localhost:5173, enter your provider URL / username / password.

`.env` holds no provider credentials — just a cache buster, an optional
`ALLOWED_HOSTS`, and **`PROXY_SECRET`**. The placeholder in `.env.example` keeps
dev working; without a secret, live **HLS** fails closed (see
[Security](#security)). For a real value: `openssl rand -hex 32`.

## Deploy to Cloudflare Pages

```bash
npm run build                 # → dist/ (static) + functions/ deployed alongside
npx wrangler pages secret put PROXY_SECRET   # required — paste `openssl rand -hex 32`
npx wrangler pages deploy dist
```

`public/_routes.json` routes `/api/*` and `/stream/*` to the Functions and
serves everything else as static assets. `wrangler.toml` sets the project name
and output dir.

**`PROXY_SECRET` is required** (see [Security](#security)): the proxy signs every
rewritten HLS segment URL with it. Set it once as a Pages secret; without it,
live HLS fails closed (movies/series still play).

### Custom domain

The production deploy is on the custom domain **`iptvibe.elraffiee.com`** (Pages
→ project → *Custom domains*). The old `iptv.elraffiee.com` is kept and a
zone-level **Redirect Rule** (`iptv.elraffiee.com/*` → `iptvibe.elraffiee.com/$1`,
301, query preserved) forwards it to the new domain. Update the absolute URLs in
`index.html` / `public/robots.txt` / `public/sitemap.xml` to match your domain.

### Prod-shape local testing

```bash
npm run build
cp .dev.vars.example .dev.vars   # wrangler reads .dev.vars, not .env
npm run pages:dev                # wrangler pages dev dist — exercises the Functions
```

> Note: local wrangler serves over HTTP, so it validates the **Function logic**,
> not the HTTPS mixed-content fix (that's inherent to real Pages hosting).

## Security

The proxy is a stateless forwarder. For a **public** deploy the controls below
matter in roughly this order:

1. **Cloudflare Access (primary public gate).** Gate the whole site with
   **Cloudflare Access** (Zero-Trust, no code) so only authorized users can
   reach the proxy at all. This is the control that decides *who* can use it;
   everything below assumes a determined caller may still reach the edge.
   Consider a WAF rate-limit rule too.

2. **`PROXY_SECRET` (required) — signed segment URLs.** Without it, anyone who
   found the URL could use `/stream/seg?u=<any URL>` as a free bandwidth relay
   to arbitrary hosts (an open proxy). The fix: on manifest rewrite the proxy
   **HMAC-SHA256-signs** each wrapped absolute URL with `PROXY_SECRET`, and
   `/stream/seg` re-fetches a URL **only if its signature verifies** — so it
   serves only URLs it minted itself. It's **fail-closed**: with no secret,
   manifests refuse to sign (500) and `/stream/seg` refuses to serve (403).
   This affects **HLS only** — movies/series (`.mp4`) and the live MPEG-TS
   fallback (`.ts`) stream straight through and don't depend on the secret.
   Set it as a Pages secret (`npx wrangler pages secret put PROXY_SECRET`,
   value from `openssl rand -hex 32`); locally it lives in `.env` / `.dev.vars`.

3. **`/stream/play` path hardening.** The `${base}/{type}/{u}/{p}/{id}.{ext}`
   shape is kept rigid: `type` ∈ `live|movie|series`, `id` is `[A-Za-z0-9._-]`
   (no `.`/`..`), `ext` is `[A-Za-z0-9]{1,5}`, and `u`/`p` reject path
   separators / whitespace / control chars — so `id=../../x` and friends 400.

4. **SSRF guard (always on).** Refuses `__base`/segment hosts that are localhost
   or private/reserved IP literals (`127.*`, `10.*`, `192.168.*`,
   `172.16–31.*`, `169.254.*`, `100.64–127.*`, `::1`, ULA/link-local), on
   every redirect hop. GET only; `/api` limited to `player_api.php` & `xmltv.php`.

5. **`ALLOWED_HOSTS` (optional host-pin).** Comma-separated hostnames; when set,
   pins `/api` + `/stream/play` to those hosts. It **intentionally does not gate
   `/stream/seg`** (segment CDNs are unpredictable) — the signature does that.
   Set it as a **Pages env var** if you want the extra pin.

Note that **localStorage creds are readable by page JS** (XSS) — keep the app
free of third-party scripts.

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
Node (18+; Web Crypto needs 20+). For example, confirm the SSRF guard still
rejects private hosts:

```bash
node --input-type=module -e "
import { handleApi, b64urlEncode } from './shared/proxy.js'
const b = b64urlEncode('http://127.0.0.1:8080')
const r = await handleApi(new Request('http://app/api/player_api.php?__base='+b))
console.log('private host →', r.status)   // expect 403
"
```

…and that seg-URL signing round-trips (a tampered URL must not verify):

```bash
node --input-type=module -e "
import { signUrl, verifyUrl } from './shared/proxy.js'
const s = 'test-secret', abs = 'http://cdn.example.com/seg1.ts'
const sig = await signUrl(s, abs)
console.log('good →', await verifyUrl(s, abs, sig))                 // true
console.log('tampered →', await verifyUrl(s, abs + '?x', sig))       // false
"
```

`PROXY_SECRET` is **required** for media: HLS manifests are signed and
`/stream/seg` verifies before fetching (fail-closed). PRs that change
`shared/proxy.js` should include a note on how you verified the SSRF, signing,
and `/stream/play` path guards still hold.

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
