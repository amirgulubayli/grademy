import {
  addDays,
  calendarDays,
  dateDiff,
  dayStart,
  localDate,
  minute,
  subtract,
  windowMinutes,
  type Capacity,
} from './academic-time'
import {
  stageNames,
  type AcademicBlock,
  type AcademicState,
  type Assessment,
  type StudyStage,
  type PlanConflict,
} from './academic'
import type { Commitment } from './types'
import type { Pin, Schedule } from './week'

type Step = { stage: StudyStage; minutes: number }
type Input = {
  state: AcademicState
  now: number
  timezone: string
  commitments: Commitment[]
  schedule: Schedule
  rebalance?: boolean
  replace?: Set<string>
}
type WindowSlot = { date: string; minutes: number; startAt?: number; endAt?: number }
type Job = { id: string; due: number; remaining: number; target?: Assessment; steps: Step[] }
type Allocation = { blocks: AcademicBlock[]; conflicts: PlanConflict[]; left: number[]; warnings: string[] }

const stagesFor = (a: Assessment): StudyStage[] => {
  switch (a.type) {
    case 'exam':
      return ['diagnostic', 'practice', 'mock', 'correction']
    case 'essay':
    case 'project':
    case 'research':
      return ['research', 'draft', 'feedback', 'revision', 'hand-in']
    case 'presentation':
    case 'practical':
      return ['diagnostic', 'practice', 'rehearsal', 'correction']
    default:
      return ['homework']
  }
}

// The total is agreed by the learner. Never backfill a reported study duration
// from these proposed milestones. An explicit mock duration is indivisible.
export function preparationSteps(a: Assessment, total: number, completed: StudyStage[] = []): Step[] {
  if (total <= 0) return []
  let stages = stagesFor(a).filter((s) => !completed.includes(s))
  if (a.submission === 'returned') stages = ['revision', 'hand-in']
  if (a.type === 'exam' && stages.length === 4 && total >= 70 && (a.mockMinutes ?? 30) === 30) {
    const first = Math.floor((total - 60) / 10) * 5
    return [
      { stage: 'diagnostic', minutes: Math.min(30, first) },
      { stage: 'practice', minutes: total - 60 - Math.min(30, first) },
      { stage: 'mock', minutes: 30 },
      { stage: 'correction', minutes: 30 },
    ]
  }
  const mock = stages.includes('mock') ? (a.mockMinutes ?? (total >= 20 ? undefined : 0)) : 0
  if (mock === 0) stages = stages.filter((s) => s !== 'mock')
  const flexible = stages.filter((s) => s !== 'mock' || mock === undefined)
  const rest = Math.max(0, total - (mock ?? 0))
  if (!flexible.length && rest > 0) flexible.push(a.type === 'homework' ? 'homework' : 'practice')
  // Collapse optional milestones when the agreed goal is very short.
  const keep = new Set<StudyStage>(flexible)
  for (const s of [
    'research',
    'feedback',
    'diagnostic',
    'revision',
    'practice',
    'draft',
    'rehearsal',
    'correction',
    'hand-in',
    'homework',
  ] as StudyStage[]) {
    if (keep.size <= Math.max(1, Math.floor(rest / 5))) break
    keep.delete(s)
  }
  if (rest && keep.size === 1 && keep.has('hand-in') && !completed.includes('draft') && total < 10) {
    keep.delete('hand-in')
    keep.add(a.submission === 'returned' ? 'revision' : 'draft')
  }
  const order = stagesFor(a)
  const sequence = [...new Set([...order, ...keep])].filter((s) => keep.has(s) || (s === 'mock' && !!mock))
  const result: Step[] = []
  let remaining = rest,
    slots = keep.size
  for (const stage of sequence) {
    if (stage === 'mock' && mock) {
      result.push({ stage, minutes: mock })
      continue
    }
    if (!remaining || !slots) continue
    const duration = slots === 1 ? remaining : Math.max(5, Math.floor(remaining / slots / 5) * 5)
    result.push({ stage, minutes: duration })
    remaining -= duration
    slots--
  }
  return result
}

function consume(day: Capacity, start: number, end: number, count: number): WindowSlot {
  day.minutes -= count
  day.windows = subtract(day.windows, start, end)
  return { date: day.date, minutes: count, ...(day.timed ? { startAt: start, endAt: end } : {}) }
}

