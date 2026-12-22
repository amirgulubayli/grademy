import { handle } from './server/app'
import { oauth } from './server/oauth'

type Env = { DB: D1Database; ASSETS: Fetcher }

export default {
  fetch(req: Request, env: Env, execution: ExecutionContext) {
    const origin = new URL(req.url).origin
    return handle(req, {
      db: env.DB,
      origin,
      ip: req.headers.get('CF-Connecting-IP') || 'local',
      oauth: oauth(origin, env.DB, execution),
      staticFile: (r) => env.ASSETS.fetch(r),
      background: (job) => execution.waitUntil(job),
    })
  },
} satisfies ExportedHandler<Env>
