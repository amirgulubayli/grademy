import { useState } from 'react'
import type { Work, Visual } from '../domain/types'
import { VisualLab } from './Visual'

// The MCP widget and History send the same state also on a hint or a final
// answer. A key tied to a fixed diagram must never move with a slider.
export function useWorking(w?: Work) {
  const [responses, update] = useState<string[]>()
  const [visual, move] = useState<Visual>()
  const values = responses ?? w?.details?.responses ?? w?.details?.steps?.map(() => '')
  // A completed written response can stand on its own. With an answer key,
  // keep the exact final answer separate from the learner's working.
  const written = !!values?.length && w?.keyOrigin === 'none' && !w.choices
  const combined = written && values?.every((v) => v.trim()) ? values.map((v) => v.trim()).join('\n') : ''
  return {
    written,
    combined,
    reset: () => {
      update(undefined)
      move(undefined)
    },
    pending: !!visual || !!values?.some((s) => s.trim()),
    payload: {
      ...(visual && w?.keyOrigin === 'none' ? { visual } : {}),
      ...(values ? { responses: values } : {}),
    },
    view: (disabled: boolean) => (
      <>
        {w?.visual && <VisualLab key={w.id + '-' + w.version} visual={w.visual} onChange={move} />}
        {w?.details?.steps?.map((step, i) => (
          <label key={i}>
            {i + 1}. {step}
            <textarea
              rows={2}
              maxLength={700}
              disabled={disabled}
              value={values?.[i] ?? ''}
              onChange={(e) => update(values!.map((v, j) => (i === j ? e.target.value : v)))}
            />
          </label>
        ))}
        {w?.details?.criteria?.length && (
          <div className="stack">
            <b>
              {w.details.evaluation
                ? w.marker === 'model'
                  ? 'AI feedback by criterion'
                  : w.marker === 'self'
                    ? 'Your review'
                    : 'Imported review'
                : 'What to demonstrate'}
            </b>
            {w.details.criteria.map((c) => {
              const grade = w.details?.evaluation?.find((r) => r.criterion === c)
              return (
                <div key={c}>
                  <strong>{c}</strong>
                  {grade && (
                    <>
                      <small>
                        {' '}
                        ·{' '}
                        {grade.result === 'met'
                          ? 'Demonstrated'
                          : grade.result === 'revise'
                            ? 'Revise'
                            : 'Needs evidence'}
                      </small>
                      <p>{grade.evidence}</p>
                      {grade.next && <p>Next · {grade.next}</p>}
                    </>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </>
    ),
  }
}
