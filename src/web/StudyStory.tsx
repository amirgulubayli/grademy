import { useState } from 'react'
import { ArrowRight, Check, Lightbulb, RotateCcw } from 'lucide-react'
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
      ? 'Your tutor will check whether you can use the same idea without a reminder.'
      : 'Try the beam question, with or without a hint. See what your tutor picks up on.'
    : !correct
      ? picked === left
        ? 'You matched the forces. Your tutor will go back to why the distance from the pivot matters.'
        : 'Your tutor will break the calculation into two steps and find out which one needs work.'
      : hint
        ? 'You balanced the beam after a reminder. Your tutor will check the same idea with a different example.'
        : 'You balanced the beam without help. Your tutor can move on and check how much you remember later.'
  return (
    <section className="try-lesson chapter" id="try" aria-labelledby="try-heading" tabIndex={-1}>
      <div className="pitch">
        <small className="ink-label">An example from GCSE Physics</small>
        <h2 id="try-heading">How your answer shapes the next lesson</h2>
        <p>
          You and a friend both get this right. You worked it out from memory. Your friend needed a sketch and
          a hint. Tomorrow, your tutor gives you different questions.
        </p>
        <div className="next-lesson" aria-live="polite">
          <b>
            {marked
              ? correct
                ? hint
                  ? 'Correct with a hint'
                  : 'Correct on your own'
                : 'Needs another look'
              : 'Try it yourself'}
          </b>
          <p>{follow}</p>
          {marked && (
            <a className="textlink" href="#plan">
              See the next lesson <ArrowRight size={15} />
            </a>
          )}
        </div>
      </div>
      <div className="exercise stack">
        <div className="apart">
          <b>Physics · Moments</b>
          <small>Example only · Unsaved</small>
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

function NextLesson({ trial }: { trial: Trial }) {
  const { index, picked, hint } = trial
  const { left, near, far, answer } = questions[index]
  const note =
    picked === undefined
      ? hint
        ? '“You were working out the turning effect when we stopped. Let’s try just the left side first. Which two numbers do you need?”'
        : '“Your history essay is due tomorrow, so we’ll start there. Then we’ll finish the beam you left halfway through before Friday’s physics test.”'
      : picked !== answer
        ? picked === left
          ? '“Yesterday you put the same force on both sides. Picture a seesaw. If I slide closer to the middle, where would you sit to balance me?”'
          : `“Let’s draw yesterday’s beam again. Start with the ${left} N force, ${near} metres from the pivot. What’s the turning effect on that side alone?”`
        : hint
          ? '“The reminder about distance helped yesterday. Let’s try one without a hint. A 6 N weight is 2 metres from the pivot. What force balances it 4 metres away?”'
          : `“You balanced the beam on your own. Let’s use that idea on a door. If you push ${far > near ? 'closer to' : 'further from'} the hinge, what happens to the force you need?”`
  return (
    <figure className="next-example" id="plan" tabIndex={-1} aria-labelledby="next-caption">
      <figcaption id="next-caption">
        <span className="ink-label">How your next chat might start</span>
      </figcaption>
      <blockquote aria-live="polite" aria-atomic="true">
        {note}
      </blockquote>
      <svg className="underline" aria-hidden="true" viewBox="0 0 142 14">
        <path
          d="M3 10Q60 0 139 5M25 12Q61 6 97 8"
          fill="none"
          stroke="var(--coral)"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
    </figure>
  )
}

export function StudyStory() {
  const [trial, update] = useState<Trial>({ index: 0, hint: false })
  return (
    <>
      <section id="how" className="chapter how" tabIndex={-1} aria-labelledby="how-title">
        <h2 id="how-title">How it works</h2>
        <div className="how-steps">
          <article>
            <Sketch kind="chat" />
            <h3>Start with your course</h3>
            <p>
              Tell your tutor what you’re studying. Together you check the syllabus, map out the topics and
              set your exam dates.
            </p>
            <a className="textlink" href="/setup">
              Choose your AI <ArrowRight size={15} />
            </a>
          </article>
          <article>
            <Sketch kind="pencil" />
            <h3>Work it out together</h3>
            <p>
              Your tutor follows your working. When a formula leaves you stuck, it can sketch the idea and see
              if that helps.
            </p>
            <a className="textlink" href="#try">
              Try a question <ArrowRight size={15} />
            </a>
          </article>
          <article>
            <Sketch kind="calendar" />
            <h3>Your tutor plans ahead</h3>
            <p>
              It weighs what you’ve done on your own, what you might be forgetting and what’s due across your
              subjects.
            </p>
            <a className="textlink" href="#plan">
              See the next chat <ArrowRight size={15} />
            </a>
          </article>
        </div>
      </section>
      <Balance trial={trial} update={update} />
      <NextLesson trial={trial} />
    </>
  )
}
