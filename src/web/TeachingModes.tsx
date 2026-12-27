import { useState } from 'react'
import {
  ArrowRight,
  Brain,
  Scale,
  AudioLines,
  ChartNoAxesCombined,
  GitFork,
  PencilLine,
  SearchCheck,
  Sigma,
} from 'lucide-react'

import { lessonStarts, type LessonStart } from './setup'

type Example = {
  method: LessonStart
  challenge: LessonStart
  support: LessonStart
  icon: typeof ArrowRight
  sketch: string
  question: string
  choices?: string[]
  key?: string
  hint: string
  reason: string
}

function recall(round: number): Example {
  const [rate, parts, divisor] = [
    [25, 1, 4],
    [20, 1, 5],
    [75, 3, 4],
    [10, 1, 10],
    [50, 1, 2],
  ][round % 5]
  const amount = 20 * (2 + ((round * 3) % 7))
  const answer = (amount * rate) / 100
  return {
    method: 'recall',
    challenge: 'apply',
    support: 'worked',
    icon: Brain,
    sketch: `${rate}% of ${amount}`,
    question: 'Can you work it out from memory?',
    key: String(answer),
    hint: `Divide ${amount} by ${divisor}${parts === 1 ? '.' : ', then multiply by ' + parts + '.'}`,
    reason: `${rate}% of ${amount} is ${answer}. Divide ${amount} by ${divisor}${parts === 1 ? '.' : ', then multiply by ' + parts + '.'}`,
  }
}

