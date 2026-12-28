import { useState, type FormEvent } from 'react'
import { ArrowUpRight } from 'lucide-react'
import type { Subject, CourseSource, CourseObjective } from '../domain/types'
import { outlinePrompt, byName } from '../domain/course'
import { topicKey } from '../domain/evidence'
import { useStudy } from './study'
import { api } from './api'
import { Modal, Entry, ErrorLine, useTask } from './ui'
import { stageLabel } from '../domain/learning'
import { plan } from '../domain/planner'
import { approachLabels } from '../domain/coaching'

type Preview = {
  preview: string
  differences: { label: string; before?: string; after: string }[]
  proposal: object
  operationId: string
}
function EditOutline({ subject, close }: { subject: Subject; close: () => void }) {
  const { refresh, data } = useStudy()
  const { run, error, busy } = useTask()
  const [objectiveId, setObjective] = useState('')
  const [sourceId, setSource] = useState('')
  const [taskId, setTask] = useState('')
  const tasks = data.commitments.filter((t) => t.subjectId === subject.id && !t.done)
  const task = tasks.find((t) => t.id === taskId)
  const [preview, setPreview] = useState<Preview>()
  const nodes = (subject.outline ?? []).filter((o) => !o.retired)
  const current = nodes.find((o) => o.id === objectiveId)
  const sources = subject.materials ?? []
  const source = sources.find((m) => m.id === sourceId)
  function propose(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const value = (k: string) => String(f.get(k) ?? '').trim()
    const name = value('objective')
    const proposal = {
      subjectId: subject.id,
      version: subject.version,
      objectives: name
        ? [
            {
              id: objectiveId || undefined,
              label: name,
              module: value('module'),
              approach: value('approach') || null,
              core: f.has('core'),
              weight: value('weight') ? Number(value('weight')) : null,
              prerequisites: f.getAll('requires'),
            },
          ]
        : [],
      sources: value('sourceTitle')
        ? [
            {
              title: value('sourceTitle'),
              location: value('location'),
              edition: value('edition'),
              origin: value('origin'),
              issuer: value('issuer'),
              url: value('url'),
              excerpt: value('excerpt'),
              replaces: sourceId || undefined,
              topics: source
                ? [
                    ...new Set([
                      ...source.links
                        .map((k) => (k === objectiveId && name ? name : nodes.find((o) => o.id === k)?.label))
                        .filter((v): v is string => !!v),
                      ...(name ? [name] : []),
                    ]),
                  ]
                : name
                  ? [name]
                  : [],
            },
          ]
        : [],
      tasks: value('assignment')
        ? [
            {
              id: task?.id,
              version: task?.version,
              title: value('assignment'),
              date: value('date'),
              minutes: value('minutes') ? Number(value('minutes')) : undefined,
              topic: name || task?.topic,
            },
          ]
        : [],
    }
    void run(async () => {
      if (!proposal.objectives.length && !proposal.sources.length && !proposal.tasks.length)
        throw Error('Add a topic, reference or deadline to review.')
      if (proposal.tasks.length && !value('date')) throw Error('Choose a date for the new deadline.')
      if (!name && (value('module') || value('weight') || f.getAll('requires').length))
        throw Error('Give the objective a name before adding prerequisites or a module.')
      if (!proposal.sources.length && ['location', 'edition', 'url', 'excerpt', 'issuer'].some(value))
        throw Error('Give the source a title to include these details.')
      const result = await api<Preview>('/api/course/preview', { proposal })
      if (!result.differences.length) throw Error('Everything in this update is already saved.')
      setPreview({ ...result, proposal, operationId: crypto.randomUUID() })
    })
  }
  return (
    <Modal title={preview ? 'Review course changes' : 'Update course'} close={close}>
      <form className="stack" style={preview ? { display: 'none' } : undefined} onSubmit={propose}>
        <p>
          Link a source or deadline to one objective. Select an existing objective to rename it and keep its
          history.
        </p>
        <label>
          Objective to update
          <select value={objectiveId} onChange={(e) => setObjective(e.target.value)}>
            <option value="">New objective or course-wide source</option>
            {nodes.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <div key={objectiveId} className="stack">
          <label>
            Objective name
            <input
              name="objective"
              required={!!current}
              defaultValue={current?.label}
              maxLength={130}
              placeholder="What should you be able to do?"
            />
          </label>
          <label>
            Module
            <input name="module" defaultValue={current?.module} maxLength={130} placeholder="Optional" />
          </label>
          <label>
            Assessment weight (%)
            <input
              name="weight"
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              defaultValue={current?.weight}
              placeholder="Only if the course specifies one"
            />
          </label>
          <details className="breakdown">
            <summary>How to practise</summary>
            <div className="stack">
              <label>
                Skill to practise
                <select name="approach" defaultValue={current?.approach ?? ''}>
                  <option value="">Let my tutor decide</option>
                  {Object.entries(approachLabels).map(([key, name]) => (
                    <option key={key} value={key}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="tick">
                <input name="core" type="checkbox" defaultChecked={current?.core} />
                Prioritise this topic when starting the course
              </label>
            </div>
          </details>
          {nodes.some((o) => o.id !== objectiveId) && (
            <details className="breakdown">
              <summary>What comes first?</summary>
              <div className="stack short-list">
                {nodes
                  .filter((o) => o.id !== objectiveId)
                  .map((o) => (
                    <label className="tick" key={o.id}>
                      <input
                        name="requires"
                        value={o.label}
                        type="checkbox"
                        defaultChecked={current?.requires.includes(o.id)}
                      />
                      {o.label}
                    </label>
                  ))}
              </div>
            </details>
          )}
        </div>
        <details className="breakdown">
          <summary>Source or revised edition</summary>
          <div className="stack">
            <small>
              Keep the original document in your chat and save just the reference and a short passage to use
              with your other tutors.
            </small>
            {sources.length > 0 && (
              <label>
                Earlier version
                <select value={sourceId} onChange={(e) => setSource(e.target.value)}>
                  <option value="">New source</option>
                  {sources
                    .filter((s) => !sources.some((o) => o.replaces === s.id))
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title} · v{s.revision}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <div key={sourceId} className="stack">
              <label>
                Source title
                <input name="sourceTitle" maxLength={180} defaultValue={source?.title} />
              </label>
              <label>
                Where it came from
                <select name="origin" defaultValue={source?.origin ?? 'material'}>
                  <option value="material">My materials</option>
                  <option value="reported">My recollection</option>
                  <option value="publication">Published reference</option>
                  <option value="inference">Tentative interpretation</option>
                </select>
              </label>
              <label>
                Publisher or author
                <input name="issuer" maxLength={150} defaultValue={source?.issuer} />
              </label>
              <label>
                Edition or date
                <input name="edition" maxLength={110} defaultValue={source?.edition} />
              </label>
              <label>
                Page, section or timestamp
                <input name="location" maxLength={160} defaultValue={source?.location} />
              </label>
              <label>
                Public link
                <input name="url" type="url" defaultValue={source?.url} maxLength={800} />
              </label>
              <label>
                Selected passage
                <textarea name="excerpt" rows={3} defaultValue={source?.excerpt} maxLength={1400} />
              </label>
            </div>
          </div>
        </details>
        <details className="breakdown">
          <summary>Add a deadline</summary>
          <div className="stack">
            {tasks.length > 0 && (
              <label>
                Deadline to update
                <select value={taskId} onChange={(e) => setTask(e.target.value)}>
                  <option value="">New deadline</option>
                  {tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} · {t.date}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div key={taskId} className="stack">
              <label>
                Assignment
                <input name="assignment" maxLength={140} defaultValue={task?.title} />
              </label>
              <label>
                Due date
                <input name="date" type="date" defaultValue={task?.date} />
              </label>
              <label>
                Minutes left
                <input type="number" name="minutes" defaultValue={task?.minutes ?? 30} min={0} max={720} />
              </label>
            </div>
          </div>
        </details>
        <button className="solid start" disabled={busy}>
          Preview changes
        </button>
      </form>
      {preview && (
        <div className="stack">
          <p>
            You’re saving only the changes below. You can still find your earlier answers and references in
            History.
          </p>
          {preview.differences.map((entry, i) => (
            <div className="stack divided" key={i}>
              <b>{entry.label}</b>
              {entry.before && <small>From · {entry.before}</small>}
              <p className="work-prompt">{entry.after || 'Clear'}</p>
            </div>
          ))}
          <div className="row">
            <button
              className="solid"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await api('/api/course/apply', {
                    preview: preview.preview,
                    proposal: preview.proposal,
                    operationId: preview.operationId,
                    confirm: true,
                  })
                  await refresh()
                  close()
                })
              }
            >
              Save approved changes
            </button>
            <button className="textlink" disabled={busy} onClick={() => setPreview(undefined)}>
              Edit selection
            </button>
          </div>
        </div>
      )}
      <ErrorLine message={error} />
    </Modal>
  )
}

const origins = {
  material: 'Shared material',
  reported: 'Learner report',
  publication: 'Publication',
  inference: 'Tentative interpretation',
}
export function SourceLine({ source }: { source: CourseSource }) {
  return (
    <details className="breakdown">
      <summary>
        {source.title} · v{source.revision}
        {source.location ? ' · ' + source.location : ''}
      </summary>
      <div className="stack">
        <small>
          {[origins[source.origin], source.issuer, source.edition, source.observedAt]
            .filter(Boolean)
            .join(' · ')}
        </small>
        {source.excerpt && <p className="work-prompt">{source.excerpt}</p>}
        {source.url && (
          <a className="textlink start" target="_blank" rel="noreferrer" href={source.url}>
            Open reference <ArrowUpRight size={14} />
          </a>
        )}
      </div>
    </details>
  )
}
function describe(o: CourseObjective | undefined, subject: Subject) {
  if (!o) return ''
  const required = o.requires.map((id) => subject.outline?.find((n) => n.id === id)?.label).filter(Boolean)
  return [
    o.module,
    o.approach ? approachLabels[o.approach] : '',
    o.core ? 'Priority topic' : '',
    o.weight ? o.weight + '% of assessment' : '',
    required.length ? 'After ' + required.join(', ') : '',
    o.aliases.length ? 'Previously ' + o.aliases.join(', ') : '',
  ]
    .filter(Boolean)
    .join(' · ')
}
export function CourseOutline({ subject: s }: { subject: Subject }) {
  const { data, open } = useStudy()
  const [editing, edit] = useState(false)
  const [limit, show] = useState(20)
  const [query, search] = useState('')
  const topics = s.topics.filter((t) =>
    topicKey(t + ' ' + describe(byName(s, t), s)).includes(topicKey(query)),
  )
  const materials = s.materials ?? []
  return (
    <section className="stack divided">
      <div className="apart">
        <h2>Course outline</h2>
        {!s.archived && (
          <button className="textlink" onClick={() => edit(true)}>
            Update course <ArrowUpRight size={15} />
          </button>
        )}
      </div>
      {s.source && <small>Course reference · {s.source}</small>}
      {s.topics.length > 20 && (
        <input
          type="search"
          placeholder="Find a topic or module"
          aria-label="Find a topic or module"
          value={query}
          onChange={(e) => {
            search(e.target.value)
            show(20)
          }}
        />
      )}
      {topics.length ? (
        <div className="list course-topics">
          {topics.slice(0, limit).map((t) => (
            <Entry
              key={t}
              title={t}
              detail={describe(byName(s, t), s)}
              index={s.colour}
              end={
                stageLabel[
                  data.plan.objectives.find((o) => o.subjectId === s.id && o.topic === t)?.stage ?? 'diagnose'
                ]
              }
              run={() => {
                const item = plan({ ...data, subjectId: s.id, topic: t }).suggestions[0]
                if (item) open({ kind: 'suggestion', item })
                else open({ kind: 'prompt', title: 'Study ' + t, value: outlinePrompt(s) })
              }}
            />
          ))}
        </div>
      ) : (
        <p className="dim">
          {query
            ? 'No topics match this search.'
            : 'Add an objective here or start from your notes in a connected chat.'}
        </p>
      )}
      {topics.length > limit && (
        <button className="textlink start" onClick={() => show(limit + 20)}>
          Show more · {limit} of {topics.length}
        </button>
      )}
      {!s.archived && (
        <button
          className="textlink start"
          onClick={() => open({ kind: 'prompt', title: 'Update from my materials', value: outlinePrompt(s) })}
        >
          Update from notes in my AI <ArrowUpRight size={15} />
        </button>
      )}
      {!!materials.length && (
        <details className="breakdown">
          <summary>Sources and editions · {materials.length}</summary>
          <div className="stack">
            {materials
              .slice()
              .reverse()
              .map((m) => (
                <SourceLine key={m.id} source={m} />
              ))}
          </div>
        </details>
      )}
      {editing && <EditOutline subject={s} close={() => edit(false)} />}
    </section>
  )
}
