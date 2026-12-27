import { useCallback, useEffect, useRef, useState } from 'react'
import { CloudCheck, CloudOff, RefreshCw } from 'lucide-react'
import { studyChanged, type SyncStatus } from '../domain/sync'
import type { Workspace } from '../domain/types'
import { api, listenForChanges, RequestError } from './api'
import { useStudy } from './study'
import { Copy, Entry, errorText, Modal, stamp } from './ui'

type Snapshot = Workspace & { sync: SyncStatus }

export function useWorkspace(account: string) {
  const [data, setData] = useState<Snapshot>()
  const [status, setStatus] = useState<SyncStatus>()
  const [error, say] = useState('')
  const snapshot = useRef<Snapshot | undefined>(undefined)
  const generation = useRef(0)
  const running = useRef(false)
  const queued = useRef(false)
  const read = useCallback(
    async function read(full: boolean) {
      // An explicit reload after a successful write takes priority over a poll.
      // A second notification during a read is checked once more afterwards.
      if (!full && running.current) {
        queued.current = true
        return
      }
      const n = ++generation.current
      running.current = true
      try {
        const last = snapshot.current
        if (!full && last) {
          const next = await api<SyncStatus>('/api/sync')
          if (n !== generation.current) return
          const paperEnded = last.work.some(
            (w) => w.status === 'open' && w.paperDeadline && w.paperDeadline <= next.checkedAt,
          )
          // Recalculate time-sensitive recommendations even on a quiet account.
          const due = last.checkins?.nextAt
          const boundary =
            (due !== undefined && last.now < due && due <= next.checkedAt) ||
            last.plan.suggestions.some(
              (r) => r.expiresAt && last.now < r.expiresAt && r.expiresAt <= next.checkedAt,
            )
          if (
            !paperEnded &&
            !boundary &&
            !studyChanged(last.sync, next) &&
            next.checkedAt - last.now < 120_000
          ) {
            setStatus(next)
            say('')
            return
          }
        }
        const result = await api<Snapshot>('/api/workspace')
        if (n !== generation.current) return
        if (result.profile.id !== account) {
          location.reload()
          return
        }
        snapshot.current = result
        setData(result)
        setStatus(result.sync)
        say('')
      } catch (e) {
        if (n !== generation.current) return
        if (e instanceof RequestError && (e.status === 401 || e.status === 409)) {
          location.reload()
          return
        }
        say(
          snapshot.current
            ? 'We couldn’t check for updates, so you’re seeing the last saved version.'
            : errorText(e),
        )
        throw e
      } finally {
        if (n === generation.current) {
          running.current = false
          if (queued.current && document.visibilityState === 'visible') {
            queued.current = false
            void read(false).catch(() => {})
          }
        }
      }
    },
    [account],
  )
  const refresh = useCallback(() => read(true), [read])
  useEffect(() => {
    if (!data) return
    const next = Math.min(
      ...[
        data.checkins?.nextAt,
        ...data.plan.suggestions.map((s) => s.expiresAt),
        ...data.work.filter((w) => w.status === 'open').map((w) => w.paperDeadline),
      ].filter((n): n is number => !!n && n > data.now),
    )
    if (!Number.isFinite(next) || next - data.now > 120000) return
    const timer = setTimeout(
      () => {
        if (document.visibilityState === 'visible') void read(false).catch(() => {})
      },
      next - data.now + 75,
    )
    return () => clearTimeout(timer)
  }, [data, read])
  useEffect(() => {
    function check() {
      if (document.visibilityState === 'visible') void read(false).catch(() => {})
    }
    function offline() {
      generation.current++
      running.current = false
      queued.current = false
      say('You’re offline. Changes need a connection to save.')
    }
    check()
    const timer = setInterval(check, 15_000)
    const stop = listenForChanges(check)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    window.addEventListener('online', check)
    window.addEventListener('offline', offline)
    return () => {
      generation.current++
      running.current = false
      stop()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('focus', check)
      window.removeEventListener('online', check)
      window.removeEventListener('offline', offline)
    }
  }, [read])
  return { data, status, error, refresh }
}

