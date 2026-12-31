import { browserLink, publishTabs } from './browser-link'
import { ltiRoute } from './lti'
import { feedsRoute } from './feeds'
import { moodleSyncRoute } from './moodle-sync'
import { moodleRoute } from './moodle'
import { saveWeek, scheduleSchema } from './schedule'
import { effortRoute } from './effort'
import { placementRoute } from './placement'
import { academicRoute } from './academic'
import { studentMaps } from './skill-map'
import { checkinsRoute, checkInView } from './checkins'
import { previewSchema, applySchema, previewCourse, applyCourse } from './courses'
import { syncStatus } from './sync'
import { z } from 'zod'
import { authRoute } from './auth'
import { change, quickCheck } from './actions'
import { studySchemas, type StudyAction, focus, filter, workRef } from './contracts'
import { getSession, throttle, updateProfile, clearExpired } from './identity'
import { workspace, getWork, findWork } from './records'
import { mcp, connections, resource } from './connections'
import type { OAuth } from './oauth'
import { ApiError, ensure, json } from './http'
import {
  papersRoute,
  runningPaper,
  reviewQuestionSchema,
  reviewPaperQuestion,
  prepareWrittenSet,
} from './papers'
import { planPaperSchema } from '../domain/papers'
import { planPersonalPaper } from './personal-paper'
import { sharingRoute, inspectInvitation } from './sharing'
import { portabilityRoute } from './portability'
import { claimPass } from './study-pass'

export interface Runtime {
  feeds?: { key: string; hosts: string }
  lti?: string
  moodleHosts?: string
  push?: import('./push').PushConfig
  options?: import('./http').StudyOptions
  db: D1Database
  origin: string
  ip: string
  staticFile: (request: Request) => Promise<Response>
  oauth?: OAuth
  google?: import('./google').GoogleConfig
  background?: (task: Promise<unknown>) => void
}
export const maxBody = 160_000
const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=(), payment=()',
  'Content-Security-Policy':
    "default-src 'self'; base-uri 'none'; object-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; frame-ancestors 'none'; form-action 'self'; worker-src 'self'",
}

async function limited(req: Request, limit: number) {
  ensure(
    Number(req.headers.get('Content-Length') || 0) <= limit,
    413,
    'This entry is too long. Save a shorter excerpt.',
  )
  if (!req.body || req.headers.has('Content-Length')) return req
  const reader = req.body.getReader()
  let length = 0
  const blocks: Uint8Array[] = []
  for (;;) {
    const chunk = await reader.read()
    if (chunk.done) break
    length += chunk.value.length
    if (length > limit) {
      void reader.cancel()
      throw new ApiError(413, 'This entry is too long.')
    }
    blocks.push(chunk.value)
  }
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const b of blocks) {
    bytes.set(b, offset)
    offset += b.length
  }
  return new Request(req.url, { method: req.method, headers: req.headers, body: bytes })
}

