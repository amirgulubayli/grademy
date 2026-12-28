import type { PlanInput, Recommendation, Subject } from './types'
import { stageNames, type StudyStage } from './academic'
import { byName, canonicalTopic } from './course'
import { topicKey, objectiveId } from './evidence'
import { practicePrompt } from './prompts'

export type Candidate = { score: number; age: number; item: Recommendation }
const starts: Record<StudyStage, string> = {
  diagnostic: 'Ask one representative question from the confirmed scope. Wait before offering help.',
  practice: 'Choose a new application of the weakest relevant step. Start with one question.',
  mock: 'Read the approved scope and conditions. Show the get_paper_plan outline before prepare_paper. Wait for approval. Keep the full timer in History and all answers hidden.',
  correction:
    'Find the first error in a prior attempt, ask what led to it, then try the same decision in a new problem.',
  research: 'Check one source against the brief and identify what it supports.',
  draft: 'Ask for the current draft or one claim. Work on a single paragraph using the agreed criterion.',
  feedback: 'Review the learner’s own work against one actual criterion. Identify one actionable change.',
  revision: 'Give the learner one edit to try. Ask for their revised reasoning before suggesting another.',
  'hand-in': 'Ask whether the assignment has been submitted. Never submit anything on the learner’s behalf.',
  homework: 'Choose the first unfinished part of the agreed task. Ask for the instructions if missing.',
  rehearsal: 'Ask for a short demonstration, then give feedback on one observable step.',
}

