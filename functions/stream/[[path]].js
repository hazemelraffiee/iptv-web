// Cloudflare Pages Function: /stream/* (play + seg) → shared proxy core.
// All media bytes (manifests, segments, mp4) flow through here so an HTTPS page
// never references the HTTP-only provider/CDN directly (mixed content).
import { handleStream } from '../../shared/proxy.js'

export const onRequest = (context) => handleStream(context.request, context.env)
