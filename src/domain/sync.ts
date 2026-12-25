export type SyncStatus = {
  revision: number
  profileVersion: number
  paperRevision: number
  checkInRevision?: number
  classroomRevision?: string
  awaitingApproval: number
  checkedAt: number
  lastStudySave: {
    at: number
    source: 'assistant' | 'dashboard'
    action: string
  } | null
}

export function studyChanged(before: SyncStatus, after: SyncStatus) {
  return (
    before.revision !== after.revision ||
    before.profileVersion !== after.profileVersion ||
    before.paperRevision !== after.paperRevision ||
    before.checkInRevision !== after.checkInRevision ||
    before.classroomRevision !== after.classroomRevision
  )
}
