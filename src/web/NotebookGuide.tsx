import { useState, type ReactNode } from 'react'
import { ArrowUpRight, ChevronRight } from 'lucide-react'
import { notebookFormats, notebookPrompt, type NotebookFormat } from '../domain/notebook'
import { Copy, homes } from './ui'

export function PromptControls({
  value,
  onCopied,
  children,
}: {
  value: string
  onCopied?: () => void
  children?: ReactNode
}) {
  const [shown, show] = useState(false)
  return (
    <>
      <div className="row">
        <Copy label="Copy this prompt" value={value} onCopied={onCopied} />
        {children}
      </div>
      <button
        type="button"
        className="textlink view-prompt"
        aria-expanded={shown}
        onClick={() => show(!shown)}
      >
        {shown ? 'Hide prompt' : 'View prompt'} <ChevronRight size={14} />
      </button>
      {shown && (
        <textarea
          aria-label="Suggested prompt"
          rows={7}
          readOnly
          onFocus={(e) => e.currentTarget.select()}
          value={value}
        />
      )}
    </>
  )
}

export function NotebookSteps({ onCopied }: { onCopied?: () => void }) {
  const [format, choose] = useState<NotebookFormat>(() => {
    const name = new URLSearchParams(location.search).get('format')
    return name && Object.hasOwn(notebookFormats, name) ? (name as NotebookFormat) : 'Quiz'
  })
  function select(next: NotebookFormat) {
    choose(next)
    if (location.pathname === '/setup') {
      const url = new URL(location.href)
      url.searchParams.set('format', next)
      history.replaceState(history.state, '', url)
    }
  }
  return (
    <ol className="notebook-steps">
      <li>
        <h2>Start in ChatGPT or Claude</h2>
        <p>Paste the prompt with your notes to get a guide and a Studio prompt.</p>
        <div className="start-here notebook-guide">
          <label>
            NotebookLM format
            <select
              aria-label="NotebookLM format"
              value={format}
              onChange={(e) => select(e.target.value as NotebookFormat)}
            >
              {Object.keys(notebookFormats).map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <PromptControls key={format} value={notebookPrompt(format)} onCopied={onCopied} />
        </div>
      </li>
      <li>
        <h2>
          <a href={homes.NotebookLM} target="_blank" rel="noreferrer">
            Open NotebookLM <ArrowUpRight size={16} />
          </a>
        </h2>
        <p>Add the guide as a source. Paste the second prompt into Studio.</p>
        <a className="textlink" href="/percentages.txt" download="grademy-percentages.md">
          Download an example guide
        </a>
      </li>
    </ol>
  )
}
