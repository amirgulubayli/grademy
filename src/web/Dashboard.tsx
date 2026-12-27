import { inviteFromHash } from './Invitation'
import { Recap } from './Sessions'
import { StudyPass } from './StudyPass'
import { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen, ChartNoAxesCombined, ChevronDown, History as Clock, LayoutGrid, Users } from 'lucide-react'
import type { Profile, Recommendation, Work } from '../domain/types'
import { useWorkspace, SyncButton, SyncPanel } from './Sync'
import { Account, Connections, Preferences, PersonalData, Security, SetupModal, Delete } from './Account'
import { Subjects, EditSubject, EditCommitment } from './Subjects'
import { Overview } from './Overview'
import { readSetup } from './setup'
import { Progress, Practice } from './Progress'
import { History, WorkDialog, AddWork } from './History'
import { Sharing } from './Sharing'
import { Brand, ErrorLine, Modal, Prompt, count } from './ui'
import { StudyContext, useStudy, type Panel } from './study'
import './dashboard.css'

const tabs = [
  { id: 'overview', name: 'Overview', Icon: LayoutGrid },
  { id: 'subjects', name: 'Subjects', Icon: BookOpen },
  { id: 'progress', name: 'Progress', Icon: ChartNoAxesCombined },
  { id: 'history', name: 'History', Icon: Clock },
  { id: 'sharing', name: 'Sharing', Icon: Users },
]
// Keep existing role values and private grants intact. Both roles have the same teaching tools.
const teachingTabs = [
  { id: 'learners', name: 'Learners', Icon: Users },
  { id: 'classes', name: 'Classes', Icon: BookOpen },
  { id: 'assignments', name: 'Assignments', Icon: LayoutGrid },
  tabs[4],
]
const workspaces = {
  student: tabs,
  parent: [
    { id: 'family', name: 'Family', Icon: Users },
    { id: 'updates', name: 'Updates', Icon: ChartNoAxesCombined },
    tabs[4],
  ],
  tutor: teachingTabs,
  teacher: teachingTabs,
}

function Panels({ panel }: { panel: Panel }) {
  const { data, open } = useStudy()
  switch (panel.kind) {
    case 'account':
      return <Account />
    case 'connections':
      return <Connections />
    case 'study-pass':
      return <StudyPass subjectId={panel.subjectId} />
    case 'preferences':
      return <Preferences />
    case 'access':
      return <Security />
    case 'delete':
      return <Delete />
    case 'data':
      return <PersonalData />
    case 'setup':
      return <SetupModal initial={panel.choice} />
    case 'subject':
      return <EditSubject subject={panel.subject} />
    case 'commitment':
      return (
        <EditCommitment subjectId={panel.subjectId} item={panel.item} classCheckIn={panel.classCheckIn} />
      )
    case 'add':
      return <AddWork subjectId={panel.subjectId} />
    case 'recap':
      return <Recap subjectId={panel.subjectId} />
    case 'suggestion':
      return <Practice key={panel.item.workId ?? panel.item.topic} item={panel.item} />
    case 'prompt':
      return (
        <Modal title={panel.title} close={() => open(null)} wide>
          <Prompt value={panel.value} profile={data.profile} />
        </Modal>
      )
    case 'work':
      return <WorkDialog key={panel.id} id={panel.id} />
  }
}

