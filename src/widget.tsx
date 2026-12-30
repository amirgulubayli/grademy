import { App } from '@modelcontextprotocol/ext-apps'
import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import type { Question } from './domain/question'
import type { Work } from './domain/types'
import { useWorking } from './web/Parts'

const app = new App({ name: 'grademy', version: '0.9.2' })
const root = createRoot(document.getElementById('root')!)
const fallback = 'Continue in the chat. Ask your tutor to reopen the latest saved question before submitting.'
function ChatAction({
  message,
  label,
  disabled = false,
  onSent,
}: {
  message: string
  label: string
  disabled?: boolean
  onSent?: () => void
}) {
  const [status, set] = useState<'ready' | 'busy' | 'sent' | 'manual'>('ready')
  const [fallbackText, show] = useState('')
  async function send() {
    if (disabled || status === 'busy' || status === 'sent') return
    set('busy')
    try {
      const result = await app.sendMessage(
        { role: 'user', content: [{ type: 'text', text: message }] },
        { timeout: 10000 },
      )
      if (result.isError) throw Error()
      set('sent')
      onSent?.()
    } catch {
      show(message)
      set('manual')
    }
  }
  return (
    <div className="chat-action">
      <button disabled={disabled || status === 'busy' || status === 'sent'} onClick={send}>
        {status === 'busy' ? 'Sending…' : status === 'sent' ? 'Sent to chat' : label}
      </button>
      {status === 'manual' && (
        <div role="status">
          <p>If your reply hasn’t appeared, paste this into the chat.</p>
          <textarea
            readOnly
            aria-label="Reply for chat"
            rows={4}
            onFocus={(e) => e.target.select()}
            value={fallbackText}
          />
        </div>
      )}
    </div>
  )
}
function QuickQuestion({ q, hint }: { q: Question; hint?: string }) {
  const [selected, pick] = useState<Record<number, string>>({})
  const [reason, write] = useState('')
  const [helped, reveal] = useState(false)
  const [sent, finish] = useState(false)
  const rows = q.items ?? ['']
  const ready = q.choices ? rows.every((_, i) => selected[i]) : !!reason.trim()
  const answer = q.choices
    ? rows.map((row, i) => (row ? row + ' → ' : '') + (selected[i] ?? '')).join('\n')
    : ''
  const reply = [
    'Grademy, check my attempt and guide the next step.',
    q.topic + ' · ' + q.prompt,
    answer,
    reason.trim(),
    helped ? 'I used a hint.' : '',
  ]
    .filter(Boolean)
    .join('\n')
  return (
    <article className="quick">
      <small>
        <b>Grademy</b> · {q.topic}
      </small>
      <h2>{q.prompt}</h2>
      {q.choices &&
        rows.map((row, i) => (
          <fieldset key={i} disabled={sent}>
            <legend>{row || 'Choose one'}</legend>
            <div className="picks">
              {q.choices!.map((choice) => (
                <button
                  key={choice}
                  aria-pressed={selected[i] === choice}
                  onClick={() => pick({ ...selected, [i]: choice })}
                >
                  {choice}
                </button>
              ))}
            </div>
          </fieldset>
        ))}
      {(!q.choices || q.reasoning) && (
        <label className="why">
          {q.reasoning || 'Your answer'}
          <textarea
            disabled={sent}
            rows={2}
            maxLength={1800}
            value={reason}
            onChange={(e) => write(e.target.value)}
            placeholder={q.choices ? 'Add your reasoning (optional)' : 'Write your attempt'}
          />
        </label>
      )}
      {helped && hint && (
        <p className="cue" role="status">
          {hint}
        </p>
      )}
      <footer>
        <ChatAction
          label="Send answer to tutor"
          message={reply}
          disabled={!ready || sent}
          onSent={() => finish(true)}
        />
        {!sent && hint && !helped && <button onClick={() => reveal(true)}>Get a hint</button>}
        {!sent && (
          <ChatAction
            label="Explain first"
            message={
              'Grademy, show me a simpler example before I try this. Topic and question: ' +
              q.topic +
              ' · ' +
              q.prompt
            }
          />
        )}
      </footer>
      <p>This check stays in chat. It won’t add an attempt to History.</p>
    </article>
  )
}
function Activity({ item }: { item: Work }) {
  const working = useWorking(item)
  const [answer, set] = useState(item.answer)
  const [version, revise] = useState(item.version)
  const [notice, say] = useState('')
  const [busy, wait] = useState(false)
  const [done, finish] = useState(item.status !== 'open')
  const [helped, help] = useState(item.help === 'assisted')
  const [operation] = useState(() => crypto.randomUUID())
  const [shownHint, showHint] = useState(item.shownHint || '')
  async function send(action: 'request_hint' | 'save_checkpoint' | 'submit_attempt') {
    if (busy || done) return
    wait(true)
    try {
      const hint = action === 'request_hint',
        draft = action === 'save_checkpoint'
      const args = {
        id: item.id,
        version,
        ...working.payload,
        operationId: operation + '-' + version + '-' + action,
      }
      const result = await app.callServerTool({
        name: action,
        arguments: hint
          ? { ...args, draft: answer, assisted: helped }
          : draft
            ? { ...args, draft: answer, assisted: helped }
            : {
                ...args,
                answer: answer.trim() || working.combined,
                help: helped ? 'assisted' : 'independent',
              },
      })
      const data = result.structuredContent as {
        version: number
        feedback?: string
        hint?: string
        id: string
        status?: string
      }
      if (result.isError || !data || data.id !== item.id) throw new Error()
      revise(data.version)
      if (hint) {
        help(true)
        showHint(data.hint || 'Hint recorded.')
      } else if (!draft) finish(true)
      const message =
        (hint ? 'Help recorded.' : '') ||
        data.feedback ||
        (draft
          ? 'Draft saved. Pick it up in Progress or in another connected chat.'
          : 'Your answer was saved.')
      say(message)
      await app
        .updateModelContext({
          content: [
            {
              type: 'text',
              text:
                'grademy saved ' +
                (hint ? 'a hint' : draft ? 'a draft' : 'an answer') +
                ' on ' +
                item.id +
                ' at revision ' +
                data.version +
                '. Read get_work if needed. Do not resubmit.',
            },
          ],
        })
        .catch(() => {})
    } catch {
      say(fallback)
    } finally {
      wait(false)
    }
  }
  return (
    <article>
      <small>grademy · {item.topic}</small>
      <h2>{item.prompt}</h2>
      {working.view(busy || done)}
      {item.choices ? (
        <fieldset disabled={busy || done}>
          <legend>Choose one</legend>
          {item.choices.map((c) => (
            <label key={c}>
              <input type="radio" name="answer" checked={answer === c} onChange={() => set(c)} />
              {c}
            </label>
          ))}
        </fieldset>
      ) : (
        <textarea
          rows={2}
          aria-label="Your answer"
          maxLength={5000}
          value={answer}
          placeholder={working.written ? 'Optional if you finish every step' : 'Your answer'}
          disabled={busy || done}
          onChange={(e) => set(e.target.value)}
        />
      )}
      {shownHint && (
        <p>
          <strong>Hint</strong> {shownHint}
        </p>
      )}
      {!done && (
        <>
          <label>
            <input
              type="checkbox"
              checked={helped}
              disabled={busy || !!shownHint || item.help === 'assisted'}
              onChange={(e) => help(e.target.checked)}
            />{' '}
            I used help
          </label>
          <footer>
            <button
              disabled={busy || !(answer.trim() || working.combined)}
              onClick={() => send('submit_attempt')}
            >
              Submit answer
            </button>
            <button
              disabled={busy || (!answer.trim() && !working.pending)}
              onClick={() => send('save_checkpoint')}
            >
              Save draft
            </button>
            {!shownHint && (
              <button disabled={busy} onClick={() => send('request_hint')}>
                Get a hint
              </button>
            )}
          </footer>
        </>
      )}
      {done && (
        <footer>
          <ChatAction
            label="Review with my tutor"
            message={
              'Grademy, review my saved answer using get_work for ' +
              item.id +
              '. Explain the deciding step, then give me one interactive follow-up. Do not submit it again.'
            }
          />
        </footer>
      )}
      <p aria-live="polite">
        {notice ||
          item.feedback ||
          'Saving, getting a hint or submitting keeps your first working and latest answer in History.'}
      </p>
    </article>
  )
}
app.ontoolresult = (result) => {
  const data = result.structuredContent as { activity?: Work; question?: Question } | undefined
  if (data?.question)
    root.render(
      <QuickQuestion
        key={JSON.stringify(data.question)}
        q={data.question}
        hint={typeof result._meta?.hint === 'string' ? result._meta.hint : undefined}
      />,
    )
  else if (data?.activity)
    root.render(<Activity key={data.activity.id + '/' + data.activity.version} item={data.activity} />)
  else root.render(<p>{fallback}</p>)
}
app.connect().catch(() => root.render(<p>{fallback}</p>))