// Use civil days for flexible minutes. Their exact times are unknown so a
// deadline part-way through the same day cannot rely on them.
function takeLatest(
  days: Capacity[],
  deadline: number,
  minutes: number,
  continuous: boolean,
  timezone: string,
  minimum = 5,
) {
  const made: WindowSlot[] = []
  let missing = minutes
  for (let i = days.length - 1; i >= 0 && missing > 0; i--) {
    const day = days[i]
    if (!day.minutes || (!day.timed && dayStart(addDays(day.date, 1), timezone) > deadline)) continue
    for (const w of day.windows.slice().reverse()) {
      const end = Math.min(w.end, deadline)
      const available = Math.min(day.minutes, windowMinutes({ start: w.start, end }), missing)
      if (available < (continuous ? minutes : Math.min(minimum, missing))) continue
      made.push(consume(day, end - available * minute, end, available))
      missing -= available
      if (!missing) break
    }
  }
  return { made, missing }
}

// A pin reserves minutes on a date, not a new pool of time. Allocate earlier
// deadlines first against the same remaining windows. Trial a whole pin before
// committing it so a rejected pin cannot consume part of another task's slot.
function reservePins(
  days: Capacity[],
  tasks: Commitment[],
  assessments: Assessment[],
  pins: Pin[],
  reserved: Map<string, number>,
  timezone: string,
) {
  const accepted: Pin[] = []
  const rejected = new Set<string>()
  const issues: string[] = []
  const ordered = pins
    .flatMap((pin) => {
      const task = tasks.find((t) => t.id === pin.commitmentId && !t.done && t.minutes > 0)
      const day = days.find((d) => d.date === pin.date)
      if (!task || !day) return []
      const a = assessments.find((t) => t.commitmentId === task.id)
      if (a && a.status !== 'open') return []
      const deadline = a?.dueAt ?? dayStart(addDays(task.date, 1), timezone)
      return [{ pin, task, day, deadline, key: a?.id ?? task.id, remaining: a?.remaining ?? task.minutes }]
    })
    .sort(
      (a, b) =>
        a.deadline - b.deadline || a.pin.date.localeCompare(b.pin.date) || a.task.id.localeCompare(b.task.id),
    )
  for (const { pin, task, day, deadline, key, remaining } of ordered) {
    const prior = reserved.get(key) ?? 0
    const trial = { ...day, windows: day.windows.slice() }
    if (
      pin.minutes > remaining - prior ||
      takeLatest([trial], deadline, pin.minutes, false, timezone, 1).missing
    ) {
      rejected.add(task.id)
      issues.push('Check the pinned time for ' + task.title + ' on ' + pin.date + '.')
      continue
    }
    day.minutes = trial.minutes
    day.windows = trial.windows
    reserved.set(key, prior + pin.minutes)
    accepted.push(pin)
  }
  return { accepted, rejected, issues }
}

// Only the remaining portion of an active slot can still cover outstanding
// work. Use the displayed clock minute so opening a slot at its start works
// across multiple HTTP reads. An unstarted timed mock is indivisible.
export function usableReservation(b: AcademicBlock, now: number) {
  if (b.endAt === undefined || b.startAt === undefined) return b.minutes
  const left = Math.min(b.minutes, Math.max(0, Math.ceil((b.endAt - now) / minute)))
  return b.stage === 'mock' && left < b.minutes ? 0 : left
}

// Recompute at the reader's clock. Elapsed openings cannot cover a deadline
// even when other time is available later on the same day. Only the supplied
// capacity is consumed. The saved timetable and pin choices remain unchanged.
export function reserveExistingTime(
  days: Capacity[],
  state: Pick<AcademicState, 'assessments' | 'blocks'>,
  tasks: Commitment[],
  pins: Pin[],
  now: number,
  timezone: string,
) {
  const planned = new Map<string, number>()
  const missedMocks = new Map<string, number>()
  const today = localDate(now, timezone)
  const targets = new Map(state.assessments.filter((a) => a.status === 'open').map((a) => [a.id, a]))
  for (const b of state.blocks) {
    const a = targets.get(b.assessmentId)
    if (!a || b.status !== 'planned' || (b.endAt === undefined ? b.date < today : b.endAt <= now)) continue
    const usable = usableReservation(b, now)
    if (b.stage === 'mock' && !usable) missedMocks.set(a.id, b.minutes)
    if ((b.endAt ?? dayStart(addDays(b.date, 1), timezone)) <= a.dueAt)
      planned.set(a.id, (planned.get(a.id) ?? 0) + usable)
    const day = days.find((d) => d.date === b.date)
    if (!day) continue
    let left = b.minutes
    if (b.startAt !== undefined && b.endAt !== undefined) {
      const start = Math.max(b.startAt, Math.ceil(now / minute) * minute)
      left = Math.max(0, Math.floor((b.endAt - start) / minute))
      day.windows = subtract(day.windows, start, b.endAt)
    }
    day.minutes = Math.max(0, day.minutes - left)
  }
  const reserved = new Map(planned)
  const result = reservePins(days, tasks, state.assessments, pins, reserved, timezone)
  return { ...result, planned, reserved, missedMocks }
}

