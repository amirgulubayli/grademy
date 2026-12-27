import { useEffect, useState } from 'react'
import { api, selectAccount, RequestError } from './api'
import { descriptions, type FamilyWeek, type Invitation, type Link } from '../domain/sharing'
import { minutes } from './ui'

export function inviteFromHash(hash = location.hash) {
  const token = new URLSearchParams(hash.slice(1)).get('invite')
  return token && /^[a-f0-9]{64}$/.test(token) ? token : undefined
}

export function useInvitation(token?: string) {
  const [result, set] = useState<{ token: string; value?: Invitation; error?: string }>()
  const [request, reload] = useState(0)
  useEffect(() => {
    if (!token) return
    let live = true
    void api<Invitation>('/api/invitation', { token })
      .then((value) => {
        if (live) set({ token, value })
      })
      .catch((e) => {
        if (live)
          set({
            token,
            error:
              e instanceof RequestError
                ? e.message
                : 'Couldn’t check this invitation. Check your connection and try again.',
          })
      })
    return () => {
      live = false
    }
  }, [token, request])
  return {
    invitation: result?.token === token ? result?.value : undefined,
    problem: result?.token === token ? result?.error : undefined,
    retry: () => {
      set(undefined)
      reload((n) => n + 1)
    },
  }
}

export const invitationTitle = {
  family: 'Family invitation',
  friend: 'Friend invitation',
  tutor: 'Teaching invitation',
  class: 'Class invitation',
}
export function InvitationReview({ token, name, claim }: { token: string; name: string; claim: () => void }) {
  const { invitation, problem, retry } = useInvitation(token)
  const [error, say] = useState('')
  return (
    <section>
      <h2>{invitation ? invitationTitle[invitation.scope] : 'Review invitation'}</h2>
      {problem ? (
        <p role="alert">
          {problem} <button onClick={retry}>Check again</button>
        </p>
      ) : invitation ? (
        <>
          <p>
            {descriptions[invitation.scope]}
            {invitation.weekly ? ' with weekly activity and upcoming task counts' : ''}.
          </p>
          <p>
            Request by {new Date(invitation.claimUntil).toLocaleString()}. Access ends{' '}
            {new Date(invitation.expires).toLocaleString()}.
          </p>
          <p>
            The sender will see your name and a short reference. Compare it together so they know they’re
            approving the right person.
          </p>
          {invitation.scope === 'class' && (
            <p>
              Your teacher can see your submitted work until you leave the class, which removes your
              submissions and feedback.
            </p>
          )}
          <button className="sh-primary" onClick={claim}>
            Request access as {name}
          </button>
          <button
            onClick={async () => {
              if (!confirm('Sign out and open this invitation with another account?')) return
              try {
                await api('/api/auth/logout', {})
                selectAccount('')
                location.reload()
              } catch {
                say('Couldn’t sign out. Try again.')
              }
            }}
          >
            Switch account
          </button>
        </>
      ) : (
        <p>Checking invitation…</p>
      )}
      <a className="textlink" href="#sharing">
        Back to Sharing
      </a>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}

export function WeekTotals({ week }: { week: FamilyWeek }) {
  return (
    <div className="sh-week">
      <small>Last 7 days · UTC</small>
      <dl>
        <div>
          <dt>Active days</dt>
          <dd>{week.activeDays} / 7</dd>
        </div>
        <div>
          <dt>Checks</dt>
          <dd>{week.checks}</dd>
        </div>
        <div>
          <dt>Reported</dt>
          <dd>{minutes(week.reported)}</dd>
        </div>
        <div>
          <dt>Estimated</dt>
          <dd>{minutes(week.estimated)}</dd>
        </div>
      </dl>
      <p>
        {week.due} {week.due === 1 ? 'task' : 'tasks'} due in the next 7 days
      </p>
    </div>
  )
}
export function FamilyView({ links, summary }: { links: Link[]; summary: boolean }) {
  const groups = new Map<string, Link[]>()
  for (const link of links) {
    const key = link.familyGroup || link.id
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(link)
  }
  if (summary)
    return (
      <>
        {Array.from(groups, ([key, subjects]) => (
          <section key={key}>
            <h2>{subjects[0].person}</h2>
            {subjects.map((g) => {
              const [course, ...counts] = (g.detail || '').split('\n')
              return (
                <div className="sh-subject" key={g.id}>
                  <div>
                    <h3>{course}</h3>
                    <small>Until {new Date(g.expires).toLocaleDateString()}</small>
                  </div>
                  <div>
                    <p>{counts.join('\n')}</p>
                    {g.week && (
                      <p>
                        {g.week.activeDays} of 7 days active · {g.week.due} due in the next week
                      </p>
                    )}
                  </div>
                </div>
              )
            })}
          </section>
        ))}
        <a className="textlink" href="#updates">
          See recent activity →
        </a>
      </>
    )
  return (
    <>
      {links.map((g) => {
        const [course, ...counts] = (g.detail || '').split('\n')
        return (
          <section key={g.id}>
            <h2>
              {course} · {g.person}
            </h2>
            {g.week ? <WeekTotals week={g.week} /> : <p>They’ve shared their check counts only.</p>}
            <small>All completed checks</small>
            <p className="sh-text">{counts.join('\n')}</p>
            <p>
              {g.week?.due
                ? 'Would it help to set aside time for the upcoming work?'
                : 'Try asking which step they can now do without help.'}
            </p>
          </section>
        )
      })}
    </>
  )
}
