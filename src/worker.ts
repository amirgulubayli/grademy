import { handle, secureResponse } from './server/app'
import { oauth } from './server/oauth'
import { edgeRequest, gatewayError, publicAssetRequest, type TrustedEdge } from './server/edge'
import { scheduledMoodleSync } from './server/moodle-sync'
import { scheduledCalendars } from './server/feeds'
import { runCheckIns } from './server/checkin-dispatch'
import { pushConfig, type PushEnvironment } from './server/push'

declare const __GRADEMY_GOOGLE__: (import('./server/google').GoogleConfig & { origin: string }) | undefined
declare const __GRADEMY_EDGE__: TrustedEdge | undefined

declare const __GRADEMY_STUDY__: import('./server/http').StudyOptions
type Env = {
  GRADEMY_LTI?: string
  GRADEMY_FEED_KEY?: string
  GRADEMY_FEED_HOSTS?: string
  GRADEMY_MOODLE_HOSTS?: string
  DB: D1Database
  ASSETS: Fetcher
} & PushEnvironment

export default {
  async scheduled(_event: ScheduledController, env: Env) {
    await env.DB.prepare("UPDATE browser_links SET courses='[]',observed=0 WHERE observed>0 AND observed<=?")
      .bind(Date.now() - 150000)
      .run()
      .catch(() => console.warn('Browser cleanup delayed'))
    const config = pushConfig(env)
    const reminders = config
      ? runCheckIns(env.DB, config, { study: __GRADEMY_STUDY__ }).then((summary) => {
          if (summary.errors) console.warn('Study checks needing another read', summary.errors)
        })
      : Promise.resolve()
    const sync = async () => {
      if (env.GRADEMY_FEED_KEY && env.GRADEMY_FEED_HOSTS) {
        const now = Date.now()
        const checks = await Promise.allSettled([
          scheduledMoodleSync(env.DB, now, env.GRADEMY_MOODLE_HOSTS, env.GRADEMY_FEED_KEY),
          scheduledCalendars(env.DB, now, { key: env.GRADEMY_FEED_KEY, hosts: env.GRADEMY_FEED_HOSTS }),
        ])
        if (checks.some((x) => x.status === 'rejected'))
          console.warn('A scheduled course or calendar check failed')
      }
    }
    await Promise.all([reminders, sync()])
  },
  async fetch(incoming: Request, env: Env, execution: ExecutionContext) {
    const asset = publicAssetRequest(incoming)
    if (asset) return secureResponse(asset, await env.ASSETS.fetch(asset))
    const edge = await edgeRequest(incoming, __GRADEMY_EDGE__)
    if (!edge) return gatewayError(incoming)
    const req = edge.request
    const origin = new URL(req.url).origin
    return handle(req, {
      db: env.DB,
      push: pushConfig(env),
      lti: env.GRADEMY_LTI,
      moodleHosts: env.GRADEMY_MOODLE_HOSTS,
      feeds:
        env.GRADEMY_FEED_KEY && env.GRADEMY_FEED_HOSTS
          ? { key: env.GRADEMY_FEED_KEY, hosts: env.GRADEMY_FEED_HOSTS }
          : undefined,
      options: __GRADEMY_STUDY__,
      origin,
      google: __GRADEMY_GOOGLE__?.origin === origin ? __GRADEMY_GOOGLE__ : undefined,
      ip: edge.ip,
      oauth: oauth(origin, env.DB, execution),
      staticFile: (r) => env.ASSETS.fetch(r),
      background: (job) => execution.waitUntil(job),
    })
  },
} satisfies ExportedHandler<Env>
