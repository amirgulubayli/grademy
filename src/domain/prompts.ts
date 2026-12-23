import type { Mode, Profile, Recommendation, Subject, Work } from './types'

export const studyMethods =
  'Choose a method from the learner’s working. Connect two concepts and ask for the missing link, sketch a diagram, work one example, invite a teach-back or ask them to spot an error. Switch approach after a miss. Turn weak spots into fresh recall questions without requiring a flashcard deck. For exam preparation, use permitted past questions to identify the skill and marks. Generate original exam-style questions or a full mock paper, never label these as official.'

const teaching =
  'Ask one question at a time and wait. Let me try unaided first. Give a small hint if needed, pinpoint the step to fix, then try an unseen variation. Separate help from independent work and label AI marking provisional.'
const research =
  'Use only materials I share or accessible official sources. If browsing is available, verify the edition and cite the publisher, date and page or section. Flag gaps or disagreement. Offline, ask for an extract or teach a provisional example.'
const continuity =
  'With my permission and a working grademy connection, check for unfinished work first and confirm saves only after success. Otherwise give me a plain-text handover with the topic, help used and next unanswered question. Never request credentials.'
const organise =
  'With permission, reuse or create a private grademy workspace, project or folder and one chat per subject where native tools allow. Otherwise suggest chat titles and keep a simple text index. Explain any manual setup. Never assume tools or settings are enabled.'

// Only short course labels cross the copy boundary. Omit notes, links and free-form instructions.
function label(text: string, fallback: string) {
  const clean = text.trim()
  return clean.length <= 90 &&
    /^[\p{L}\p{N} ()&.,+’'–-]+$/u.test(clean) &&
    !/\b(answer|solution|response|password|secret|token|key|identifier|id)\b|[\da-f]{8}-[\da-f]{4}-|\d{8}|[a-z\d]{26}/i.test(
      clean,
    )
    ? JSON.stringify(clean)
    : fallback
}

function preferences({ preferences: p }: Profile) {
  const preferred = p.preferredMode && !p.avoidModes.includes(p.preferredMode)
  return [
    p.pauseSaves ? 'I have paused AI saves. Keep this practice in our chat.' : '',
    preferred ? `I prefer ${p.preferredMode}.` : '',
    p.avoidModes.length ? `Avoid these formats: ${p.avoidModes.join(', ')}.` : '',
    'Follow my corrections and accept a change of approach at any time.',
  ]
    .filter(Boolean)
    .join(' ')
}

function course(s: Subject) {
  const topics = s.topics
    .slice(0, 4)
    .map((t) => label(t, ''))
    .filter(Boolean)
  return [label(s.name, 'my subject'), ...topics].join(' / ')
}

function start(profile: Profile, subjects: Subject[]) {
  const list = subjects
    .filter((s) => !s.archived)
    .slice(0, 5)
    .map(course)
  return [
    `Be my grademy tutor for about ${profile.preferences.minutes} minutes. ${list.length ? 'Course labels and topics: ' + list.join(' • ') : 'Ask what I want to learn.'}`,
    'Check my saved work first. Lead with the next useful step and a brief reason drawn from my attempts, syllabus and deadlines. Pick the teaching method yourself and adapt to my working. Use later unaided answers to check what helped. For a new course, confirm my goal, course version and dates, then propose a short outline with prerequisites.',
    preferences(profile),
    teaching,
    studyMethods,
    research,
    organise,
    continuity,
  ].join('\n')
}

export function setupPrompt(profile: Profile, subjects: Subject[]): string {
  return start(profile, subjects)
}

export function subjectPrompt(profile: Profile, subject: Subject): string {
  return (
    start(profile, [subject]) +
    '\nKeep this chat focused on this course. Offer a short lesson, a source check or a fresh question if I want a different starting point.'
  )
}

const formats: Record<Mode, string> = {
  explain: 'After my attempt, connect a concrete example to the principle.',
  visual: 'Use a labelled diagram or a text table. Have me predict what changes when one variable moves.',
  practice: 'Give me a small application problem.',
  recall: 'Ask me to retrieve the idea from memory without notes.',
  exam: 'Use one original exam-style item. Withhold feedback until submission.',
  'teach-back': 'Ask me to explain the reasoning in my own words.',
  research: 'Ask me to check one claim against a source.',
}

export function practicePrompt(
  subject: Subject,
  item: Omit<Recommendation, 'prompt'>,
  prerequisite: boolean,
  paper: boolean,
) {
  const action = {
    resume:
      'Resume the exact pending step if accessible. Otherwise ask me for the unfinished question or offer a fresh equivalent.',
    repair: prerequisite
      ? 'Test one prerequisite before retrying the difficult step.'
      : 'Diagnose the first uncertain step with a fresh example.',
    review: 'Check delayed recall in a different context.',
    deadline: item.taskTitle
      ? `Work on the confirmed task ${label(item.taskTitle, 'listed in my plan')}, ${item.overdue ? 'overdue since' : 'due'} ${item.due}. ${item.overdue ? 'Offer to finish or reschedule it. ' : ''}Start one part that fits. Ask before changing its date or recording completion.`
      : 'Prepare one likely skill for the upcoming task.',
    practice: 'Give me a fresh independent check in a different context.',
    new: 'Check my starting point with an accessible example.',
  }[item.kind]
  if (item.kind === 'resume' && paper) {
    return 'Help me return to my unfinished paper in grademy. Use the original paper and clock only. If unavailable, ask me to reopen it. Give no hints or solutions.'
  }
  return [
    `Go, let’s get started. Tutor me for ${item.minutes} min on ${label(item.topic, 'one core idea')} in ${label(subject.name, 'my course')}.`,
    item.needsTaskTopic
      ? 'Ask which part of the assignment to work on or request its instructions. Do not guess a course topic.'
      : '',
    item.kind === 'practice' && item.mode === 'teach-back'
      ? 'Have me invent an example and check it.'
      : action,
    item.purpose === 'transfer'
      ? 'Change the setting, not just the numbers. Ask me to choose and justify a method.'
      : '',
    item.workId && item.kind !== 'resume'
      ? 'If connected, read the saved next step, first working and final answer. Ask how I reached the result if the method is unclear. Choose a new question that tests that step.'
      : '',
    item.needsTaskTopic ? '' : formats[item.mode],
    teaching,
    item.mode === 'research' ? research : '',
    continuity,
  ]
    .filter(Boolean)
    .join(' ')
}

export function retryPrompt(
  subject: Subject,
  w: Pick<Work, 'id' | 'topic' | 'paperId' | 'correct'>,
  budget: number,
): Recommendation {
  const base: Omit<Recommendation, 'prompt'> = {
    subjectId: subject.id,
    workId: w.id,
    topic: w.topic,
    title: `Practise ${w.topic}`,
    reason: w.paperId
      ? 'Use the released paper question to identify the step to practise.'
      : 'Check the method from your previous attempt on a different question.',
    kind: w.correct === false ? 'repair' : 'practice',
    purpose: 'practice',
    minutes: Math.min(10, budget),
    mode: 'practice',
  }
  return {
    ...base,
    prompt:
      practicePrompt(subject, base, false, false) +
      (w.paperId
        ? ' Review the selected submitted paper item if available. Ask me for it if you cannot read it. Give a new question and wait.'
        : ''),
  }
}
