// ---------------------------------------------------------------------------
// Shared, runtime-agnostic proxy core.
//
// The React app only ever talks to the SAME origin via relative paths
// (`/api/*`, `/stream/*`). This module forwards those to the user's Xtream
// provider. It runs verbatim in two hosts:
//   - Dev:  a custom Connect middleware in vite.config.js (Node).
//   - Prod: Cloudflare Pages Functions under functions/ (Workers).
// Both expose global `fetch()` + Web Streams + `Request`/`Response`, so the
// two public handlers below take a Web `Request` and return a Web `Response`.
//
// Credentials are NEVER stored server-side. They ride along per request from
// the client's localStorage:
//   - `__base` = base64url(provider base URL), present on /api & /stream/play.
//   - username/password are plain query params (already on the /api query, and
//     `u`/`p` on /stream/play) — they can't be headers because <video> / native
//     media requests can't set headers.
//
// Why proxy media bytes too (not just the API)? On Cloudflare Pages the page is
// HTTPS but the provider/CDN is HTTP-only → an HTTPS page hitting http://host is
// blocked as mixed content. So every manifest/segment/mp4 is rewritten to flow
// back through this same-origin proxy.
// ---------------------------------------------------------------------------

// A provider-friendly player UA; some panels gate streams on a non-browser UA.
const UA = 'VLC/3.0.20 LibVLC/3.0.20'

// Only these Xtream API scripts may be proxied through /api.
const ALLOWED_API_PATHS = new Set(['player_api.php', 'xmltv.php'])

// /stream/play `type` enum → first path segment of the upstream stream URL.
const STREAM_TYPES = new Set(['live', 'movie', 'series'])

// ---------------------------------------------------------------------------
// base64url helpers (UTF-8 safe; work in Node 18+, browsers, and Workers).
export function b64urlEncode(str) {
  const bytes = new TextEncoder().encode(str)
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function b64urlDecode(b64) {
  const pad = b64.length % 4 ? 4 - (b64.length % 4) : 0
  const norm = b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(pad)
  const bin = atob(norm)
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  return new TextDecoder('utf-8').decode(bytes)
}

// Decode `__base` and normalise it (strip trailing slashes). Returns null if
// absent or not a valid absolute http(s) URL.
export function decodeBase(b64) {
  if (!b64) return null
  let raw
  try {
    raw = b64urlDecode(b64)
  } catch {
    return null
  }
  raw = raw.trim().replace(/\/+$/, '')
  try {
    const u = new URL(raw)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
  } catch {
    return null
  }
  return raw
}

// ---------------------------------------------------------------------------
// Errors → small typed exception that handlers turn into a Response.
class ProxyError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function errorResponse(status, message) {
  return new Response(message, {
    status,
    headers: { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' },
  })
}

function toResponse(err) {
  if (err instanceof ProxyError) return errorResponse(err.status, err.message)
  return errorResponse(502, `proxy error: ${err.message}`)
}

// ---------------------------------------------------------------------------
// SSRF / allow-list guards.

// Block localhost and private / reserved IP literals. Applied to EVERY hop
// (including redirect targets), so a provider can't 302 us into the metadata
// endpoint or an internal host.
function isBlockedHost(hostname) {
  let h = hostname.toLowerCase()
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1) // unwrap IPv6
  if (h === 'localhost' || h.endsWith('.localhost')) return true
  if (h === '::1' || h === '::') return true
  if (h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80')) return true

  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (m) {
    const a = Number(m[1])
    const b = Number(m[2])
    if (a === 0 || a === 127) return true // this-host / loopback
    if (a === 10) return true // private
    if (a === 192 && b === 168) return true // private
    if (a === 172 && b >= 16 && b <= 31) return true // private
    if (a === 169 && b === 254) return true // link-local / metadata
    if (a === 100 && b >= 64 && b <= 127) return true // CGNAT
    if (a >= 224) return true // multicast / reserved
  }
  return false
}

// Guard a single URL before fetching it. Always applies the SSRF block;
// additionally enforces ALLOWED_HOSTS (comma list) when that env is set.
function assertAllowed(targetUrl, env, { enforceAllowHosts = true } = {}) {
  let host
  try {
    host = new URL(targetUrl).hostname
  } catch {
    throw new ProxyError(400, 'bad upstream URL')
  }
  if (isBlockedHost(host)) throw new ProxyError(403, 'blocked host')

  const allow = env && env.ALLOWED_HOSTS
  if (enforceAllowHosts && allow) {
    const set = allow
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
    if (set.length && !set.includes(host.toLowerCase())) {
      throw new ProxyError(403, 'host not in ALLOWED_HOSTS')
    }
  }
}

// ---------------------------------------------------------------------------
// Manifest rewriting — point every resource at our same-origin /stream/seg so
// segments + nested playlists are fetched over HTTPS through this proxy.
function rewriteManifest(text, finalUrl) {
  const wrap = (raw) => {
    const t = raw.trim()
    if (!t) return raw
    try {
      const abs = new URL(t, finalUrl).href
      return '/stream/seg?u=' + b64urlEncode(abs)
    } catch {
      return raw
    }
  }
  return text
    .split('\n')
    .map((line) => {
      const t = line.trim()
      if (!t) return line
      if (t.startsWith('#')) {
        // Rewrite URI="…" attrs (EXT-X-KEY, EXT-X-MEDIA, EXT-X-MAP, …).
        return line.replace(/URI="([^"]*)"/g, (_m, u) => `URI="${wrap(u)}"`)
      }
      return wrap(t) // a segment or nested-playlist line
    })
    .join('\n')
}

// ---------------------------------------------------------------------------
// The heart: fetch `upstreamUrl`, following redirects manually so we learn the
// final URL (needed to resolve relative manifest entries). Rewrites m3u8;
// otherwise streams bytes through with range-aware headers (VOD seeking).
async function serve(upstreamUrl, { range, env } = {}) {
  let finalUrl = upstreamUrl
  let upstream
  for (let i = 0; i < 6; i++) {
    assertAllowed(finalUrl, env, { enforceAllowHosts: false }) // SSRF every hop
    upstream = await fetch(finalUrl, {
      redirect: 'manual',
      headers: {
        'User-Agent': UA,
        ...(range ? { Range: range } : {}),
      },
    })
    const loc = upstream.headers.get('location')
    if (upstream.status >= 300 && upstream.status < 400 && loc) {
      finalUrl = new URL(loc, finalUrl).href
      continue
    }
    break
  }

  const ct = upstream.headers.get('content-type') || ''
  const isManifest = /mpegurl|m3u8/i.test(ct) || /\.m3u8(\?|$)/.test(finalUrl)

  if (isManifest) {
    const text = await upstream.text()
    return new Response(rewriteManifest(text, finalUrl), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.apple.mpegurl',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
      },
    })
  }

  // Binary (segment / VOD / mp4): pass status + range headers through, stream.
  const headers = new Headers()
  headers.set('Access-Control-Allow-Origin', '*')
  for (const h of [
    'content-type',
    'content-length',
    'content-range',
    'accept-ranges',
    'cache-control',
  ]) {
    const v = upstream.headers.get(h)
    if (v) headers.set(h, v)
  }
  return new Response(upstream.body, { status: upstream.status, headers })
}

