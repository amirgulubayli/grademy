import type { PlanInput } from './types'
import { topicKey } from './evidence'
import { report } from './stats'
import { sessions } from './sessions'
import { timeRows } from './effort'

// A reproducible private view of recent saves. No profiling by time of day,
// background activity, transcript length or inferred learning style.
export function studySummary(input: PlanInput, days = 7) {
  const { work, now, profile, subjectId, topic } = input
  const active = new Set(
    input.subjects.filter((s) => !s.archived && (!subjectId || s.id === subjectId)).map((s) => s.id),
  )
  const inScope = (id: string, label = '') =>
    active.has(id) && (!topic || topicKey(label) === topicKey(topic))
  const rows = timeRows(input).filter(
    (w) =>
      inScope(w.subjectId, w.topic) &&
      w.updatedAt <= now &&
      w.status !== 'open' &&
      w.keyOrigin !== 'imported' &&
      (w.kind === 'lesson' ||
        w.minutes > 0 ||
        (['check', 'graph', 'paper'].includes(w.kind) && !!w.answer.trim())),
  )
  const { current, past } = report(rows, now, days, profile.timezone)
  const today = current.data[days - 1].date
  const end = new Date(Date.parse(today) + 6 * 86400000).toISOString().slice(0, 10)
  const open = input.commitments.filter((c) => !c.done && inScope(c.subjectId, c.topic))
  const due = open.filter((c) => c.date >= today && c.date <= end)
  // Only use sessions with actual reported duration. Exclude papers and groups
  // containing estimates so a generated duration cannot become a habit.
  const groups = sessions(
    current.data.flatMap((d) => d.rows),
    profile.timezone,
  )
  const lengths = groups
    .filter((g) => g.items.every((w) => w.timeKind === 'reported' && w.minutes > 0))
    .map((g) => g.items.reduce((n, w) => n + w.minutes, 0))
    .sort((a, b) => a - b)
  const middle = Math.floor(lengths.length / 2)
  const median =
    lengths.length < 3
      ? null
      : Math.round((lengths[middle] + lengths[Math.floor((lengths.length - 1) / 2)]) / 2)
  return {
    days,
    from: current.data[0].date,
    through: today,
    limitedHistory: work.length >= 750,
    activeDays: current.active,
    previousActiveDays: past.active,
    minutes: { timed: current.timed, reported: current.reported, estimated: current.estimated },
    reportedSessions: lengths.length,
    medianReportedMinutes: median,
    checks: {
      total: current.checks,
      assisted: current.assisted,
      independent: current.independent,
      independentCorrect: current.right,
      unverified: current.unverified,
    },
    tasks: {
      open: open.length,
      overdue: open.filter((c) => c.date < today).length,
      dueInNextSevenDays: due.length,
      plannedMinutesDue: due.reduce((n, c) => n + c.minutes, 0),
    },
  }
}
