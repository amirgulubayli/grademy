import { createContext, useContext } from 'react'
import type { Recommendation, Subject, Commitment, Workspace, Work } from '../domain/types'
import { api } from './api'

export type Panel =
  | {
      kind:
        | 'account'
        | 'sync'
        | 'connections'
        | 'preferences'
        | 'setup'
        | 'intro'
        | 'data'
        | 'access'
        | 'delete'
        | 'tutorial'
    }
  | { kind: 'subject'; subject?: Subject }
  | {
      kind: 'commitment'
      subjectId: string
      item?: Commitment
      classCheckIn?: import('../domain/checkins').ClassCheckIn
    }
  | { kind: 'add' | 'recap' | 'study-pass'; subjectId?: string }
  | { kind: 'suggestion'; item: Recommendation }
  | { kind: 'work'; id: string }
  | { kind: 'prompt'; title: string; value: string }

export type AppState = {
  data: Workspace
  refresh: () => Promise<void>
  open: (panel: Panel | null) => void
  choose: (r: Recommendation) => void
  view: (item: Work) => void
}
export const StudyContext = createContext<AppState | null>(null)
export function useStudy() {
  const value = useContext(StudyContext)
  if (!value) throw new Error('Open a study workspace first')
  return value
}
export type Receipt = {
  id: string
  version: number
  hint?: string
  feedback?: string
  correct?: boolean | null
}
export const save = (action: string, input: object, operationId: string = crypto.randomUUID()) =>
  api<Receipt>('/api/study/' + action, { ...input, operationId })
