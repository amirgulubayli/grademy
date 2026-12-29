import { byName, resolveWork } from './course'
import { pausedPlacementWork, placementPriority } from './placement'
import { includeAgenda } from './agenda-decision'
import { MODES } from './types'
import {
  eligible as marked,
  isAssessment as assessment,
  topicKey,
  objectiveId,
  verified,
  needsRepair,
} from './evidence'
import { comparison, learningState, lessonOutcomes, taskTopic } from './learning'
import { currentReflection, distinctMisses, teach, methodLabels } from './teaching'
import type { Mode, Plan, PlanInput, Recommendation, Subject, Work } from './types'
import { practicePrompt } from './prompts'
import { adaptTeaching, awaitingLanguageFeedback, practiceFocus } from './coaching'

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

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const validDate = (d: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && iso(Date.parse(d) / dayMs) === d
const urgency = (days: number) => (days < 0 ? 74 : days <= 1 ? 85 : days <= 3 ? 44 : days <= 7 ? 18 : 0)

function deadlineLabel(date: string, today: number) {
  const days = Date.parse(date) / dayMs - today
  if (days === 0) return 'Due today'
  if (days === 1) return 'Due tomorrow'
  if (days === -1) return 'Due yesterday'
  if (days < 0) return `${-days} days overdue`
  return `Due in ${days} days`
}

// Use the same checked, fresh, unassisted evidence as the learner's skill
// record. A topic filter narrows the output, never the prerequisite history.
export function prerequisitePasses(subject: Subject, history: Work[]) {
  const evidence: Record<string, boolean> = {}
  const required = new Set(subject.outline?.flatMap((node) => node.requires))
  if (!required.size) return evidence
  const groups = new Map<string, Work[]>()
  for (const item of history) {
    if (
      item.subjectId !== subject.id ||
      item.status === 'open' ||
      (item.details?.sourceId && subject.materials?.some((m) => m.replaces === item.details?.sourceId))
    )
      continue
    const w = resolveWork(subject, item)
    const id = w.details?.objectiveRef
    if (!id || !required.has(id)) continue
    const group = groups.get(id) ?? []
    group.push(w)
    groups.set(id, group)
  }
  for (const id of required) {
    const group = groups.get(id) ?? []
    const key = learningState(group, (time) => Math.floor(time / dayMs)).key
    evidence[objectiveId(subject.id, '', id)] = key?.correct === true
  }
  return evidence
}

export function plan(input: PlanInput): Plan {
  const { profile, now } = input
  const prefs = profile.preferences
  const budget = Math.floor(input.minutes ?? prefs.minutes)
  const day = calendar(profile.timezone)
  const today = day(now)
  const result: Plan = { suggestions: [], objectives: [], insights: [], reviews: [] }
  const options: { score: number; age: number; item: Recommendation }[] = []
  const latest = new Map<string, Work>()
  for (const w of input.work) {
    const prior = latest.get(w.id)
    if (!prior || prior.version < w.version || (prior.version === w.version && prior.updatedAt < w.updatedAt))
      latest.set(w.id, w)
  }
  const focus = input.topic ? topicKey(input.topic) : undefined
  const work = [...latest.values()]
    .filter((w) => w.updatedAt <= now)
    .sort((a, b) => a.updatedAt - b.updatedAt || compare(a.id, b.id))

  for (const subject of input.subjects) {
    const subjectId = subject.id
    if (subject.archived) continue
    if (input.subjectId && input.subjectId !== subjectId) continue
    const labels = new Map(subject.topics.map((t) => [topicKey(t), t]))
    const records = work
      .filter((w) => w.subjectId === subjectId)
      .map((raw) => {
        const w = resolveWork(subject, raw)
        const name = w.topic.trim() || subject.name
        const key = topicKey(name)
        if (!labels.has(key)) labels.set(key, name)
        return { ...w, topic: labels.get(key)! }
      })
    const passes = input.prerequisiteEvidence ?? prerequisitePasses(subject, records)
    // Consider useful foundations when choosing an entry point. Never assign
    // them exam marks or use popularity to certify independent performance.
    const unlocked = new Map<string, number>()
    for (const row of subject.outline ?? []) {
      if (row.retired || passes[objectiveId(subjectId, '', row.id)]) continue
      for (const id of row.requires) unlocked.set(id, (unlocked.get(id) ?? 0) + 1)
    }
    const placed = placementPriority(input, subjectId)
    const tasks = input.commitments
      .filter((c) => c.subjectId === subjectId && !c.done && validDate(c.date))
      .sort((a, b) => compare(a.date, b.date) || compare(a.id, b.id))
    const due = validDate(subject.deadline) && subject.deadline >= iso(today) ? subject.deadline : undefined
    const pressure = due ? urgency(Date.parse(due) / dayMs - today) : 0
    const finished = records.filter(
      (w) =>
        (!focus || topicKey(w.topic) === focus) &&
        w.status !== 'open' &&
        (assessment(w) || w.kind === 'lesson'),
    )
    const last = finished.at(-1)
    const pastWeek = finished.filter((w) => assessment(w) && today - day(w.updatedAt) < 7)
    if (pastWeek.filter((w) => w.help === 'assisted').length >= 2) {
      result.insights.push({
        subjectId,
        title: `Try a first step in ${subject.name}`,
        detail: 'Several checks used help this week. Write one step from memory before asking for a hint.',
      })
    }
    const neglect = last ? Math.min(14, today - day(last.updatedAt)) : 14
    const topics = new Set(subject.topics)
    if (placed) topics.add(placed.topic)
    for (const w of records)
      if (w.status === 'open' || assessment(w) || w.kind === 'lesson') topics.add(w.topic)
    if (!topics.size) topics.add(subject.name)
    const topicsForTasks = [...topics]
    const byTask = tasks.map((task) => ({ task, topic: taskTopic(task, subject.topics) }))
    // Unmapped homework has its own route. Never invent a topic to fill a gap.
    const general = byTask.filter((row) => !row.topic)
    if (general.length) topics.add(subject.name)
    for (const topic of topics) {
      if (focus && topicKey(topic) !== focus) continue
      const open = records.filter((w) => w.topic === topic && w.status === 'open').reverse()
      const running = open.find((w) => w.kind === 'paper' && typeof w.paperDeadline === 'number')
      const explicit = input.resumeId ? open.find((w) => w.id === input.resumeId) : undefined
      const available = open.filter(
        (w) => !w.details?.response && w.minutes <= budget && !pausedPlacementWork(input, w),
      )
      const pending = running ?? explicit ?? available.find((w) => w.id === placed?.workId) ?? available[0]
      const paper = pending?.kind === 'paper'
      const history = finished.filter(
        (w) =>
          w.topic === topic &&
          !(w.details?.sourceId && subject.materials?.some((m) => m.replaces === w.details?.sourceId)),
      )
      const {
        checks,
        key,
        recent,
        reviewDay: initialDay,
        reviewReadyAt,
        stage,
        reason: stageReason,
        repeatedItem,
        lessonReview,
        attemptReview,
      } = learningState(history, day, input.adaptive)
      const node = byName(subject, topic)
      const prerequisite = node?.requires
        .map((id) => subject.outline?.find((o) => o.id === id && !o.retired))
        .find((o) => o && !passes[objectiveId(subjectId, '', o.id)])
      const identity = objectiveId(subjectId, topic, node?.id)
      const syntheticTopic = topic === subject.name && !topicsForTasks.includes(topic)
      const livePaperOnly =
        open.length > 0 &&
        open.every((w) => w.kind === 'paper') &&
        !history.length &&
        !subject.topics.includes(topic)
      if (!syntheticTopic && !livePaperOnly)
        result.objectives.push({
          subjectId,
          topic,
          objectiveId: identity,
          stage,
          reason: stageReason,
          evidenceId: (recent ?? history.at(-1))?.id,
        })
      const outcomes = prefs.inferModes
        ? lessonOutcomes(history).filter(
            (o) => now - o.checkedAt <= 90 * dayMs && !prefs.avoidModes.includes(o.mode),
          )
        : []
      const trend = comparison(outcomes)
      const report = currentReflection(history, now)
      const requestMode: Mode | undefined = report
        ? report.signal === 'remember'
          ? 'recall'
          : report.signal === 'start' || report.signal === 'pace' || report.signal === 'why'
            ? 'explain'
            : 'practice'
        : undefined
      const latestOutcome = outcomes.at(-1)
      if (latestOutcome?.method && latestOutcome.checkId === history.at(-1)?.id && !prefs.preferredMode) {
        const days = latestOutcome.elapsedDays
        result.insights.push({
          subjectId,
          title: `${topic} · ${methodLabels[latestOutcome.method]}`,
          detail: `${days === 1 ? 'One day' : days + ' days'} later, you ${latestOutcome.passed ? 'solved' : 'missed'} a fresh question without help. One check can’t tell us which method works best.`,
        })
      }
      if (trend && !prefs.preferredMode && !prefs.avoidModes.includes(trend.mode))
        result.insights.push({ subjectId, title: `Try ${trend.mode} for ${topic}`, detail: trend.detail })
      const workId = key?.id ?? history.at(-1)?.id
      const edit = workId ? input.schedule?.reviews.find((r) => r.workId === workId) : undefined
      const reviewDay =
        edit?.action === 'defer' && edit.until
          ? Math.max(initialDay, Date.parse(edit.until) / dayMs)
          : initialDay
      const dismissed = edit?.action === 'dismiss'
      const deferred = edit?.action === 'defer' && reviewDay > today
      const overdue = today - reviewDay
      const waitingForRecall = overdue >= 0 && now < reviewReadyAt && stage === 'independent' && !pressure
      if (!dismissed && (key || lessonReview || attemptReview))
        result.reviews.push({
          subjectId,
          topic,
          date: iso(reviewDay),
          workId,
          ...(reviewReadyAt > 0 && { readyAt: reviewReadyAt }),
          ...(deferred && { deferred }),
          reason: attemptReview
            ? 'Try a fresh question after a gap. This practice is separate from verified accuracy.'
            : lessonReview
              ? 'Follow up on your lesson with a new question. No independent result yet.'
              : key?.correct
                ? 'Try a fresh question after a gap.'
                : 'Revisit the missed step.',
        })
      const repeated = distinctMisses(checks, now)
      if (repeated)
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
        assignment?: PlanInput['commitments'][number],
        placementMove?: typeof placed,
      ) {
        if (!(budget >= 1) || !Number.isFinite(budget)) return
        const format =
          paper && kind === 'resume'
            ? 'exam'
            : [prefs.preferredMode, kind === 'resume' ? mode : requestMode, trend?.mode, mode, ...MODES].find(
                (m) => m && !prefs.avoidModes.includes(m),
              )
        if (!format) return
        const pin =
          assignment &&
          input.schedule?.pins.find(
            (p) =>
              p.commitmentId === assignment.id &&
              p.date === iso(today) &&
              p.date <= assignment.date &&
              p.minutes <= assignment.minutes,
          )
        const minutes = Math.min(
          pin?.minutes ?? budget,
          placementMove?.minutes ?? budget,
          budget,
          assignment
            ? assignment.minutes || 1
            : kind === 'resume' && evidence?.minutes
              ? evidence.minutes
              : kind === 'new'
                ? 5
                : 10,
        )
        const days = assignment ? Date.parse(assignment.date) / dayMs - today : Infinity
        const date = assignment?.date ?? due
        const isLate = days < 0
        const importance = assignment ? urgency(days) : pressure
        const purpose =
          stage === 'remembered' && (kind === 'practice' || kind === 'review')
            ? 'transfer'
            : kind === 'review'
              ? 'recall'
              : 'practice'
        const base: Omit<Recommendation, 'prompt'> = {
          subjectId,
          objectiveId: identity,
          stage,
          purpose,
          topic,
          title,
          kind,
          minutes,
          mode: format,
          reason: assignment
            ? `${pin ? 'Pinned for today. ' : ''}${deadlineLabel(assignment.date, today)}. ${reason}`
            : pressure && due
              ? `${reason} ${deadlineLabel(due, today)}.`
              : reason,
          ...(assignment && {
            commitmentId: assignment.id,
            taskTitle: assignment.title,
            remainingMinutes: assignment.minutes,
            overdue: isLate,
            needsTaskTopic: !byTask.find((r) => r.task === assignment)?.topic,
          }),
          ...(evidence && { workId: evidence.id }),
          ...(date && { due: date }),
        }
        const teaching = teach(base, history, now, prefs, outcomes, repeated)
        const opens = node ? (unlocked.get(node.id) ?? 0) : 0
        const entry = kind === 'new' && input.adaptive !== false && !prerequisite
        const boost = entry ? Math.min(8, (node?.core ? 5 : 0) + Math.min(4, opens * 2)) : 0
        if (boost) {
          base.reason = opens
            ? 'This is a building block for ' + (opens === 1 ? 'one more topic.' : opens + ' other topics.')
            : 'You chose this as a priority for your goal.'
        }
        if (
          teaching &&
          !placementMove &&
          input.adaptive !== false &&
          prerequisite &&
          !history.length &&
          (kind === 'new' || kind === 'deadline' || kind === 'practice')
        ) {
          base.prerequisite = { id: prerequisite.id, label: prerequisite.label }
          teaching.method = 'prerequisite'
          teaching.first =
            'Check the prerequisite “' +
            prerequisite.label +
            '” with one short question. If it is familiar, move straight to “' +
            topic +
            '”.'
          teaching.reason = 'Your course links this topic to “' + prerequisite.label + '”.'
          base.reason = kind === 'deadline' ? base.reason + ' ' + teaching.reason : teaching.reason
        }
        if (teaching) {
          base.teaching = teaching
          const latest = history.at(-1)
          if (latest?.kind === 'lesson') base.workId = latest.id
          if (report && !assignment && !placementMove) {
            base.workId = history.at(-1)!.id
            base.title = methodLabels[teaching.method] + ' · ' + topic
            base.reason = teaching.reason
          }
          if (report)
            base.purpose =
              teaching.method === 'transfer'
                ? 'transfer'
                : teaching.method === 'retrieval' && kind === 'review'
                  ? 'recall'
                  : 'practice'
        }
        if (teaching && !placementMove) {
          const skill = practiceFocus(node?.approach, input.adaptive === false ? [] : history, kind)
          if (skill) {
            base.practice = skill
            adaptTeaching(teaching, skill, base)
          }
        }
        if (placementMove && teaching) {
          teaching.first = placementMove.first
          teaching.reason = placementMove.reason
          base.title = placementMove.title
          base.reason = placementMove.reason
        }
        const item = { ...base, prompt: practicePrompt(subject, base, repeated, !!paper) }
        // Identity follows the teaching decision. Toggling a preference and
        // undoing it must recover the original decision, even after new saves.
        item.decisionId = JSON.stringify([
          iso(today),
          identity,
          kind,
          format,
          minutes,
          assignment?.id,
          base.due,
          base.workId,
          base.prerequisite?.id,
          base.stage,
          teaching?.method,
          base.purpose,
          placementMove?.kind,
          ...(item.practice ? [item.practice.approach, item.practice.languageFocus] : []),
          ...(item.practice?.feedbackPending ? ['feedback'] : []),
        ])
        const requestedHelp = report && report.signal !== 'clearer' && report.signal !== 'stretch'
        options.push({
          item,
          score:
            (requestedHelp && !assignment && kind !== 'resume' ? Math.max(45, priority) : priority) +
            (pin ? 200 : 0) +
            (placementMove ? 0 : importance) +
            (input.adaptive !== false ? Math.min(10, (node?.weight ?? 0) / 10) : 0) +
            neglect +
            boost,
          age: assignment ? -days : Number.isFinite(overdue) ? overdue : -Infinity,
        })
      }

      for (const { task, topic: link } of byTask) {
        if ((link ?? subject.name) !== topic) continue
        const days = Date.parse(task.date) / dayMs - today
        const step = !task.minutes
          ? 'Check whether you’ve finished or update the time left.'
          : !link
            ? 'Choose which part to tackle first.'
            : task.minutes > budget
              ? `You have ${task.minutes} min of work left. Start with one part.`
              : 'You have time to finish this in one session.'
        const why =
          days < 0
            ? 'Finish it or choose another date.'
            : link && recent?.help === 'assisted'
              ? 'You had help last time. Try a new question on your own.'
              : step
        add(
          'deadline',
          task.title,
          why,
          link && recent?.help === 'assisted' ? 'recall' : 'practice',
          days > 7 ? 6 : 28,
          link ? (recent ?? history.at(-1)) : undefined,
          task,
        )
      }
      if (syntheticTopic) continue
      if (placed?.topic === topic && !placed.workId && !running && !explicit) {
        add(
          'practice',
          placed.title,
          placed.reason,
          placed.kind === 'explain' || placed.kind === 'teach' ? 'explain' : 'practice',
          91,
          recent,
          undefined,
          placed,
        )
      }
      if (pending)
        add(
          'resume',
          paper ? 'Return to your paper' : `Continue ${topic}`,
          running
            ? 'Your paper clock is running.'
            : paper
              ? 'Your untimed paper is still open.'
              : 'You left this task unfinished.',
          pending.mode,
          running ? 1000 : explicit ? 600 : focus ? 450 : pending.id === placed?.workId ? 91 : 72,
          pending,
        )
      if (pending || (!focus && (dismissed || deferred))) continue
      const criterion = recent?.details?.evaluation?.find((c) => c.result === 'revise')
      if (
        input.adaptive !== false &&
        recent &&
        recent === history.at(-1) &&
        awaitingLanguageFeedback(recent, node?.approach)
      ) {
        add(
          'practice',
          'Review your reply · ' + topic,
          'Your last reply is waiting for feedback.',
          'practice',
          55,
          recent,
        )
      } else if (criterion && recent && !recent.correction && overdue < 0 && input.adaptive !== false) {
        add(
          'repair',
          'Revise one part of “' + topic + '”',
          'Feedback to check · ' +
            criterion.criterion +
            '. ' +
            (criterion.next ?? 'Try a revision using your own words.'),
          'practice',
          55,
          recent,
        )
      } else if (key?.correct === false) {
        add(
          'repair',
          repeated ? `Check the basics of ${topic}` : `Revisit ${topic}`,
          repeated
            ? 'Two recent attempts went wrong. Check the first step together.'
            : 'You missed the last unaided question. Work through a new example.',
          'explain',
          repeated ? 68 : 58,
          recent ?? key,
        )
      } else if (recent && needsRepair(recent) && !marked(recent)) {
        add(
          'repair',
          `Retry ${topic} unaided`,
          recent.help === 'assisted'
            ? 'You had help last time. Try the same skill on a new question without hints.'
            : verified(recent)
              ? 'You missed the last question. Try a different one on the same skill.'
              : 'Your last answer hasn’t been verified. Check the reasoning before trying another question.',
          'practice',
          52,
          recent,
        )
      } else if (overdue >= 0 && now >= reviewReadyAt) {
        add(
          'review',
          attemptReview
            ? `Check ${topic} on a new example`
            : stage === 'remembered'
              ? `Apply ${topic} without notes`
              : `Recall ${topic} without notes`,
          attemptReview
            ? 'Your last attempt needs a fresh check. Try it without hints.'
            : overdue
              ? 'It’s been a while. See what you can still do from memory.'
              : 'Your next recall check is due today.',
          'recall',
          42 + Math.min(24, overdue),
          key ?? history.at(-1),
        )
      } else if (recent && (!marked(recent) || repeatedItem)) {
        add('practice', `Try a fresh question on “${topic}”`, stageReason, 'practice', 38, recent)
      } else if (waitingForRecall) {
        const wait = Math.max(1, Math.ceil((reviewReadyAt - now) / 3_600_000))
        add(
          'practice',
          `Explain how you solved ${topic}`,
          `Leave about ${wait} more ${wait === 1 ? 'hour' : 'hours'} before a recall check. For now, explain your method or switch topics.`,
          'teach-back',
          0,
          key,
        )
      } else if (pressure) {
        add('deadline', `Rehearse ${topic}`, 'Practise one likely assessment task.', 'exam', 18)
      } else if (!history.length) {
        add(
          'new',
          `Try one question on ${topic}`,
          'You haven’t tried this topic here yet. One answer will help your tutor choose where to begin.',
          'practice',
          16,
        )
      } else {
        add(
          'practice',
          stage === 'applied'
            ? `Explain how you used ${topic}`
            : stage === 'remembered'
              ? `Apply ${topic} in a new setting`
              : `Practise ${topic}`,
          key ? stageReason : 'Check what you can do after the lesson.',
          stage === 'applied' ? 'teach-back' : 'practice',
          key ? 0 : 24,
          key ?? history.at(-1),
        )
      }
      if (
        !report &&
        topics.size === 1 &&
        stage !== 'applied' &&
        !waitingForRecall &&
        !pending &&
        budget >= 3 &&
        !prefs.avoidModes.includes('teach-back') &&
        !prefs.preferredMode &&
        !trend
      ) {
        add(
          'practice',
          `Talk through “${topic}”`,
          'Use your own example to spot gaps in the reasoning.',
          'teach-back',
          -15,
        )
      }
    }
    includeAgenda(input, subject, options, iso(today), budget)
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
  const unique = new Set<string>()
  result.suggestions = result.suggestions
    .concat(rest)
    .filter((item) => {
      // Prefer genuinely different alternatives. Keep separate deadlines and drafts.
      if (item.assessmentId || item.commitmentId || item.kind === 'resume') return true
      const identity = item.objectiveId + '/' + item.mode
      if (unique.has(identity)) return false
      unique.add(identity)
      return true
    })
    .slice(0, 3)
  result.reviews.sort(
    (a, b) => compare(a.date, b.date) || compare(a.subjectId, b.subjectId) || compare(a.topic, b.topic),
  )
  if (input.features?.decisions === false) {
    result.suggestions = result.suggestions.filter((s) => s.kind === 'resume' && s.workId === input.resumeId)
    result.insights = []
  }
  return result
}