async function route(req: Request, env: Runtime) {
  const { db, origin, ip, oauth } = env
  const url = new URL(req.url),
    path = url.pathname
  const now = Date.now()
  const from = req.headers.get('origin')
  const isPost = req.method === 'POST'
  const metadata = path.startsWith('/.well-known/')
  if (path === '/health' || path === '/api/health') {
    const ok = await db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM sqlite_master WHERE type='table'
           AND name IN ('users','work','subjects','papers','shares','connection_status','study_updates','study_schedule',
             'study_placements','academic_plans','effort_state','effort_entries','classroom_goals',
             'checkin_settings','checkin_devices','checkin_responses','checkin_dispatch','google_signins','routine_permissions','calendar_feeds','moodle_connections','moodle_calendar','lti_logins','browser_links','skill_maps')) +
           (SELECT COUNT(*) FROM pragma_table_info('shares') WHERE name IN ('weekly','request_id')) +
           (SELECT COUNT(*) FROM pragma_table_info('work') WHERE name IN ('reflection','teaching_method','details')) +
           (SELECT COUNT(*) FROM pragma_table_info('subjects') WHERE name IN ('outline','materials')) +
           (SELECT COUNT(*) FROM pragma_table_info('papers') WHERE name='reviews') +
           (SELECT COUNT(*) FROM pragma_table_info('submissions') WHERE name='assessment') AS n`,
      )
      .first<number>('n')
    return json(
      { service: 'grademy', version: '0.10.0', ready: ok === 34, oauth: !!oauth },
      ok === 34 ? 200 : 503,
    )
  }
  if (isPost)
    req = await limited(
      req,
      path === '/api/import'
        ? 3_000_000
        : /^\/api\/papers\/[a-f0-9-]{36}\/(draft|submit)$/.test(path)
          ? 1_500_000
          : path === '/api/study-pass'
            ? 512
            : maxBody,
    )
  if (path === '/api/browser/update') return publishTabs(db, req, now, ip)
  if (path === '/lti/login' || path === '/lti/launch') return ltiRoute(req, db, origin, ip, now, env.lti)
  if (path === '/api/study-pass') return claimPass(req, db, origin, ip, now)
  if (path === '/mcp' || path === '/mcp/') {
    ensure(!from || from === origin, 403, 'Connect from an MCP client.')
    if (isPost) await throttle(db, 'mcp:' + ip, now, 360, 60)
    return mcp(req, db, origin, now, oauth, env.options)
  }
  if (metadata || path.startsWith('/oauth/')) {
    if (!oauth) return json({ error: 'This instance uses connection keys.' }, 404)
    if (
      path === '/.well-known/oauth-protected-resource' ||
      path === '/.well-known/oauth-protected-resource/mcp'
    ) {
      const r = json(resource(origin))
      r.headers.set('Access-Control-Allow-Origin', '*')
      return r
    }
    if (isPost)
      await throttle(
        db,
        path === '/oauth/register' ? 'dcr:' + ip : 'oauth:' + ip,
        now,
        path === '/oauth/register' ? 30 : 100,
        60,
      )
    return oauth.route(req)
  }
  if (!path.startsWith('/api/')) {
    ensure(['GET', 'HEAD'].includes(req.method), 405, 'Method not supported.')
    return env.staticFile(req)
  }
  // Cookies are never an MCP credential. Web actions require a same-origin browser fetch.
  ensure(!from || from === origin, 403, 'Open this page on its original site.')
  ensure(req.headers.get('X-Grademy') === '1', 403, 'Open this action in grademy.')
  ensure(['GET', 'POST'].includes(req.method), 405, 'Use GET or POST.')
  if (isPost) {
    ensure(
      from === origin && /^application\/json\b/i.test(req.headers.get('Content-Type') || ''),
      403,
      'Send JSON from this site.',
    )
    if (Math.random() < 0.04) env.background?.(clearExpired(db, now))
  }
  if (path === '/api/invitation' && isPost) {
    await throttle(db, 'invite-check:' + ip, now, 60, 60)
    return inspectInvitation(db, await req.json(), now)
  }
  const session = await getSession(db, req, now, origin)
  // A sign-in in another tab can replace the session cookie even on the account screen.
  if (session && req.headers.has('X-Grademy-Account'))
    ensure(
      req.headers.get('X-Grademy-Account') === session.user.id,
      409,
      'Your signed-in account changed. Reload before continuing.',
    )
  if (path.startsWith('/api/auth/')) return authRoute(req, db, origin, now, session, ip, env.google)
  ensure(session, 401, 'Sign in to open this study record.')
  const ctx = { db, user: session.user, now, origin, options: env.options }
  if (isPost) await throttle(db, 'web:' + ctx.user.id, now, 180, 60)
  if (
    path.startsWith('/api/study/') ||
    path.startsWith('/api/course/') ||
    path.startsWith('/api/academic') ||
    [
      '/api/paper-plan',
      '/api/paper-practice',
      '/api/paper-review',
      '/api/import',
      '/api/export',
      '/api/schedule',
      '/api/placement',
      '/api/effort',
      '/api/practice-option',
      '/api/plan',
      '/api/work',
      '/api/history',
    ].includes(path)
  )
    ensure(!(await runningPaper(ctx)), 409, 'Finish the current timed paper before asking for help.')
  if (isPost && path === '/api/paper-plan')
    return json(await planPersonalPaper(ctx, planPaperSchema.parse(await req.json())))
  if (isPost && path === '/api/paper-practice') return json(await prepareWrittenSet(ctx, await req.json()))
  if (isPost && path === '/api/paper-review')
    return json(await reviewPaperQuestion(ctx, reviewQuestionSchema.parse(await req.json()), 'dashboard'))
  if (path === '/api/connections' || path.startsWith('/api/connections/'))
    return connections(req, ctx, session, oauth)
  if (path === '/api/export' || path === '/api/import') return portabilityRoute(req, ctx)
  if (path === '/api/effort') return effortRoute(ctx, req)
  if (path === '/api/placement')
    ensure(
      ctx.options?.placement !== false,
      409,
      'Placement is paused. Use History to continue a saved item.',
    )
  if (path.startsWith('/api/academic'))
    ensure(
      ctx.options?.academic !== false,
      409,
      'Timetable planning is paused. You can still update your tasks.',
    )
  if (path === '/api/placement') return placementRoute(ctx, req)
  if (path === '/api/academic/feeds') return feedsRoute(ctx, req, env.feeds)
  if (path === '/api/academic/browser') return browserLink(ctx, req, session.hash)
  if (path === '/api/academic/moodle-sync') return moodleSyncRoute(ctx, req, env.moodleHosts, env.feeds?.key)
  if (path === '/api/academic/moodle') return moodleRoute(ctx, req, env.moodleHosts)
  if (path === '/api/academic' || path.startsWith('/api/academic/')) return academicRoute(ctx, req)
  if (path === '/api/checkins') return checkinsRoute(req, ctx, session, env.push)
  if (path === '/api/papers' || path.startsWith('/api/papers/')) return papersRoute(req, ctx)
  if (path === '/api/sharing' || path.startsWith('/api/sharing/'))
    return sharingRoute(req, ctx, !!(await runningPaper(ctx)))
  if (!isPost) {
    if (path === '/api/sync') return json(await syncStatus(ctx))
    if (path === '/api/workspace') {
      // Read the cursor first. A concurrent save may cause an extra refresh,
      // but we must never mark an older workspace as already up to date.
      const sync = await syncStatus(ctx)
      const data = await workspace(ctx)
      const timers = data.work.filter((w) => w.status === 'open' && w.paperDeadline)
      if (timers.length) {
        const courses = data.subjects
          .filter((s) => timers.some((t) => t.subjectId === s.id))
          .map((s) => ({ ...s, source: '', goal: '', topics: [], outline: [], materials: [] }))
        return json({
          profile: data.profile,
          now: data.now,
          sync,
          features: data.features,
          subjects: courses,
          commitments: [],
          work: timers,
          plan: { suggestions: [], insights: [], reviews: [], objectives: [] },
          checkins: { prompt: null },
        })
      }
      return json({
        ...data,
        sync,
        skillMaps: await studentMaps(ctx, data.subjects),
        checkins: await checkInView(ctx, data),
      })
    }

    if (path === '/api/work')
      return json(await getWork(ctx, workRef.parse({ id: url.searchParams.get('id') }).id))
    if (path === '/api/history')
      return json(await findWork(ctx, filter.parse({ query: url.searchParams.get('q') || '', limit: 50 })))
    throw new ApiError(404, 'Unknown page.')
  }
  const body = await req.json()
  if (path === '/api/schedule') return json(await saveWeek(ctx, scheduleSchema.parse(body), 'dashboard'))
  if (path === '/api/course/preview') return json(await previewCourse(ctx, previewSchema.parse(body)))
  if (path === '/api/course/apply') return json(await applyCourse(ctx, applySchema.parse(body), 'dashboard'))
  if (path === '/api/practice-option') {
    const request = studySchemas.start_practice.parse(body)
    const candidate = await quickCheck(ctx, request)
    return json({ available: !!candidate })
  }
  if (path === '/api/profile') return json(await updateProfile(ctx, body))
  if (path === '/api/plan') {
    const data = await workspace(ctx, focus.parse(body))
    return json(data.plan)
  }
  if (path === '/api/analytics') {
    const { event } = z
      .object({
        event: z.enum(['setup', 'copy_prompt', 'check_complete', 'return', 'connection', 'fallback']),
      })
      .strict()
      .parse(body)
    if (ctx.user.preferences.analytics) {
      const week = new Date(now)
      week.setUTCDate(week.getUTCDate() - ((week.getUTCDay() + 6) % 7))
      await db
        .prepare(
          'INSERT INTO counters(week,event,total) VALUES(?,?,1) ON CONFLICT(week,event) DO UPDATE SET total=total+1',
        )
        .bind(week.toISOString().slice(0, 10), event)
        .run()
    }
    return json({ ok: true })
  }
  if (path.startsWith('/api/study/')) {
    const action = path.slice('/api/study/'.length)
    ensure(Object.hasOwn(studySchemas, action), 404, 'Unknown study action.')
    return json(await change(ctx, action as StudyAction, body))
  }
  throw new ApiError(404, 'Unknown action.')
}
export async function handle(req: Request, env: Runtime): Promise<Response> {
  let response: Response
  try {
    response = await route(req, env)
  } catch (e) {
    if (e instanceof ApiError) response = json({ error: e.message }, e.status)
    else if (e instanceof z.ZodError) {
      const p = e.issues[0]
      response = json(
        {
          error: p
            ? 'Check ' + (p.path.join('.') || 'the entry') + '. ' + p.message
            : 'Check the supplied fields.',
        },
        400,
      )
    } else if (e instanceof SyntaxError) response = json({ error: 'Expected JSON.' }, 400)
    else {
      console.error('grademy request failed', e instanceof Error ? e.name : 'internal')
      response = json({ error: 'We could not confirm this request. Refresh and try again.' }, 500)
    }
  }
  return secureResponse(req, response)
}

export function secureResponse(req: Request, response: Response) {
  const url = new URL(req.url)
  const headers = new Headers(response.headers)
  for (const [name, value] of Object.entries(securityHeaders)) headers.set(name, value)
  if (!url.pathname.startsWith('/assets/')) headers.set('Cache-Control', 'private, no-store')
  if (url.protocol === 'https:') headers.set('Strict-Transport-Security', 'max-age=31536000')
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}
