import type { Work } from './types'

// Subject IDs keep identical topic labels in different courses independent.
// Preserve mathematical symbols, punctuation and accents when normalising labels.
export const topicKey = (text: string) => text.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase()
export const objectiveId = (subjectId: string, topic: string, ref?: string) =>
  subjectId + '/' + (ref ? '@' + ref : topicKey(topic))
export const itemKey = (w: Pick<Work, 'prompt'>) => topicKey(w.prompt)
export const familyKey = (w: Pick<Work, 'prompt'>) => itemKey(w).replace(/\d+(?:\.\d+)?/g, '#')
export const isAssessment = (w: Work) => ['check', 'graph', 'paper'].includes(w.kind)
export const needsRepair = (w: Work) =>
  !w.details?.response && (w.correct === false || (w.marker === 'key' && w.keyMatch === false))

// The server supplies the provenance. A free-text "source" or a past import
// can never qualify a key, and an assistance flag is a separate decision.
export function verified(w: Work) {
  return (
    isAssessment(w) &&
    w.status === 'completed' &&
    (w.keyOrigin === 'built-in' || w.keyOrigin === 'computed') &&
    w.marker === 'key' &&
    !w.correction &&
    !w.details?.response &&
    w.correct !== null &&
    !!w.answer.trim()
  )
}

export function eligible(w: Work) {
  return verified(w) && w.help === 'independent' && !w.details?.rehearsal && w.details?.confidence !== 'guess'
}
export function evidenceLabel(w: Work) {
  if (w.details?.response === 'disputed') return 'Disputed · excluded from progress'
  if (w.details?.confidence === 'guess') return 'Learner guessed · needs a fresh check'
  if (w.correction) return 'Learner correction · unverified'
  if (w.marker === 'pending') return 'Awaiting review'
  if (w.marker === 'model') return 'Provisional AI feedback'
  if (w.marker === 'self') return 'Self-review'
  if (w.keyOrigin === 'assistant') return 'AI-supplied key · provisional'
  if (w.keyOrigin === 'learner') return 'Learner-supplied key · provisional'
  if (w.details?.rehearsal && verified(w)) return 'Repeated question · practice only'
  if (w.keyOrigin === 'computed' && verified(w)) return 'Arithmetic checked · reasoning separate'
  return verified(w) ? 'Checked against a built-in answer' : 'Unverified answer key'
}
