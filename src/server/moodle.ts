import { topicKey } from '../domain/evidence'
import { z } from 'zod'
import { ApiError, ensure, json, type Context } from './http'
import { throttle } from './identity'
import { previewOnboarding, applyOnboarding } from './onboarding'

const login = z.strictObject({
  host: z.string().max(253),
  token: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{16,256}$/),
  courseId: z.int().positive().optional(),
})
const blocked =
  'Moodle could not share this information. Check your school’s web service permissions or use a course outline instead.'
export function moodleSites(raw = '') {
  return [
    ...new Set(
      raw
        .toLowerCase()
        .split(',')
        .map((h) => h.trim())
        .filter(
          (h) =>
            /^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,63}$/.test(h) &&
            !/\.(localhost|local|internal|lan|home|arpa|onion)$/.test(h),
        ),
    ),
  ]
}
export async function call(host: string, token: string, method: string, params: Record<string, string> = {}) {
  const signal = AbortSignal.timeout(8000)
  const r = await fetch('https://' + host + '/webservice/rest/server.php', {
    method: 'POST',
    redirect: 'manual',
    credentials: 'omit',
    signal,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...params, wstoken: token, wsfunction: method, moodlewsrestformat: 'json' }),
  })
  if (!r.ok || !r.body) throw Error()
  const reader = r.body.getReader(),
    decoder = new TextDecoder()
  let text = '',
    size = 0
  try {
    while (true) {
      const c = await reader.read()
      if (c.done) break
      size += c.value.length
      if (size > 1800000) throw Error()
      text += decoder.decode(c.value, { stream: true })
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  const data = JSON.parse(text + decoder.decode())
  if (data?.exception || data?.errorcode) throw Error()
  return data
}
export async function moodleRoute(ctx: Context, req: Request, hosts?: string) {
  const sites = moodleSites(hosts)
  if (req.method === 'GET') return json({ sites })
  ensure(sites.length, 403, 'Moodle import is disabled.')
  await throttle(ctx.db, 'moodle:' + ctx.user.id, ctx.now, 12, 60)
  const body = (await req.json()) as Record<string, unknown>
  if (body?.action === 'apply') return json(await applyOnboarding(ctx, body.input, 'dashboard'))
  const { host, token, courseId } = login.parse(body)
  ensure(sites.includes(host), 400, 'Choose a supported school.')
  const clean = (s: string) =>
    s
      .replace(/<[^>]*>/g, '')
      .replaceAll(token, '')
      .replace(/https?:\/\/\S+/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
  let name = '',
    topics: string[] = []
  try {
    const info = await call(host, token, 'core_webservice_get_site_info')
    const userId = z.int().positive().parse(info.userid)
    const courses = z
      .array(z.object({ id: z.int().positive(), fullname: z.string() }))
      .parse(await call(host, token, 'core_enrol_get_users_courses', { userid: String(userId) }))
      .map((c) => ({ id: c.id, name: clean(c.fullname) }))
      .filter((c) => c.name && c.name.length <= 96)
    if (!courseId) return json({ courses })
    name = courses.find((c) => c.id === courseId)?.name || ''
    if (!name) throw Error()
    const sections = z
      .array(z.object({ name: z.string(), uservisible: z.boolean().optional() }))
      .parse(await call(host, token, 'core_course_get_contents', { courseid: String(courseId) }))
    topics = [
      ...new Set(
        sections
          .filter((s) => s.uservisible !== false)
          .map((s) => clean(s.name))
          .filter((t) => t && t.length <= 130 && !/^general$/i.test(t)),
      ),
    ]
    topics = [...new Map(topics.map((t) => [topicKey(t), t])).values()]
  } catch {
    throw new ApiError(422, blocked)
  }
  ensure(
    topics.length && topics.length <= 80,
    422,
    'No usable outline of up to 80 sections. Share the syllabus with your tutor instead.',
  )
  const proposal = {
    modules: [
      {
        name,
        objectives: topics.map((label) => ({ label })),
        sources: [{ title: name, issuer: host, origin: 'material', location: 'Moodle course ' + courseId }],
      },
    ],
  }
  const result = await previewOnboarding(ctx, { proposal })
  ensure(
    result.create.length,
    409,
    'This course is already in Grademy. Ask your tutor to review updates against the saved outline.',
  )
  return json({ proposal, preview: result.preview })
}
