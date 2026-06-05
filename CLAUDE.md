# CLAUDE.md

Guidance for working in this repo. See `README.md` for the full picture; this
file is the short list of things that are easy to get wrong.

## What this is

**IPTVibe** — a generic, multi-user React + Vite IPTV player for **any** Xtream
Codes panel, deployed to Cloudflare Pages. It ships **no credentials and no
provider URLs** — each user enters their own on the Login screen; those live only
in that browser's `localStorage` and travel per-request to the proxy. It's a
player, not a service.

A public, indexable **landing page** is served at `/` and is **prerendered to
static HTML at build time** (`vite-prerender-plugin`, entry `src/prerender.jsx`,
rendering only `src/Landing.jsx`). A tiny history router (`src/router.js`, no
react-router) drives three routes: `/` (landing), `/login` (creds form), `/app`
(the gated player). `src/main.jsx` **hydrates** at `/` and **client-renders**
elsewhere — keep `App` returning *exactly* `<Landing/>` at `/` so the markup
matches and hydration stays clean. `/login` + `/app` are `noindex`
(`src/hooks/useHead.js` + `public/robots.txt`). Absolute SEO URLs are set to the
production domain `https://iptvibe.elraffiee.com` in `index.html`,
`public/robots.txt`, `public/sitemap.xml` (forks swap in their own).

`localStorage` keys keep their `iptv:` / `iptv-query-cache` names (renaming the
brand must **not** log existing users out or bust their cache).

## The proxy core (`shared/proxy.js`) — read before touching

- **One core, two runtimes.** This file runs verbatim as both Node (the Vite dev
  middleware in `vite.config.js`) and Workers (the Cloudflare Pages Functions in
  `functions/`). Use **only Web-standard globals**: `fetch`, `Request`/`Response`,
  `URL`, Web Streams, `TextEncoder`, `btoa`/`atob`, `crypto.subtle`. No Node-only
  or Worker-only APIs. The two adapters just bridge to `handleApi`/`handleStream`.
- **Don't weaken the security guards** without stating the threat model:
  - **SSRF block** — refuses localhost / private / reserved IPs on *every* redirect
    hop (`assertAllowed`). Always on.
  - **Method/path allow-list** — GET only; `/api` ∈ {`player_api.php`,`xmltv.php`};
    `/stream/play` `type` ∈ {`live`,`movie`,`series`}, with `id`/`ext`/`u`/`p`
    validated so the upstream path shape stays rigid.
  - **Signed seg URLs (`PROXY_SECRET`)** — on manifest rewrite each wrapped
    absolute URL is HMAC-SHA256-signed; `/stream/seg` re-fetches **only** URLs it
    minted (verified signature). This closes the open-proxy hole. It is
    **fail-closed**: no secret ⇒ manifests refuse to sign (500) and `/stream/seg`
    refuses to serve (403). Affects **HLS only** — `.mp4` (movies/series) and the
    `.ts` live fallback stream straight through and don't depend on the secret.
  - **`ALLOWED_HOSTS`** (optional) — host-pins `/api` + `/stream/play` only; it
    intentionally does **not** gate `/stream/seg` (the signature does that).
- **Never commit credentials or a real provider URL.** `.env` and `.dev.vars` are
  gitignored — keep them that way. Secrets belong in the browser at runtime, in
  `.env`/`.dev.vars` locally, and as Pages secrets in prod.

## Running locally

- **Dev (hot reload):** `npm run dev` — Vite + the Node proxy middleware; reads
  `.env`. Copy `cp .env.example .env` first (it carries `PROXY_SECRET`).
- **Prod-shape:** `npm run build && npm run pages:dev` — real Workers runtime via
  Wrangler; reads `.dev.vars` (NOT `.env`). Copy `cp .dev.vars.example .dev.vars`.
- `PROXY_SECRET` is required for HLS in both. Generate one: `openssl rand -hex 32`.

## Verifying a proxy change (no provider needed)

```bash
# SSRF guard still rejects private hosts → 403
node --input-type=module -e "import {handleApi,b64urlEncode} from './shared/proxy.js';
const b=b64urlEncode('http://127.0.0.1:8080');
console.log((await handleApi(new Request('http://app/api/player_api.php?__base='+b))).status)"

# seg-URL signing round-trips; a tampered URL must not verify
node --input-type=module -e "import {signUrl,verifyUrl} from './shared/proxy.js';
const s='x',a='http://cdn/seg.ts',sig=await signUrl(s,a);
console.log(await verifyUrl(s,a,sig), await verifyUrl(s,a+'?t',sig))"  # true false
```

PRs touching `shared/proxy.js` should note how the SSRF, signing, and
`/stream/play` guards were verified.

## Style

Match the surrounding code: 2-space indent, single quotes, **no semicolons**, and
the same density of short explanatory comments. No new deps without good reason.
