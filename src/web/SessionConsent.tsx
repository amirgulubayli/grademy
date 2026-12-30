import { useEffect, useState } from 'react'
import { api } from './api'
import { useStudy } from './study'
import { ErrorLine, stamp, useTask } from './ui'

type Props = {
  type: 'key' | 'oauth'
  id: string
  routineUntil?: number | null
  onChange?: () => Promise<unknown>
}

export function SessionConsent({ type, id, routineUntil, onChange }: Props) {
  const {
    data: { profile },
  } = useStudy()
  const { run, busy, error } = useTask()
  const [until, setUntil] = useState(routineUntil)
  const paused = profile.preferences.pauseSaves
  useEffect(() => setUntil(paused ? null : routineUntil), [routineUntil, paused])
  useEffect(() => {
    if (!until) return
    const timeout = window.setTimeout(() => setUntil(null), Math.max(0, until - Date.now()))
    return () => window.clearTimeout(timeout)
  }, [until])
  if (paused) return null
  const active = until && until > Date.now()
  return (
    <div>
      <small>
        If allowed, all chats using this connection can log short lesson notes without asking each time. This
        excludes transcripts, answers and plan changes.
      </small>
      <small role="status">
        {active ? 'Lesson logging until ' + stamp(until, profile.timezone) : 'Ask before saving'}
      </small>
      <button
        type="button"
        className="textlink"
        disabled={busy}
        onClick={() =>
          run(async () => {
            const result = await api<{ expiresAt: number | null }>('/api/connections/session-consent', {
              type,
              id,
              action: active ? 'stop' : 'start',
            })
            setUntil(result.expiresAt)
            await onChange?.()
          })
        }
      >
        {active ? 'Stop lesson logging' : 'Allow lesson notes for up to 1 hour'}
      </button>
      <ErrorLine message={error} />
    </div>
  )
}
