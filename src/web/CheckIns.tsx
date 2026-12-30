import { useEffect, useRef, useState } from 'react'
import {
  calendarSnapshot,
  type CheckInChoice,
  type CheckInSettings,
  type ReminderRule,
  type ReminderSlot,
} from '../domain/checkins'
import type { Plan } from '../domain/types'
import { api, RequestError } from './api'
import { useStudy } from './study'
import { dayOf, dateShift, ErrorLine, formatDate, Modal, stamp, useTask } from './ui'
import './checkins.css'

const path = '/api/checkins'
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const sequence = [1, 2, 3, 4, 5, 6, 0]
const supportsPush = () =>
  window.isSecureContext &&
  'Notification' in window &&
  'serviceWorker' in navigator &&
  'PushManager' in window
// Dashboard cleans the query string before the workspace finishes loading.
// Capture only the generic return flag. Never preserve the URL or a study ID.
let fromReminder =
  typeof location !== 'undefined' && new URL(location.href).searchParams.get('from') === 'checkin'

export function CheckInPrompt() {
  const { data, open, refresh, choose } = useStudy()
  const check = data.checkins
  const item = check?.prompt
  const [settings, show] = useState(false)
  const [returning, setReturning] = useState(fromReminder)
  const [message, notice] = useState('')
  const { busy, error, run } = useTask()
  const retry = useRef<{ fingerprint: string; operationId: string } | null>(null)
  useEffect(() => {
    if (!returning) return
    fromReminder = false
  }, [returning])
  async function act(answer: CheckInChoice) {
    if (!item) return
    // Opening or cancelling a form must leave this class question available.
    // Notes advance the question on refresh. A saved task resolves it atomically.
    if (answer === 'notes') return open({ kind: 'add', subjectId: item.subjectId })
    if (answer === 'homework' && item.subjectId)
      return open({
        kind: 'commitment',
        subjectId: item.subjectId,
        classCheckIn: { id: item.id, revision: item.revision },
      })
    const fingerprint = [item.id, item.revision, answer].join('/')
    if (retry.current?.fingerprint !== fingerprint)
      retry.current = { fingerprint, operationId: crypto.randomUUID() }
    setReturning(false)
    notice('')
    try {
      const receipt = await api<{ snoozedUntil?: number }>(path, {
        action: 'respond',
        id: item.id,
        revision: item.revision,
        answer,
        operationId: retry.current.operationId,
      })
      retry.current = null
      if (answer === 'settings') show(true)
      if (answer === 'nothing')
        notice('You’ve marked this class as having no homework. Your other lessons are unchanged.')
      if (answer === 'skip')
        notice(
          item.kind === 'weekly'
            ? 'You’ve skipped this week’s review without changing your timetable.'
            : 'You’ll see check-ins here without receiving phone notifications.',
        )
      if (answer === 'today') notice('You’ve skipped today’s check-in. You can still open your work below.')
      if (answer === 'keep') notice('Your current plan stays in place.')
      if (receipt.snoozedUntil)
        notice('Check again at ' + stamp(receipt.snoozedUntil, data.profile.timezone) + '.')
      await refresh()
      if (answer === 'adjust') document.getElementById('academic-plan')?.click()
      if (answer === 'continue' || answer === 'five') {
        const result = await api<Plan>('/api/plan', {
          subjectId: item.subjectId,
          minutes: answer === 'five' ? 5 : data.profile.preferences.minutes,
        })
        const next =
          result.suggestions.find((s) => item.taskId && s.commitmentId === item.taskId) ??
          result.suggestions[0]
        if (next) choose(next)
        else notice('There’s no unfinished task here, so you can choose a topic below.')
      }
    } catch (e) {
      if (e instanceof RequestError && e.status === 409) {
        await refresh()
        notice('This check-in has changed since you opened it. You can see your latest plan below.')
        return
      }
      throw e
    }
  }
  const choices = item && (
    <div className="reminder-actions">
      {item.choices.map((c, i) => (
        <button
          type="button"
          key={c.action}
          className={i ? 'textlink' : 'outline'}
          disabled={busy}
          onClick={() => void run(() => act(c.action))}
        >
          {c.label}
        </button>
      ))}
    </div>
  )
  return (
    <>
      {settings && (
        <Modal title="Study check-ins" close={() => show(false)}>
          <ReminderForm />
        </Modal>
      )}
      {returning && (
        <p className="dim" role="status">
          {item
            ? 'Here is your current check-in.'
            : 'This check-in is no longer due. Your current plan is below.'}
        </p>
      )}
      {check?.reconfirmTimezone && (
        <p className="callout">
          Check-ins are paused for your new timezone.{' '}
          <button className="textlink" onClick={() => show(true)}>
            Review times
          </button>
        </p>
      )}
      {check?.paused && !item && (
        <p className="dim">
          Check-ins paused.{' '}
          <button className="textlink" onClick={() => show(true)}>
            Review schedule
          </button>
        </p>
      )}
      {item?.kind === 'setup' ? (
        <details className="checkin-setup">
          <summary>Study reminders</summary>
          {choices}
        </details>
      ) : (
        item && (
          <section className="checkin-row" aria-label="Study check-in">
            {item.kind === 'class' && <small>After class</small>}
            {item.kind === 'weekly' && <small>Weekly review</small>}
            <h2>{item.question}</h2>
            {choices}
          </section>
        )
      )}
      {message && <small role="status">{message}</small>}
      <ErrorLine message={error} />
    </>
  )
}

