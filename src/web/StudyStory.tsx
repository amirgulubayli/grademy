import { useState } from 'react'
import { ArrowRight, Check, Lightbulb, RotateCcw } from 'lucide-react'
import { Copy } from './ui'
import './story.css'

function Sketch({ kind }: { kind: 'chat' | 'pencil' | 'calendar' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 120 90" className="story-art">
      <g className="ink">
        {kind === 'chat' ? (
          <>
            <path d="M54 36Q106 28 108 41L105 65Q104 72 94 71L99 82 80 71 53 70Z" fill="#bcead9" />
            <path
              d="M11 20Q10 12 21 11L73 13Q81 13 80 23L77 52Q77 58 69 58L39 57 20 69 23 56Q13 56 13 50Z"
              fill="var(--paper)"
            />
            <path d="M24 29Q47 27 64 30M24 39L52 40" />
            <path d="M90 21l8-8m-2 14 11-2m-22-11 3-10" stroke="#f4765f" strokeWidth="3.5" />
          </>
        ) : kind === 'pencil' ? (
          <>
            <path d="M12 69Q39 83 80 76T106 82" strokeDasharray="3 6" />
            <g transform="rotate(-37 60 43)">
              <path d="M26 30L85 30 85 53 26 52 7 41Z" fill="#ffdc72" />
              <path d="M26 30L26 52 7 41Z" fill="#fffaf3" />
              <path d="M15 36L15 45 7 41Z" fill="var(--ink)" />
              <path d="M26 41L84 41" />
              <path d="M85 30L98 30Q106 36 101 52L85 53Z" fill="#ff907e" />
              <path d="M78 31L78 51" />
            </g>
            <path d="M19 20Q28 23 33 13Q31 23 40 27Q31 25 26 36Q27 25 19 20Z" fill="#ffce66" />
          </>
        ) : (
          <>
            <g transform="rotate(7 62 43)">
              <path d="M20 19Q55 15 99 18L96 75Q55 77 21 76Z" fill="var(--paper)" />
              <path d="M20 19Q55 15 99 18L98 34Q51 31 20 34Z" fill="#f99076" />
              <path d="M39 9L39 24M78 8L79 23M36 45h5m13 0h6m14 0h5M36 59h5m13 0h6" />
              <path d="M66 64Q57 44 79 47Q96 47 90 61Q87 70 69 67" stroke="#f4765f" strokeWidth="3.3" />
            </g>
            <path d="M6 49l7-1m-3-13 6 4m-6 21 5-5" stroke="#6eacbe" />
          </>
        )}
      </g>
    </svg>
  )
}

const questions = [
  { left: 12, near: 2, far: 3, answers: [6, 8, 12], answer: 8 },
  { left: 10, near: 2, far: 4, answers: [5, 10, 20], answer: 5 },
  { left: 6, near: 3, far: 2, answers: [4, 9, 12], answer: 9 },
]

