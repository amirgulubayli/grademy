import { useState } from 'react'
import { minutes } from './ui'

// A fictional fortnight. Each row holds minutes, attempts, unaided attempts and correct unaided attempts.
const days = [
  [15, 3, 3, 3],
  [31, 3, 3, 2],
  [51, 3, 2, 2],
  [0, 0, 0, 0],
  [21, 3, 3, 3],
  [37, 3, 3, 2],
  [27, 3, 3, 3],
  [48, 3, 2, 2],
  [22, 3, 3, 3],
  [0, 0, 0, 0],
  [39, 3, 3, 3],
  [53, 3, 3, 2],
  [28, 3, 2, 2],
  [35, 3, 3, 1],
]
const goal = 25
const yAt = (correct: number) => 150 - 4.6 * correct
const records = days.map((_, i) => {
  const [time, questions, solo, correct] = days
    .slice(0, i + 1)
    .reduce((sum, day) => sum.map((n, k) => n + day[k]), [0, 0, 0, 0])
  return { time, questions, solo, correct, x: 24 + (421 * i) / (days.length - 1), y: yAt(correct) }
})
const trace = (n: number) =>
  records
    .slice(0, n)
    .map(({ x, y }, i) => (i ? 'L' : 'M') + x + ' ' + y)
    .join('')

