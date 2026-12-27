import { useEffect, useRef, useState } from 'react'
import { Clock3, Pause, Play } from 'lucide-react'
import { effortForecast, runningDuration, type EffortEntry, type RunningTimer } from '../domain/effort'
import { api, RequestError } from './api'
import { useStudy } from './study'
import { ErrorLine, minutes, Modal, stamp, useTask } from './ui'

export type TimeTarget = { assessmentId?: string; blockId?: string }
function Clock({ timer, now }: { timer: RunningTimer; now: number }) {
  const [time, tick] = useState(now)
  useEffect(() => {
    tick(now)
    if (timer.activeSince === undefined) return
    const offset = Date.now() - now
    const handle = setInterval(() => tick(Date.now() - offset), 1000)
    return () => clearInterval(handle)
  }, [timer, now])
  const seconds = Math.floor(runningDuration(timer, time) / 1000)
  return (
    <span role="timer" style={{ fontVariantNumeric: 'tabular-nums' }}>
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </span>
  )
}
export function Effort({
  target,
  setTarget,
  subjectId,
}: {
  target?: TimeTarget
  setTarget: (t?: TimeTarget) => void
  subjectId?: string
}) {
  const { data } = useStudy()
  const timer = data.effort?.running
  return (
    <>
      <button type="button" className="textlink start" onClick={() => setTarget({})}>
        <Clock3 size={16} />
        {timer ? (
          <>
            {timer.activeSince === undefined ? 'Paused' : 'Studying'} · <Clock timer={timer} now={data.now} />
          </>
        ) : (
          'Study timer and time log'
        )}
      </button>
      {target && <TimeLog target={target} subjectId={subjectId} close={() => setTarget(undefined)} />}
    </>
  )
}

