export const descriptions = {
  friend: 'Friend · snapshot of completed check count',
  family: 'Family · live counts for one subject, including future checks',
  tutor: 'Teacher or tutor · one completed check and a suggested next step',
  class: 'Class · all assignments and your own submissions and feedback',
}
export type Scope = keyof typeof descriptions
export type Link = {
  id: string
  scope: Scope
  mine: number
  person: string | null
  claimant: string | null
  approved: number
  expires: number
  claimUntil: number
  detail: string | null
  room: string | null
  suggestion: string | null
}
export type Room = { id: string; name: string; archived: number }
export type Assignment = { id: string; room: string; topic: string; question: string; due: string }
export type Submission = {
  id: string
  assignment: string
  membership: string
  revision: number
  answer: string
  feedback: string | null
  name: string
}
export type SharingData = { links: Link[]; rooms: Room[]; tasks: Assignment[]; submissions: Submission[] }
