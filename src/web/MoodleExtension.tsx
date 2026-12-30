import { useState } from 'react'
import { z } from 'zod'
import { topicKey } from '../domain/evidence'
import { ErrorLine, useTask } from './ui'
import { useStudy, save } from './study'

const title = z
  .string()
  .trim()
  .min(1)
  .max(130)
  .refine(
    (s) =>
      !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]|https?:|www\.|@|(?:token|sesskey|password|apikey)\s*[:=]/iu.test(
        s,
      ),
  )
const outline = z.strictObject({
  format: z.literal('grademy-moodle-v1'),
  name: title.refine((s) => s.length <= 96),
  sections: z
    .array(z.strictObject({ label: title, materials: z.array(title).max(80) }))
    .min(1)
    .max(80),
})
export function readMoodleFile(input: string) {
  const message = 'Choose a Grademy for Moodle outline with unique section names and no private links.'
  if (input.length > 64000) throw Error(message)
  let value: unknown
  try {
    value = JSON.parse(input)
  } catch {
    throw Error(message)
  }
  const result = outline.safeParse(value)
  if (!result.success) throw Error(message)
  const { name, sections } = result.data
  const topics = sections.map((s) => s.label)
  if (new Set(topics.map(topicKey)).size !== topics.length) throw Error(message)
  const titles = sections.flatMap((s) => s.materials.map((m) => s.label + ' — ' + m))
  const source = ['Moodle outline selected in browser. Material titles only.', ...titles].join('\n')
  if (source.length > 1200) throw Error('Export fewer material titles so they fit in your course notes.')
  return { name, topics, source }
}

export function MoodleExtension({ refresh }: { refresh: () => Promise<void> }) {
  const { data } = useStudy()
  const { run, busy, error, say } = useTask()
  const [draft, setDraft] = useState<{ course: ReturnType<typeof readMoodleFile>; operation: string }>()
  const [saved, setSaved] = useState('')
  const duplicate = draft && data.subjects.some((s) => topicKey(s.name) === topicKey(draft.course.name))
  return (
    <details>
      <summary>Import from your browser</summary>
      <div className="stack">
        <p>
          If your school allows it,{' '}
          <a href="/grademy-moodle.zip" download>
            download the Chrome extension
          </a>
          . Unzip it, turn on Developer mode in Chrome’s Extensions page and choose Load unpacked.
        </p>
        <p>
          Open your Moodle course, expand the sections you want and select Grademy in the toolbar. Download
          the outline and choose it here.
        </p>
        {!draft && (
          <label>
            Moodle outline (.json)
            <input
              type="file"
              accept=".json,application/json"
              disabled={busy}
              onChange={(e) => {
                const file = e.currentTarget.files?.[0]
                e.currentTarget.value = ''
                if (!file) return
                setSaved('')
                void run(async () => {
                  if (file.size > 64000) throw Error('Choose a Moodle outline smaller than 64 KB.')
                  const course = readMoodleFile(await file.text())
                  setDraft({ course, operation: crypto.randomUUID() })
                })
              }}
            />
          </label>
        )}
        {draft && (
          <>
            <strong>{draft.course.name}</strong>
            <ul>
              {draft.course.topics.map((topic) => (
                <li key={topic}>{topic}</li>
              ))}
            </ul>
            <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{draft.course.source}</p>
            {duplicate ? (
              <p>You already have this subject. Open it in Subjects to update the existing outline.</p>
            ) : (
              <p>Saving creates a new subject. It won’t sync future changes.</p>
            )}
            <div className="actions">
              {!duplicate && (
                <button
                  className="solid"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await save('save_course', draft.course, draft.operation)
                      setSaved(draft.course.name + ' added to Subjects.')
                      setDraft(undefined)
                      await refresh()
                    })
                  }
                >
                  Save as a new subject
                </button>
              )}
              <button
                className="textlink"
                disabled={busy}
                onClick={() => {
                  say('')
                  setDraft(undefined)
                }}
              >
                Cancel
              </button>
            </div>
          </>
        )}
        {saved && <p role="status">{saved}</p>}
        <ErrorLine message={error} />
      </div>
    </details>
  )
}