function TimeLog({
  target,
  subjectId,
  close,
}: {
  target: TimeTarget
  subjectId?: string
  close: () => void
}) {
  const { data, refresh } = useStudy()
  const state = data.effort
  const active = data.subjects.filter((s) => !s.archived)
  const assessments = data.academic?.assessments ?? []
  const requested = assessments.find((a) => a.id === target.assessmentId)
  const [course, pick] = useState(
    requested?.subjectId ?? subjectId ?? data.plan.suggestions[0]?.subjectId ?? active[0]?.id ?? '',
  )
  const [linked, link] = useState(target.assessmentId ?? '')
  const [quantity, amount] = useState('')
  const [ending, end] = useState('')
  const [editing, edit] = useState<EffortEntry>()
  const [confirm, setConfirm] = useState('')
  const [notice, announce] = useState('')
  const [limit, more] = useState(6)
  const { run, error, busy } = useTask()
  const retry = useRef<{ body: string; id: string } | undefined>(undefined)
  const assessment = assessments.find((a) => a.id === linked && a.subjectId === course)
  const source = assessment
    ? { assessmentId: linked, blockId: target.assessmentId === linked ? target.blockId : undefined }
    : linked
      ? { commitmentId: linked }
      : {}
  const forecasts = effortForecast(data)
  const forecast = forecasts.find((f) => f.assessmentId === assessment?.id)
  const time = state?.running
  const courseName = (s: string) => data.subjects.find((c) => c.id === s)?.name
  const targetName = (e: { assessmentId?: string; commitmentId?: string }) =>
    assessments.find((a) => a.id === e.assessmentId)?.title ??
    data.commitments.find((c) => c.id === e.commitmentId)?.title
  function reset() {
    edit(undefined)
    amount('')
    end('')
    setConfirm('')
  }
  function change(action: string, details: object = {}) {
    void run(async () => {
      announce('')
      const payload = { version: state?.version ?? 0, action, ...details }
      const body = JSON.stringify(payload)
      if (!retry.current || retry.current.body !== body) retry.current = { body, id: crypto.randomUUID() }
      try {
        const result = await api<{ minutes?: number }>('/api/effort', {
          ...payload,
          operationId: retry.current.id,
        })
        reset()
        announce(
          result.minutes
            ? `${result.minutes} min saved. Your estimate of the time left hasn’t changed.`
            : action === 'discard'
              ? 'Timer discarded.'
              : action === 'remove'
                ? 'Time entry removed.'
                : action === 'pause'
                  ? 'Your timer is paused, so this break won’t count towards study time.'
                  : 'Your timer is running. Pause it when you take a break.',
        )
        await refresh()
        retry.current = undefined
      } catch (e) {
        if (e instanceof RequestError && e.status === 409) await refresh()
        throw e
      }
    })
  }
  const entries = state?.entries ?? []
  return (
    <Modal title="Study time" close={close}>
      <div className="stack">
        <p>
          Log each session once, even if you practised several skills. Booking a session won’t add time to
          your total.
        </p>
        {time && (
          <div className="stack divided">
            <h3>
              {courseName(time.subjectId)} · <Clock timer={time} now={data.now} />{' '}
              {time.activeSince === undefined ? 'paused' : ''}
            </h3>
            {targetName(time) && <small>{targetName(time)}</small>}
            <div className="row">
              <button
                disabled={busy}
                className="outline"
                onClick={() =>
                  change(time.activeSince === undefined ? 'resume' : 'pause', { entryId: time.id })
                }
              >
                {time.activeSince === undefined ? (
                  <>
                    <Play size={16} /> Resume timer
                  </>
                ) : (
                  <>
                    <Pause size={16} /> Pause timer
                  </>
                )}
              </button>
              <button
                disabled={busy}
                className="solid"
                onClick={() => change('finish', { entryId: time.id })}
              >
                Finish and save
              </button>
              <button
                disabled={busy}
                className="textlink"
                onClick={() =>
                  confirm === time.id ? change('discard', { entryId: time.id }) : setConfirm(time.id)
                }
              >
                {confirm === time.id ? 'Confirm discard' : 'Discard timer'}
              </button>
            </div>
          </div>
        )}
        {(!time || editing) && (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              const values = {
                minutes: Number(quantity),
                endedAt: ending ? new Date(ending).getTime() : undefined,
              }
              if (editing) change('correct', { entryId: editing.id, ...values })
              else change('report', { subjectId: course, ...source, ...values })
            }}
          >
            {editing ? (
              <>
                <h3>
                  Correct {courseName(editing.subjectId)} · {minutes(editing.minutes)}
                </h3>
                <p>Enter the time you actually studied. This keeps the entry linked to the same work.</p>
              </>
            ) : (
              <>
                <label>
                  Subject for this period
                  <select
                    value={course}
                    onChange={(e) => {
                      pick(e.target.value)
                      link('')
                    }}
                    required
                  >
                    {active.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Work on (optional)
                  <select value={linked} onChange={(e) => link(e.target.value)}>
                    <option value="">General study</option>
                    {assessments
                      .filter((a) => a.subjectId === course)
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.title}
                        </option>
                      ))}
                    {data.commitments
                      .filter(
                        (c) => c.subjectId === course && !assessments.some((a) => a.commitmentId === c.id),
                      )
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                  </select>
                </label>
                {forecast && (
                  <p className="dim">
                    {forecast.planned} min estimated · {forecast.actual} min logged · {forecast.remaining} min
                    left, as reported.
                    {forecast.suggestedTotal !== null
                      ? ' Across ' +
                        forecast.comparableTasks +
                        ' similar finished tasks, allow about ' +
                        forecast.suggestedTotal +
                        ' min in total.'
                      : ' We can compare how long this usually takes once you’ve finished three similar tasks.'}
                  </p>
                )}
                <button
                  type="button"
                  className="solid start"
                  disabled={busy || !course}
                  onClick={() => change('start', { subjectId: course, ...source })}
                >
                  <Play size={15} />
                  Start timer
                </button>
                <h3>Or log time already spent</h3>
              </>
            )}
            <div className="stack">
              <label>
                Minutes studied
                <input
                  type="number"
                  min={1}
                  max={720}
                  required
                  value={quantity}
                  onChange={(e) => amount(e.target.value)}
                />
              </label>
              <label>
                Ended at (device time)
                <input type="datetime-local" value={ending} onChange={(e) => end(e.target.value)} />
              </label>
            </div>
            <small>
              {editing
                ? 'Leave the time blank to keep the existing end.'
                : 'Leave the time blank for a period ending now.'}
            </small>
            <div className="row">
              <button className="outline" disabled={busy || !quantity}>
                {editing ? 'Save corrected time' : 'Log study time'}
              </button>
              {editing && (
                <button className="textlink" type="button" onClick={reset}>
                  Cancel correction
                </button>
              )}
            </div>
          </form>
        )}
        {notice && <p role="status">{notice}</p>}
        <ErrorLine message={error} />
        {!!entries.length && (
          <div className="stack divided">
            <h3>Recent time</h3>
            {entries.slice(0, limit).map((e) => (
              <div key={e.id}>
                <b>
                  {courseName(e.subjectId)} · {minutes(e.minutes)}
                </b>
                <p>{targetName(e)}</p>
                <small>
                  {stamp(e.endedAt, data.profile.timezone)} ·{' '}
                  {e.imported ? 'Imported · outside totals' : e.timeKind}
                </small>
                <div className="row">
                  {!e.imported && (
                    <button
                      className="textlink"
                      disabled={busy}
                      onClick={() => {
                        edit(e)
                        amount(String(e.minutes))
                        end('')
                        setConfirm('')
                        announce('')
                      }}
                    >
                      Correct time
                    </button>
                  )}
                  <button
                    className="textlink"
                    disabled={busy}
                    onClick={() =>
                      confirm === e.id ? change('remove', { entryId: e.id }) : setConfirm(e.id)
                    }
                  >
                    {confirm === e.id ? 'Confirm removal' : 'Remove'}
                  </button>
                </div>
              </div>
            ))}
            {entries.length > limit && (
              <button className="textlink start" onClick={() => more(limit + 10)}>
                Show earlier periods
              </button>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}
