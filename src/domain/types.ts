/** Times are Unix milliseconds. Calendar deadlines are ISO days in the learner's zone. */
export const MODES = ['explain', 'visual', 'practice', 'recall', 'exam', 'teach-back', 'research'] as const
export type Mode = (typeof MODES)[number]
export type Role = 'student' | 'parent' | 'tutor' | 'teacher'
export type Help = 'independent' | 'assisted' | 'unknown'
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
export type Subject = {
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
  date: string
  minutes: number
  done: boolean
  version: number
}
export type Work = {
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
  | { kind: 'curve'; a: number; b: number; c: number; x: number }
  | { kind: 'lever'; force: number; distance: number; angle: number }
export type PlanInput = {
  now: number
  profile: Profile
  subjects: Subject[]
  commitments: Commitment[]
  work: Work[]
  minutes?: number
  subjectId?: string
}
export type Recommendation = {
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
}
export type Plan = {
  suggestions: Recommendation[]
  insights: { title: string; detail: string; subjectId?: string }[]
  reviews: { subjectId: string; topic: string; date: string; reason: string }[]
}
export type Workspace = {
  profile: Profile
  subjects: Subject[]
  commitments: Commitment[]
  work: Work[]
  plan: Plan
  now: number
}