function reserveAccepted(days: Capacity[], b: AcademicBlock, now: number, timezone: string) {
  const day = days.find((d) => d.date === b.date)
  if (!day) return false
  if (b.startAt === undefined || b.endAt === undefined) {
    if (b.minutes > day.minutes) return false
    const result = takeLatest(
      [day],
      dayStart(addDays(b.date, 1), timezone),
      b.minutes,
      b.stage === 'mock',
      timezone,
    )
    return !result.missing
  }
  // Time already elapsed inside a current block is unavailable for other
  // reservations. It is never recorded as effort here.
  const start = Math.max(Math.ceil(now / minute) * minute, b.startAt)
  const count = Math.max(0, Math.floor((b.endAt - start) / minute))
  if (!count) return true
  if (!day.timed || count > day.minutes || !day.windows.some((w) => w.start <= start && w.end >= b.endAt!))
    return false
  consume(day, start, b.endAt, count)
  return true
}

function solve(days: Capacity[], jobs: Job[], timezone: string, latestFirst: boolean): Allocation {
  const slots = days.map((d) => ({ ...d, windows: d.windows.slice() }))
  const blocks: AcademicBlock[] = [],
    conflicts: PlanConflict[] = [],
    warnings: string[] = []
  const missingByJob = new Map<string, number>()
  for (const job of latestFirst ? jobs.slice().reverse() : jobs) {
    const target = job.target
    let missing = 0,
      continuous = 0,
      deadline = job.due
    let beforeCorrection: { slots: Capacity[]; count: number; minutes: number } | undefined
    for (const step of job.steps.slice().reverse()) {
      const exact = step.stage === 'mock'
      if (step.stage === 'correction' && job.steps.some((s) => s.stage === 'mock')) {
        beforeCorrection = {
          slots: slots.map((d) => ({ ...d, windows: d.windows.slice() })),
          count: blocks.length,
          minutes: step.minutes,
        }
      }
      let { made, missing: gap } = takeLatest(slots, deadline, step.minutes, exact, timezone)
      if (exact && gap && beforeCorrection) {
        // Never reserve a correction session in place of its missing mock.
        // Return its windows first so they can still support earlier work.
        slots.splice(0, slots.length, ...beforeCorrection.slots)
        blocks.length = beforeCorrection.count
        missing = beforeCorrection.minutes
        deadline = job.due
        const retry = takeLatest(slots, deadline, step.minutes, true, timezone)
        made = retry.made
        gap = retry.missing
      }
      missing += gap
      if (gap && exact) continuous = step.minutes
      if (!target) continue
      for (const w of made) {
        deadline = w.startAt ?? dayStart(addDays(w.date, 1), timezone)
        const topic = target.topics.length === 1 ? target.topics[0] : undefined
        blocks.push({
          id: '',
          assessmentId: target.id,
          subjectId: target.subjectId,
          stage: step.stage,
          title: target.title + ' · ' + stageNames[step.stage],
          topic,
          status: 'planned',
          ...w,
        })
      }
    }
    missingByJob.set(job.id, missing)
    if (!missing) continue
    if (!target) {
      warnings.push('An existing task needs ' + missing + ' more minutes before its deadline.')
      continue
    }
    conflicts.push({
      assessmentId: target.id,
      subjectId: target.subjectId,
      deadline: target.dueAt,
      missing,
      reason: continuous
        ? 'No continuous ' + continuous + '-minute opening for the mock.'
        : 'Insufficient confirmed time before the deadline.',
      suggestion: continuous
        ? 'Add a continuous opening or agree a shorter paper with reduced coverage.'
        : 'Add a free window before the deadline or agree a smaller goal.',
      ...(continuous ? { continuous } : {}),
    })
  }
  return { blocks, conflicts, left: jobs.map((j) => missingByJob.get(j.id) ?? 0), warnings }
}

