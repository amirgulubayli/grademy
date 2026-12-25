import { App } from '@modelcontextprotocol/ext-apps'
import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import type { Work } from './domain/types'
import { useWorking } from './web/Parts'

const app = new App({ name: 'grademy', version: '0.6.0' })
const root = createRoot(document.getElementById('root')!)
const fallback = 'Continue in the chat. Ask your tutor to reopen the latest saved question before submitting.'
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
      <p aria-live="polite">
        {notice ||
          item.feedback ||
          'Saving, getting a hint or submitting keeps your first working and latest answer in History.'}
      </p>
    </article>
  )
}
app.ontoolresult = (result) => {
  const data = result.structuredContent as { activity?: Work } | undefined
  if (data?.activity)
    root.render(<Activity key={data.activity.id + '/' + data.activity.version} item={data.activity} />)
  else root.render(<p>{fallback}</p>)
}
app.connect().catch(() => root.render(<p>{fallback}</p>))
