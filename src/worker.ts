import { handle, secureResponse } from './server/app'
import { oauth } from './server/oauth'
import { edgeRequest, gatewayError, publicAssetRequest, type TrustedEdge } from './server/edge'

declare const __GRADEMY_EDGE__: TrustedEdge | undefined

declare const __GRADEMY_STUDY__: import('./server/http').StudyOptions
type Env = { DB: D1Database; ASSETS: Fetcher }

export default {
  async fetch(incoming: Request, env: Env, execution: ExecutionContext) {
    const asset = publicAssetRequest(incoming)
    if (asset) return secureResponse(asset, await env.ASSETS.fetch(asset))
    const edge = await edgeRequest(incoming, __GRADEMY_EDGE__)
    if (!edge) return gatewayError(incoming)
    const req = edge.request
    const origin = new URL(req.url).origin
    return handle(req, {
      db: env.DB,
      options: __GRADEMY_STUDY__,
      origin,
      ip: edge.ip,
      oauth: oauth(origin, env.DB, execution),
      staticFile: (r) => env.ASSETS.fetch(r),
      background: (job) => execution.waitUntil(job),
    })
  },
} satisfies ExportedHandler<Env>
