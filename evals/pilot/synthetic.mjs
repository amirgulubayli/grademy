import { budget, schedules } from './materials.mjs'

// These intentionally uneven examples exercise the accounting boundaries.
// No account identifiers, logs, study histories or network calls are involved.
function follow(n, stage) {
  const hours = stage === 'recall' ? 36 : 192
  const attempt = {
    status: 'attempted',
    hours,
    fresh: true,
    first: true,
    help: 'none',
    reviews: ['pass', 'pass'],
  }
  switch (n % 18) {
    case 0:
      return { status: 'not-due' }
    case 1:
      return { status: 'not-invited' }
    case 2:
      return { status: 'opted-out' }
    case 3:
      return { status: 'no-return' }
    case 4:
      return { status: 'skipped', hours }
    case 5:
      return { ...attempt, hours: hours === 36 ? 50 : 140 }
    case 6:
      return { ...attempt, fresh: false }
    case 7:
      return { ...attempt, help: 'hint' }
    case 8:
      return { ...attempt, reviews: ['abstain', 'abstain'] }
    case 9:
      return { ...attempt, reviews: ['fail', 'pass'] }
    case 10:
      return { ...attempt, reviews: ['pass', 'fail'], resolution: 'pass' }
    case 11:
      return { ...attempt, reviews: ['fail', 'fail'] }
    case 12:
      return { ...attempt, reviews: ['pass', 'abstain'], resolution: 'fail' }
    default:
      return attempt
  }
}

export function syntheticPilot() {
  const retained = schedules().map((design, rotation) => ({
    status: 'consented',
    rotation,
    sessions: design.map((_, position) => {
      const n = rotation * 7 + position
      if (n % 29 === 0)
        return {
          status: 'skipped',
          firstUsefulSeconds: null,
          hints: 0,
          placement: 'unknown',
          checkpoint: 'untested',
          recall: { status: 'not-due' },
          transfer: { status: 'not-due' },
        }
      return {
        status: n % 11 ? 'completed' : 'interrupted',
        firstUsefulSeconds: n % 11 ? 45 + ((n * 17) % 129) : null,
        hints: n % 4,
        placement: ['too-easy', 'fit', 'fit', 'unknown', 'too-hard'][n % 5],
        checkpoint: ['untested', 'resumed', 'resumed', 'declined', 'resumed', 'lost'][n % 6],
        recall: follow(n, 'recall'),
        transfer: follow(n + 7, 'transfer'),
      }
    }),
  }))
  return {
    version: 1,
    synthetic: true,
    protocol: { assistant: 'fixed-simulation', budgetSeconds: budget, materials: 'v1' },
    invitations: [
      { status: 'unanswered' },
      { status: 'ineligible' },
      { status: 'declined' },
      { status: 'withdrawn' },
      ...retained,
    ],
  }
}
