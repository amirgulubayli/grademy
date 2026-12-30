import { z } from 'zod'
import { call } from './moodle'

type Assignment = {
  id: number
  name: string
  dueAt: number | null
  status: string | null
  grade: string | null
  feedback: string | null
  url: string
}
export type MoodleCourse = {
  id: number
  name: string
  sections: string[]
  resources: { name: string; kind: string; section: string; url: string }[]
  assignments: Assignment[]
  partial: boolean
}
const positive = z.int().positive()
const visible = z.object({
  uservisible: z.boolean().optional(),
  visible: z.union([z.boolean(), z.number()]).optional(),
})
const isVisible = (m: z.infer<typeof visible>) =>
  m.uservisible !== false && m.visible !== 0 && m.visible !== false
const contents = z.array(
  visible.extend({
    name: z.string(),
    modules: z
      .array(
        visible.extend({
          id: positive,
          name: z.string(),
          modname: z.string(),
          instance: positive.optional(),
        }),
      )
      .default([]),
  }),
)
const assignmentList = z.object({
  courses: z.array(
    z.object({
      id: positive,
      assignments: z.array(z.object({ id: positive, cmid: positive, duedate: z.int().nonnegative() })),
    }),
  ),
})
const submission = z.object({ status: z.enum(['new', 'draft', 'submitted', 'reopened']).optional() })
const details = z.object({
  lastattempt: z
    .object({
      extensionduedate: z.int().nonnegative().optional(),
      submission: submission.optional(),
      teamsubmission: submission.optional(),
    })
    .optional(),
  feedback: z
    .object({
      gradefordisplay: z.string().optional(),
      plugins: z
        .array(
          z.object({ type: z.string(), editorfields: z.array(z.object({ text: z.string() })).optional() }),
        )
        .optional(),
    })
    .optional(),
})
function timestamp(value: number | undefined) {
  return value && value < 253402300800 ? value * 1000 : null
}

// Moodle content is untrusted text. Construct navigation links ourselves.
// Never retain a file URL, raw submission, user directory, or HTML fragment.
export async function readMoodleCourses(host: string, token: string, courseIds: number[], now: number) {
  const clean = (text: string, max = 140) =>
    text
      .replace(/<[^>]*>/g, ' ')
      .replace(/https?:\/\/\S+/gi, ' ')
      .replaceAll(token, '')
      .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max)
  const request = (method: string, params: Record<string, string> = {}) => call(host, token, method, params)
  const { userid } = z.object({ userid: positive }).parse(await request('core_webservice_get_site_info'))
  const enrolled = z
    .array(z.object({ id: positive, fullname: z.string() }))
    .parse(await request('core_enrol_get_users_courses', { userid: String(userid) }))
  const courses: MoodleCourse[] = courseIds.map((id) => {
    const name = clean(enrolled.find((c) => c.id === id)?.fullname ?? '')
    if (!name) throw Error()
    return { id, name, sections: [], resources: [], assignments: [], partial: false }
  })
  const listing = await request(
    'mod_assign_get_assignments',
    Object.fromEntries(courseIds.map((id, i) => ['courseids[' + i + ']', String(id)])),
  )
    .then((data) => assignmentList.parse(data).courses)
    .catch(() => [])
  await Promise.all(
    courses.map(async (course) => {
      const sections = contents.parse(
        await request('core_course_get_contents', {
          courseid: String(course.id),
          'options[0][name]': 'excludecontents',
          'options[0][value]': '1',
        }),
      )
      const assignments = listing.find((c) => c.id === course.id)?.assignments
      if (!assignments) course.partial = true
      for (const s of sections.filter(isVisible)) {
        const section = clean(s.name)
        if (section && course.sections.length < 80) course.sections.push(section)
        else if (section) course.partial = true
        for (const m of s.modules.filter(isVisible)) {
          const name = clean(m.name),
            kind = m.modname
          if (!name || !/^[a-z][a-z0-9_]{0,31}$/.test(kind) || kind === 'label') continue
          const url = 'https://' + host + '/mod/' + kind + '/view.php?id=' + m.id
          if (kind === 'assign') {
            const entry = assignments?.find((a) => a.cmid === m.id && (!m.instance || m.instance === a.id))
            const id = entry?.id ?? m.instance
            if (!entry) course.partial = true
            if (!id) continue
            course.assignments.push({
              id,
              name,
              url,
              dueAt: timestamp(entry?.duedate),
              grade: null,
              status: null,
              feedback: null,
            })
          } else if (course.resources.length < 80) course.resources.push({ name, kind, section, url })
          else course.partial = true
        }
      }
      course.assignments.sort((a, b) => distance(a) - distance(b))
      if (course.assignments.length > 32) {
        course.partial = true
        course.assignments.length = 32
      }
    }),
  )
  // Round-robin the nearest tasks across modules. Bound calls even for
  // courses with hundreds of activities or very large historic cohorts.
  const queue = courses
    .flatMap((course) => course.assignments.map((task, index) => ({ task, index, course })))
    .sort((a, b) => a.index - b.index || distance(a.task) - distance(b.task))
  function distance(a: Assignment) {
    return a.dueAt ? Math.abs(a.dueAt - now) : Number.MAX_SAFE_INTEGER
  }
  for (const { course } of queue.slice(12)) course.partial = true
  for (let start = 0; start < Math.min(queue.length, 12); start += 4) {
    await Promise.all(
      queue.slice(start, start + 4).map(async ({ task, course }) => {
        try {
          const { lastattempt, feedback } = details.parse(
            await request('mod_assign_get_submission_status', { assignid: String(task.id) }),
          )
          if (!lastattempt && !feedback) throw Error()
          task.status = lastattempt?.teamsubmission?.status ?? lastattempt?.submission?.status ?? null
          const extension = timestamp(lastattempt?.extensionduedate)
          if (extension && extension > (task.dueAt ?? 0)) task.dueAt = extension
          task.grade = clean(feedback?.gradefordisplay ?? '', 64) || null
          task.feedback =
            clean(
              feedback?.plugins?.find((p) => p.type === 'comments')?.editorfields?.[0]?.text ?? '',
              450,
            ) || null
        } catch {
          course.partial = true
        }
      }),
    )
  }
  if (JSON.stringify(courses).includes(token)) throw Error()
  return courses
}

export function moodleChanges(before: MoodleCourse[], after: MoodleCourse[]) {
  const changes: string[] = []
  for (const course of after) {
    const prior = before.find((c) => c.id === course.id)
    if (!prior) continue
    for (const task of course.assignments) {
      const old = prior.assignments.find((t) => t.id === task.id)
      if (!old) changes.push('New assignment · ' + task.name)
      else {
        if (task.dueAt !== old.dueAt && (task.dueAt || !course.partial))
          changes.push('Deadline changed · ' + task.name)
        if (task.status && task.status !== old.status) changes.push('Submission updated · ' + task.name)
        if ((task.grade && task.grade !== old.grade) || (task.feedback && task.feedback !== old.feedback))
          changes.push('Feedback updated · ' + task.name)
      }
    }
    for (const r of course.resources)
      if (!prior.resources.some((p) => p.url === r.url)) changes.push('New material · ' + r.name)
  }
  return changes.slice(0, 16)
}
