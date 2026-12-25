import { z } from 'zod'
import { conditions, families, rotation, budget } from './materials.mjs'

const vote = z.enum(['pass', 'fail', 'abstain'])
const hours = z.number().finite().min(0).max(8760)
const followup = z
  .discriminatedUnion('status', [
    ...['not-due', 'not-invited', 'no-return', 'opted-out'].map((status) =>
      z.strictObject({ status: z.literal(status) }),
    ),
    z.strictObject({ status: z.literal('skipped'), hours }),
    z.strictObject({
      status: z.literal('attempted'),
      hours,
      fresh: z.boolean(),
      first: z.boolean(),
      help: z.enum(['none', 'hint', 'worked-example']),
      reviews: z.tuple([vote, vote]),
      resolution: vote.optional(),
    }),
  ])
  .superRefine((f, ctx) => {
    if (f.status === 'attempted' && f.resolution && f.reviews[0] === f.reviews[1])
      ctx.addIssue({ code: 'custom', message: 'Only a disagreement can be adjudicated.' })
  })
const session = z
  .strictObject({
    status: z.enum(['completed', 'interrupted', 'skipped']),
    firstUsefulSeconds: z.int().min(0).max(budget).nullable(),
    hints: z.int().min(0).max(100),
    placement: z.enum(['too-easy', 'fit', 'too-hard', 'unknown']),
    checkpoint: z.enum(['resumed', 'lost', 'declined', 'untested']),
    recall: followup,
    transfer: followup,
  })
  .superRefine((s, ctx) => {
    if (
      s.status === 'skipped' &&
      (s.firstUsefulSeconds !== null ||
        s.hints ||
        s.placement !== 'unknown' ||
        ['resumed', 'lost'].includes(s.checkpoint) ||
        s.recall.status !== 'not-due' ||
        s.transfer.status !== 'not-due')
    )
      ctx.addIssue({ code: 'custom', message: 'Skipped teaching has no outcomes.' })
  })

// A withdrawn entry is a count only. No transcript, dates, host IDs, roster,
// free text or outcome is accepted for it. Everything is fictional.
const entry = z.discriminatedUnion('status', [
  ...['withdrawn', 'declined', 'ineligible', 'unanswered'].map((status) =>
    z.strictObject({ status: z.literal(status) }),
  ),
  z.strictObject({
    status: z.literal('consented'),
    rotation: z.int().min(0).max(11),
    sessions: z.array(session).length(6),
  }),
])
const input = z.strictObject({
  version: z.literal(1),
  synthetic: z.literal(true),
  protocol: z.strictObject({
    assistant: z.literal('fixed-simulation'),
    budgetSeconds: z.literal(budget),
    materials: z.literal('v1'),
  }),
  invitations: z.array(entry).max(500),
})
const count = (rows, f) => rows.filter(f).length
const median = (series) => {
  const ordered = series.slice().sort((a, b) => a - b)
  const n = ordered.length
  return n ? (ordered[Math.floor((n - 1) / 2)] + ordered[Math.floor(n / 2)]) / 2 : null
}

