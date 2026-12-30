import type { Workspace } from './types'
import { weekPlan } from './week'

// No inferred exam dates, mastery or spare time. Work from the same version
// of the record as the tutor's recommendation, even when another chat writes.
export function recovery(data: Workspace, week: ReturnType<typeof weekPlan>, canSave: boolean) {
  const subjects = data.subjects.filter((s) => !s.archived)
  const active = new Set(subjects.map((s) => s.id))
  const deadlines =
    data.academic?.assessments.filter((a) => a.status !== 'done' && active.has(a.subjectId)) ?? []
  const exams = subjects.filter((s) => s.deadline).length
  const missing = data.academic?.conflicts.filter((c) => deadlines.some((a) => a.id === c.assessmentId)) ?? []
  const tasks = data.commitments.filter((c) => !c.done && active.has(c.subjectId))
  const late = tasks.filter((c) => c.date && c.date < week.days[0].date)
  const due = data.plan.reviews.filter(
    (r) => !r.deferred && r.date <= week.days[0].date && (!r.readyAt || r.readyAt <= data.now),
  )
  const action = !subjects.length
    ? 'review-modules'
    : missing.length || (week.configured && week.unscheduled)
      ? 'resolve-shortfall'
      : late.length
        ? 'check-homework'
        : !week.configured
          ? 'confirm-availability'
          : !deadlines.length && !exams
            ? 'confirm-dates'
            : due.length
              ? 'recall'
              : 'check-starting-point'
  const instruction = {
    'review-modules':
      'Use the modules already described. Verify current sources or ask for the syllabus. Preview them together before proposing a calendar. Ask one missing question only.',
    'resolve-shortfall':
      'Explain what cannot fit. Offer one change that protects deadlines and pinned work. Preview before moving anything.',
    'check-homework':
      'Ask whether the overdue task was handed in or still needs time. Do not assume either answer.',
    'confirm-availability':
      'Use any hours already given. Otherwise ask for the next realistic study window or offer a timetable import. Do not assign a daily workload yet.',
    'confirm-dates':
      'Ask for the first confirmed assessment date. Keep broad exam windows provisional and offer one starting check now.',
    recall: 'Offer one short independent retrieval check on a due topic. Adapt after the learner responds.',
    'check-starting-point':
      'Use get_onboarding to resume or check a prerequisite before allocating revision. Respect a direct request to start now.',
  }[action]
  return {
    action,
    instruction,
    readFirst: ['get_onboarding', 'get_timetable', 'get_week_plan'],
    moduleCount: subjects.length,
    activeAssessments: deadlines.length,
    subjectsWithDate: exams,
    week: {
      configured: week.configured,
      scheduledMinutes: week.scheduled,
      unplacedMinutes: week.unscheduled,
      days: week.days.map(({ date, minutes, free }) => ({ date, minutes, free })),
    },
    shortfalls: missing.slice(0, 3),
    overdue: late.slice(0, 3).map(({ id, title, date }) => ({ id, title, date })),
    dueReviews: due.slice(0, 3).map(({ subjectId, topic, date }) => ({ subjectId, topic, date })),
    permission: canSave
      ? 'Preview new modules with preview_onboarding and schedule changes with preview_academic_plan. Apply each only after approval. Read fresh context after every change.'
      : 'Read only. Offer an editable chat plan. Do not apply changes.',
  }
}