type Trial = { index: number; picked?: number; hint: boolean }
function Balance({ trial, update }: { trial: Trial; update: (trial: Trial) => void }) {
  const { index, picked, hint } = trial
  const { left, near, far, answers, answer } = questions[index]
  const marked = picked !== undefined
  const correct = picked === answer
  const centre = 54 + (332 * near) / (near + far)
  const move = (n: number) => {
    update({ index: n, hint: false })
  }
  const follow = !marked
    ? hint
      ? 'You used a hint. Next, try a new example on your own.'
      : 'Choose an answer to see how the next lesson changes.'
    : !correct
      ? 'Practise finding the turning force on one side first.'
      : hint
        ? 'You got it with a hint. Try the next one without help.'
        : 'You solved it independently. Revisit it later to check recall.'
  return (
    <section className="try-lesson chapter" id="try" aria-labelledby="try-heading" tabIndex={-1}>
      <div className="pitch">
        <small className="ink-label">Try a sample lesson</small>
        <h2 id="try-heading">A hint changes what comes next.</h2>
        <p>
          Your AI can explain a tricky step, draw it or quiz you. grademy keeps a supported answer separate
          from one you got right on your own.
        </p>
        <div className="next-lesson" aria-live="polite">
          <b>
            {marked
              ? correct
                ? hint
                  ? 'Correct with a hint'
                  : 'Correct on your own'
                : 'Needs another look'
              : 'What happens next?'}
          </b>
          <p>{follow}</p>
          {marked && (
            <a className="textlink" href="#plan">
              See your example plan <ArrowRight size={15} />
            </a>
          )}
        </div>
      </div>
      <div className="exercise stack">
        <div className="apart">
          <b>Physics · Moments</b>
          <small>Try it here · No data saved</small>
        </div>
        <h3>What force balances the beam?</h3>
        <svg
          viewBox="0 0 440 162"
          role="img"
          aria-label={`A light beam has a downward force of ${left} newtons ${near} metres to the left of the pivot. Find the force ${far} metres to its right.`}
        >
          <g className="ink">
            <path d={`M${centre} 89l-21 34h42Z`} fill="#9bd7e6" />
            <path d="M26 79Q205 77 413 79L412 91 25 90Z" fill="#ffdb7b" />
            <path d="M54 35v39l-6-8m6 8 7-8M386 35v39l-6-8m6 8 7-8" stroke="#f4765f" strokeWidth="3.7" />
            <path
              d={`M54 96v33m${centre - 54} 0V93M386 96v33M54 118H${centre - 23}m46 0H386`}
              strokeDasharray="3 6"
              opacity=".57"
            />
            <circle cx={centre} cy="85" r="5" fill="#fb947d" />
          </g>
          <g className="hand" textAnchor="middle">
            <text x="54" y="24">
              {left} N
            </text>
            <text x="386" y="24">
              {marked ? answer : '?'} N
            </text>
            <text x={(54 + centre) / 2} y="145">
              {near} m
            </text>
            <text x={(386 + centre) / 2} y="145">
              {far} m
            </text>
          </g>
        </svg>
        <div className="choices" role="group" aria-label="Choose a force">
          {answers.map((n) => (
            <button
              key={n}
              className="outline"
              disabled={marked}
              aria-pressed={picked === n}
              onClick={() => update({ ...trial, picked: n })}
            >
              {marked && n === answer && <Check size={16} />} {n} N
            </button>
          ))}
        </div>
        <div className="explanation" role="status">
          {marked ? (
            <p>
              <b>{correct ? 'That balances it.' : 'The beam needs ' + answer + ' N.'}</b> {left} × {near} ={' '}
              {left * near} N m on the left. Divide by {far} m to get {answer} N on the right.
            </p>
          ) : hint ? (
            <p>
              Multiply the force on the left by its distance from the pivot. The other side needs the same
              turning effect.
            </p>
          ) : (
            <button className="textlink" onClick={() => update({ ...trial, hint: true })}>
              <Lightbulb size={16} />
              Give me a hint
            </button>
          )}
        </div>
        {(marked || hint) && (
          <div className="apart">
            <button className="textlink" onClick={() => move(index)}>
              <RotateCcw size={14} />
              Reset example
            </button>
            {marked && (
              <button className="textlink" onClick={() => move((index + 1) % questions.length)}>
                Try another <ArrowRight size={15} />
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

const starts = [
  [
    'Make a revision plan',
    'I have a history essay due Friday and a physics test next week. Use my saved work and deadlines to choose one task I can finish in 15 minutes. Tell me why, then ask the first question.',
  ],
  [
    'Explain a tricky idea',
    'Help me understand why the gradient of a curve changes. Start with a sketch, let me predict what happens and then check my reasoning with a different curve.',
  ],
  [
    'Create a practice paper',
    'Prepare an original 20-minute paper on forces. Check my course first and agree the topics with me. If grademy is connected, use prepare_paper and give me the link in History. Keep the answers hidden until I submit.',
  ],
  [
    'Resume a session',
    'Use grademy to find my most recent unfinished question. Show my draft and tell me if I used a hint. Let me take the next step myself. If you can’t read it, ask me to paste my handover.',
  ],
] as const

function StarterPrompts() {
  const [choice, select] = useState(0)
  const [name, prompt] = starts[choice]
  return (
    <section className="chapter starters" aria-labelledby="starts-title">
      <div className="pitch">
        <h2 id="starts-title">What do you want to do today?</h2>
        <div className="topic-list" role="group" aria-label="Example prompts">
          {starts.map(([title], i) => (
            <button key={title} aria-pressed={choice === i} onClick={() => select(i)}>
              {title}
              <ArrowRight size={17} />
            </button>
          ))}
        </div>
      </div>
      <div className="prompt-paper">
        <small className="ink-label">Try this in your AI chat</small>
        <blockquote aria-label={name} aria-live="polite">
          “{prompt}”
        </blockquote>
        <Copy value={prompt} label="Copy example" variant="textlink" />
      </div>
    </section>
  )
}

export function StudyStory() {
  const [trial, update] = useState<Trial>({ index: 0, hint: false })
  const { picked, index, hint } = trial
  const correct = picked === questions[index].answer
  const independent = correct && !hint
  return (
    <>
      <section id="how" className="chapter how" tabIndex={-1} aria-labelledby="how-title">
        <h2 id="how-title">How it works</h2>
        <div className="how-steps">
          <article>
            <Sketch kind="chat" />
            <h3>Start in your AI chat.</h3>
            <p>Copy the setup prompt. Tell your tutor the subject, your goal and when your exam is.</p>
            <a className="textlink" href="/setup">
              Choose your AI <ArrowRight size={15} />
            </a>
          </article>
          <article>
            <Sketch kind="pencil" />
            <h3>Work it out together.</h3>
            <p>
              Try a question, ask for a diagram or take a timed paper. Choose which answers and hints to save.
            </p>
            <a className="textlink" href="#try">
              Try a question <ArrowRight size={15} />
            </a>
          </article>
          <article>
            <Sketch kind="calendar" />
            <h3>Know what to revise.</h3>
            <p>
              grademy weighs mistakes, upcoming deadlines and topics due for review. Your next chat can pick
              up there.
            </p>
            <a className="textlink" href="#plan">
              See an example plan <ArrowRight size={15} />
            </a>
          </article>
        </div>
      </section>
      <Balance trial={trial} update={update} />
      <section className="chapter sample-plan" id="plan" tabIndex={-1} aria-labelledby="plan-title">
        <div className="pitch">
          <small className="ink-label">One plan across subjects</small>
          <h2 id="plan-title">“I’ve got 15 minutes. Where do I start?”</h2>
          <p>
            Open Progress or ask your connected tutor. Finish the question you left open, fit in a quick
            review or prepare for the exam that’s closest.
          </p>
        </div>
        <ol aria-label="Example priorities">
          <li>
            <small>Example study plan</small>
            <small>Time needed</small>
          </li>
          <li>
            <div>
              <b>{independent ? 'Maths · Differentiation' : 'Physics · Moments'}</b>
              <small>
                {independent
                  ? 'Use the extra time for a quick gradient check.'
                  : picked === undefined
                    ? 'Finish the question you started.'
                    : correct
                      ? 'Try a fresh balance question without a hint.'
                      : 'Work out the turning effect on one side first.'}
              </small>
            </div>
            <b>5 min</b>
          </li>
          <li>
            <div>
              <b>History · Source analysis</b>
              <small>Your essay is due tomorrow.</small>
            </div>
            <b>10 min</b>
          </li>
          <li>
            <div>
              <b>{independent ? 'Physics · Moments' : 'Maths · Differentiation'}</b>
              <small>
                {independent
                  ? 'You solved it unaided. Check recall on Thursday.'
                  : 'Check what you remember on Thursday.'}
              </small>
            </div>
            <b>Later</b>
          </li>
        </ol>
      </section>
      <StarterPrompts />
      <section className="chapter keep-work">
        <h2>Close the chat. Keep the lesson.</h2>
        <p>
          History keeps the questions, drafts and feedback you choose to save. Reopen a paper, switch
          assistants or share a progress summary with a tutor. You decide who sees what.
        </p>
        <div className="row">
          <a className="textlink" href="/setup">
            Connect another AI <ArrowRight size={16} />
          </a>
          <a className="textlink" href="/privacy">
            What stays private <ArrowRight size={16} />
          </a>
        </div>
      </section>
    </>
  )
}
