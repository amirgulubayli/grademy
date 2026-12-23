import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Copy, RefreshCw, Share2 } from 'lucide-react'
import type { Workspace } from '../domain/types'
import { descriptions, type Scope, type SharingData } from '../domain/sharing'
import { api } from './api'
import { save } from './study'
import { topicKey } from '../domain/evidence'
import './sharing.css'

type Props = { workspace: Workspace; refresh: () => Promise<void>; invite?: string; view: string }
const path = '/api/sharing'
const date = (ms: number) => new Date(ms).toLocaleString()
const message = (e: unknown) => (e instanceof Error ? e.message : 'Please try again.')

export function Sharing(props: Props) {
  return <SharingPanel key={props.workspace.profile.id} {...props} />
}

function SharingPanel({ workspace, invite, view, refresh }: Props) {
  const role = workspace.profile.role
  const teaching = role === 'teacher' || role === 'tutor'
  const sharing = view === 'sharing'
  const classes = view === 'classes' || view === 'assignments'
  const family = view === 'family' || view === 'updates'
  const summary = view !== 'updates'
  const title = view[0].toUpperCase() + view.slice(1)
  const [data, setData] = useState<SharingData>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [scope, setScope] = useState<Scope>(teaching ? 'class' : 'friend')
  const [target, setTarget] = useState('')
  const [days, setDays] = useState(7)
  const [detail, setDetail] = useState('')
  const [claimed, setClaimed] = useState('')
  const [link, setLink] = useState<{ id: string; url: string }>()
  const generation = useRef(0)
  const load = useCallback(async () => {
    const request = ++generation.current
    try {
      const next = await api<SharingData & { account: string }>(path)
      if (next.account !== workspace.profile.id) throw new Error('Account changed. Reload before sharing.')
      if (request === generation.current) setData(next)
    } catch (e) {
      if (request === generation.current) {
        setData(undefined)
        setNotice(message(e))
      }
    }
  }, [workspace.profile.id])
  useEffect(() => {
    void load()
    window.addEventListener('focus', load)
    const timer = setInterval(() => {
      if (!document.hidden) void load()
    }, 30000)
    return () => {
      window.removeEventListener('focus', load)
      clearInterval(timer)
    }
  }, [load])
  async function act(body: Record<string, unknown>, form?: HTMLFormElement) {
    setBusy(true)
    setNotice('')
    try {
      const result = await api<{ id: string; token: string; detail: string }>(path, {
        ...body,
        actor: workspace.profile.id,
      })
      if (body.action === 'preview') {
        setDetail(result.detail)
        return
      }
      if (body.action === 'invite') {
        setLink({ id: result.id, url: location.origin + '/app#invite=' + encodeURIComponent(result.token) })
        setDetail('')
      }
      if (body.action === 'claim') {
        setClaimed(invite || '')
        location.replace('/app#sharing')
      }
      form?.reset()
      setNotice(
        body.action === 'claim' ? 'Waiting for approval. Confirm your account ID with the sender.' : 'Saved.',
      )
      await load()
    } catch (e) {
      setNotice(message(e))
    } finally {
      setBusy(false)
    }
  }
  const submit = (body: Record<string, unknown>) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    void act({ ...body, ...Object.fromEntries(new FormData(form)) }, form)
  }
  const rooms = data?.rooms.filter((r) => !r.archived) ?? []
  const choices =
    scope === 'class'
      ? rooms
      : scope === 'tutor'
        ? workspace.work
            .filter(
              (w) =>
                ['check', 'graph'].includes(w.kind) &&
                w.status === 'completed' &&
                w.answer.trim() &&
                workspace.subjects.some((s) => s.id === w.subjectId && !s.archived),
            )
            .map((w) => ({
              id: w.id,
              name: w.topic + ' · ' + w.prompt.slice(0, 60) + ' · ' + date(w.updatedAt),
            }))
        : workspace.subjects.filter((s) => !s.archived)
  const activeLink = data?.links.find((g) => g.id === link?.id && !g.claimant)
  const actions = (room: string, membership?: string) => {
    const members = data!.links.filter((g) => g.room === room && g.approved)
    const tasks = data!.tasks.filter((t) => t.room === room)
    if (!tasks.length) return <p>No assignments yet.</p>
    return tasks.map((t) => {
      const replies = data!.submissions.filter((r) => r.assignment === t.id)
      const latest = replies[0]
      const waiting = replies.filter((r) => !r.feedback).length
      return (
        <article key={t.id}>
          <h4>
            {t.topic} · due {t.due}
          </h4>
          <p className="sh-text">{t.question}</p>
          {membership && workspace.subjects.some((s) => !s.archived) && (
            <details>
              <summary>Add to my plan</summary>
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  const f = new FormData(e.currentTarget)
                  const subject = workspace.subjects.find((s) => s.id === f.get('course'))
                  if (!subject || busy) return
                  setBusy(true)
                  try {
                    await save(
                      'save_commitment',
                      {
                        subjectId: subject.id,
                        title: t.topic.slice(0, 140),
                        date: t.due,
                        minutes: Number(f.get('duration')),
                        topic: subject.topics.find((topic) => topicKey(topic) === topicKey(t.topic)),
                      },
                      'class.' + t.id,
                    )
                    await refresh()
                    setNotice('Assignment added to your private plan.')
                  } catch (e) {
                    setNotice(message(e))
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                <small>
                  Only the topic and due date go into your study record. Your teacher cannot see your plan.
                </small>
                <label>
                  My subject
                  <select name="course" required>
                    {workspace.subjects
                      .filter((s) => !s.archived)
                      .map((s) => (
                        <option value={s.id} key={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Minutes remaining
                  <input name="duration" required type="number" min={1} max={720} defaultValue={30} />
                </label>
                <button disabled={busy}>Add deadline to my plan</button>
              </form>
            </details>
          )}
          {!membership && (
            <p>
              {waiting} awaiting review ·{' '}
              {members.filter((g) => !replies.some((r) => r.membership === g.id)).length} yet to submit
            </p>
          )}
          {replies.map((r) => (
            <div className="sh-answer" key={r.id}>
              <strong>
                {r.name} · attempt {r.revision}
              </strong>
              <p className="sh-text">{r.answer}</p>
              {r.feedback ? (
                <p className="sh-text">Teacher feedback · {r.feedback}</p>
              ) : membership ? (
                <p>Awaiting review</p>
              ) : (
                <form onSubmit={submit({ action: 'feedback', id: r.id })}>
                  <label>
                    Feedback for {r.name}
                    <textarea name="text" maxLength={8000} required />
                  </label>
                  <button>Publish feedback</button>
                </form>
              )}
            </div>
          ))}
          {membership && (!latest || latest.feedback) && (
            <form
              onSubmit={submit({
                action: 'submit',
                id: t.id,
                membership,
                revision: (latest?.revision ?? 0) + 1,
              })}
            >
              <label>
                Only this response goes to your teacher
                <textarea required name="answer" maxLength={8000} />
              </label>
              <button>{latest ? 'Submit revision' : 'Submit answer'}</button>
            </form>
          )}
        </article>
      )
    })
  }
  const shared = (data?.links || []).filter(
    (g) => !g.mine && g.approved && g.scope === (family ? 'family' : 'tutor'),
  )
  const descriptionsByPage: Record<string, string> = {
    family: 'See the subjects each learner chose to share with you.',
    updates: 'Live counts for shared subjects. Private notes and answers stay with the learner.',
    learners: 'Review the work each learner selected for you.',
    classes: 'Manage classes and invite individual learners from Sharing.',
    assignments: 'Set work and respond to submitted answers.',
    sharing: 'Choose what to share. You can withdraw access at any time.',
  }
  return (
    <section className="sharing">
      <header className="pagehead">
        <div>
          <h1>{title}</h1>
          <p>{descriptionsByPage[view]}</p>
        </div>
        <button className="sh-refresh" onClick={() => void load()}>
          <RefreshCw size={15} /> Refresh
        </button>
      </header>
      {!data && !notice && <p>Checking access…</p>}
      <p role="status">{notice}</p>
      <fieldset disabled={busy}>
        {!classes && !sharing && data && (
          <>
            {shared.length === 0 ? (
              <section className="stack">
                <h2>{family ? 'Waiting for a family invitation' : 'Waiting for a learner'}</h2>
                <p>
                  {family
                    ? 'Ask an adult learner to open Sharing, choose Family and select a subject. Each person can share more than one subject.'
                    : 'Ask a learner to choose a completed question in Sharing and send you an invitation.'}{' '}
                  Open their link, then confirm your account with them.
                </p>
                <a className="textlink start" href="#sharing">
                  Manage invitations →
                </a>
              </section>
            ) : (
              <>
                {shared.map((g) => {
                  const [course, ...rest] = (g.detail || '').split('\n')
                  return (
                    <section key={g.id}>
                      <h2>{summary ? g.person : course}</h2>
                      <p>
                        {summary ? course : g.person} · Access ends {date(g.expires)}
                      </p>
                      {family ? (
                        <>
                          <p className="sh-text">{rest.join('\n')}</p>
                          {!summary && (
                            <p>Ask which step felt easier this time and what they want to practise next.</p>
                          )}
                        </>
                      ) : (
                        <details>
                          <summary>{rest[0]} · Review answer and suggest a next step</summary>
                          <p className="sh-text">{rest.join('\n')}</p>
                          {g.suggestion && <p className="sh-text">Last suggestion · {g.suggestion}</p>}
                          <form onSubmit={submit({ action: 'suggest', id: g.id })}>
                            <label>
                              Next step for {g.person}
                              <textarea name="text" maxLength={8000} required />
                            </label>
                            <button>{g.suggestion ? 'Replace suggestion' : 'Share suggestion'}</button>
                          </form>
                        </details>
                      )}
                    </section>
                  )
                })}
              </>
            )}
          </>
        )}
        {sharing && (
          <>
            {invite && invite !== claimed && (
              <section>
                <h3>Accept an invitation</h3>
                <p>
                  The sender will see your name and account ID for approval. For classes, the teacher sees
                  only responses you submit. Leaving or archiving removes submissions and feedback.
                </p>
                <button onClick={() => void act({ action: 'claim', token: invite })}>
                  Request access as {workspace.profile.name}
                </button>
              </section>
            )}
            {(data?.links.some((g) => !g.mine && !g.approved) || invite) && (
              <section>
                <p>Confirm your account ID with the sender in a separate conversation.</p>
                <code>{workspace.profile.id}</code>
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(workspace.profile.id)
                      setNotice('Account ID copied.')
                    } catch {
                      setNotice('Select and copy your account ID.')
                    }
                  }}
                >
                  Copy account ID
                </button>
              </section>
            )}
            <section>
              <h3>Invite someone</h3>
              <div className="sh-row">
                <label>
                  What to share
                  <select
                    value={scope}
                    onChange={(e) => {
                      setScope(e.target.value as Scope)
                      setTarget('')
                      setDetail('')
                    }}
                  >
                    {Object.entries(descriptions)
                      .filter(([key]) => key !== 'class' || teaching || rooms.length)
                      .map(([key, text]) => (
                        <option value={key} key={key}>
                          {text}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  {scope === 'class' ? 'Class' : scope === 'tutor' ? 'Completed check' : 'Subject'}
                  <select
                    value={target}
                    onChange={(e) => {
                      setTarget(e.target.value)
                      setDetail('')
                    }}
                  >
                    <option value="">Choose one</option>
                    {choices.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Access from today
                  <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
                    {[1, 7, 30].map((n) => (
                      <option key={n} value={n}>
                        {n} day{n === 1 ? '' : 's'}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {!choices.length ? (
                <p>
                  {scope === 'class'
                    ? 'Create a class in Classes first.'
                    : scope === 'tutor'
                      ? 'Complete a check to share one.'
                      : 'Add a subject to get started.'}
                </p>
              ) : (
                <button disabled={!target} onClick={() => void act({ action: 'preview', scope, target })}>
                  Preview as recipient
                </button>
              )}
              {detail && (
                <div>
                  <h4>
                    {workspace.profile.name} · {descriptions[scope]}
                  </h4>
                  <p className="sh-text">{detail}</p>
                  <p>
                    {scope === 'class'
                      ? 'Includes existing and future assignments. '
                      : scope === 'family'
                        ? 'Counts cover all completed checks, including new ones. '
                        : ''}
                    Private drafts, notes and other subjects stay hidden. People may keep copies. Claim and
                    approve within 24 hours.
                  </p>
                  <button
                    className="sh-primary"
                    onClick={() => void act({ action: 'invite', scope, target, days, detail })}
                  >
                    Create one-use link
                  </button>
                </div>
              )}
              {link && activeLink && (
                <div>
                  <label>
                    Invitation for {activeLink.detail?.split('\n')[0]}
                    <input readOnly value={link.url} onFocus={(e) => e.target.select()} />
                  </label>
                  {typeof navigator.share === 'function' && (
                    <button
                      onClick={() =>
                        void navigator
                          .share({
                            url: link.url,
                            title: 'grademy invitation',
                            text:
                              activeLink.scope === 'class'
                                ? 'Join my class on grademy.'
                                : 'I’ve invited you to follow my progress on grademy.',
                          })
                          .catch(() => setNotice('Sharing cancelled. You can copy the link.'))
                      }
                    >
                      <Share2 size={15} /> Share
                    </button>
                  )}
                  <button
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(link.url)
                        setNotice('Link copied.')
                      } catch {
                        setNotice('Select and copy the link above.')
                      }
                    }}
                  >
                    <Copy size={15} /> Copy link
                  </button>
                </div>
              )}
            </section>
            {data?.links.length ? (
              <section>
                <h3>People and access</h3>
                {data.links.map((g) => (
                  <article key={g.id}>
                    <h4>{g.person || (g.mine ? 'Unclaimed invitation' : 'Waiting for approval')}</h4>
                    <p>
                      {descriptions[g.scope]} · Access ends {date(g.expires)}
                    </p>
                    {!g.approved && (
                      <p>
                        {g.mine ? 'Approve by' : 'Request expires'} {date(g.claimUntil)}
                      </p>
                    )}
                    {g.detail && <p className="sh-text">{g.detail}</p>}
                    {!!g.mine && !g.approved && g.claimant && (
                      <>
                        <p>
                          Verify this ID with the person directly before approving <code>{g.claimant}</code>
                        </p>
                        <button
                          onClick={() => void act({ action: 'approve', id: g.id, claimant: g.claimant })}
                        >
                          Approve {g.person}
                        </button>
                      </>
                    )}
                    <button
                      onClick={() => {
                        if (
                          g.room &&
                          g.approved &&
                          !confirm('Remove this membership and delete its submissions and feedback?')
                        )
                          return
                        void act({ action: 'revoke', id: g.id })
                      }}
                    >
                      {g.mine
                        ? g.approved
                          ? 'Stop sharing'
                          : 'Cancel invitation'
                        : g.approved
                          ? 'Leave'
                          : 'Withdraw request'}
                    </button>
                    {!!g.approved && g.scope === 'family' && !g.mine && (
                      <p>Ask them to explain one worked example and where they needed help.</p>
                    )}
                    {g.suggestion && (
                      <p className="sh-text">
                        Suggestion from {g.mine ? g.person : 'you'} · {g.suggestion}
                      </p>
                    )}
                    {!!g.approved && g.scope === 'tutor' && !g.mine && (
                      <form onSubmit={submit({ action: 'suggest', id: g.id })}>
                        <label>
                          Suggest a next step without changing the plan
                          <textarea name="text" maxLength={8000} required />
                        </label>
                        <button>{g.suggestion ? 'Replace suggestion' : 'Share suggestion'}</button>
                      </form>
                    )}
                    {!!g.approved && !g.mine && g.room && actions(g.room, g.id)}
                  </article>
                ))}
              </section>
            ) : null}
            <p>The hosted beta is for adults. Share only with people you know.</p>
          </>
        )}
        {classes && (
          <section>
            {view === 'classes' ? (
              <>
                <h3>Classes you teach</h3>
                <p>
                  Invite one adult at a time from <a href="#sharing">Sharing</a>. Leaving, removal or archival
                  deletes that membership’s submissions and feedback.
                </p>
                <form onSubmit={submit({ action: 'create' })}>
                  <label>
                    Class name
                    <input name="name" required maxLength={120} />
                  </label>
                  <button>Create class</button>
                </form>
              </>
            ) : (
              data &&
              !rooms.length && (
                <p>
                  <a href="#classes">Create a class</a> before setting work.
                </p>
              )
            )}
            {data?.rooms.map((r) =>
              r.archived ? (
                <p key={r.id}>{r.name} · archived</p>
              ) : (
                <section key={r.id}>
                  <h3>{r.name}</h3>
                  {view === 'classes' ? (
                    <>
                      <p>
                        {data.links.filter((g) => g.room === r.id && g.approved).length} enrolled ·{' '}
                        {data.tasks.filter((t) => t.room === r.id).length} assignments
                      </p>
                      {data.links
                        .filter((g) => g.room === r.id && g.approved)
                        .map((g) => (
                          <p key={g.id}>{g.person}</p>
                        ))}
                      <div className="row">
                        <a href="#assignments" className="textlink">
                          Set or review work →
                        </a>
                        <a href="#sharing" className="textlink">
                          Invite a learner →
                        </a>
                      </div>
                      <details>
                        <summary>Manage class</summary>
                        <form onSubmit={submit({ action: 'rename', id: r.id })}>
                          <label>
                            New name
                            <input name="name" required maxLength={120} />
                          </label>
                          <button>Rename</button>
                        </form>
                        <button
                          onClick={() => {
                            if (
                              confirm('Archive permanently and delete memberships, submissions and feedback?')
                            )
                              void act({ action: 'archive', id: r.id })
                          }}
                        >
                          Archive class
                        </button>
                      </details>
                    </>
                  ) : (
                    <>
                      <details>
                        <summary>New assignment</summary>
                        <form onSubmit={submit({ action: 'assign', id: r.id })}>
                          <label>
                            Topic
                            <input name="topic" required maxLength={120} />
                          </label>
                          <label>
                            Question
                            <textarea name="question" required maxLength={8000} />
                          </label>
                          <label>
                            Due date
                            <input type="date" name="due" required />
                          </label>
                          <button>Publish to {r.name}</button>
                        </form>
                      </details>
                      {actions(r.id)}
                    </>
                  )}
                </section>
              ),
            )}
          </section>
        )}
      </fieldset>
    </section>
  )
}