export function Goals() {
  const [day, select] = useState(14)
  const { time, questions, solo, correct, x, y } = records[day - 1]
  return (
    <section id="progress" tabIndex={-1} className="chapter pair goals" aria-labelledby="track">
      <div>
        <h2 id="track">
          Track your study goals<span>.</span>
        </h2>
        <p>
          Progress shows how much you’ve practised and how often you got the answer right on your own. If you
          needed a hint, the question still counts as practice.
        </p>
        <div className="sample-label">
          Example study record · {day} {day === 1 ? 'day' : 'days'}
        </div>
        <dl className="metrics">
          <div>
            <dt>Study time</dt>
            <dd>{minutes(time)}</dd>
          </div>
          <div>
            <dt>Answered</dt>
            <dd>{questions}</dd>
          </div>
          <div>
            <dt>Unaided accuracy</dt>
            <dd>{Math.round((100 * correct) / solo)}%</dd>
          </div>
        </dl>
      </div>
      <div>
        <div className="apart goal-head">
          <h3>{goal} correct answers without hints</h3>
          <span className={'achieved' + (correct >= goal ? '' : ' pending')}>
            {correct >= goal ? 'Goal met' : goal - correct + ' to go'}
          </span>
        </div>
        <div className="plot">
          <svg
            viewBox="0 0 462 180"
            role="img"
            aria-label={`Day ${day}. ${correct} correct unaided against a target of ${goal}.`}
          >
            <defs>
              <linearGradient id="wash" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--coral)" stopOpacity=".22" />
                <stop offset="100%" stopColor="var(--coral)" stopOpacity=".015" />
              </linearGradient>
            </defs>
            <g fill="none" stroke="var(--fine)" strokeDasharray="3 5">
              <path d="M24 150H445M24 111H445M24 72H445" />
              <path d={`M24 ${yAt(goal)}H445`} stroke="var(--good)" strokeWidth="1.5" strokeDasharray="5 5" />
            </g>
            <g className="graph-labels">
              <text x="4" y="154">
                0
              </text>
              <text x="0" y={yAt(goal) + 4} fill="var(--good)">
                {goal}
              </text>
              <text x="24" y="173">
                Day 1
              </text>
              <text x="218" y="173" textAnchor="middle">
                Day 7
              </text>
              <text x="445" y="173" textAnchor="end">
                Day 14
              </text>
            </g>
            <path d={trace(day) + 'L' + x + ' 150H24Z'} fill="url(#wash)" />
            <g strokeWidth="3.6" fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path d={trace(days.length)} stroke="var(--fine)" />
              <path d={trace(day)} stroke="var(--coral)" />
            </g>
            <path d={`M${x} ${y}V150`} stroke="var(--coral)" strokeDasharray="3 5" />
            <g transform={`translate(${x} ${y})`} fill="var(--coral)">
              <circle r="10" opacity=".18" />
              <circle r="5.5" stroke="var(--paper)" strokeWidth="2" />
            </g>
          </svg>
          <input
            type="range"
            min={1}
            max={days.length}
            value={day}
            onChange={(e) => select(e.currentTarget.valueAsNumber)}
            aria-label="Explore the example by day"
            aria-valuetext={`Day ${day}, ${correct} correct without hints`}
          />
        </div>
        <div className="apart fig-note">
          <span aria-live="polite">
            {correct} of {solo} correct unaided · {questions - solo} with help
          </span>
          <div className="picker" role="group" aria-label="Compare days">
            {[7, 14].map((n) => (
              <button key={n} aria-pressed={day === n} onClick={() => select(n)}>
                Day {n}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

const outcomes = [
  {
    name: 'Recalled it',
    label: '9 days',
    note: 'After three correct answers without hints, you’ll revisit this in nine days.',
    tint: '#b6e6d5',
    mark: 'm205 63 7 6 11-13',
  },
  {
    name: 'With a hint',
    label: 'Retry',
    note: 'The review is still due, so try a fresh question without a hint.',
    tint: '#ffdc7f',
    mark: 'M210 67q0-3-3-5-5-8 5-10 9-2 10 6 0 5-5 8v2h-7Zm1 5h5',
  },
  {
    name: 'Missed it',
    label: 'Now',
    note: 'Revisit the step that tripped you up, then try a different example.',
    tint: '#ffc2af',
    mark: 'm207 56 14 14m0-14-14 14',
  },
]
export function Recall() {
  const [result, change] = useState(outcomes[0])
  const later = result === outcomes[0]
  const x = later ? 406 : 314
  return (
    <section id="recall" tabIndex={-1} className="chapter pair recall" aria-labelledby="memory-title">
      <div>
        <h2 id="memory-title">
          Active recall without making flashcards<span>.</span>
        </h2>
        <p>
          A few days after a lesson, your tutor can ask a fresh question to see what stuck. Your answers help
          it choose when to revisit the topic and which explanation to try next.
        </p>
      </div>
      <figure className="schedule">
        <figcaption>Example review schedule</figcaption>
        <svg
          viewBox="0 0 434 126"
          role="img"
          aria-label={`Reviewed after one day, then three. ${result.note}`}
        >
          <g className="ink">
            <path d="M24 65 Q96 62 214 64" strokeDasharray="4 7" />
            <path
              d={later ? 'M214 64 Q306 61 407 65' : 'M214 64 Q262 61 314 65'}
              strokeDasharray="4 7"
              stroke={later ? 'var(--good)' : 'var(--focus)'}
            />
            <g stroke="#211f1c">
              <path d="M8 63C6 47 19 41 29 45 39 45 47 54 44 66S32 82 23 82Q8 81 8 63Z" fill="#b6e6d5" />
              <path d="M18 63l6 6 11-14" />
              <path d="M82 64Q80 43 101 45T119 63Q120 82 100 81T82 64Z" fill="#b6e6d5" />
              <path d="m92 63 6 6 12-14" />
              <path d="M195 63Q194 42 215 44T233 65Q232 84 212 82T195 63Z" fill={result.tint} />
              <path d={result.mark} />
              <g transform={`translate(${x} 64)`}>
                <path d="M-17 0Q-18-18 1-18T18 1Q17 19-1 18T-17 0Z" fill="#ffdb79" />
                <path d="M-6 0H7m-5-6 6 6-6 6" />
              </g>
            </g>
          </g>
          <g textAnchor="middle" className="pen">
            <text x="62" y="35">
              1 day
            </text>
            <text x="156" y="35">
              3 days
            </text>
            <text x={later ? 310 : 264} y="35" fill={later ? 'var(--good)' : 'var(--focus)'}>
              {result.label}
            </text>
          </g>
          <g className="graph-labels" textAnchor="middle">
            <text x="26" y="108">
              Start
            </text>
            <text x="101" y="108">
              Review
            </text>
            <text x="214" y="108">
              Today
            </text>
            <text x={x} y="108">
              Next
            </text>
          </g>
        </svg>
        <div className="outcomes" role="group" aria-label="Change today’s result">
          {outcomes.map((o) => (
            <button key={o.name} aria-pressed={result === o} onClick={() => change(o)}>
              {o.name}
            </button>
          ))}
        </div>
        <p role="status">{result.note}</p>
      </figure>
    </section>
  )
}
