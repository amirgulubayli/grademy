import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Check, ChevronRight, Copy as CopyIcon, X } from 'lucide-react'
import { api } from './api'
import type { Mode, Profile } from '../domain/types'

export const repo = 'https://github.com/amirgulubayli/grademy'
export const assistants = ['ChatGPT', 'Claude', 'Gemini', 'NotebookLM'] as const
export const homes: Record<string, string> = {
  ChatGPT: 'https://chatgpt.com/',
  Claude: 'https://claude.ai/new',
  Gemini: 'https://gemini.google.com/app',
  NotebookLM: 'https://notebooklm.google.com/',
}
export const formats: Record<Mode, string> = {
  explain: 'Worked example',
  practice: 'Practice',
  recall: 'Recall',
  visual: 'Visual explanation',
  exam: 'Exam practice',
  'teach-back': 'Teach it back',
  research: 'Source check',
}
export const colours = [
  'var(--coral)',
  'var(--leaf)',
  'var(--iris)',
  '#ce9332',
  '#6296d7',
  '#cd638b',
  '#81a037',
]
export const colour = (i: number) => colours[i % colours.length]
export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Please try that again.')
export const minutes = (n: number) =>
  n < 60 ? n + 'm' : Math.floor(n / 60) + 'h' + (n % 60 ? ' ' + (n % 60) + 'm' : '')
export const formatDate = (value: string) =>
  value
    ? new Date(value + 'T12:00:00Z').toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : ''
export const stamp = (ms: number, timezone: string) =>
  new Date(ms).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: timezone,
  })
export const dayOf = (ms: number, timezone: string) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: timezone }).format(ms)
export const dateShift = (day: string, offset: number) =>
  new Date(Date.parse(day) + offset * 86400000).toISOString().slice(0, 10)
export const blank: Profile = {
  id: '',
  name: 'Learner',
  role: 'student',
  timezone: 'UTC',
  preferences: {
    host: 'ChatGPT',
    minutes: 15,
    instructions: '',
    analytics: false,
    avoidModes: [],
    inferModes: true,
  },
  version: 1,
}
export const count = (profile: Profile | undefined, event: string) => {
  if (profile?.preferences.analytics) void api('/api/analytics', { event }).catch(() => {})
}

export function Brand() {
  return (
    <a href="/" className="brand" aria-label="grademy home">
      <img src="/grademy.svg" width="30" height="30" alt="" />
      grademy
    </a>
  )
}
export function Mark({ name }: { name: string }) {
  const slug = name.toLowerCase()
  if (!['chatgpt', 'claude', 'gemini', 'notebooklm', 'github', 'grademy'].includes(slug)) return null
  return (
    <img
      alt=""
      width="19"
      height="19"
      src={'/' + slug + '.svg'}
      className={['chatgpt', 'github', 'notebooklm'].includes(slug) ? 'mark mono' : 'mark'}
    />
  )
}
export function Square({ index }: { index: number }) {
  return <span aria-hidden="true" className="square" style={{ background: colour(index) }} />
}
export function Entry({
  index,
  title,
  detail,
  end,
  run,
}: {
  index?: number
  title: ReactNode
  detail?: ReactNode
  end?: ReactNode
  run: () => void
}) {
  return (
    <button className="entry" onClick={run}>
      {index === undefined ? null : <Square index={index} />}
      <span>
        <b>{title}</b>
        {detail && <small>{detail}</small>}
      </span>
      <span className="end">{end}</span>
      <ChevronRight size={15} />
    </button>
  )
}
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId()
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      d.close()
      document.body.style.overflow = old
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target !== ref.current) return
        const box = e.currentTarget.getBoundingClientRect()
        if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
          close()
      }}
    >
      <header className="apart">
        <h2 id={id}>{title}</h2>
        <button className="icon" aria-label="Close" onClick={close}>
          <X size={19} />
        </button>
      </header>
      {children}
    </dialog>
  )
}
export function ErrorLine({ message }: { message?: string }) {
  return message ? (
    <p className="error" role="alert">
      {message}
    </p>
  ) : null
}
export function useTask() {
  const [busy, setBusy] = useState(false),
    [error, say] = useState('')
  const active = useRef(false)
  async function run(task: () => Promise<unknown>) {
    if (active.current) return
    active.current = true
    setBusy(true)
    say('')
    try {
      await task()
    } catch (e) {
      say(errorText(e))
    } finally {
      setBusy(false)
      active.current = false
    }
  }
  return { busy, error, run, say }
}
export function Copy({
  value,
  label = 'Copy prompt',
  onCopied,
}: {
  value: string
  label?: string
  onCopied?: () => void
}) {
  const [message, set] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => set(''), [value])
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      set('Copied')
      onCopied?.()
    } catch {
      set('Select and copy the text below.')
      requestAnimationFrame(() => {
        ref.current?.focus()
        ref.current?.select()
      })
    }
  }
  return (
    <>
      <button type="button" onClick={copy} className="solid">
        {message === 'Copied' ? <Check size={16} /> : <CopyIcon size={16} />}
        <span aria-live="polite">{message === 'Copied' ? message : label}</span>
      </button>
      {message.startsWith('Select') && (
        <label className="copy-fallback">
          {message}
          <textarea aria-label="Copy manually" ref={ref} readOnly value={value} />
        </label>
      )}
    </>
  )
}
export function Prompt({
  value,
  profile,
  host = profile?.preferences.host || 'ChatGPT',
}: {
  value: string
  profile?: Profile
  host?: string
}) {
  return (
    <div className="stack prompt">
      <textarea
        rows={6}
        aria-label="Suggested prompt"
        readOnly
        onFocus={(e) => e.currentTarget.select()}
        value={value}
      />
      <div className="row">
        <Copy value={value} onCopied={() => count(profile, 'copy_prompt')} />
        {homes[host] && (
          <a href={homes[host]} target="_blank" rel="noreferrer" className="textlink">
            Open {host}
            <ArrowRight size={16} />
          </a>
        )}
      </div>
      <small>Paste into a chat you choose. Only a connected assistant can save back to grademy.</small>
    </div>
  )
}