// ---------------------------------------------------------------------------
// Public handler: /api/*  →  ${base}/<player_api.php|xmltv.php>?<query, no __base>
export async function handleApi(request, env = {}) {
  try {
    if (request.method !== 'GET') throw new ProxyError(405, 'method not allowed')
    const url = new URL(request.url)
    const path = url.pathname.replace(/^\/api\//, '')
    if (!ALLOWED_API_PATHS.has(path)) throw new ProxyError(403, 'API path not allowed')

    const params = new URLSearchParams(url.search)
    const base = decodeBase(params.get('__base'))
    if (!base) throw new ProxyError(400, 'missing or invalid __base')
    assertAllowed(base, env)
    params.delete('__base')

    const upstream = `${base}/${path}?${params.toString()}`
    return await serve(upstream, { env })
  } catch (err) {
    return toResponse(err)
  }
}

// Public handler: /stream/*  (play | seg)
export async function handleStream(request, env = {}) {
  try {
    if (request.method !== 'GET') throw new ProxyError(405, 'method not allowed')
    const url = new URL(request.url)
    const sub = url.pathname.replace(/^\/stream\//, '')
    const range = request.headers.get('range') || undefined

    let upstream
    if (sub === 'play') {
      upstream = buildPlayUrl(url.searchParams)
      assertAllowed(upstream, env)
    } else if (sub === 'seg') {
      upstream = buildSegUrl(url.searchParams)
      // Segments come from CDN hosts the manifest already vouched for; only the
      // SSRF block applies (ALLOWED_HOSTS would reject legitimate CDN hosts).
      assertAllowed(upstream, env, { enforceAllowHosts: false })
    } else {
      throw new ProxyError(404, 'not found')
    }
    return await serve(upstream, { range, env })
  } catch (err) {
    return toResponse(err)
  }
}

// /stream/play?type=&id=&ext=&u=&p=&__base= → `${base}/${type}/${u}/${p}/${id}.${ext}`
export function buildPlayUrl(params) {
  const type = params.get('type')
  if (!STREAM_TYPES.has(type)) throw new ProxyError(400, 'bad stream type')
  const id = params.get('id')
  const u = params.get('u')
  const p = params.get('p')
  const ext = params.get('ext') || (type === 'live' ? 'm3u8' : 'mp4')
  const base = decodeBase(params.get('__base'))
  if (!id || !u || !p || !base) throw new ProxyError(400, 'missing play params')
  return `${base}/${type}/${u}/${p}/${id}.${ext}`
}

// /stream/seg?u=<b64url(absolute url)> → that exact URL.
export function buildSegUrl(params) {
  const enc = params.get('u')
  if (!enc) throw new ProxyError(400, 'missing seg url')
  let abs
  try {
    abs = b64urlDecode(enc)
  } catch {
    throw new ProxyError(400, 'bad seg url')
  }
  try {
    new URL(abs)
  } catch {
    throw new ProxyError(400, 'bad seg url')
  }
  return abs
}
