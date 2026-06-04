// Cloudflare Pages Function: /api/* → shared proxy core.
// Catch-all ([[path]]) so /api/player_api.php and /api/xmltv.php both land here.
import { handleApi } from '../../shared/proxy.js'

export const onRequest = (context) => handleApi(context.request, context.env)
