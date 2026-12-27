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

export function NotebookSteps({
  format,
  select,
  onCopied,
}: {
  format: NotebookFormat
  select: (format: NotebookFormat) => void
  onCopied?: () => void
}) {
  return (
    <ol className="notebook-steps">
      <li>
        <h2>Start in ChatGPT or Claude</h2>
        <p>
          Give your tutor the prompt and your course notes. It will write a learning guide and a separate
          prompt for the format you choose.
        </p>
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
        <p>
          Add the guide as a source in your notebook, then use the second prompt to customise your {format} in
          Studio.
        </p>
        <a className="textlink" href="/percentages.txt" download="grademy-percentages.md">
          Download an example guide
        </a>
      </li>
    </ol>
  )
}
