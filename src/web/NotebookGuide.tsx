import { useState, type ReactNode } from 'react'
import { ArrowUpRight, ChevronRight } from 'lucide-react'
import { notebookReturn, notebookFormats, notebookPrompt, type NotebookFormat } from '../domain/notebook'
import { Copy, homes } from './ui'

export function PromptControls({
  value,
  onCopied,
  children,
  label = 'Copy the prompt',
}: {
  value: string
  onCopied?: () => void
  children?: ReactNode
  label?: string
}) {
  const [shown, show] = useState(false)
  return (
    <>
      <div className="row">
        <Copy label={label} value={value} onCopied={onCopied} />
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

export function NotebookGuide({ onCopied, landing = false }: { onCopied?: () => void; landing?: boolean }) {
  const [format, choose] = useState<NotebookFormat>(() => {
    const name = landing ? null : new URLSearchParams(location.search).get('format')
    return name && Object.hasOwn(notebookFormats, name) ? (name as NotebookFormat) : 'Quiz'
  })
  return (
    <div className="start-here notebook-guide">
      <label>
        NotebookLM format
        <select
          aria-label="NotebookLM format"
          value={format}
          onChange={(e) => choose(e.target.value as NotebookFormat)}
        >
          {Object.keys(notebookFormats).map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <PromptControls
        key={format}
        value={notebookPrompt(format)}
        onCopied={onCopied}
        label={landing ? 'Copy guide prompt' : 'Copy the prompt'}
      >
        {landing && (
          <a className="textlink" href={'/setup?ai=NotebookLM&format=' + encodeURIComponent(format)}>
            See all steps <ArrowUpRight size={15} />
          </a>
        )}
      </PromptControls>
    </div>
  )
}

export function NotebookSteps({ onCopied }: { onCopied?: () => void }) {
  return (
    <>
      <div className="notebook-intro">
        <h2>Start in ChatGPT or Claude</h2>
        <p>
          Gemini works too. Paste the prompt into your usual chat and share your course material. Your tutor
          will write a full learning guide and a separate prompt for NotebookLM.
        </p>
      </div>
      <NotebookGuide onCopied={onCopied} />
      <p className="notebook-next">
        <a href={homes.NotebookLM} target="_blank" rel="noreferrer">
          Open NotebookLM <ArrowUpRight size={14} />
        </a>{' '}
        and add the guide as a source. In Studio, customise your chosen format with the second prompt.
      </p>
      <details className="breakdown">
        <summary>Bring a question back</summary>
        <p>
          Copy one question and your attempt into your tutor chat. Use this prompt to check it together. You
          can also paste a recap in History → Sessions.
        </p>
        <Copy label="Copy return prompt" value={notebookReturn} variant="textlink" />
      </details>
    </>
  )
}