// Resolve deadline competition together. Try both orders of backward placement
// and compare shortfalls chronologically so an earlier hand-in stays protected.
export function allocateAcademic(input: Input) {
  const { state, now, timezone, schedule } = input
  const today = localDate(now, timezone)
  const active = state.assessments.filter((a) => a.status === 'open')
  const linked = new Set(state.assessments.map((a) => a.commitmentId).filter(Boolean))
  const tasks = input.commitments.filter((c) => !c.done && c.minutes > 0)
  const latest = Math.max(7, ...active.map((a) => 1 + dateDiff(today, localDate(a.dueAt, timezone))))
  const horizon = Math.min(366, latest)
  const issues: string[] = [],
    warnings: string[] = []
  if (latest > horizon)
    warnings.push('This proposal only uses the next 366 days. Revisit later deadlines as dates approach.')
  const days = calendarDays(state, today, horizon, timezone, now, schedule, warnings)
  const fixed: AcademicBlock[] = [],
    removed: AcademicBlock[] = []
  const reserved = new Map<string, number>(),
    completed = new Map<string, StudyStage[]>()
  const remember = (id: string, n: number) => reserved.set(id, (reserved.get(id) ?? 0) + n)
  const missed = state.blocks.filter(
    (b) =>
      b.status === 'missed' ||
      (b.status === 'planned' && (b.endAt === undefined ? b.date < today : b.endAt <= now)),
  )
  const expired = new Set(missed.map((b) => b.id))
  for (const b of state.blocks) {
    if (b.status === 'done' || expired.has(b.id)) {
      if (b.status === 'done') {
        const prior = completed.get(b.assessmentId) ?? []
        completed.set(b.assessmentId, [...prior, b.stage])
      }
      fixed.push(expired.has(b.id) ? { ...b, status: 'missed' } : b)
      continue
    }
    const a = active.find((a) => a.id === b.assessmentId)
    if (!a || input.rebalance || input.replace?.has(b.assessmentId)) {
      removed.push(b)
      continue
    }
    const usable = usableReservation(b, now)
    if (
      !usable ||
      (b.endAt ?? dayStart(addDays(b.date, 1), timezone)) > a.dueAt ||
      !reserveAccepted(days, b, now, timezone)
    )
      issues.push(
        'A confirmed session for ' +
          a.title +
          ' on ' +
          b.date +
          ' no longer fits. Preview a new timetable before making this change.',
      )
    fixed.push(b)
    remember(a.id, usable)
    if (b.stage === 'mock' && usable) completed.set(a.id, [...(completed.get(a.id) ?? []), 'mock'])
  }
  // An existing pinned task counts toward a linked target. Its reserved time
  // must be available before the actual deadline, even with a new assessment.
  issues.push(...reservePins(days, tasks, state.assessments, schedule.pins, reserved, timezone).issues)
  const jobs: Job[] = []
  for (const a of active) {
    const remaining = a.remaining - (reserved.get(a.id) ?? 0)
    if (remaining < 0)
      issues.push('Review the reserved minutes for ' + a.title + ' after changing the amount left.')
    if (remaining <= 0) continue
    const steps = preparationSteps(a, remaining, completed.get(a.id))
    if (steps.reduce((sum, s) => sum + s.minutes, 0) !== remaining) {
      issues.push(
        'The timed mock for ' +
          a.title +
          ' is longer than the work left. Confirm a shorter mock or increase the remaining minutes.',
      )
      continue
    }
    jobs.push({ id: a.id, due: a.dueAt, remaining, target: a, steps })
  }
  for (const c of tasks) {
    if (linked.has(c.id) || dateDiff(today, c.date) >= horizon) continue
    const remaining = c.minutes - (reserved.get(c.id) ?? 0)
    if (remaining <= 0) continue
    jobs.push({
      id: c.id,
      due: dayStart(addDays(c.date, 1), timezone),
      remaining,
      steps: [{ stage: 'homework', minutes: remaining }],
    })
  }
  jobs.sort((a, b) => a.due - b.due || a.id.localeCompare(b.id))
  let allocation = solve(days, jobs, timezone, true)
  if (allocation.left.some((n) => n > 0) && jobs.length > 1) {
    const other = solve(days, jobs, timezone, false)
    const first = allocation.left.findIndex((n, i) => n !== other.left[i])
    if (first >= 0 && other.left[first] < allocation.left[first]) allocation = other
  }
  const blocks = [...fixed, ...allocation.blocks.reverse()].sort(
    (a, b) => a.date.localeCompare(b.date) || (a.startAt ?? Infinity) - (b.startAt ?? Infinity),
  )
  const conflicts = allocation.conflicts.sort((a, b) => a.deadline - b.deadline)
  warnings.push(...allocation.warnings)
  if (blocks.some((b) => b.status === 'planned' && b.startAt === undefined))
    warnings.push(
      'Day-only reservations are flexible. Confirm a continuous opening before starting a timed paper.',
    )
  return { blocks, conflicts, issues, warnings, removed }
}
