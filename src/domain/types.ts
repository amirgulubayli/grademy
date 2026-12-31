/** Times are Unix milliseconds. Calendar deadlines are ISO days in the learner's zone. */
export const MODES = ['explain', 'visual', 'practice', 'recall', 'exam', 'teach-back', 'research'] as const
export type Mode = (typeof MODES)[number]
// A course can mix skills. Keep these on the objective, independent of
// presentation preferences and the assessment's actual mark distribution.
export const APPROACHES = ['language', 'quantitative', 'argument', 'practical', 'concept'] as const
export type Approach = (typeof APPROACHES)[number]
export const LANGUAGE_FOCUS = ['interaction', 'comprehension', 'form', 'fluency'] as const
export type LanguageFocus = (typeof LANGUAGE_FOCUS)[number]
export type PracticeFocus = { approach: Approach; languageFocus?: LanguageFocus; feedbackPending?: true }
// A format is where the work happens. A teaching method describes what the
// learner actually did in a lesson. A suggestion never fills in this field.
export const METHODS = [
  'probe',
  'prerequisite',
  'worked-example',
  'small-steps',
  'concrete-link',
  'contrast',
  'retrieval',
  'transfer',
  'self-explanation',
] as const
export type TeachingMethod = (typeof METHODS)[number]
export const SIGNALS = ['start', 'pace', 'why', 'choose', 'remember', 'clearer', 'stretch'] as const
export type LearnerSignal = (typeof SIGNALS)[number]
export type Reflection = { signal: LearnerSignal; step?: string; via: 'learner' | 'assistant'; at: number }
export type Teaching = {
  method: TeachingMethod
  reason: string
  first: string
  ifStuck: string
  ifReady: string
  later: string
  observation?: string
  fromFeedback?: boolean
}
export type Role = 'student' | 'parent' | 'tutor' | 'teacher'
export type Help = 'independent' | 'assisted' | 'unknown'
export type KeyOrigin = 'computed' | 'built-in' | 'assistant' | 'learner' | 'legacy' | 'imported' | 'none'
export type Purpose = 'practice' | 'recall' | 'transfer'
export type LearningStage = 'diagnose' | 'explain' | 'practise' | 'independent' | 'remembered' | 'applied'
export type Profile = {
  id: string
  name: string
  role: Role
  timezone: string
  preferences: {
    minutes: number
    preferredMode?: Mode
    avoidModes: Mode[]
    instructions: string
    analytics: boolean
    pauseSaves?: boolean
    host: string
    inferModes: boolean
  }
  version: number
}
export type CourseObjective = {
  id: string
  label: string
  module: string
  approach?: Approach
  core?: boolean
  weight?: number
  aliases: string[]
  requires: string[]
  retired?: boolean
}
export type CourseSource = {
  id: string
  title: string
  edition: string
  location: string
  url: string
  excerpt: string
  origin: 'reported' | 'material' | 'publication' | 'inference'
  issuer: string
  observedAt: string
  revision: number
  replaces?: string
  links: string[]
}
export type Calculation = {
  operation: 'sum' | 'difference' | 'ratio' | 'mean' | 'percent-change'
  rows: { label: string; value: number }[]
  unit: string
}
export type CriterionResult = {
  criterion: string
  result: 'met' | 'revise' | 'unclear'
  evidence: string
  next?: string
}
export type WorkDetails = {
  languageFocus?: LanguageFocus
  languageReview?: true
  confidence?: 'sure' | 'guess' | 'unsure'
  response?: 'skip' | 'not-covered' | 'inaccessible' | 'disputed'
  criterion?: string
  parentId?: string
  rehearsal?: boolean
  calculation?: Calculation
  criteria?: string[]
  evaluation?: CriterionResult[]
  steps?: string[]
  responses?: string[]
  originalVisual?: Visual
  sourceId?: string
  objectiveRef?: string
  task?: import('./tutor').Task
}
export type Subject = {
  outline?: CourseObjective[]
  materials?: CourseSource[]
  id: string
  name: string
  goal: string
  source: string
  topics: string[]
  colour: number
  deadline: string
  archived: boolean
  createdAt: number
  updatedAt: number
  version: number
}
export type Commitment = {
  id: string
  subjectId: string
  title: string
  topic?: string
  date: string
  minutes: number
  done: boolean
  version: number
}
export type Work = {
  details?: WorkDetails
  originalTopic?: string
  id: string
  subjectId: string
  topic: string
  title: string
  kind: 'check' | 'lesson' | 'note' | 'resource' | 'paper' | 'graph'
  mode: Mode
  host: string
  createdAt: number
  updatedAt: number
  source: string
  minutes: number
  timeKind: 'reported' | 'timed' | 'estimated'
  help: Help
  status: 'open' | 'completed' | 'review' | 'submitted'
  correct: boolean | null
  marker: 'key' | 'model' | 'self' | 'pending'
  keyOrigin?: KeyOrigin
  /** True when an answer matches a stored key, even if the key is unverified. */
  keyMatch?: boolean
  /** Only present after the learner has asked for the hint. */
  shownHint?: string
  firstAnswer?: string
  firstHelp?: Help
  firstAt?: number
  purpose?: Purpose
  relatedId?: string
  correction?: string
  teachingMethod?: TeachingMethod
  reflection?: Reflection
  paperDeadline?: number | null
  prompt: string
  answer: string
  feedback: string
  version: number
  choices?: string[]
  visual?: Visual
  paperId?: string
  next?: string
}
export type Visual =
  | {
      kind: 'series'
      axis: string
      measure: string
      points: { label: string; value: number }[]
      selected: number
    }
  | { kind: 'curve'; step?: number; a: number; b: number; c: number; x: number }
  | { kind: 'lever'; force: number; distance: number; angle: number }