// Add real commitments to the same ranking used for ordinary tutoring. Keep
// planned, available and actually spent minutes separate even under pressure.
export function includeAgenda(
  input: PlanInput,
  subject: Subject,
  options: Candidate[],
  today: string,
  budget: number,
) {
  const { academic, now } = input
  if (!academic || budget < 1) return
  const { id } = subject
  const scope = input.topic ? topicKey(canonicalTopic(subject, input.topic)) : undefined
  const base = options.filter((c) => c.item.subjectId === id)
  for (const a of academic.assessments) {
    if (a.subjectId !== id || a.status === 'done' || a.submission === 'submitted') continue
    const inScope = (t: string) => !scope || topicKey(t) === scope
    const topics = a.topics.map((t) => canonicalTopic(subject, t))
    if (scope && !topics.some(inScope)) continue
    const candidates = base.filter(
      (c) =>
        !c.item.commitmentId &&
        topics.includes(c.item.topic) &&
        inScope(c.item.topic) &&
        c.item.kind !== 'resume',
    )
    const next = candidates.sort((a, b) => b.score - a.score)[0]?.item
    const windows = academic.blocks
      .filter(
        (b) =>
          b.subjectId === id &&
          b.assessmentId === a.id &&
          b.status === 'planned' &&
          b.date >= today &&
          (b.endAt === undefined || b.endAt > now) &&
          (!b.topic || inScope(canonicalTopic(subject, b.topic))),
      )
      .sort((a, b) => a.date.localeCompare(b.date) || (a.startAt ?? 0) - (b.startAt ?? 0))
    const block = windows[0]
    const active =
      block?.startAt !== undefined && block.startAt <= now && block.endAt !== undefined && block.endAt > now
    const onDay = block?.date === today
    const deficit = academic.conflicts.find((c) => c.assessmentId === a.id)?.missing ?? 0
    const hours = (a.dueAt - now) / 3600000
    const expired = hours <= 0
    const returned = a.submission === 'returned'
    const unconfirmed = !returned && a.type !== 'exam' && (a.status === 'ready' || a.remaining === 0)
    const fixed = block && active ? Math.max(1, Math.ceil((block.endAt! - now) / 60000)) : block?.minutes
    const useBlock = block && onDay && !expired && !unconfirmed
    const stage = unconfirmed
      ? 'hand-in'
      : returned
        ? 'revision'
        : useBlock
          ? block.stage
          : a.type === 'exam'
            ? 'practice'
            : 'homework'
    const blockedMock =
      stage === 'mock' &&
      !!block &&
      (Math.min(budget, fixed ?? budget, a.remaining) < block.minutes ||
        (!active && block.startAt !== undefined))
    const topic =
      (useBlock && block.topic
        ? canonicalTopic(subject, block.topic)
        : (next?.topic ?? topics.find(inScope))) ?? subject.name
    const node = byName(subject, topic)
    const target = candidates.find((c) => c.item.topic === topic)?.item
    const conflict = (expired && !returned) || a.scopeChanged
    const checkStep =
      !conflict && (stage === 'practice' || (stage === 'diagnostic' && !!target?.prerequisite))
    const title = conflict
      ? (a.scopeChanged ? 'Check the course edition' : 'Check what happened') + ' · ' + a.title
      : returned
        ? 'Review returned work · ' + a.title
        : unconfirmed
          ? 'Confirm hand-in · ' + a.title
          : blockedMock
            ? 'One short practice · ' + a.title
            : (useBlock ? stageNames[stage] + ' · ' : '') + a.title
    const left =
      unconfirmed || conflict || (returned && !a.remaining)
        ? 2
        : Math.min(a.remaining, useBlock ? (fixed ?? budget) : budget, blockedMock ? 5 : budget)
    const due = [a.dueDate, a.dueTime, a.timezone].filter(Boolean).join(' ')
    const why = conflict
      ? a.scopeChanged
        ? 'The source changed. Confirm what is still assessed.'
        : 'The planned cutoff has passed. Check the status before rescheduling.'
      : returned
        ? 'Your submission was returned for revision. Keep the original answer.'
        : unconfirmed
          ? 'Check whether your completed work was handed in.'
          : blockedMock
            ? 'The full mock needs ' +
              block!.minutes +
              ' uninterrupted minutes. Keep the original conditions.'
            : active
              ? 'This is your agreed study time.'
              : deficit > 0
                ? 'The plan is ' + deficit + ' min short. Review what can move.'
                : onDay
                  ? 'Planned for today.'
                  : 'Use a small part of your preparation time.'
    const first = conflict
      ? 'Confirm the current deadline, course scope or result before continuing. Do not assume completion.'
      : returned
        ? 'Ask which feedback the learner wants to use. Confirm the minutes left and a revised deadline before scheduling. Keep private drafts separate.'
        : blockedMock
          ? 'Try one fresh untimed example. Keep the timed mock for a full slot.'
          : checkStep && target?.teaching
            ? target.teaching.first
            : starts[stage]
    const item: Recommendation = {
      decisionId: JSON.stringify([
        today,
        id,
        a.id,
        a.version,
        academic.version,
        useBlock ? block.id : null,
        budget,
        stage,
        active,
        blockedMock,
        topic,
        !!conflict,
      ]),
      subjectId: id,
      assessmentId: a.id,
      blockId: useBlock ? block.id : undefined,
      commitmentId: a.commitmentId,
      kind: 'deadline',
      topic,
      title,
      taskTitle: a.title,
      minutes: Math.min(budget, Math.max(1, left)),
      remainingMinutes: a.remaining,
      due: a.dueDate,
      overdue: expired,
      objectiveId: objectiveId(id, topic, node?.id),
      stage: target?.stage,
      practice: checkStep ? target?.practice : undefined,
      eligibleAt: active ? block.startAt : undefined,
      expiresAt: expired
        ? undefined
        : active
          ? Math.min(
              block.endAt!,
              a.dueAt,
              stage === 'mock' && !blockedMock ? block.startAt! + 60000 : Infinity,
            )
          : Math.min(block?.startAt ?? Infinity, a.dueAt),
      reason: why + ' ' + (expired ? 'Cutoff ' : 'Due ') + due + '.',
      mode: stage === 'mock' && !blockedMock ? 'exam' : stage === 'research' ? 'research' : 'practice',
      workId: checkStep ? target?.workId : undefined,
      prerequisite: checkStep ? target?.prerequisite : undefined,
      teaching: {
        method: checkStep ? (target?.teaching?.method ?? 'probe') : 'small-steps',
        first,
        reason: why,
        ifStuck: 'Offer a smaller step and keep the original task.',
        ifReady: 'Continue within the agreed time.',
        later: 'Check the outstanding work and ask before moving a session.',
      },
      prompt: '',
    }
    item.prompt = practicePrompt(subject, item, !!item.prerequisite, false)
    // Reuse the source task when linked. Preserve its pin and avoid competing
    // suggestions for the same work in two calendar representations.
    const linked = a.commitmentId && base.find((c) => c.item.commitmentId === a.commitmentId)
    const score = active
      ? 395
      : returned
        ? 175
        : expired
          ? 82
          : hours <= 24
            ? 157
            : deficit
              ? 124
              : onDay
                ? 114
                : hours <= 72
                  ? 79
                  : hours <= 168
                    ? 45
                    : 18
    const candidate = { item, score: Math.max(score, linked ? linked.score : 0), age: -hours }
    if (linked) Object.assign(linked, candidate)
    else options.push(candidate)
  }
}
