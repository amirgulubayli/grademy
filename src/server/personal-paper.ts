import { z } from 'zod'
import { outlinePaper, authorPrompt, ScopeError, type PersonalPlan } from '../domain/personal-paper'
import { topicKey } from '../domain/evidence'
import { paperBase, planPaperSchema, type Blueprint, type Question } from '../domain/papers'
import { ApiError, ensure, type Context } from './http'
import { digest } from './identity'
import { workspace } from './records'

type Spec = z.infer<typeof planPaperSchema>
export type StoredOutline = {
  links: (string | null)[]
  conditions: string
  courseVersion: number
  assessmentVersion?: number
}
const plain = (s: string) => topicKey(s.normalize('NFKC')).replace(/[.?!]+$/, '')
export const paperPracticeSchema = paperBase
  .pick({ operationId: true, subjectId: true, personal: true })
  .required()

async function prepare(ctx: Context, { subjectId, ...request }: Spec) {
  const data = await workspace(ctx, { subjectId })
  ensure(
    !data.work.some((w) => w.status === 'open' && w.paperDeadline),
    409,
    'Finish the running paper first.',
  )
  const subject = data.subjects.find((s) => s.id === subjectId && !s.archived)
  ensure(subject, 404, 'Choose an active course.')
  const assessment = request.assessmentId
    ? data.academic?.assessments.find((a) => a.id === request.assessmentId && a.subjectId === subjectId)
    : undefined
  ensure(!request.assessmentId || assessment, 404, 'Choose an assessment from this course.')
  try {
    const outline = outlinePaper(subject, data.work, request, assessment)
    const metadata: StoredOutline = {
      links: outline.items.map((i) => i.linkedWork ?? null),
      conditions: outline.conditions,
      courseVersion: subject.version,
      assessmentVersion: assessment?.version,
    }
    const fingerprint = await digest(JSON.stringify([ctx.user.id, request, outline, metadata]))
    const plan: PersonalPlan = {
      ...outline,
      personal: { request, fingerprint },
      prompt: authorPrompt(outline),
      canWriteLocally:
        request.purpose !== 'mock' &&
        outline.items.length <= 5 &&
        outline.items.every((i) => i.kind === 'written' || i.kind === 'any'),
    }
    return { plan, metadata }
  } catch (error) {
    if (error instanceof ScopeError) throw new ApiError(400, error.message)
    throw error
  }
}
export async function planPersonalPaper(ctx: Context, input: Spec) {
  return (await prepare(ctx, input)).plan
}