const examples: Example[] = [
  recall(0),
  {
    method: 'connect',
    challenge: 'diagnose',
    support: 'draw',
    icon: GitFork,
    sketch: '¾  =  0.75  =  ?',
    question: 'Three quarters of the seats are taken. What percentage is that?',
    choices: ['25%', '34%', '75%'],
    key: '75%',
    hint: 'One quarter is 25 out of 100.',
    reason: 'Three lots of 25 make 75, so ¾, 0.75 and 75% all describe the same share.',
  },
  {
    method: 'draw',
    challenge: 'connect',
    support: 'worked',
    icon: ChartNoAxesCombined,
    sketch: '',
    question: 'Each strip is the same size. What percentage is shaded?',
    choices: ['30%', '60%', '75%'],
    key: '60%',
    hint: 'Divide 100% into five equal parts.',
    reason: 'Each strip is 20% of the whole. Three shaded strips give 3 × 20% = 60%.',
  },
  {
    method: 'worked',
    challenge: 'exam',
    support: 'draw',
    icon: Sigma,
    sketch: '10% of £80 = £8',
    question: 'Double £8 to get 20% of £80. Now add another 10%. How much is 30% of £80?',
    choices: ['£16', '£24', '£30'],
    key: '£24',
    hint: '30% is three lots of 10%.',
    reason: '£8 + £8 + £8 = £24. A smaller percentage can help you build a larger one.',
  },
  {
    method: 'diagnose',
    challenge: 'explain',
    support: 'worked',
    icon: SearchCheck,
    sketch: '£80 − 25% = £55 ?',
    question: 'A shop takes 25% off an £80 jacket. What went wrong here?',
    choices: ['Took off £25', 'Added the discount', 'Nothing'],
    key: 'Took off £25',
    hint: 'The discount is one quarter of the original price.',
    reason: '25% of £80 is £20. Subtract £20 from £80 to get £60.',
  },
  {
    method: 'explain',
    challenge: 'exam',
    support: 'worked',
    icon: AudioLines,
    sketch: '100 → 150 → 75',
    question:
      'Explain why a 50% rise followed by a 50% fall leaves you below the start. Say it in your own words first.',
    hint: 'Which number is the second 50% taken from?',
    reason: 'The base changes. Half of 100 adds 50, but half of 150 takes away 75. You end up at 75.',
  },
  {
    method: 'apply',
    challenge: 'exam',
    support: 'draw',
    icon: Scale,
    sketch: '£12 off  or  25% off?',
    question: 'Two shops sell the same £60 bag. Which offer saves you more?',
    choices: ['£12 off', '25% off', 'Equal'],
    key: '25% off',
    hint: 'How much is one quarter of £60?',
    reason: 'A quarter of £60 is £15. The percentage discount saves you £3 more.',
  },
  {
    method: 'exam',
    challenge: 'recall',
    support: 'worked',
    icon: PencilLine,
    sketch: 'Sale price  £72',
    question:
      'After a 20% discount, a bike costs £72. Find the original price and show your working. (2 marks)',
    hint: '£72 represents 80% of the original price.',
    reason:
      'One mark for dividing £72 by 0.8, one for the original price of £90. Check by taking £18 off £90.',
  },
]
export function TeachingModes() {
  const [current, pick] = useState(0)
  const [hint, reveal] = useState(false)
  const [answer, respond] = useState('')
  const [round, setRound] = useState(0)
  const example = examples[current].method === 'recall' ? recall(round) : examples[current]
  const correct = example.key === answer
  const next = !hint && (!example.key || correct) ? example.challenge : example.support
  function select(n: number) {
    pick(n)
    reveal(false)
    respond('')
  }
  return (
    <section id="try" className="chapter modes" tabIndex={-1} aria-labelledby="modes-title">
      <h2 id="modes-title">
        One topic, infinite ways to learn it<span>.</span>
      </h2>
      <div className="lesson-demo">
        <div role="group" aria-label="Explore teaching examples" className="mode-choices">
          {examples.map(({ method, icon: Icon }, i) => (
            <button key={method} aria-pressed={i === current} onClick={() => i !== current && select(i)}>
              <Icon aria-hidden="true" size={19} />
              {lessonStarts[method][0]}
              <ArrowRight aria-hidden="true" size={17} />
            </button>
          ))}
        </div>
        <div className="demo-work">
          <div className="apart demo-head">
            <small>Example · Percentages</small>
            <a className="textlink" href={'/setup?method=' + example.method}>
              Try on my topic <ArrowRight size={15} />
            </a>
          </div>
          <div aria-live="polite">
            {example.sketch ? (
              <div className="pen-line">{example.sketch}</div>
            ) : (
              <svg
                viewBox="0 0 260 58"
                role="img"
                aria-label="Three of five equal strips are shaded."
                className="strips"
              >
                {[0, 1, 2, 3, 4].map((i) => (
                  <path
                    key={i}
                    d="M5 9Q27 8 45 9L46 50Q29 49 6 50Z"
                    transform={`translate(${i * 51} 0)`}
                    stroke="currentColor"
                    strokeWidth="2"
                    fill={i < 3 ? 'var(--leaf)' : 'none'}
                  />
                ))}
              </svg>
            )}
            <h3>{example.question}</h3>
          </div>
          {example.method === 'recall' ? (
            <form
              key={round}
              className="row recall-answer"
              onSubmit={(event) => {
                event.preventDefault()
                if (answer) return
                const raw = new FormData(event.currentTarget).get('answer')
                respond(String(Number(raw)))
              }}
            >
              <input
                name="answer"
                aria-label="Your answer"
                placeholder="Your answer"
                required
                inputMode="numeric"
                pattern="[0-9]+"
                title="Enter a whole number"
                maxLength={8}
                readOnly={!!answer}
              />
              {!answer && <button className="solid">Check</button>}
            </form>
          ) : example.choices ? (
            <div className="answers" role="group" aria-label="Try an answer">
              {example.choices.map((a) => (
                <button key={a} aria-pressed={a === answer} onClick={() => respond(a)} disabled={!!answer}>
                  {a}
                </button>
              ))}
            </div>
          ) : (
            !answer && (
              <button className="textlink" onClick={() => respond('example')}>
                Show {example.method === 'explain' ? 'one explanation' : 'mark scheme'}{' '}
                <ArrowRight size={15} />
              </button>
            )
          )}
          {!answer && !hint && (
            <button className="textlink ask-hint" onClick={() => reveal(true)}>
              Give me a hint
            </button>
          )}
          <div role="status">
            {answer ? (
              <p>
                {example.key && (
                  <strong>
                    {correct
                      ? hint
                        ? 'Correct with a hint. '
                        : 'Correct on your own. '
                      : 'Have another look. '}
                  </strong>
                )}
                {example.reason}
              </p>
            ) : hint ? (
              <p>{example.hint}</p>
            ) : null}
          </div>
          {answer && (
            <div className="demo-next row">
              <button
                className="textlink"
                onClick={() => select(examples.findIndex((item) => item.method === next))}
              >
                Try “{lessonStarts[next][0]}” <ArrowRight size={15} />
              </button>
              <button
                className="textlink"
                onClick={() => {
                  if (example.method === 'recall') setRound(round + 1)
                  select(current)
                }}
              >
                {example.method === 'recall' ? 'New question' : 'Reset example'}
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
