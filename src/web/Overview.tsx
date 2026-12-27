import { studySummary } from '../domain/routine'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, CalendarDays, ChevronDown, ChevronRight, Plus } from 'lucide-react'
import { report } from '../domain/stats'
import type { Subject, Workspace } from '../domain/types'
import { colour, minutes, Square } from './ui'
import { timeRows } from '../domain/effort'
import { PlacementSummary } from './Placement'

const label = (date: string) =>
  new Date(date + 'T12:00:00Z').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
type Range = ReturnType<typeof report>['current']
type Day = Range['data'][number]
const metricKeys = ['time', 'checks', 'accuracy', 'active'] as const
const names = ['Study time', 'Questions', 'Accuracy', 'Active days']
function Chart({ current, past, index }: { current: Range; past: Range; index: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const days = current.data.length
  const [selected, select] = useState(days - 1)
  const [size, measure] = useState({ w: 650, h: 185 })
  useEffect(() => {
    const panel = ref.current!
    const sync = () => measure({ w: panel.clientWidth, h: panel.clientHeight })
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(panel)
    return () => observer.disconnect()
  }, [])
  const { w, h } = size,
    top = 12,
    bottom = h - 27,
    left = w < 430 ? 41 : 45,
    right = w - 16
  const v = (d: Day) => d[metricKeys[index]]
  const all = [...current.data, ...past.data].map((d) => v(d) || 0)
  const step = index === 0 ? 15 : 1
  const max =
    index === 3
      ? days
      : index === 2
        ? 100
        : Math.max(4 * step, Math.ceil(Math.max(...all) / (4 * step)) * 4 * step)
  const x = (i: number) => left + ((right - left) * i) / (days - 1)
  const y = (n: number) => bottom - ((bottom - top) * n) / max
  const ticks = index === 3 ? [max, Math.floor(max / 2), 0] : [max, 0.75 * max, 0.5 * max, 0.25 * max, 0]
  const stride = days === 7 ? (w < 480 ? 2 : 1) : days === 14 ? (w < 430 ? 4 : 2) : w < 540 ? 7 : 4
  const path = (series: Range) => {
    let p = '',
      prior: number | null = null
    series.data.forEach((d, i) => {
      const value = v(d)
      if (value === null) {
        prior = null
        return
      }
      const offset = (x(i) - x(i - 1)) * 0.36
      p +=
        prior === null
          ? 'M' + x(i) + ' ' + y(value)
          : 'C' +
            (x(i - 1) + offset) +
            ' ' +
            y(prior) +
            ' ' +
            (x(i) - offset) +
            ' ' +
            y(value) +
            ' ' +
            x(i) +
            ' ' +
            y(value)
      prior = value
    })
    return p
  }
  const day = current.data[selected],
    value = v(day),
    line = path(current)
  const description = (n: number | null) =>
    n === null
      ? 'No score'
      : [
          minutes(n),
          n + (n === 1 ? ' question' : ' questions'),
          n + '%',
          n + (n === 1 ? ' active day' : ' active days'),
        ][index]
  const read = label(day.date) + ' · ' + description(value)
  const point = (pos: number) =>
    select(
      Math.min(
        days - 1,
        Math.max(
          0,
          Math.round(
            ((pos - ref.current!.getBoundingClientRect().left - left) / (right - left)) * (days - 1),
          ),
        ),
      ),
    )
  return (
    <figure>
      <div
        ref={ref}
        className="plot"
        role="slider"
        tabIndex={0}
        aria-label={names[index] + ' by day'}
        aria-valuemin={1}
        aria-valuemax={days}
        aria-valuenow={selected + 1}
        aria-valuetext={read}
        onPointerMove={(e) => point(e.clientX)}
        onPointerDown={(e) => point(e.clientX)}
        onKeyDown={(e) => {
          const n = (
            {
              ArrowLeft: selected - 1,
              ArrowRight: selected + 1,
              ArrowUp: selected + 1,
              ArrowDown: selected - 1,
              Home: 0,
              End: days - 1,
            } as Record<string, number>
          )[e.key]
          if (n !== undefined) {
            e.preventDefault()
            select(Math.min(days - 1, Math.max(0, n)))
          }
        }}
      >
        <svg aria-hidden="true" viewBox={`0 0 ${w} ${h}`}>
          <defs>
            <linearGradient id="fill" x1={0} y1={0} x2={0} y2={1}>
              <stop stopColor="var(--coral)" stopOpacity=".17" />
              <stop offset="1" stopColor="var(--coral)" stopOpacity=".015" />
            </linearGradient>
          </defs>
          {ticks.map((n) => (
            <g key={n}>
              <line className="axis" x1={left} x2={right} y1={y(n)} y2={y(n)} />
              <text x={left - 9} y={y(n) + 4} textAnchor="end">
                {n}
                {index === 0 ? 'm' : index === 2 ? '%' : ''}
              </text>
            </g>
          ))}
          {current.data.map((d, i) =>
            i !== 0 && i !== days - 1 && (i % stride !== 0 || days - 1 - i < stride * 0.7) ? null : (
              <text
                key={i}
                x={x(i)}
                y={h - 4}
                textAnchor={i === days - 1 ? 'end' : i === 0 ? 'start' : 'middle'}
              >
                {label(d.date)}
              </text>
            ),
          )}
          {index === 0 && (
            <path d={line + 'L' + right + ' ' + bottom + 'L' + left + ' ' + bottom + 'Z'} fill="url(#fill)" />
          )}
          <path
            d={path(past)}
            fill="none"
            stroke="var(--dim)"
            strokeDasharray="5 5"
            opacity={0.55}
            strokeWidth={1.45}
          />
          <path d={line} fill="none" stroke="var(--coral)" strokeWidth={2.8} />
          {index === 2 && (
            <>
              {past.data.map((d, i) =>
                d.accuracy !== null &&
                past.data[i - 1]?.accuracy == null &&
                past.data[i + 1]?.accuracy == null ? (
                  <circle key={i} cx={x(i)} cy={y(d.accuracy)} r={2.5} fill="var(--dim)" opacity={0.55} />
                ) : null,
              )}
              {current.data.map((d, i) =>
                d.accuracy !== null ? (
                  <circle key={i} cx={x(i)} cy={y(d.accuracy)} r={2.5} fill="var(--coral)" />
                ) : null,
              )}
            </>
          )}
          {value !== null && (
            <>
              <line
                x1={x(selected)}
                x2={x(selected)}
                y1={y(value)}
                y2={bottom}
                stroke="var(--coral)"
                opacity={0.6}
                strokeDasharray="3 4"
              />
              <circle
                cx={x(selected)}
                cy={y(value)}
                r={5}
                stroke="var(--ground)"
                strokeWidth="2"
                fill="var(--coral)"
              />
            </>
          )}
        </svg>
      </div>
      <figcaption className="chart-detail">
        <span className="legend">
          <span>Last {days} days</span>
          <span>Previous</span>
        </span>
        <b>{read}</b>
      </figcaption>
    </figure>
  )
}

type Props = {
  data: Workspace
  openSubject: (subject: Subject) => void
  add: () => void
  range: number
  setRange: (v: number) => void
}
export function Overview({ data, openSubject, add, range, setRange }: Props) {
  const [index, select] = useState(0)
  const stats = useMemo(() => report(timeRows(data), data.now, range, data.profile.timezone), [data, range])
  const habits = useMemo(() => studySummary(data, range), [data, range])
  const { tasks } = habits
  const row = stats.current,
    difference = row.time - stats.past.time
  const active = data.subjects.filter((s) => !s.archived)
  const showChart = row.active > 0 || stats.past.active > 0
  if (!data.subjects.length)
    return (
      <>
        <header className="apart pagehead">
          <h1>Overview</h1>
          <button className="solid" onClick={add}>
            <Plus size={16} /> Add subject
          </button>
        </header>
        <p className="dim">Save a lesson or log study time to start comparing your weeks.</p>
      </>
    )
  const metrics = [
    [
      minutes(row.time),
      difference ? (difference < 0 ? '−' : '+') + minutes(Math.abs(difference)) : 'No change',
      minutes(row.timed) +
        ' timed · ' +
        minutes(row.reported) +
        ' reported · ' +
        minutes(row.estimated) +
        ' estimated',
    ],
    [
      row.checks,
      row.checks ? row.assisted + ' with help' : '—',
      'All submitted answers, including those with help',
    ],
    [
      row.accuracy === null ? '—' : row.accuracy + '%',
      row.independent ? row.right + ' of ' + row.independent : 'No score',
      'Unaided answers checked against a built-in key or calculation',
    ],
    [
      <>
        {row.active}
        <span> / {range}</span>
      </>,
      stats.past.active + ' last period',
      'Days with study time, lessons or submitted questions',
    ],
  ] as const
  return (
    <>
      <header className="apart pagehead">
        <h1>Overview</h1>
        <label className="range">
          <CalendarDays size={17} />
          <select
            aria-label="Reporting period"
            value={range}
            onChange={(e) => setRange(Number(e.target.value))}
          >
            {[7, 14, 28].map((n) => (
              <option key={n} value={n}>
                Last {n} days
              </option>
            ))}
          </select>
          <ChevronDown size={15} />
        </label>
      </header>
      {showChart && (
        <>
          <div className="metrics">
            {metrics.map(([value, note, tip], i) => (
              <button
                className="metric"
                title={tip}
                aria-pressed={i === index}
                onClick={() => select(i)}
                key={names[i]}
              >
                <span className="metric-label">{names[i]}</span>
                <b>{value}</b>
                <small>{note}</small>
              </button>
            ))}
          </div>
          <Chart current={row} past={stats.past} index={index} key={range} />
        </>
      )}
      {active.length > 0 && (
        <section className="routine">
          <div>
            <h2>Study habits</h2>
            {showChart ? (
              <p>
                {habits.activeDays
                  ? `You studied on ${habits.activeDays} of the last ${range} days`
                  : `You haven’t logged any work in the last ${range} days`}
                {habits.previousActiveDays && habits.activeDays !== habits.previousActiveDays
                  ? `, compared with ${habits.previousActiveDays} in the previous ${range}.`
                  : '.'}
                {habits.medianReportedMinutes !== null && (
                  <> Your median session lasted {minutes(habits.medianReportedMinutes)}.</>
                )}
              </p>
            ) : (
              <>
                <p>You haven’t logged any work in the last {range} days.</p>
                <a className="textlink" href="#progress">
                  View progress <ArrowRight size={14} />
                </a>
              </>
            )}
            {habits.limitedHistory && <small>Recent records only</small>}
          </div>
          <div>
            <h2>Coming up</h2>
            <p>
              {tasks.dueInNextSevenDays === 0
                ? 'Nothing due in the next 7 days'
                : `${tasks.dueInNextSevenDays} ${tasks.dueInNextSevenDays === 1 ? 'task' : 'tasks'} due in the next 7 days`}
              {tasks.plannedMinutesDue > 0 && <> · {minutes(tasks.plannedMinutesDue)} planned</>}
              {tasks.overdue > 0 && <> · {tasks.overdue} overdue</>}
            </p>
            <a className="textlink" href="#subjects">
              {tasks.open ? 'View tasks' : 'Plan your deadlines'} <ArrowRight size={14} />
            </a>
          </div>
        </section>
      )}
      {data.features?.placement !== false && <PlacementSummary workspace={data} />}
      <section className="activity">
        <div className="apart">
          <h2>Subjects</h2>
          {active.length ? (
            <a className="textlink" href="#subjects">
              View all <ArrowRight size={14} />
            </a>
          ) : (
            <button className="textlink" onClick={add}>
              <Plus size={16} /> Add subject
            </button>
          )}
        </div>
        {active.length ? (
          <>
            <div className="subject-row labels">
              <span>Subject</span>
              <span>{range}-day activity</span>
              <span>Time</span>
              <span>Accuracy</span>
            </div>
            {active.slice(0, 4).map((s) => {
              const t = stats.subject(s.id)
              return (
                <button
                  className="subject-row"
                  key={s.id}
                  onClick={() => openSubject(s)}
                  aria-label={[
                    s.name,
                    t.active + (t.active === 1 ? ' active day' : ' active days'),
                    t.time + (t.time === 1 ? ' minute' : ' minutes'),
                    t.accuracy === null ? 'No score' : t.accuracy + '% accuracy',
                  ].join(', ')}
                >
                  <span className="name">
                    <Square index={s.colour} />
                    <span>{s.name}</span>
                  </span>
                  <span aria-hidden="true" className={'map days-' + range}>
                    {t.data.map((d, i) => {
                      const studied = d.active > (t.data[i - 1]?.active ?? 0)
                      const detail =
                        studied && !d.time && !d.checks
                          ? 'Lesson'
                          : minutes(d.time) + ' · ' + d.checks + (d.checks === 1 ? ' question' : ' questions')
                      return (
                        <i
                          key={d.date}
                          title={label(d.date) + ' · ' + detail}
                          style={{
                            background: studied ? colour(s.colour) : 'var(--fine)',
                            opacity: studied ? Math.min(1, 0.24 + d.time / 60 + d.checks / 25) : 0.55,
                          }}
                        />
                      )
                    })}
                  </span>
                  <span>{minutes(t.time)}</span>
                  <span>{t.accuracy === null ? '—' : t.accuracy + '%'}</span>
                  <ChevronRight size={15} />
                </button>
              )
            })}
          </>
        ) : (
          <a className="textlink" href="#subjects">
            View archived subjects <ArrowRight size={14} />
          </a>
        )}
      </section>
      <details className="breakdown">
        <summary>How these figures work</summary>
        <div className="stack">
          <p>
            Study time includes {minutes(row.timed)} on a timer and {minutes(row.reported)} reported.
            {row.estimated > 0 && <> Estimates ({minutes(row.estimated)}) stay separate.</>} Planning a
            session or opening a chat adds no time.
          </p>
          <p>
            Accuracy uses new questions you answered without help. We check answers against a built-in answer
            key or verify just the arithmetic.
            {row.unverified > 0 && <> Guesses, repeats and unverified answers don’t count.</>}
          </p>
          {row.checks > 0 && (
            <div>
              <p>
                {row.independent} of {row.checks} counted
                {row.assisted > 0 && <> · {row.assisted} with help</>}
                {row.unverified > 0 && <> · {row.unverified} excluded for other reasons</>}
              </p>
              <a href="#history">Review answers in History</a>
            </div>
          )}
          <table>
            <caption>Daily totals</caption>
            <thead>
              <tr>
                <th>Date</th>
                <th>Time</th>
                <th>Questions</th>
                <th>Accuracy</th>
              </tr>
            </thead>
            <tbody>
              {row.data.map((d) => (
                <tr key={d.date}>
                  <td>{label(d.date)}</td>
                  <td>{minutes(d.time)}</td>
                  <td>{d.checks}</td>
                  <td>{d.accuracy === null ? '—' : d.accuracy + '%'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  )
}