// The host sees a compact blueprint only. Prior prompts and solution keys
// never leave this comparison, including when a match is found.
async function previousPrompts(ctx: Context, subjectId: string) {
  const rows = await ctx.db
    .prepare(
      `SELECT prompt FROM work WHERE owner=? AND subject_id=? AND prompt<>''
      UNION ALL SELECT json_extract(q.value,'$.prompt') AS prompt
      FROM papers p,json_each(p.blueprint,'$.questions') q WHERE p.owner=? AND p.subject_id=?`,
    )
    .bind(ctx.user.id, subjectId, ctx.user.id, subjectId)
    .all<{ prompt: string }>()
  return new Set(rows.results.map((r) => plain(r.prompt)))
}
export async function checkPersonalPaper(ctx: Context, spec: Blueprint) {
  const { personal } = spec
  if (!spec.paperKind || spec.paperKind === 'original') {
    const official =
      /^(?:(?:an?|the)\s+)?(?:official|genuine|authentic)\s+(?:past\s+)?(?:exam(?:ination)?\s+|question\s+)?paper\b/i
    ensure(
      ![spec.source, spec.title].some((text) => official.test(text.trim())),
      400,
      'Label generated questions as original practice. Use a confirmed permitted source for an existing paper.',
    )
  }
  if (!personal) {
    ensure(
      !spec.paperKind || spec.paperKind === 'original',
      400,
      'Confirm the permitted question paper and edition with get_paper_plan first.',
    )
    return
  }
  const { plan, metadata } = await prepare(ctx, { ...personal.request, subjectId: spec.subjectId })
  ensure(
    personal.fingerprint === plan.personal.fingerprint,
    409,
    'Your course or assessment has changed. Review a fresh plan.',
  )
  ensure(
    spec.paperKind === plan.paperKind && spec.sourceId === plan.sourceId && spec.source === plan.source,
    400,
    'Keep the identified source, edition and origin from the plan.',
  )
  ensure(
    spec.minutes === plan.minutes &&
      spec.notesAllowed === plan.notesAllowed &&
      spec.questions.length === plan.items.length,
    400,
    'Keep the planned time, materials and question count.',
  )
  const previous = await previousPrompts(ctx, spec.subjectId)
  const seen = new Set<string>()
  for (const [index, q] of spec.questions.entries()) {
    const slot = plan.items[index]
    const number = String(index + 1)
    ensure(
      q.topic === slot.topic &&
        q.marks === slot.marks &&
        q.criterion === slot.criterion &&
        (slot.kind === 'any' || q.kind === slot.kind),
      400,
      'Use the agreed topic, criterion, marks and format for question ' + number + '.',
    )
    const stem = plain(q.prompt)
    ensure(
      !seen.has(stem) && !previous.has(stem),
      400,
      'Replace question ' + number + '. It repeats an earlier prompt.',
    )
    seen.add(stem)
    const hint =
      /\b(?:correct answer|answer key|solution|answer|key|the answer|mark scheme)\s*(?:is\b|:|=|→)/i.test(
        q.prompt,
      )
    const exposed = q.kind !== 'written' && plain(q.prompt).endsWith('answer is ' + plain(q.key))
    ensure(
      !hint && !exposed && plain(q.explanation) !== stem,
      400,
      'Replace question ' + number + '. Keep the answer and marking guidance separate.',
    )
    if (q.kind === 'choice')
      ensure(
        !q.choices.some((c) => /\(correct\)|\[answer\]|[✓✔]/i.test(c)),
        400,
        'Remove the answer cue from question ' + number + '.',
      )
  }
  return metadata
}

const tasks = [
  [
    'Teach the idea to someone new. Explain why one important step works, using a concrete example.',
    'Check that the explanation identifies the step, justifies it and uses a matching example.',
  ],
  [
    'Construct a tempting but incorrect solution or claim. Locate the first mistake and fix it.',
    'Identify a specific mistake, why it matters and how the corrected reasoning changes the result.',
  ],
  [
    'Give two examples that look alike but require different decisions. Explain what separates them.',
    'Each example should be plausible. The difference must change the decision for a stated reason.',
  ],
  [
    'Apply the idea to an unfamiliar situation. State one assumption and what would happen if it failed.',
    'Check that the assumption matters to the proposed application and that the consequence follows.',
  ],
  [
    'Make a claim and describe an observation that would make you change your mind.',
    'Require a specific claim and a test that genuinely distinguishes it from another possibility.',
  ],
] as const
export async function writtenPractice(
  ctx: Context,
  input: z.infer<typeof paperPracticeSchema>,
): Promise<Blueprint> {
  const { operationId, subjectId, personal } = input
  const plan = await planPersonalPaper(ctx, { ...personal.request, subjectId })
  ensure(
    plan.personal.fingerprint === personal.fingerprint,
    409,
    'Refresh the personal plan before creating this set.',
  )
  ensure(plan.canWriteLocally, 400, 'Ask your tutor to write this format against the agreed plan.')
  const seen = await previousPrompts(ctx, subjectId)
  const questions = plan.items.map((s, i): Question => {
    for (let n = 0; n < tasks.length; n++) {
      const [task, explanation] = tasks[(n + i) % tasks.length]
      const prompt = s.topic + (s.topic === s.criterion ? '' : ' · ' + s.criterion) + '. ' + task
      if (seen.has(plain(prompt))) continue
      seen.add(plain(prompt))
      return { kind: 'written', topic: s.topic, criterion: s.criterion, marks: s.marks, prompt, explanation }
    }
    throw new ApiError(
      409,
      'You have seen these prompts. Ask your tutor for a new example using this outline.',
    )
  })
  return {
    operationId,
    subjectId,
    personal,
    title: plan.title,
    source: plan.source,
    paperKind: 'original',
    sourceId: plan.sourceId,
    minutes: plan.minutes,
    notesAllowed: plan.notesAllowed,
    questions,
  }
}