export type PlanInput = {
  features?: StudyFeatures
  prerequisiteEvidence?: Record<string, boolean>
  partialHistory?: boolean
  resumeId?: string
  academic?: import('./academic').AcademicState
  effort?: import('./effort').EffortState
  placements?: import('./placement').Placement[]
  schedule?: import('./week').Schedule
  adaptive?: boolean
  now: number
  profile: Profile
  subjects: Subject[]
  commitments: Commitment[]
  work: Work[]
  minutes?: number
  subjectId?: string
  topic?: string
}
export type Recommendation = {
  practice?: PracticeFocus
  decisionId?: string
  prerequisite?: { id: string; label: string }
  assessmentId?: string
  blockId?: string
  eligibleAt?: number
  expiresAt?: number
  subjectId: string
  topic: string
  title: string
  reason: string
  mode: Mode
  minutes: number
  prompt: string
  kind: 'resume' | 'repair' | 'review' | 'deadline' | 'practice' | 'new'
  workId?: string
  due?: string
  stage?: LearningStage
  objectiveId?: string
  purpose?: Purpose
  commitmentId?: string
  overdue?: boolean
  taskTitle?: string
  needsTaskTopic?: boolean
  remainingMinutes?: number
  teaching?: Teaching
}
export type Plan = {
  suggestions: Recommendation[]
  objectives: {
    subjectId: string
    topic: string
    objectiveId: string
    stage: LearningStage
    reason: string
    evidenceId?: string
  }[]
  insights: { title: string; detail: string; subjectId?: string }[]
  reviews: {
    workId?: string
    readyAt?: number
    deferred?: boolean
    subjectId: string
    topic: string
    date: string
    reason: string
  }[]
}
export type StudyFeatures = { decisions: boolean; placement: boolean; academic: boolean; classroom: boolean }
export type Workspace = {
  skillMaps?: {
    subjectId: string
    topic: string
    version: number
    skills: import('./competency').SkillProgress[]
    focus?: string | null
    secure: boolean
    readyForAssessment: boolean
    updatedAt: number
  }[]
  features?: StudyFeatures
  prerequisiteEvidence?: Record<string, boolean>
  partialHistory?: boolean
  academic?: import('./academic').AcademicState
  effort?: import('./effort').EffortState
  checkins?: import('./checkins').CheckInView
  placements?: import('./placement').Placement[]
  schedule?: import('./week').Schedule
  adaptive?: boolean
  sync?: import('./sync').SyncStatus
  profile: Profile
  subjects: Subject[]
  commitments: Commitment[]
  work: Work[]
  plan: Plan
  now: number
}
