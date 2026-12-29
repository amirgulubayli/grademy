import { InvitationReview, WeekTotals, FamilyView } from './Invitation'
import { requestReference, type FamilyWeek } from '../domain/sharing'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Copy, RefreshCw, Share2 } from 'lucide-react'
import type { Workspace } from '../domain/types'
import { descriptions, type Scope, type SharingData } from '../domain/sharing'
import { api, listenForChanges } from './api'
import { Academic } from './Academic'
import { ClassSummary, ReturnToLesson } from './Classroom'
import './sharing.css'

type Props = {
  workspace: Workspace
  refresh: () => Promise<void>
  invite?: string
  view: string
  subjectId?: string
  pendingCount?: number
}
const path = '/api/sharing'
const date = (ms: number) =>
  new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const message = (e: unknown) => (e instanceof Error ? e.message : 'Please try again.')

export function Sharing(props: Props) {
  return <SharingPanel key={props.workspace.profile.id} {...props} />
}

function SharingPanel({ workspace, invite, view, refresh, subjectId: targetId, pendingCount }: Props) {
  const source = targetId?.startsWith('review-') ? targetId.slice(7) : undefined
  const subjectId = source ? undefined : targetId
  const role = workspace.profile.role
  const teaching = role === 'teacher' || role === 'tutor'
  const sharing = view === 'sharing'
  const classes = view === 'classes' || view === 'assignments'
  const family = view === 'family' || view === 'updates'
  const summary = view !== 'updates'
  const title = view[0].toUpperCase() + view.slice(1)
  const [data, setData] = useState<SharingData>()
  const hasSource = !!source && data?.submissions.some((r) => r.id === source)
  useEffect(() => {
    if (!hasSource) return
    const item = document.getElementById('review-' + source)
    item?.focus({ preventScroll: true })
    item?.scrollIntoView({ block: 'center' })
  }, [source, hasSource])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [scope, setScope] = useState<Scope>(!subjectId && teaching ? 'class' : 'friend')
  const [target, setTarget] = useState(
    workspace.subjects.find((s) => s.id === subjectId && !s.archived)?.id || '',
  )
  const [weekly, setWeekly] = useState(false)
  const [week, setWeek] = useState<FamilyWeek | null>(null)
  const [offline, setOffline] = useState('')
  const [showInvite, setShowInvite] = useState(false)
  const [days, setDays] = useState(7)
  const [detail, setDetail] = useState('')
  const [claimed, setClaimed] = useState(false)
  useEffect(() => setClaimed(false), [invite])
  const [link, setLink] = useState<{ id: string; url: string }>()
  const generation = useRef(0)
  const load = useCallback(async () => {
    const request = ++generation.current
    try {
      const next = await api<SharingData & { account: string }>(path)
      if (next.account !== workspace.profile.id) throw new Error('Account changed. Reload before sharing.')
      if (request === generation.current) {
        setData(next)
        setOffline('')
        setLink((current) =>
          current && next.links.some((g) => g.id === current.id && !g.claimant) ? current : undefined,
        )
      }
    } catch (e) {
      if (request === generation.current) {
        setData(undefined)
        setOffline(message(e))
      }
    }
  }, [workspace.profile.id])
  const waiting = data?.links.some((g) => !g.approved) ?? false
  useEffect(() => {
    void load()
  }, [load, pendingCount])
  useEffect(() => {
    const visible = () => {
      if (!document.hidden) void load()
    }
    const unavailable = () => {
      generation.current++
      setData(undefined)
      setOffline('You’re offline. Reconnect to check access.')
    }
    const stop = listenForChanges(visible)
    window.addEventListener('focus', visible)
    window.addEventListener('online', visible)
    window.addEventListener('offline', unavailable)
    document.addEventListener('visibilitychange', visible)
    const timer = setInterval(visible, waiting ? 5000 : 15000)
    return () => {
      stop()
      clearInterval(timer)
      window.removeEventListener('focus', visible)
      window.removeEventListener('online', visible)
      window.removeEventListener('offline', unavailable)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [load, waiting])
  useEffect(() => {
    if (!data?.links.length) return
    const until = Math.min(
      ...data.links.map((g) => (g.approved ? g.expires : Math.min(g.expires, g.claimUntil))),
    )
    const remaining = until - data.asOf
    if (remaining > 86400000) return
    const timer = setTimeout(
      () => {
        generation.current++
        setData(undefined)
        void load()
      },
      Math.max(0, remaining),
    )
    return () => clearTimeout(timer)
  }, [data, load])
  async function act(body: Record<string, unknown>, form?: HTMLFormElement) {
    setBusy(true)
    setNotice('')
    try {
      const result = await api<{ id: string; token: string; detail: string; week: FamilyWeek | null }>(path, {
        ...body,
        actor: workspace.profile.id,
      })
      if (body.action === 'preview') {
        setDetail(result.detail)
        setWeek(result.week)
        return
      }
      if (body.action === 'invite') {
        setLink({ id: result.id, url: location.origin + '/app#invite=' + encodeURIComponent(result.token) })
        setDetail('')
        setWeekly(false)
        setWeek(null)
      }
      if (body.action === 'claim') {
        setClaimed(true)
        location.replace('/app#sharing')
      }
      form?.reset()
      setNotice(
        body.action === 'claim'
          ? ''
          : body.action === 'approve'
            ? 'Access approved.'
            : body.action === 'revoke'
              ? 'Access removed.'
              : body.action === 'invite'
                ? ''
                : 'Saved.',
      )
      await load()
      if (['revoke', 'approve', 'submit', 'use_return', 'remove_return'].includes(String(body.action)))
        await refresh()
    } catch (e) {
      if (body.action === 'invite') setDetail('')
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
  const goals = new Map(data?.goals.map((goal) => [goal.submission, goal]))
  const actions = (room: string, membership?: string) => {
    const tasks = data!.tasks.filter((t) => t.room === room)
    if (!tasks.length)
      return (
        <p>
          {membership
            ? 'When your teacher sets an assignment, you’ll find it here.'
            : 'Any work you set for this class will appear here.'}
        </p>
      )
    return tasks.map((t) => {
      const replies = data!.submissions.filter((r) => r.assignment === t.id)
      const latest = replies[0]
      const summary = data!.reviews.find((row) => row.assignment === t.id)
      return (
        <article key={t.id}>
          <h4>
            {t.topic} · due {t.due}
          </h4>
          <p className="sh-text">{t.question}</p>
          {membership && workspace.features?.academic !== false && (
            <Academic
              workspace={workspace}
              refresh={refresh}
              assignment={{ id: t.id, topic: t.topic, due: t.due }}
            />
          )}
          {!membership && summary && <ClassSummary summary={summary} />}
          {replies.map((r) => (
            <div className="sh-answer" key={r.id} id={'review-' + r.id} tabIndex={-1}>
              <strong>
                {r.name} · attempt {r.revision}
              </strong>
              <p className="sh-text">{r.answer}</p>
              {r.feedback ? (
                <>
                  <p className="sh-text">Teacher feedback · {r.feedback}</p>
                  {!r.assessment && r.returnedBy && (
                    <small>
                      {r.returnedBy}
                      {r.returnedAt ? ' · ' + date(r.returnedAt) : ''}
                    </small>
                  )}
                  {r.assessment && (
                    <p className="sh-text">
                      {r.assessment.reviewer} · {date(r.assessment.at)} · {r.assessment.criterion} ·{' '}
                      {r.assessment.decision === 'met'
                        ? 'Demonstrated'
                        : r.assessment.decision === 'revise'
                          ? 'Revise'
                          : 'Needs evidence'}
                    </p>
                  )}
                  {membership &&
                    ((workspace.features?.classroom !== false && workspace.features?.placement !== false) ||
                      goals.has(r.id)) && (
                      <ReturnToLesson
                        key={goals.get(r.id)?.id ?? 'draft'}
                        workspace={workspace}
                        source={r}
                        goal={goals.get(r.id)}
                        act={act}
                      />
                    )}
                </>
              ) : membership ? (
                <p>Awaiting review</p>
              ) : (
                <form onSubmit={submit({ action: 'feedback', id: r.id })}>
                  <label>
                    Feedback for {r.name}
                    <textarea name="text" maxLength={8000} required />
                  </label>
                  <details className="breakdown">
                    <summary>Review a criterion</summary>
                    <label>
                      Criterion
                      <input
                        name="criterion"
                        maxLength={180}
                        placeholder="e.g. Supports the claim with evidence"
                      />
                    </label>
                    <label>
                      Judgement
                      <select name="decision" defaultValue="unclear">
                        <option value="unclear">Needs evidence</option>
                        <option value="met">Demonstrated</option>
                        <option value="revise">Revise</option>
                      </select>
                    </label>
                  </details>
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
  const incoming = invite !== undefined && !claimed
  const requests = data?.links.filter((g) => !g.approved && (g.claimant || !g.mine)) ?? []
  const others = data?.links.filter((g) => !requests.includes(g)) ?? []
  const canInvite =
    !incoming && (showInvite || !!subjectId || (role !== 'parent' && !requests.some((g) => !g.mine)))
  const shared = (data?.links || []).filter(
    (g) => !g.mine && g.approved && g.scope === (family ? 'family' : 'tutor'),
  )
  const descriptionsByPage: Record<string, string> = {
    family: 'See the subjects each learner chose to share with you.',
    updates:
      'See how much work each learner has completed in the subjects they share. Their notes and answers stay private.',
    learners: 'Review the work each learner selected for you.',
    classes: 'Manage classes and invite individual learners from Sharing.',
    assignments: 'Set work and respond to submitted answers.',
    sharing: 'Choose who can see your work and for how long.',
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
      {!data && !offline && <p>Checking access…</p>}
      {source && data && !hasSource && (
        <p role="alert">This review is no longer available. Check that your class membership is active.</p>
      )}
      {offline && <p role="alert">{offline}</p>}
      <p role="status" className={notice === 'Saved.' ? 'sh-saved' : undefined}>
        {notice}
      </p>
      <fieldset disabled={busy || !!offline}>
        {!classes && !sharing && data && (
          <>
            {shared.length === 0 ? (
              <section className="stack">
                <h2>{family ? 'Waiting for a family invitation' : 'Waiting for a learner'}</h2>
                <p>
                  {family
                    ? 'Ask the learner to choose Family in Sharing and send you a link for each subject they want to share.'
                    : 'Ask a learner to choose a completed question in Sharing and send you an invitation.'}{' '}
                  When you open their link, you’ll get a reference to check with them.
                </p>
                <a className="textlink start" href="#sharing">
                  Manage invitations →
                </a>
              </section>
            ) : family ? (
              <FamilyView links={shared} summary={summary} />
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
                    </section>
                  )
                })}
              </>
            )}
          </>
        )}
        {sharing && (
          <>
            {invite === '' && (
              <p role="alert">
                This invitation is incomplete. Ask the sender for a new link.{' '}
                <a href="#sharing">Back to Sharing</a>
              </p>
            )}
            {incoming && invite && (
              <InvitationReview
                token={invite}
                name={workspace.profile.name}
                claim={() => void act({ action: 'claim', token: invite })}
              />
            )}
            {requests.map((g) => (
              <section key={g.id} className="sh-request">
                <h2>{g.mine ? g.person + ' requested access' : 'Waiting for approval'}</h2>
                <p>
                  {g.mine
                    ? 'Ask the person you invited for their reference. Approve the request only if it matches the one below.'
                    : 'Send this reference to the person who invited you so they can confirm it’s you.'}
                </p>
                <code className="sh-reference">{requestReference(g.reference || g.id)}</code>
                <p>
                  {descriptions[g.scope]}
                  {g.weekly ? ' with weekly totals' : ''}
                </p>
                {g.detail && <p className="sh-text">{g.detail}</p>}
                {g.week && <WeekTotals week={g.week} />}
                <p>
                  <small>
                    Approve by {date(g.claimUntil)} · Ends {date(g.expires)}
                  </small>
                </p>
                {g.mine ? (
                  <button
                    className="sh-primary"
                    onClick={() => void act({ action: 'approve', id: g.id, claimant: g.claimant })}
                  >
                    Approve {g.person}
                  </button>
                ) : null}
                <button onClick={() => void act({ action: 'revoke', id: g.id })}>
                  {g.mine ? 'Decline request' : 'Withdraw request'}
                </button>
              </section>
            ))}
            {!incoming && !canInvite && <button onClick={() => setShowInvite(true)}>Invite someone</button>}
            {canInvite && (
              <section>
                <h3>Invite someone</h3>
                <p>
                  Preview what you’re sharing, then send a private link. Only the person you approve gets
                  access.
                </p>
                <div className="sh-row">
                  <label>
                    Who are you inviting?
                    <select
                      value={scope}
                      onChange={(e) => {
                        setScope(e.target.value as Scope)
                        setWeekly(false)
                        setTarget(
                          ['friend', 'family'].includes(e.target.value) &&
                            workspace.subjects.some((s) => s.id === target && !s.archived)
                            ? target
                            : '',
                        )
                        setDetail('')
                      }}
                    >
                      {Object.entries(descriptions)
                        .filter(([key]) => key !== 'class' || teaching || rooms.length)
                        .map(([key, text]) => (
                          <option value={key} key={key}>
                            {text.split(' · ')[0]}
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
                <p role="status">
                  They’ll see {descriptions[scope].split(' · ')[1]} for {days} {days === 1 ? 'day' : 'days'}{' '}
                  from today.
                </p>
                {scope === 'family' && (
                  <div className="sh-options">
                    <label>
                      <input
                        type="checkbox"
                        checked={weekly}
                        onChange={(e) => {
                          setWeekly(e.target.checked)
                          setDetail('')
                          setWeek(null)
                        }}
                      />
                      Include weekly activity and upcoming task counts
                    </label>
                    <p>
                      For this subject, they’ll see active days, completed checks, reported and estimated
                      study time, and how many tasks are due. Task names and answers stay private.
                    </p>
                  </div>
                )}
                {!choices.length ? (
                  <p>
                    {scope === 'class'
                      ? 'Open Classes to create a class before inviting learners.'
                      : scope === 'tutor'
                        ? 'Once you’ve finished a question, you can share your answer with a tutor.'
                        : 'Add a subject before you share your progress.'}
                  </p>
                ) : (
                  <button
                    disabled={!target || !choices.some((c) => c.id === target)}
                    onClick={() => void act({ action: 'preview', scope, target, weekly })}
                  >
                    Preview as recipient
                  </button>
                )}
                {detail && (
                  <div>
                    <h4>
                      {workspace.profile.name} · {descriptions[scope]}
                    </h4>
                    <p className="sh-text">{detail}</p>
                    {week && <WeekTotals week={week} />}
                    <p>
                      {scope === 'class'
                        ? 'Class members can see both current and future assignments. '
                        : scope === 'family'
                          ? 'Counts cover all completed checks, including new ones. '
                          : ''}
                      Access lasts {days} {days === 1 ? 'day' : 'days'} from today. Your drafts, notes and
                      other subjects stay private. You both have 24 hours to complete the invitation. If you
                      remove access later, they can keep any copies they made.
                    </p>
                    <button
                      className="sh-primary"
                      onClick={() =>
                        void act({ action: 'invite', scope, target, days, detail, weekly, week })
                      }
                    >
                      Create one-use link
                    </button>
                  </div>
                )}
                {link && activeLink && (
                  <div>
                    <p>
                      Share this link with one person before you leave this screen. When they request access,
                      check their reference and approve them here within 24 hours.
                    </p>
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
                              title: 'Grademy invitation',
                              text:
                                activeLink.scope === 'class'
                                  ? 'Join my class on Grademy.'
                                  : 'I’ve invited you to follow my progress on Grademy.',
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
            )}
            {others.length ? (
              <section>
                <h3>People and access</h3>
                <small>
                  You can stop sharing at any time, but the other person may keep copies they’ve already
                  saved.
                </small>
                {others.map((g) => (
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
                    {g.week && <WeekTotals week={g.week} />}
                    {!!g.approved && !g.mine && role === 'parent' && g.scope === 'family' && (
                      <a className="textlink" href="#family">
                        Open Family →
                      </a>
                    )}
                    {!!g.approved && !g.mine && teaching && g.scope === 'tutor' && (
                      <a className="textlink" href="#learners">
                        Open Learners →
                      </a>
                    )}
                    <button
                      onClick={() => {
                        if (
                          g.room &&
                          g.approved &&
                          !confirm(
                            'Remove this membership and delete its submissions, feedback and linked practice goals?',
                          )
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
            <p>Only invite adults you know and trust.</p>
          </>
        )}
        {classes && (
          <section>
            {view === 'classes' ? (
              <>
                <h3>Classes you teach</h3>
                <p>
                  Invite one person at a time from <a href="#sharing">Sharing</a>. If someone leaves the class
                  or you remove them, their submissions and feedback are deleted. Archiving the class removes
                  this work for everyone.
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