const actions: Record<string, string> = {
  save_effort: 'Study time',
  save_placement: 'Lesson position',
  respond_to_activity: 'Response to a question',
  apply_academic_plan: 'Timetable and assessments',
  save_week_plan: 'Weekly plan',
  save_course: 'Subject',
  apply_course_update: 'Course update',
  save_commitment: 'Task',
  issue_activity: 'New question',
  issue_calculation: 'Calculation',
  start_practice: 'Practice',
  record_study: 'Study record',
  save_checkpoint: 'Working',
  submit_attempt: 'Answer',
  request_hint: 'Hint',
  propose_assessment: 'Feedback',
  reflect_on_work: 'Learning feedback',
  correct_result: 'Correction',
  prepare_paper: 'New paper',
  review_paper_question: 'Paper feedback',
  start_paper: 'Paper started',
  submit_paper: 'Paper submitted',
  import: 'Import',
}

type Props = { status: SyncStatus; error: string }
export function SyncButton({
  status,
  error,
  show,
  timezone,
}: Props & { show: () => void; timezone: string }) {
  const Icon = error ? CloudOff : CloudCheck
  return (
    <button className="sync-button" aria-label="Sync status" aria-haspopup="dialog" onClick={show}>
      <Icon size={17} aria-hidden="true" />
      <span>
        {error
          ? 'Check failed'
          : 'Checked ' +
            new Date(status.checkedAt).toLocaleTimeString('en-GB', {
              timeZone: timezone,
              hour: '2-digit',
              minute: '2-digit',
            })}
      </span>
    </button>
  )
}

export function SyncPanel({ status, error }: Props) {
  const { data, open, refresh } = useStudy()
  const [busy, setBusy] = useState(false)
  const { timezone, preferences } = data.profile
  const save = status.lastStudySave
  return (
    <Modal title="Sync status" close={() => open(null)}>
      <div className="stack">
        <div className="apart">
          <div aria-live="polite">
            <b>
              {error ||
                'Last checked ' +
                  new Date(status.checkedAt).toLocaleTimeString('en-GB', { timeZone: timezone })}
            </b>
            <small>
              {new Date(status.checkedAt).toLocaleDateString('en-GB', {
                timeZone: timezone,
                day: 'numeric',
                month: 'short',
              })}{' '}
              · {timezone}
            </small>
          </div>
          <button
            type="button"
            className="textlink"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await refresh()
              } catch {
                /* The shared status displays the failure. */
              } finally {
                setBusy(false)
              }
            }}
          >
            <RefreshCw size={15} /> {busy ? 'Checking…' : 'Check now'}
          </button>
        </div>
        <div>
          <b>Last study update</b>
          <p>
            {save
              ? (actions[save.action] ?? 'Study work') +
                ' · ' +
                (save.source === 'assistant' ? 'Connected assistant' : 'Grademy') +
                ' · ' +
                stamp(save.at, timezone)
              : 'You’ll see your next saved update here. You can still find earlier work in History.'}
          </p>
        </div>
        <p className="dim">
          Grademy checks for updates every 15 seconds while this page is visible, and again when you return.
        </p>
        <p>
          {preferences.pauseSaves
            ? 'You’ve paused saves from your AI assistants, but you can still update your work here.'
            : 'If a lesson is missing, ask your tutor to confirm what it saved. Your assistant needs permission to save work, and the conversation itself stays in your chat.'}
        </p>
        {!preferences.pauseSaves && (
          <Copy
            variant="textlink"
            label="Copy end-of-session prompt"
            value="Check my current Grademy record. Show me the new work, time I reported, help I used, unfinished question and any tasks or deadlines you propose saving. Leave out my private chat. Ask for my approval and save only the agreed changes once. Confirm what Grademy actually saved. If you can’t save, give me a short recap I can paste in History."
          />
        )}
        <Entry
          title="AI connections"
          detail="See which assistants have read or saved work"
          run={() => open({ kind: 'connections' })}
        />
        {preferences.pauseSaves && (
          <Entry title="Save preferences" run={() => open({ kind: 'preferences' })} />
        )}
        <a href="#history" className="textlink" onClick={() => open(null)}>
          Open History
        </a>
      </div>
    </Modal>
  )
}
