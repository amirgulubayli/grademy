import { Recap } from './Sessions'
import { StudyPass } from './StudyPass'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  ChartNoAxesCombined,
  ChevronDown,
  History as Clock,
  LayoutGrid,
  Users,
  ArrowRight,
  Plus,
} from 'lucide-react'
import type { Profile, Recommendation, Workspace, Work } from '../domain/types'
import { api, RequestError } from './api'
import { Account, Connections, Preferences, PersonalData, Security, SetupModal, Delete } from './Account'
import { Subjects, EditSubject, EditCommitment } from './Subjects'
import { Overview } from './Overview'
import { Progress, Practice, Tutorial } from './Progress'
import { History, WorkDialog, AddWork } from './History'
import { Sharing } from './Sharing'
import { Brand, ErrorLine, errorText, Modal, Prompt, count } from './ui'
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
const inviteFromHash = () => {
  const token = new URLSearchParams(location.hash.slice(1)).get('invite')
  return token && /^[\w-]{20,144}$/.test(token) ? token : undefined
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
      return <SetupModal />
    case 'tutorial':
      return <Tutorial />
    case 'subject':
      return <EditSubject subject={panel.subject} />
    case 'commitment':
      return <EditCommitment subjectId={panel.subjectId} item={panel.item} />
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
    case 'intro':
      return (
        <Modal title="Start with one subject" close={() => open(null)}>
          <div className="stack">
            <p>
              Tell your tutor what you want to learn. You can set up a subject here or in your usual AI chat.
            </p>
            <button className="solid" onClick={() => open({ kind: 'subject' })}>
              <Plus size={16} /> Add my first subject
            </button>
            <button className="textlink" onClick={() => open({ kind: 'setup' })}>
              Set it up with my AI <ArrowRight size={16} />
            </button>
            <small>
              Already studying? Save a short summary in History. Your next practice suggestions will appear in
              Progress.
            </small>
          </div>
        </Modal>
      )
  }
}

export default function Dashboard({ profile, fresh }: { profile: Profile; fresh: boolean }) {
  const [data, setData] = useState<Workspace>()
  const [invite, setInvite] = useState(inviteFromHash)
  const [hash, setHash] = useState(location.hash)
  const [panel, open] = useState<Panel | null>(
    fresh && !invite && profile.role === 'student' ? { kind: 'intro' } : null,
  )
  // A save can outlive the dialog that started it. Refresh the record, but
  // never reopen a dismissed question or replace the learner's newer dialog.
  const changePanel = useCallback(
    (next: Panel | null) => open((current) => (current === panel ? next : current)),
    [panel],
  )
  const [error, say] = useState('')
  const [range, setRange] = useState(14)
  const main = useRef<HTMLElement>(null)
  const sequence = useRef(0)
  const refresh = useCallback(async () => {
    const number = ++sequence.current
    try {
      const result = await api<Workspace>('/api/workspace')
      if (number !== sequence.current) return
      if (result.profile.id !== profile.id) {
        location.reload()
        return
      }
      setData(result)
      say('')
    } catch (e) {
      if (e instanceof RequestError && (e.status === 401 || e.status === 409)) {
        location.reload()
        return
      }
      if (number === sequence.current) say('Showing the last saved view. ' + errorText(e))
      throw e
    }
  }, [profile.id])
  useEffect(() => {
    const sync = () => {
      if (document.visibilityState === 'visible') void refresh().catch(() => {})
    }
    sync()
    const timer = setInterval(sync, 45000)
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('focus', sync)
    window.addEventListener('online', sync)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', sync)
      window.removeEventListener('online', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [refresh])
  useEffect(() => {
    if (fresh) count(profile, 'setup')
    else count(profile, 'return')
    const update = () => {
      const target = location.hash.slice(1)
      if (target === 'study-pass' || target === 'connections') {
        open({ kind: target })
        history.replaceState(null, '', '/app#progress')
      }
      setHash(location.hash)
      const token = inviteFromHash()
      if (token) setInvite(token)
      main.current?.scrollTo(0, 0)
    }
    if (location.search) history.replaceState(null, '', '/app' + location.hash)
    update()
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [fresh, profile])
  const [route, id] = hash.slice(1).split('/')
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
            {page === 'overview' && (
              <Overview
                data={data}
                add={() => open({ kind: 'subject' })}
                openSubject={(s) => {
                  location.hash = 'subjects/' + s.id
                }}
                choose={choose}
                range={range}
                setRange={setRange}
              />
            )}
            {page === 'subjects' && <Subjects id={id} />}
            {page === 'progress' && <Progress subjectId={id} />}
            {page === 'history' && (
              <History
                subjectId={raw === 'history' ? id : undefined}
                papers={raw === 'papers'}
                paperId={raw === 'papers' ? id : undefined}
              />
            )}
            {!tabs.slice(0, 4).some((t) => t.id === page) && (
              <Sharing
                key={page}
                workspace={data}
                refresh={refresh}
                view={page}
                invite={raw.startsWith('invite=') ? invite : undefined}
              />
            )}
            {panel && <Panels key={panel.kind} panel={panel} />}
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
            onClick={() => {
              main.current?.scrollTo(0, 0)
            }}
          >
            <Icon size={19} />
            {name}
          </a>
        ))}
      </nav>
    </div>
  )
}