export function ReminderSettings() {
  const [show, setShow] = useState(false)
  return (
    <details className="reminder-settings" onToggle={(event) => setShow(event.currentTarget.open)}>
      <summary>
        Study check-ins<small>Schedule, phone reminders and calendar</small>
      </summary>
      {show && <ReminderForm />}
    </details>
  )
}

function download(slots: ReminderSlot[]) {
  const href = URL.createObjectURL(
    new Blob([calendarSnapshot(location.origin, slots, Date.now())], { type: 'text/calendar;charset=utf-8' }),
  )
  const a = document.createElement('a')
  a.href = href
  a.download = 'grademy-check-ins.ics'
  a.click()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}
function Times({ next, zone }: { next: ReminderSlot[]; zone: string }) {
  return (
    <p className="checkin-times">
      {next.length
        ? next.map((s) => stamp(s.dueAt, zone)).join(' · ') + ' · ' + zone
        : 'There’s no time for a check-in in the next 16 days. Check your timetable, selected days, pauses and quiet hours.'}
    </p>
  )
}
type Preview = { seal: string; revision: number; next: ReminderSlot[] }
function ReminderForm() {
  const { data, refresh } = useStudy()
  const [current, set] = useState<CheckInSettings>()
  const [edit, update] = useState<ReminderRule>()
  const [preview, review] = useState<Preview>()
  const [until, setUntil] = useState('')
  const [device, label] = useState('This browser')
  const [message, notice] = useState('')
  const [denied, blocked] = useState(() => supportsPush() && Notification.permission === 'denied')
  const { busy, error, run, say } = useTask()
  const op = useRef<{ fingerprint: string; operationId: string } | null>(null)
  const resumeButton = useRef<HTMLButtonElement>(null)
  const pauseSummary = useRef<HTMLElement>(null)
  const moveFocus = useRef(false)
  useEffect(() => {
    if (busy || !moveFocus.current) return
    moveFocus.current = false
    // The button that just ran was removed. Respect a move to another field
    // while the save was in flight, including a move outside this dialog.
    const active = document.activeElement
    if (active !== document.body && !(active instanceof HTMLDialogElement)) return
    const next = current?.pauseUntil ? resumeButton.current : pauseSummary.current
    next?.focus()
  }, [busy, current])
  async function load() {
    const result = await api<CheckInSettings>(path)
    set(result)
    update(result.rule)
    review(undefined)
  }
  useEffect(() => {
    void run(load)
  }, [])
  function change(patch: Partial<ReminderRule>) {
    update((previous) => previous && { ...previous, ...patch })
    review(undefined)
    say('')
    notice('')
  }
  async function mutate(fields: Record<string, unknown>, success: string) {
    if (!current) return
    const fingerprint = JSON.stringify([fields, current.revision])
    if (op.current?.fingerprint !== fingerprint)
      op.current = { fingerprint, operationId: crypto.randomUUID() }
    const input = { ...fields, revision: current.revision, operationId: op.current.operationId }
    notice('')
    try {
      const receipt = await api<{ state?: string }>(path, input)
      op.current = null
      notice(
        receipt.state && receipt.state !== 'accepted'
          ? 'A test could not be confirmed. Check permissions, timing and device status.'
          : success,
      )
      await load()
      if (fields.action === 'pause' || fields.action === 'resume') moveFocus.current = true
      await refresh()
    } catch (e) {
      if (e instanceof RequestError && e.status === 409) await load()
      throw e
    }
  }
  async function enable() {
    if (!current?.publicKey || !supportsPush()) return
    if (Notification.permission === 'denied' || (await Notification.requestPermission()) !== 'granted') {
      blocked(Notification.permission === 'denied')
      notice('Notifications are off, but you can still check in here.')
      return
    }
    await navigator.serviceWorker.register('/study-push.js', { scope: '/' })
    const registration = await navigator.serviceWorker.ready
    const key = Uint8Array.from(atob(current.publicKey.replaceAll('-', '+').replaceAll('_', '/')), (s) =>
      s.charCodeAt(0),
    )
    let subscription = await registration.pushManager.getSubscription()
    if (subscription?.options.applicationServerKey) {
      const old = new Uint8Array(subscription.options.applicationServerKey)
      if (old.length !== key.length || old.some((v, i) => v !== key[i])) {
        await subscription.unsubscribe()
        subscription = null
      }
    }
    subscription ??= await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    })
    await mutate(
      { action: 'enable', consent: true, label: device, subscription: subscription.toJSON() },
      'This device is linked until you sign out or the session expires.',
    )
  }
  async function remove() {
    const local = current?.device?.here && supportsPush()
    await mutate(
      { action: 'disable' },
      'This device is no longer linked. Notifications already on their way may still arrive.',
    )
    if (local) {
      const registration = await navigator.serviceWorker.getRegistration('/')
      await registration?.pushManager
        .getSubscription()
        .then((s) => s?.unsubscribe())
        .catch(() => {})
    }
  }
  if (!current || !edit)
    return (
      <div className="stack">
        <ErrorLine message={error} />
        {error ? (
          <button className="textlink" onClick={() => void run(load)}>
            Try again
          </button>
        ) : (
          <small>Reading your schedule…</small>
        )}
      </div>
    )
  const { timezone, rule, device: linked, pauseUntil, zoneChanged, next } = current
  const dated = edit.mode !== 'visit'
  const outstanding = !!preview || zoneChanged || JSON.stringify(edit) !== JSON.stringify(rule)
  const firstFreeDay = dateShift(dayOf(data.now, timezone), 1)
  const status = linked
    ? (linked.here ? 'This device' : 'Another device') + ' · ' + linked.label
    : 'No linked device'
  return (
    <div className="stack reminder-form">
      <p className="dim">
        Choose a time and confirm your schedule.
        {current.publicKey
          ? ' Then select “Enable on this device” to receive a reminder even when Grademy is closed. You’ll get at most one per day, plus a follow-up if you snooze.'
          : ' You can add the times to your calendar.'}
      </p>
      {pauseUntil && (
        <div role="status">
          <p>
            {pauseUntil === 'unanswered'
              ? 'We paused reminders after three unanswered alerts. You can choose fewer days before resuming.'
              : pauseUntil === 'indefinite'
                ? 'Paused until you resume.'
                : 'Paused until ' + formatDate(pauseUntil) + '.'}
          </p>
          <button
            ref={resumeButton}
            className="textlink"
            disabled={busy || zoneChanged}
            onClick={() => void run(() => mutate({ action: 'resume' }, 'Check-ins resumed.'))}
          >
            Resume check-ins
          </button>
        </div>
      )}
      {zoneChanged && (
        <p className="callout">
          Your time zone has changed. Confirm the new local times to resume check-ins.
        </p>
      )}
      {current.template && (
        <button className="textlink" onClick={() => change(current.template!)}>
          Review imported schedule
        </button>
      )}
      <fieldset disabled={busy} className="stack">
        <legend>When to check in · {timezone}</legend>
        <label>
          Schedule
          <select
            value={edit.mode}
            onChange={(e) => {
              const mode = e.target.value as ReminderRule['mode']
              change({
                mode,
                days: mode === 'weekly' ? [0] : edit.days.length ? edit.days : [2, 4],
                askAfterClass: mode === 'after-class' || edit.askAfterClass,
                weeklyDay: undefined,
              })
            }}
          >
            <option value="visit">Only when I visit</option>
            <option value="after-class">After my final class</option>
            <option value="weekdays">Choose days and time</option>
            <option value="daily">Daily check-in</option>
            <option value="weekly">Weekly review</option>
          </select>
        </label>
        {edit.mode === 'after-class' ? (
          <small>On days when you have classes, we’ll check in five minutes after the last one ends.</small>
        ) : (
          <label className="reminder-toggle">
            <input
              type="checkbox"
              checked={edit.askAfterClass}
              onChange={(e) => change({ askAfterClass: e.target.checked })}
            />
            Ask about class when I return
          </label>
        )}
        {['after-class', 'weekdays'].includes(edit.mode) && (
          <div role="group" aria-label="Check-in days" className="reminder-days">
            {sequence.map((n) => (
              <button
                key={n}
                type="button"
                aria-label={weekdays[n]}
                aria-pressed={edit.days.includes(n)}
                onClick={() =>
                  change({
                    days: edit.days.includes(n) ? edit.days.filter((v) => v !== n) : [...edit.days, n],
                  })
                }
              >
                {weekdays[n].slice(0, 3)}
              </button>
            ))}
          </div>
        )}
        {edit.mode === 'weekly' && (
          <label>
            Review day
            <select value={edit.days[0]} onChange={(e) => change({ days: [Number(e.target.value)] })}>
              {sequence.map((n) => (
                <option value={n} key={n}>
                  {weekdays[n]}
                </option>
              ))}
            </select>
          </label>
        )}
        {dated && edit.mode !== 'weekly' && (
          <label className="reminder-toggle">
            <input
              type="checkbox"
              checked={edit.weeklyDay !== undefined}
              onChange={(e) => change({ weeklyDay: e.target.checked ? 0 : undefined })}
            />
            Also review the week on Sundays
          </label>
        )}
        {dated && (edit.mode !== 'after-class' || edit.weeklyDay !== undefined) && (
          <label>
            Local time
            <input
              type="time"
              required
              value={edit.time}
              onChange={(e) => change({ time: e.target.value })}
            />
          </label>
        )}
        {dated && (
          <div className="reminder-pair">
            <label>
              Quiet from
              <input
                type="time"
                value={edit.quietFrom}
                onChange={(e) => change({ quietFrom: e.target.value })}
              />
            </label>
            <label>
              Quiet until
              <input type="time" value={edit.quietTo} onChange={(e) => change({ quietTo: e.target.value })} />
            </label>
          </div>
        )}
        {preview ? (
          <div className="stack" role="status">
            {dated ? (
              <Times next={preview.next} zone={timezone} />
            ) : (
              <p>
                You’ll only see check-ins when you visit Grademy. Saving this choice unlinks your reminder
                device.
              </p>
            )}
            {dated && linked && <small>The linked device will use these times.</small>}
            <div className="reminder-actions">
              <button
                className="solid"
                onClick={() =>
                  void run(() =>
                    mutate({ action: 'save', rule: edit, seal: preview.seal }, 'Schedule saved.'),
                  )
                }
              >
                Confirm schedule
              </button>
              <button
                className="textlink"
                onClick={() => {
                  review(undefined)
                  update(rule)
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="outline"
            onClick={() =>
              void run(async () => {
                const r = await api<Preview>(path, { action: 'preview', rule: edit })
                if (r.revision !== current.revision) {
                  await load()
                  throw new Error('This schedule changed. Make your edit again.')
                }
                review(r)
                notice('')
              })
            }
          >
            Preview schedule
          </button>
        )}
      </fieldset>
      {rule.mode !== 'visit' && !pauseUntil && !zoneChanged && !outstanding && (
        <>
          <b>Next check-ins</b>
          <Times next={next} zone={timezone} />
          {next.length > 0 && (
            <div>
              <button type="button" className="textlink" onClick={() => download(next)}>
                Download calendar times
              </button>
              <small>One-time snapshot. Your calendar controls alerts and won’t follow later changes.</small>
            </div>
          )}
        </>
      )}
      {(rule.mode !== 'visit' || linked) && (
        <div className="stack reminder-boundary">
          <b>Phone and browser alerts</b>
          <p>
            {status}
            {linked ? ' · until ' + stamp(linked.expiresAt, timezone) : ''}
          </p>
          {linked && (
            <div className="reminder-actions">
              <button className="textlink" disabled={busy} onClick={() => void run(remove)}>
                Remove device
              </button>
              {linked.here && current.publicKey && !pauseUntil && !denied && (
                <button
                  className="textlink"
                  disabled={busy}
                  onClick={() =>
                    void run(() =>
                      mutate(
                        { action: 'test' },
                        'The push service accepted a test. Delivery is not guaranteed.',
                      ),
                    )
                  }
                >
                  Send a test
                </button>
              )}
            </div>
          )}
          {!current.publicKey ? (
            <small>
              Phone alerts are off on this server. You can add check-ins to your calendar or come back here.
            </small>
          ) : !supportsPush() ? (
            <small>
              This browser does not support alerts here. If you’re on a compatible iPhone or iPad, add Grademy
              to your Home Screen and open it from there.
            </small>
          ) : denied ? (
            <small>
              Permission is blocked in this browser. You can change that in your browser settings or keep
              checking in here.
            </small>
          ) : (
            !pauseUntil &&
            !outstanding &&
            !linked?.here &&
            next.length > 0 && (
              <>
                <label>
                  Device name
                  <input maxLength={60} value={device} onChange={(e) => label(e.target.value)} />
                </label>
                <small>
                  If you allow notifications, your lock screen will only say “Your study check-in is ready”.
                  Signing out unlinks this device.
                </small>
                <button
                  className="outline"
                  disabled={busy || !device.trim()}
                  onClick={() => void run(enable)}
                >
                  {linked ? 'Replace with this device' : 'Enable on this device'}
                </button>
              </>
            )
          )}
        </div>
      )}
      {!pauseUntil && (
        <details className="reminder-boundary">
          <summary ref={pauseSummary}>Pause check-ins</summary>
          <label>
            Resume on
            <input type="date" min={firstFreeDay} value={until} onChange={(e) => setUntil(e.target.value)} />
          </label>
          <div className="reminder-actions">
            <button
              className="textlink"
              disabled={busy || !until}
              onClick={() =>
                void run(() => mutate({ action: 'pause', until }, 'Paused. Your study plan is unchanged.'))
              }
            >
              Pause until this date
            </button>
            <button
              className="textlink"
              disabled={busy}
              onClick={() =>
                void run(() =>
                  mutate({ action: 'pause', until: 'indefinite' }, 'Paused. Your study plan is unchanged.'),
                )
              }
            >
              Pause indefinitely
            </button>
          </div>
        </details>
      )}
      {message && <p role="status">{message}</p>}
      <ErrorLine message={error} />
    </div>
  )
}
