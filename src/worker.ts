import { handle } from './server/app'
import { oauth } from './server/oauth'
import { edgeRequest, type TrustedEdge } from './server/edge'

declare const __GRADEMY_EDGE__: TrustedEdge | undefined

type Env = { DB: D1Database; ASSETS: Fetcher }

export default {
  async fetch(incoming: Request, env: Env, execution: ExecutionContext) {
    const edge = await edgeRequest(incoming, __GRADEMY_EDGE__)
    if (!edge)
      return new Response('Unrecognised proxy.', { status: 403, headers: { 'Cache-Control': 'no-store' } })
    const req = edge.request
    const origin = new URL(req.url).origin
    return handle(req, {
      db: env.DB,
      origin,
      ip: edge.ip,
      oauth: oauth(origin, env.DB, execution),
      staticFile: (r) => env.ASSETS.fetch(r),
      background: (job) => execution.waitUntil(job),
    })
  },
} satisfies ExportedHandler<Env>