function outcome(rows, stage) {
  const o = {
    eligible: 0,
    notDue: 0,
    notInvited: 0,
    invited: 0,
    optedOut: 0,
    noReturn: 0,
    returned: 0,
    skipped: 0,
    attempted: 0,
    outsideWindow: 0,
    repeated: 0,
    assisted: 0,
    independent: 0,
    disagreements: 0,
    abstentions: 0,
    adjudicated: 0,
    unresolved: 0,
    successful: 0,
    unsuccessful: 0,
  }
  for (const row of rows) {
    const f = row[stage]
    if (f.status === 'not-due') {
      o.notDue++
      continue
    }
    o.eligible++
    if (f.status === 'not-invited') {
      o.notInvited++
      continue
    }
    o.invited++
    if (f.status === 'opted-out') {
      o.optedOut++
      continue
    }
    if (f.status === 'no-return') {
      o.noReturn++
      continue
    }
    o.returned++
    if (f.status === 'skipped') {
      o.skipped++
      continue
    }
    o.attempted++
    if (stage === 'recall' ? f.hours < 24 || f.hours > 48 : f.hours < 168) {
      o.outsideWindow++
      continue
    }
    if (!f.first || !f.fresh) {
      o.repeated++
      continue
    }
    if (f.help !== 'none') {
      o.assisted++
      continue
    }
    o.independent++
    const [a, b] = f.reviews
    if (a !== b) o.disagreements++
    if (f.reviews.includes('abstain')) o.abstentions++
    if (f.resolution && f.resolution !== 'abstain') o.adjudicated++
    const judgement = a === b ? a : f.resolution
    if (judgement === 'pass') o.successful++
    else if (judgement === 'fail') o.unsuccessful++
    else o.unresolved++
  }
  const judged = o.successful + o.unsuccessful
  const missing = o.eligible - judged
  return {
    ...o,
    judged,
    missing,
    observedSuccessFraction: judged ? o.successful / judged : null,
    // These are sensitivity bounds for the eligible set, not confidence limits.
    eligibleSuccessBounds: o.eligible
      ? [o.successful / o.eligible, (o.successful + missing) / o.eligible]
      : null,
  }
}

function summarise(rows) {
  const times = rows.flatMap((s) => (s.firstUsefulSeconds === null ? [] : [s.firstUsefulSeconds]))
  const resumed = count(rows, (s) => s.checkpoint === 'resumed')
  const lost = count(rows, (s) => s.checkpoint === 'lost')
  return {
    sessions: rows.length,
    completed: count(rows, (s) => s.status === 'completed'),
    interrupted: count(rows, (s) => s.status === 'interrupted'),
    skipped: count(rows, (s) => s.status === 'skipped'),
    instruction: {
      observed: times.length,
      missing: rows.length - times.length,
      medianSeconds: median(times),
    },
    hints: rows.reduce((sum, s) => sum + s.hints, 0),
    placement: {
      tooEasy: count(rows, (s) => s.placement === 'too-easy'),
      tooHard: count(rows, (s) => s.placement === 'too-hard'),
      fit: count(rows, (s) => s.placement === 'fit'),
      unknown: count(rows, (s) => s.placement === 'unknown'),
    },
    checkpoints: {
      tested: resumed + lost,
      resumed,
      lost,
      declined: count(rows, (s) => s.checkpoint === 'declined'),
      untested: count(rows, (s) => s.checkpoint === 'untested'),
    },
    recall: outcome(rows, 'recall'),
    transfer: outcome(rows, 'transfer'),
  }
}

export function reportPilot(raw) {
  const { invitations, protocol } = input.parse(raw)
  const active = invitations.filter((v) => v.status === 'consented')
  const withdrawn = count(invitations, (v) => v.status === 'withdrawn')
  const declined = count(invitations, (v) => v.status === 'declined')
  const frequency = Array.from({ length: 12 }, (_, i) => count(active, (v) => v.rotation === i))
  const sessions = active.flatMap((v) =>
    rotation(v.rotation).map((design, i) => ({ ...design, ...v.sessions[i] })),
  )
  const byCondition = Object.fromEntries(
    conditions.map((condition) => {
      const group = sessions.filter((s) => s.condition === condition)
      return [
        condition,
        {
          ...summarise(group),
          byFamily: Object.fromEntries(
            families.map((family) => [family, summarise(group.filter((s) => s.family === family))]),
          ),
        },
      ]
    }),
  )
  return {
    label: 'Synthetic rehearsal only. No learner outcomes or evidence of effectiveness.',
    protocol,
    invitations: {
      invited: invitations.length,
      unanswered: count(invitations, (v) => v.status === 'unanswered'),
      ineligible: count(invitations, (v) => v.status === 'ineligible'),
      eligible: active.length + withdrawn + declined,
      declined,
      consented: active.length + withdrawn,
      withdrawn,
      retained: active.length,
    },
    fullyCounterbalanced: !!active.length && new Set(frequency).size === 1,
    unit: 'One teaching session per condition and family per retained fictional adult. The two sessions are related.',
    totals: summarise(sessions),
    byCondition,
  }
}
