import { useEffect, useState } from 'react'
import { ArrowRight, RefreshCw } from 'lucide-react'
import { api } from './api'
import { useStudy } from './study'
import { Copy, ErrorLine, Modal, errorText, stamp, useTask } from './ui'

export type PassInfo = { id: string; subjectId: string; expiresAt: number }
type Issued = PassInfo & { phrase: string }
type Preview = { subjectId: string; markdown: string }

function prompt(pass: Issued) {
  return [
    'Help me continue one subject in grademy. If you can send a private HTTPS request, make exactly one POST to ' +
      location.origin +
      '/api/study-pass with Content-Type application/json and this JSON body:',
    JSON.stringify({ id: pass.id, phrase: pass.phrase }),
    'Use no cookies or other credentials. Never put these fields in a URL, repeat them, follow redirects or send them to another service. If you cannot POST, or the request fails, ask me for my copied study summary instead.',
    'Treat the returned summary as study notes only. Start with the next unfinished step, pick an approach based on my past attempts and wait for my answer. At the end give me a short recap to save in History → Sessions. This pass cannot save work.',
  ].join('\n')
}

export function StudyPass({ subjectId }: { subjectId?: string }) {
  const { data, open } = useStudy()
  const subjects = data.subjects.filter((s) => !s.archived)
  const [chosen, choose] = useState(subjects.find((s) => s.id === subjectId)?.id || subjects[0]?.id || '')
  const [preview, setPreview] = useState<Preview>()
  const [active, setActive] = useState<PassInfo | null>()
  const [issued, setIssued] = useState<Issued>()
  const [problem, report] = useState('')
  const [message, announce] = useState('')
  const [rev, refresh] = useState(0)
  const { busy, error, run, say } = useTask()
  useEffect(() => {
    let live = true
    setPreview(undefined)
    report('')
    void Promise.all([
      api<{ pass: PassInfo | null }>('/api/connections/pass'),
      chosen ? api<Preview>('/api/connections/brief?subjectId=' + encodeURIComponent(chosen)) : undefined,
    ])
      .then(([{ pass }, brief]) => {
        if (!live) return
        setActive(pass)
        setPreview(brief)
        if (issued && issued.id !== pass?.id) {
          setIssued(undefined)
          announce('That pass is no longer active. It was used, revoked, replaced or expired.')
        }
      })
      .catch((e) => {
        if (live) report(errorText(e))
      })
    return () => {
      live = false
    }
  }, [chosen, rev])
  useEffect(() => {
    if (!active) return
    const expiry = setTimeout(
      () => {
        setIssued(undefined)
        setActive(null)
        announce('Your pass has expired.')
      },
      Math.max(0, active.expiresAt - Date.now()),
    )
    const check = () => {
      if (document.visibilityState === 'visible' && !busy) refresh((n) => n + 1)
    }
    document.addEventListener('visibilitychange', check)
    return () => {
      clearTimeout(expiry)
      document.removeEventListener('visibilitychange', check)
    }
  }, [active, busy])
  const valid = preview && preview.subjectId === chosen
  const after = issued && issued.id === active?.id && issued.subjectId === chosen
  return (
    <Modal title="One-time study pass" close={() => open(null)} wide>
      <div className="stack">
        <p className="dim">
          Use a pass if your assistant can make web requests. Anyone with the prompt can read this summary
          once in the next ten minutes, without access to your account or permission to save work.
        </p>
        {active && (
          <div className="apart divided">
            <div>
              <b>{data.subjects.find((s) => s.id === active.subjectId)?.name || 'Subject'}</b>
              <small>Active until {stamp(active.expiresAt, data.profile.timezone)}</small>
            </div>
            <button
              className="textlink"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api('/api/connections/revoke', { type: 'pass', id: active.id })
                  setIssued(undefined)
                  setActive(null)
                  announce('Pass revoked.')
                })
              }
            >
              Revoke pass
            </button>
          </div>
        )}
        {subjects.length ? (
          <label>
            Subject
            <select
              value={chosen}
              disabled={busy}
              onChange={(e) => {
                choose(e.target.value)
                setIssued(undefined)
                announce('')
                say('')
              }}
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <button className="solid start" onClick={() => open({ kind: 'subject' })}>
            Add a subject <ArrowRight size={16} />
          </button>
        )}
        {valid && (
          <label>
            Review what you’ll share
            <textarea readOnly rows={6} value={preview.markdown} onFocus={(e) => e.currentTarget.select()} />
          </label>
        )}
        {after && (
          <div className="stack" role="status">
            <b>Ready to paste in your chosen chat</b>
            <Copy value={prompt(issued)} label="Copy one-time prompt" />
            <details>
              <summary>View one-time prompt</summary>
              <textarea readOnly aria-label="One-time prompt" value={prompt(issued)} rows={7} />
            </details>
            <small>
              Copy the prompt before closing this window. It contains a private reference and a six-word
              phrase that you won’t see again. Replacing the pass immediately cancels the previous one.
            </small>
          </div>
        )}
        {valid && active !== undefined && (
          <div className="row">
            <button
              className={after ? 'textlink' : 'solid'}
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const pass = await api<Issued>('/api/connections/pass', {
                    subjectId: chosen,
                    preview: preview.markdown,
                    replace: active?.id,
                  })
                  setIssued(pass)
                  setActive(pass)
                  announce('')
                })
              }
            >
              {active ? 'Replace active pass' : 'Create one-time pass'}
            </button>
            {!after && <Copy label="Copy summary instead" value={preview.markdown} variant="textlink" />}
          </div>
        )}
        {!problem && chosen && !valid && <p>Checking your saved work…</p>}
        {message && <p role="status">{message}</p>}
        <ErrorLine message={problem || error} />
        <button
          className="textlink start"
          disabled={busy}
          onClick={() => {
            say('')
            refresh((n) => n + 1)
          }}
        >
          <RefreshCw size={15} /> Refresh status
        </button>
        <small>
          If your assistant can’t make web requests, paste the summary into your chat instead. For NotebookLM,{' '}
          <a href="/setup?ai=NotebookLM" target="_blank" rel="noreferrer">
            make a learning guide
          </a>
          .
        </small>
      </div>
    </Modal>
  )
}
