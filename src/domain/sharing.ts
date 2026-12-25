export const descriptions = {
  friend: 'Friend · a snapshot of completed checks',
  family: 'Family · live check counts for one subject',
  tutor: 'Teacher or tutor · one question and your answer',
  class: 'Class · all assignments and your own submissions and feedback',
}
export type Scope = keyof typeof descriptions
export type FamilyWeek = {
  activeDays: number
  checks: number
  reported: number
  estimated: number
  due: number
}
export type Invitation = {
  scope: Scope
  weekly: boolean
  expires: number
  claimUntil: number
}
export const invitationRole = {
  friend: 'student',
  class: 'student',
  family: 'parent',
  tutor: 'teacher',
} as const

// Just a label for matching requests in conversation. It never grants access.
export function requestReference(id: string) {
  const value = id.replaceAll('-', '').slice(-8).toUpperCase()
  return value.slice(0, 4) + ' ' + value.slice(4)
}
export type Link = {
  familyGroup?: string
  week: FamilyWeek | null
  weekly: number
  id: string
  scope: Scope
  mine: number
  person: string | null
  claimant: string | null
  reference: string | null
  approved: number
  expires: number
  claimUntil: number
  detail: string | null
  room: string | null
  suggestion: string | null
}
export type Room = { id: string; name: string; archived: number }
export type Assignment = { id: string; room: string; topic: string; question: string; due: string }
export type ClassroomGoal = {
  id: string
  subjectId: string
  submission: string
  revision: number
  topic: string
  step: string
  approvedAt: number
}
export type Submission = {
  id: string
  assignment: string
  membership: string
  revision: number
  answer: string
  feedback: string | null
  returnedBy?: string
  returnedAt?: number
  assessment?: { criterion: string; decision: string; reviewer: string; at: number }
  name: string
}
export type ClassReview = {
  assignment: string
  members: number
  submitted: number
  reviewed: number
  missing: number
  awaiting: number
  criteria: { criterion: string; met: number; revise: number; unclear: number }[]
}
export type SharingData = {
  asOf: number
  links: Link[]
  rooms: Room[]
  tasks: Assignment[]
  submissions: Submission[]
  reviews: ClassReview[]
  goals: ClassroomGoal[]
}
