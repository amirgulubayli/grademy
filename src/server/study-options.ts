import type { StudyOptions } from './http'

// Deliberately enumerate public rollout settings. The Worker build must
// never forward a general environment object or delivery keys into a client.
export function studyOptions(env: Record<string, string | undefined>): StudyOptions {
  return {
    catalogue: env.GRADEMY_CATALOGUE !== 'off',
    adaptive: env.GRADEMY_ADAPTIVE !== 'off',
    decisions: env.GRADEMY_DECISIONS !== 'off',
    placement: env.GRADEMY_PLACEMENT !== 'off',
    academic: env.GRADEMY_ACADEMIC !== 'off',
    classroom: env.GRADEMY_CLASSROOM !== 'off',
  }
}