export default function Dashboard({ profile, fresh }: { profile: Profile; fresh: boolean }) {
  const { data, status, error, refresh } = useWorkspace(profile.id)
  const [hash, setHash] = useState(location.hash)
  const invite = inviteFromHash(hash)
  const [panel, open] = useState<Panel | null>(() => {
    // Never interrupt an invitation, a paper, or a link to a specific piece of work.
    if (hash || profile.role !== 'student') return null
    return fresh || new URLSearchParams(location.search).get('setup') === '1'
      ? { kind: 'setup', choice: readSetup(location.search, profile.preferences.host) }
      : null
  })
  // A save can outlive the dialog that started it. Refresh the record, but
  // never reopen a dismissed question or replace the learner's newer dialog.
  const changePanel = useCallback(
    (next: Panel | null) => open((current) => (current === panel ? next : current)),
    [panel],
  )
  // Opening practice is a one-time action. Keep the subject filter in the URL
  // so a second link to the same subject can open the disclosure again.
  const practiceOpened = useCallback(() => {
    if (location.hash !== hash || !hash.endsWith('/practice')) return
    history.replaceState(history.state, '', hash.slice(0, -'/practice'.length))
    setHash(location.hash)
  }, [hash])
  const [range, setRange] = useState(14)
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    if (fresh) count(profile, 'setup')
    else count(profile, 'return')
    const update = () => {
      const target = location.hash.slice(1)
      if (target === 'study-pass' || target === 'connections' || target === 'security') {
        open({ kind: target === 'security' ? 'access' : target })
        history.replaceState(null, '', '/app#progress')
      }
      setHash(location.hash)
      if (location.hash.startsWith('#invite=')) open(null)
      main.current?.scrollTo(0, 0)
    }
    if (location.search) history.replaceState(null, '', '/app' + location.hash)
    update()
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [fresh, profile])
  const [route, id, target] = hash.slice(1).split('/')
  const running = data?.work.filter((w) => w.status === 'open' && w.paperDeadline) ?? []
  const paperOnly = running.length > 0
  const role = data?.profile.role || profile.role
  const home = workspaces[role]
  const raw = route === 'sessions' && home === teachingTabs ? 'learners' : route
  const personal = raw === 'papers' || tabs.slice(0, 4).some((t) => t.id === raw)
  const pages = personal ? tabs : home
  const page = raw.startsWith('invite=')
    ? 'sharing'
    : raw === 'papers'
      ? 'history'
      : pages.some((t) => t.id === raw)
        ? raw
        : role === 'teacher'
          ? 'classes'
          : role === 'student'
            ? 'progress'
            : home[0].id
  useEffect(() => {
    document.title = (pages.find((t) => t.id === page)?.name || 'Study') + ' · grademy'
  }, [page, pages])
  function view(w: Work) {
    if (w.paperId) {
      open(null)
      location.hash = 'papers/' + w.paperId
    } else open({ kind: 'work', id: w.id })
  }
  function choose(item: Recommendation) {
    const w = item.kind === 'resume' && data?.work.find((w) => w.id === item.workId)
    if (w) view(w)
    else open({ kind: 'suggestion', item })
  }
  const person = data?.profile.name || profile.name
  const initials = person
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => Array.from(s)[0])
    .join('')
    .toUpperCase()
  return (
    <div className="shell">
      <header className="mast apart">
        <Brand />
        <div className="row mast-actions">
          {status && (
            <SyncButton
              timezone={data?.profile.timezone || profile.timezone}
              status={status}
              error={error}
              show={() => open({ kind: 'sync' })}
            />
          )}
          <button
            className="profile"
            aria-label="Account and settings"
            aria-haspopup="dialog"
            onClick={() => open({ kind: 'account' })}
          >
            <span className="initials">{initials}</span>
            <span className="person">{person}</span>
            <ChevronDown size={15} />
          </button>
        </div>
      </header>
      <main ref={main} id="study" tabIndex={-1}>
        {error && (
          <div className="row">
            <ErrorLine message={error} />
            <button onClick={() => void refresh().catch(() => {})}>Refresh</button>
          </div>
        )}
        {data ? (
          <StudyContext.Provider value={{ data, open: changePanel, refresh, view, choose }}>
            {paperOnly && !(raw === 'papers' && running.some((w) => w.paperId === id)) ? (
              <Progress />
            ) : (
              <>
                {page === 'overview' && (
                  <Overview
                    data={data}
                    add={() => open({ kind: 'subject' })}
                    openSubject={(s) => {
                      location.hash = 'subjects/' + s.id
                    }}
                    range={range}
                    setRange={setRange}
                  />
                )}
                {page === 'subjects' && <Subjects id={id} />}
                {page === 'progress' && (
                  <Progress
                    subjectId={id}
                    onPracticeLink={target === 'practice' ? practiceOpened : undefined}
                  />
                )}
                {page === 'history' && (
                  <History
                    subjectId={raw === 'history' ? id : undefined}
                    papers={raw === 'papers'}
                    paperId={raw === 'papers' && id !== 'mock' ? id : undefined}
                    mockId={raw === 'papers' && id === 'mock' ? target : undefined}
                  />
                )}
                {!tabs.slice(0, 4).some((t) => t.id === page) && (
                  <Sharing
                    key={page + (id || '')}
                    subjectId={page === 'sharing' ? id : undefined}
                    pendingCount={status?.awaitingApproval}
                    workspace={data}
                    refresh={refresh}
                    view={page}
                    invite={raw.startsWith('invite=') ? invite || '' : undefined}
                  />
                )}
              </>
            )}
            {panel?.kind === 'sync' && status ? (
              <SyncPanel status={status} error={error} />
            ) : (
              panel &&
              (!paperOnly || ['account', 'connections', 'preferences'].includes(panel.kind)) && (
                <Panels key={panel.kind} panel={panel} />
              )
            )}
          </StudyContext.Provider>
        ) : (
          !error && (
            <p className="dim" role="status">
              Loading your study record…
            </p>
          )
        )}
      </main>
      <nav aria-label="Study sections" className="dock">
        {pages.map(({ id, name, Icon }) => (
          <a
            key={id}
            href={'#' + id}
            aria-current={page === id ? 'page' : undefined}
            aria-description={
              id === 'sharing' && status?.awaitingApproval
                ? status.awaitingApproval + ' awaiting approval'
                : undefined
            }
            onClick={() => {
              main.current?.scrollTo(0, 0)
            }}
          >
            <span className="dock-icon">
              <Icon size={19} />
              {id === 'sharing' && !!status?.awaitingApproval && (
                <span className="request-count" aria-hidden="true">
                  {status.awaitingApproval}
                </span>
              )}
            </span>
            {name}
          </a>
        ))}
      </nav>
    </div>
  )
}
