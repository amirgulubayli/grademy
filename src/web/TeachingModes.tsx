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
    question: 'Can you work this out in your head?',
    key: String(answer),
    hint: `Think of ${rate}% as ${parts}/${divisor}. If you split ${amount} into ${divisor} equal parts, how much is one part?`,
    reason: `${rate}% is ${parts}/${divisor} of the whole. So ${amount} ÷ ${divisor}${parts === 1 ? '' : ' × ' + parts} = ${answer}.`,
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
    question: 'A theatre is three quarters full. What percentage of the seats are taken?',
    choices: ['25%', '34%', '75%'],
    key: '75%',
    hint: 'One quarter is 25 out of 100.',
    reason: 'Picture 100 seats in four equal blocks. If three blocks are full, that’s 3 × 25 seats, or 75%.',
  },
  {
    method: 'draw',
    challenge: 'connect',
    support: 'worked',
    icon: ChartNoAxesCombined,
    sketch: '',
    question: 'The five strips are equal. What percentage of the whole is shaded?',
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
    question: 'You need to pay a 30% deposit on an £80 ticket. How much is the deposit?',
    choices: ['£16', '£24', '£30'],
    key: '£24',
    hint: '30% is three lots of 10%.',
    reason: 'Each 10% is worth £8. The deposit is three lots of £8, which comes to £24.',
  },
  {
    method: 'diagnose',
    challenge: 'explain',
    support: 'worked',
    icon: SearchCheck,
    sketch: '£80 − 25% = £55 ?',
    question: 'A shop takes 25% off an £80 jacket. Sam says it now costs £55. What did Sam do?',
    choices: ['Took off £25', 'Added the discount', 'Nothing'],
    key: 'Took off £25',
    hint: 'The discount is one quarter of the original price.',
    reason: 'Sam treated 25% as £25. A quarter of £80 is £20, so the jacket costs £60.',
  },
  {
    method: 'explain',
    challenge: 'exam',
    support: 'worked',
    icon: AudioLines,
    sketch: '100 → 150 → 75',
    question:
      'A price goes up by 50%, then down by 50%. How would you explain to a friend why the two changes don’t cancel out?',
    hint: 'Which number is the second 50% taken from?',
    reason:
      'The base changes. You add half of 100, which is 50. Then you take away half of 150, which is 75. That leaves you with 75.',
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
      'The sale price is 80% of the original. Give one mark for £72 ÷ 0.8 and one for £90. To check, take 20% off £90.',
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
      <p>
        See how percentages work in a diagram, explain them in your own words or try an exam question about
        finding the original price after a discount.
      </p>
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
              <div className="pen-line" id="lesson-expression">
                {example.sketch}
              </div>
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
            <h3 id="lesson-question">{example.question}</h3>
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
                aria-describedby="lesson-expression lesson-question"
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
