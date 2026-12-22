import { MODES } from './types'
import type { Mode, Plan, PlanInput, Recommendation, Work } from './types'
import { practicePrompt } from './prompts'

const dayMs = 86400000
const iso = (day: number) => new Date(day * dayMs).toISOString().slice(0, 10)
function calendar(timeZone: string) {
  let format: Intl.DateTimeFormat
  try {
    format = new Intl.DateTimeFormat('sv-SE', { timeZone })
  } catch {
    format = new Intl.DateTimeFormat('sv-SE', { timeZone: 'UTC' })
  }
  return (time: number) => Date.parse(format.format(time)) / dayMs
}

const marked = (w: Work) => w.help === 'independent' && w.marker === 'key' && w.correct !== null
const assessment = (w: Work) => w.kind === 'check' || w.kind === 'paper' || w.kind === 'graph'
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

// Attribute at most one later check to each teaching event, within the same topic.
// An intervening attempt breaks the association, including supported practice.
function comparison(history: Work[], day: (time: number) => number) {
  const counts = new Map<Mode, { passed: number; total: number }>()
  let lesson: Work | undefined
  for (const w of history) {
    if (w.kind === 'lesson') {
      lesson = w
      continue
    }
    if (!assessment(w)) continue
    if (
      lesson &&
      marked(w) &&
      day(w.createdAt) > day(lesson.updatedAt) &&
      w.createdAt - lesson.updatedAt <= 14 * dayMs &&
      w.createdAt - lesson.updatedAt >= dayMs
    ) {
      const count = counts.get(lesson.mode) ?? { passed: 0, total: 0 }
      count.total++
      if (w.correct) count.passed++
      counts.set(lesson.mode, count)
    }
    lesson = undefined
  }
  const rows = [...counts]
    .filter(([, n]) => n.total >= 3)
    .sort(([, a], [, b]) => b.passed / b.total - a.passed / a.total)
  if (rows.length < 2) return
  const [[mode, a], [other, b]] = rows
  if (a.passed / a.total - b.passed / b.total < 0.2) return
  return {
    mode,
    detail: `Later independent checks after ${mode} were ${a.passed}/${a.total}, after ${other} ${b.passed}/${b.total}. Small samples and question difficulty may explain this. You can change formats.`,
  }
}

export function plan(input: PlanInput): Plan {
  const { profile, now } = input
  const prefs = profile.preferences
  const budget = Math.floor(input.minutes ?? prefs.minutes)
  const day = calendar(profile.timezone)
  const today = day(now)
  const result: Plan = { suggestions: [], insights: [], reviews: [] }
  const options: { score: number; age: number; item: Recommendation }[] = []
  const latest = new Map<string, Work>()
  for (const w of input.work) {
    const prior = latest.get(w.id)
    if (!prior || prior.version < w.version || (prior.version === w.version && prior.updatedAt < w.updatedAt))
      latest.set(w.id, w)
  }
  const work = [...latest.values()]
    .filter((w) => w.updatedAt <= now)
    .sort((a, b) => a.updatedAt - b.updatedAt || compare(a.id, b.id))

  for (const subject of input.subjects) {
    const subjectId = subject.id
    if (subject.archived) continue
    const records = work
      .filter((w) => w.subjectId === subjectId)
      .map((w) => (w.topic.trim() ? w : { ...w, topic: subject.topics[0] || subject.name }))
    const focused = !input.subjectId || input.subjectId === subjectId
    const dates = [
      subject.deadline,
      ...input.commitments.filter((c) => c.subjectId === subjectId && !c.done).map((c) => c.date),
    ]
      .filter(
        (d) =>
          /^\d{4}-\d{2}-\d{2}$/.test(d) &&
          Number.isFinite(Date.parse(d)) &&
          iso(Date.parse(d) / dayMs) === d &&
          d >= iso(today),
      )
      .sort()
    const due = dates[0]
    const days = due ? Date.parse(due) / dayMs - today : Infinity
    const pressure = days <= 1 ? 85 : days <= 3 ? 44 : days <= 7 ? 18 : 0
    const finished = records.filter((w) => w.status !== 'open' && (assessment(w) || w.kind === 'lesson'))
    const last = finished.at(-1)
    const pastWeek = finished.filter((w) => assessment(w) && today - day(w.updatedAt) < 7)
    if (focused && pastWeek.filter((w) => w.help === 'assisted').length >= 2) {
      result.insights.push({
        subjectId,
        title: `Try a first step in ${subject.name}`,
        detail: 'Several checks used help this week. Write one step from memory before asking for a hint.',
      })
    }
    const neglect = last ? Math.min(14, today - day(last.updatedAt)) : 14
    const topics = new Set(
      [
        ...subject.topics,
        ...records
          .filter((w) => w.status === 'open' || assessment(w) || w.kind === 'lesson')
          .map((w) => w.topic),
      ].filter(Boolean),
    )
    if (!topics.size) topics.add(subject.name)
    for (const topic of topics) {
      const open = records.filter((w) => w.topic === topic && w.status === 'open').reverse()
      const paper = open.find((w) => w.kind === 'paper')
      if (!focused && !paper) continue
      const pending = paper ?? open.find((w) => w.minutes <= budget)
      const history = finished.filter((w) => w.topic === topic)
      const attempts = history.filter(assessment)
      const checks = attempts.filter(marked)
      const key = checks.at(-1)
      const recent = attempts.at(-1)
      const trend = prefs.inferModes && focused ? comparison(history, day) : undefined
      if (trend && !prefs.preferredMode && !prefs.avoidModes.includes(trend.mode))
        result.insights.push({ subjectId, title: `Try ${trend.mode} for ${topic}`, detail: trend.detail })

      // Only successful checks on spaced days lengthen the next interval.
      let interval = 1
      let previous = -Infinity
      for (const w of checks) {
        const date = day(w.updatedAt)
        if (!w.correct) {
          interval = 1
          previous = -Infinity
        } else if (date >= previous + interval) {
          if (Number.isFinite(previous)) interval = Math.min(28, interval * 3)
          previous = date
        }
      }
      const reviewDay = key ? (key.correct ? previous + interval : day(key.updatedAt)) : Infinity
      const overdue = today - reviewDay
      if (key && focused)
        result.reviews.push({
          subjectId,
          topic,
          date: iso(reviewDay),
          reason: key.correct ? 'Try a fresh question after a gap.' : 'Revisit the missed step.',
        })
      const repeated =
        key?.correct === false &&
        checks.at(-2)?.correct === false &&
        today - day(checks.at(-2)!.updatedAt) <= 14
      if (repeated && focused)
        result.insights.push({
          subjectId,
          title: `Break down ${topic}`,
          detail: 'Two recent independent misses. State the first step and check it before continuing.',
        })

      function add(
        kind: Recommendation['kind'],
        title: string,
        reason: string,
        mode: Mode,
        priority: number,
        evidence?: Work,
      ) {
        if (!(budget >= 1) || !Number.isFinite(budget)) return
        const format =
          paper && kind === 'resume'
            ? 'exam'
            : [prefs.preferredMode, trend?.mode, mode, ...MODES].find(
                (m) => m && !prefs.avoidModes.includes(m),
              )
        if (!format) return
        const minutes = Math.min(
          budget,
          kind === 'resume' && evidence?.minutes ? evidence.minutes : kind === 'new' ? 5 : 10,
        )
        const base = {
          subjectId,
          topic,
          title,
          kind,
          minutes,
          mode: format,
          reason: pressure ? `${reason} Due ${due}.` : reason,
          ...(evidence && { workId: evidence.id }),
          ...(due && { due }),
        }
        const item = { ...base, prompt: practicePrompt(subject, base, !!repeated, !!paper) }
        options.push({ item, score: priority + pressure + neglect, age: overdue })
      }

      if (pending)
        add(
          'resume',
          paper ? 'Return to your paper' : `Continue ${topic}`,
          paper ? 'Your paper is still open. Check its clock.' : 'You left this task unfinished.',
          pending.mode,
          paper ? 500 : 72,
          pending,
        )
      if (!focused || paper) continue
      if (key?.correct === false) {
        add(
          'repair',
          repeated ? `Check the basics of ${topic}` : `Fix one step in ${topic}`,
          repeated
            ? 'Two recent independent checks missed this step.'
            : 'Your last independently marked check missed this topic.',
          'explain',
          repeated ? 68 : 58,
          key,
        )
      } else if (recent?.marker === 'key' && recent.correct === false && recent.help !== 'independent') {
        add(
          'repair',
          `Retry ${topic} unaided`,
          'A marked item was missed. Check it again without help.',
          'practice',
          52,
          recent,
        )
      } else if (overdue >= 0) {
        add(
          'review',
          `Recall ${topic} without notes`,
          overdue ? `Review was due ${iso(reviewDay)}.` : 'A spaced check is due today.',
          'recall',
          42 + Math.min(24, overdue),
          key,
        )
      } else if (recent && !marked(recent)) {
        add(
          'practice',
          `Try ${topic} unaided`,
          recent.help === 'assisted'
            ? 'Your last attempt used help.'
            : 'The last result still needs independent confirmation.',
          'practice',
          38,
          recent,
        )
      } else if (pressure) {
        add('deadline', `Rehearse ${topic}`, 'Practise one likely assessment task.', 'exam', 18)
      } else if (!history.length) {
        add(
          'new',
          `Try one question on ${topic}`,
          'Start with a short check to find your next step.',
          'practice',
          16,
        )
      } else {
        add(
          'practice',
          `Apply ${topic} in a new setting`,
          key ? 'Test transfer before the next review.' : 'Check what you can do after the lesson.',
          'practice',
          key ? 0 : 24,
          key ?? history.at(-1),
        )
      }
      if (
        topics.size === 1 &&
        !pending &&
        budget >= 3 &&
        !prefs.avoidModes.includes('teach-back') &&
        !prefs.preferredMode &&
        !trend
      ) {
        add(
          'practice',
          `Explain ${topic} aloud`,
          'Use your own example to spot gaps in the reasoning.',
          'teach-back',
          -15,
        )
      }
    }
  }

  options.sort(
    (a, b) =>
      b.score - a.score ||
      b.age - a.age ||
      compare(a.item.subjectId, b.item.subjectId) ||
      compare(a.item.topic, b.item.topic),
  )
  // Each card is an alternative for the same budget. Show another course before repeats.
  const seen = new Set<string>()
  const rest: Recommendation[] = []
  for (const { item } of options) {
    if (seen.has(item.subjectId)) rest.push(item)
    else {
      seen.add(item.subjectId)
      result.suggestions.push(item)
    }
  }
  result.suggestions = result.suggestions.concat(rest).slice(0, 4)
  result.reviews.sort(
    (a, b) => compare(a.date, b.date) || compare(a.subjectId, b.subjectId) || compare(a.topic, b.topic),
  )
  return result
}
