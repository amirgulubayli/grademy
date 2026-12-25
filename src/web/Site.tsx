import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronRight } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { Profile, Subject } from '../domain/types'
import { Doodles, Marker } from './Artwork'
import { assistants, Brand, Mark, Copy, homes, count } from './ui'
import { StudyStory } from './StudyStory'
import { repo, setupFor } from './setup'
import { NotebookSteps, PromptControls } from './NotebookGuide'
import { notebookTransfer } from '../domain/notebook'
import './site.css'

export function Header({ profile, marketing = false }: { profile?: Profile | null; marketing?: boolean }) {
  return (
    <header className="top apart">
      <Brand />
      {marketing && (
        <nav aria-label="Main">
          <a href="#how">How it works</a>
          <a href="#progress">Progress</a>
          <a href="#features">Features</a>
          <a href="/setup">Integrations</a>
        </nav>
      )}
      {profile !== undefined ? (
        <a href="/app" className="solid">
          {profile ? 'Open dashboard' : 'Sign in'} <ArrowRight size={16} />
        </a>
      ) : (
        <a className="textlink" href="/">
          <ArrowLeft size={16} /> Back home
        </a>
      )}
    </header>
  )
}
export function Footer() {
  return (
    <footer className="apart">
      <Brand />
      <div className="row">
        <a href="/setup">Setup</a>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
        <a href="/support">Support</a>
        <a href={repo} rel="noreferrer" target="_blank">
          GitHub <ArrowUpRight size={14} />
        </a>
      </div>
    </footer>
  )
}

export function Landing({ profile }: { profile: Profile | null }) {
  useEffect(() => {
    function followSection() {
      const id = location.hash.slice(1)
      if (
        ![
          'how',
          'faq',
          'plan',
          'try',
          'progress',
          'features',
          'recall',
          'exams',
          'sources',
          'connections',
          'notebook',
          'sharing',
        ].includes(id)
      )
        return
      const destination = document.getElementById(id)
      destination?.focus({ preventScroll: true })
      destination?.scrollIntoView({ block: 'start' })
    }
    followSection()
    window.addEventListener('hashchange', followSection)
    return () => window.removeEventListener('hashchange', followSection)
  }, [])
  const [copied, setCopied] = useState(false)
  const { prompt, oauth } = setupFor('ChatGPT')
  return (
    <div className="marketing">
      <div className="public">
        <Header profile={profile} marketing />
        <main>
          <section className="hero">
            <Doodles />
            <h1>
              Studying with AI,
              <br />
              optimized for{' '}
              <span className="em">
                free.
                <Marker />
              </span>
            </h1>
            <p className="lede">
              grademy turns your AI into a personal tutor that follows your syllabus, remembers where you got
              stuck and plans your next lesson.
            </p>
            <div className="actions">
              <a href="/setup" className="solid coral">
                Get Started <ArrowRight size={20} />
              </a>
              <a className="outline" href={repo} target="_blank" rel="noreferrer">
                <Mark name="GitHub" /> See us on GitHub
              </a>
            </div>
            <p className="cost">Use your existing AI subscription. grademy is completely free.</p>
            <div className="quick-setup row">
              <Copy
                label="Copy MCP setup prompt"
                value={prompt}
                onCopied={() => setCopied(true)}
                variant="textlink"
              />
              {copied &&
                (oauth ? (
                  <a className="textlink" href={homes.ChatGPT} target="_blank" rel="noreferrer">
                    Paste in ChatGPT <ArrowUpRight size={15} />
                  </a>
                ) : (
                  <a className="textlink" href="/setup">
                    See laptop setup <ArrowRight size={15} />
                  </a>
                ))}
            </div>
            <div className="partners" aria-label="Setup options">
              {assistants.map((name) => (
                <a key={name} href={'/setup?ai=' + name}>
                  <Mark name={name} /> {name}
                </a>
              ))}
            </div>
          </section>
          <StudyStory />
          <section id="faq" className="chapter faq" tabIndex={-1} aria-labelledby="faq-title">
            <h2 id="faq-title">A few questions</h2>
            <details>
              <summary>Do I need another subscription?</summary>
              <p>
                No. grademy is completely free. Use the AI subscription you already pay for, or try the prompt
                in a free chat. Your provider sets its usage limits and determines which tools you can
                connect.
              </p>
            </details>
            <details>
              <summary>Will it follow my curriculum?</summary>
              <p>
                Share your course name, exam board and year, or a reading list. A tutor with web access can
                check the official syllabus. You confirm the topics and dates before saving them.
              </p>
            </details>
            <details>
              <summary>Can I practise with past papers?</summary>
              <p>
                Bring a past question you’re allowed to use. Your tutor can explain how to approach it, then
                write original practice in the same style, up to a full timed mock. Official papers aren’t
                bundled.
              </p>
            </details>
            <details>
              <summary>How do I switch between AI tools?</summary>
              <p>
                Connect each supported assistant to the same grademy account. Ask it to resume your last saved
                question. For a chat without a connection, take a copy of your work from Subjects and bring a
                recap back to History.
              </p>
            </details>
            <details>
              <summary>Does grademy see all my chats?</summary>
              <p>
                No. You choose which questions, notes and answers to save. Pause saves, disconnect an
                assistant or download your record whenever you like. <a href="/privacy">See what’s stored.</a>
              </p>
            </details>
            <details>
              <summary>Can I run it on my laptop?</summary>
              <p>
                Yes.{' '}
                <a href={repo + '/releases/latest/download/grademy-local.zip'}>Download the laptop edition</a>{' '}
                or <a href={repo + '#run-locally'}>read the guide</a>. Cloud assistants need an HTTPS address
                they can reach.
              </p>
            </details>
          </section>
          <section className="chapter last-action">
            <h2>
              Free to use. Open source<span>.</span>
            </h2>
            <p>Use your existing AI subscription. There’s no extra charge for grademy.</p>
            <div className="row">
              <a href="/setup" className="solid coral">
                Set up your tutor <ArrowRight size={17} />
              </a>
              <a href={repo + '#run-locally'} className="outline" rel="noreferrer" target="_blank">
                <Mark name="GitHub" /> Run it locally
              </a>
            </div>
          </section>
        </main>
        <Footer />
      </div>
    </div>
  )
}

const selected = () =>
  assistants.find((x) => x === new URLSearchParams(location.search).get('ai')) || 'ChatGPT'
export function SetupGuide({
  profile,
  subjects = [],
  initial,
  compact = false,
}: {
  profile?: Profile
  subjects?: Subject[]
  initial?: string
  compact?: boolean
}) {
  const [host, set] = useState(
    initial ||
      (profile?.preferences.host && profile.preferences.host !== 'Other' && profile.preferences.host) ||
      selected(),
  )
  const [promptOnly, choosePlain] = useState(
    () => !compact && !profile && new URLSearchParams(location.search).get('connect') !== '1',
  )
  const [copiedPrompt, copied] = useState(false)
  const { portable, oauth, address, prompt } = setupFor(host, { profile, subjects, promptOnly })
  const start = profile ? '/app#progress' : '/app?intent=create&ai=' + host
  const notebook = host === 'NotebookLM'
  const canToggle = !notebook && (oauth || host !== 'Gemini')
  function change(n: string) {
    set(n)
    copied(false)
    if (!compact && location.pathname === '/setup') {
      const url = new URL(location.href)
      url.searchParams.set('ai', n)
      history.replaceState(history.state, '', url)
    }
  }
  return (
    <div className={'setup-guide stack' + (compact ? ' compact' : '')}>
      <div className="host-options" role="group" aria-label="Your AI">
        {assistants.map((n) => (
          <button key={n} aria-pressed={host === n} onClick={() => change(n)}>
            <Mark name={n} />
            {n}
          </button>
        ))}
      </div>
      {canToggle && (
        <div className="setup-path" role="group" aria-label="Study options">
          <button
            aria-pressed={promptOnly}
            onClick={() => {
              choosePlain(true)
              copied(false)
            }}
          >
            Start in my AI
          </button>
          <button
            aria-pressed={!promptOnly}
            onClick={() => {
              choosePlain(false)
              copied(false)
            }}
          >
            Save my place
          </button>
        </div>
      )}
      {notebook ? (
        <NotebookSteps onCopied={() => count(profile, 'copy_prompt')} />
      ) : (
        <div className="start-here" key={'start-' + host + String(portable)}>
          <p>{portable ? 'Start a lesson in ' + host + '.' : 'Connect ' + host + ' to grademy.'}</p>
          <PromptControls
            value={prompt}
            onCopied={() => {
              copied(true)
              count(profile, 'copy_prompt')
            }}
          >
            <a className="textlink" href={homes[host]} target="_blank" rel="noreferrer">
              Open {host} <ArrowUpRight size={15} />
            </a>
          </PromptControls>
          <small role="status" className="setup-note">
            {copiedPrompt ? 'Prompt copied. Paste it in ' + host + '. ' : ''}
            {portable
              ? 'No account needed. Ask for a recap when you finish.'
              : oauth
                ? 'Approve access on grademy. Check the first save under Account → AI connections.'
                : 'Use a desktop client on this laptop. Keep your connection key in its settings.'}
          </small>
        </div>
      )}
      {host === 'Gemini' && oauth && !portable && (
        <small>
          Custom apps are available on eligible Google accounts.{' '}
          <a href="https://support.google.com/gemini/answer/17209137?hl=en" target="_blank" rel="noreferrer">
            Check eligibility
          </a>
        </small>
      )}
      <div className="setup-help" key={host + String(portable)}>
        {!portable && (
          <details>
            <summary>{oauth ? 'Connect manually via MCP' : 'Connect a desktop MCP client'}</summary>
            <div className="stack">
              <div className="server-url">
                <code>{address}</code>
                <Copy label="Copy address" value={address} variant="textlink" />
              </div>
              {!oauth ? (
                <p>
                  In Account → AI connections, create a key. Enter it only in the desktop client’s bearer
                  token settings. Cloud chats cannot reach localhost.
                </p>
              ) : host === 'Gemini' ? (
                <p>
                  On the Gemini website, choose Settings → Connected Apps → Custom apps. Paste the address,
                  choose Next, then sign in on grademy and review access. Select @grademy in your chat.
                </p>
              ) : host === 'Claude' ? (
                <p>
                  Open Connectors → + Add → Add custom connector. Enter the address. Select OAuth with
                  automatic registration, then sign in to grademy and review access.
                </p>
              ) : (
                <p>
                  Open{' '}
                  <a href="https://chatgpt.com/plugins" target="_blank" rel="noreferrer">
                    ChatGPT Plugins
                  </a>{' '}
                  → + → Add custom MCP server. Enter grademy, “Personal study tutor” and the address. Choose
                  OAuth with dynamic registration. Install privately, sign in on grademy and approve access.
                  Select @grademy in a new chat.
                </p>
              )}
              <p>
                Ask “Use grademy to check my subjects.” Look for a successful <b>get_study_context</b> call.
                An empty list is fine for a new account.
              </p>
            </div>
          </details>
        )}
        {notebook && (
          <details>
            <summary>Bring your progress into NotebookLM</summary>
            <div className="stack">
              <p>
                For a guide based on recent work, let your connected tutor read one subject. Without a
                connection, review the Study summary in Subjects and share only what you want the tutor to
                use.
              </p>
              <p>
                If your assistant has both grademy and Google’s Notebook MCP tools, you can approve sending
                the finished guide directly. Review the exact text and notebook first. Otherwise use Add
                sources.
              </p>
              <div className="row">
                <Copy label="Copy transfer prompt" value={notebookTransfer} variant="textlink" />
                <a
                  className="textlink"
                  href="https://developers.google.com/notebook/docs/mcp"
                  rel="noreferrer"
                  target="_blank"
                >
                  Google’s MCP guide <ArrowUpRight size={14} />
                </a>
              </div>
            </div>
          </details>
        )}
        <details>
          <summary>{portable ? 'Save your session' : 'How progress is saved'}</summary>
          <p>
            {notebook
              ? 'NotebookLM results don’t sync automatically. Copy the questions you missed and any hints into your tutor chat, or review and paste a recap in History → Sessions.'
              : portable
                ? 'Ask for a recap. In grademy, go to History → Sessions → Paste a recap. Choose the subject and review it before saving.'
                : 'Approve access in grademy. Ask your tutor to save your next step. After a confirmed save, any assistant connected to that account can pick it up. Revoke access in Account → AI connections.'}
          </p>
        </details>
        {oauth && !notebook && (
          <details>
            <summary>Can’t connect your account?</summary>
            <div className="stack">
              <p>
                For a client with a private bearer token field, create a connection key in your account. For
                an assistant that can send an HTTPS POST, a one-time pass shares one subject summary. In a
                text-only chat, paste the summary itself.
              </p>
              <div className="row">
                <a className="textlink" href="/app#study-pass">
                  One-time study pass <ArrowRight size={14} />
                </a>
                <a className="textlink" href="/app#connections">
                  AI connections <ArrowRight size={14} />
                </a>
              </div>
            </div>
          </details>
        )}
        {portable && !notebook && !canToggle && (
          <p>To keep a record, paste your recap into History → Sessions.</p>
        )}
      </div>
      {!compact && (
        <div className="apart setup-end">
          <a className="textlink" href={start}>
            {profile ? 'Open Progress' : 'Create a free account'} <ArrowRight size={14} />
          </a>
          <a className="textlink" href={repo + '#run-locally'}>
            Run locally <ArrowUpRight size={14} />
          </a>
        </div>
      )}
    </div>
  )
}
export function Setup({ profile }: { profile: Profile | null }) {
  return (
    <div className="public">
      <Header profile={profile} />
      <main className="reading">
        <h1>Where do you study?</h1>

        <SetupGuide profile={profile || undefined} initial={selected()} />
      </main>
      <Footer />
    </div>
  )
}

export function Page({ children, title }: { children: ReactNode; title: string }) {
  return (
    <div className="public">
      <Header />
      <main className="reading prose">
        <h1>{title}</h1>
        {children}
      </main>
      <Footer />
    </div>
  )
}
export function Policy({ path }: { path: string }) {
  if (path === '/support')
    return (
      <Page title="Help with grademy">
        <h2>Can’t get back in?</h2>
        <p>
          Use a passkey registered on this site or paste your private sign-in key on the sign-in page. If
          you’re still signed in somewhere, add a passkey or replace your key in Account. Without a working
          sign-in method, we can’t identify the record as yours.
        </p>
        <h2>My latest lesson is missing</h2>
        <p>
          Check that your AI is connected to the same account. Ask it to read your last saved item. A prompt
          on its own can’t save a chat. Copy your lesson summary and choose Add work in History if you need to
          save it manually.
        </p>
        <h2>Report a problem</h2>
        <p>
          Use <a href={repo + '/issues'}>GitHub Issues</a> for reproducible problems using invented examples.
          For security or privacy concerns, use the <a href={repo + '/security'}>private reporting channel</a>
          . Never post keys, student information or real answers.
        </p>
        <a href="/setup" className="textlink start">
          Open the setup guide <ChevronRight size={16} />
        </a>
      </Page>
    )
  if (path === '/privacy')
    return (
      <Page title="Your study record">
        <p>
          grademy is an open-source study service. This notice covers the hosted beta operated by the grademy
          maintainers. The hosted beta is for adults aged 18 and over. Self-hosted operators control their own
          copies.
        </p>
        <h2>What we keep</h2>
        <p>
          Your name, settings, subjects, dates, study materials, answers, feedback and diagrams support your
          lessons. When you save a draft, ask for a hint with working or submit an answer, we keep the first
          working alongside your latest answer. Use a nickname. We store public passkey details and a one-way
          check for your sign-in key. We don’t need an email address or a password for your AI account.
        </p>
        <p>
          You can save how you practised, what helped and a short step you found difficult. Connected
          assistants can read this feedback. Change or remove it in History under Tell my tutor. Turn off
          comparisons of later results in Teaching preferences. Your feedback stays out of study passes,
          sharing summaries and usage counts.
        </p>
        <p>
          Your saved tasks, dates, study times and attempts let grademy work out recent habits and plan
          reviews. Connected assistants can read this summary. The cloud icon shows the latest study action,
          when it was saved and whether it came from an assistant or the dashboard. This status stays on your
          account until the next study update or account deletion.
        </p>
        <p>
          You can save class progress, lesson checkpoints, confidence, timetable entries, assessments and
          study periods. A time estimate, a timer and your own report are recorded separately. Connected
          tutors can use this information to plan the next session. Sharing a class answer lets your teacher
          see that submission. Your private practice, confidence and timetable stay outside the class and
          family views.
        </p>
        <h2>Check-ins and devices</h2>
        <p>
          Check-ins start on visits. If you set a schedule, we keep your chosen times, timezone and recent
          replies. Where device alerts are available, enabling them registers your browser’s delivery address
          and public subscription details with this account and session. The browser’s push service handles
          delivery. The alert contains a generic invitation to check in. You can pause check-ins or remove the
          device in Account and settings. Signing out disconnects it. An alert already sent may still arrive.
        </p>
        <p>
          Routine cleanup removes replies seven days after their response window and delivery records after 45
          days. A personal backup can contain a schedule to review. It excludes device subscriptions and
          delivery permissions.
        </p>
        <h2>Your choices</h2>
        <p>
          Connected assistants can read your saved study record and, when authorised, write study work. They
          cannot invite people or delete your account. Only share material you’re allowed to use. Your AI
          provider handles the chat under its own policies. grademy has no automatic access to your whole
          conversation history. AI connections shows the most recent successful study context check and save
          for each connection. These status times are cleared on revocation or after 90 days of inactivity
          during routine cleanup.
        </p>
        <p>
          Sharing starts off. An invitation reveals its type and expiry to the link holder. The sender sees
          the requester’s name and a reference to compare. Access needs separate approval. Family links show
          check counts for one subject. You can add weekly activity, minutes and the number of tasks due. Task
          names, answers and notes stay out of family views. You can revoke access or leave a class. A
          recipient can keep copies. We don’t use your study record for model training.
        </p>
        <p>
          A one-time study pass lets anyone with the copied prompt read one reviewed subject summary for up to
          ten minutes, once. We store a random reference, a check of the phrase and summary, and the subject
          and expiry. You can revoke a pass in AI connections. Your chat provider can retain the prompt and
          any summary it received. Keep sign-in and personal connection keys out of chat.
        </p>
        <h2>Operating the service</h2>
        <p>
          Requests to grademy.io go through our HTTPS proxy to Cloudflare, which runs the application and
          database. Essential cookies keep you signed in and secure connection requests. The service processes
          network addresses for delivery and short-term abuse prevention. We use time-limited rate counters.
          Optional analytics are off by default. If enabled, weekly totals count actions such as copying a
          prompt or completing a check. Those counters contain no account identifiers, answers or subject
          names.
        </p>
        <h2>Control and removal</h2>
        <p>
          Use Account to export your personal study record, remove a connection or delete your account.
          Deletion removes the active record. Database recovery copies can persist for the hosting provider’s
          recovery period. Deleting a grademy record does not remove copies held by another service. For help,{' '}
          <a href="/support">contact the maintainers privately</a>.
        </p>
      </Page>
    )
  return (
    <Page title="Beta terms">
      <p>
        This free hosted beta is for adults aged 18 and over. Use it for your own study and share only with
        people who have agreed. School and family features in the beta are for adult participants. Keep your
        private sign-in key safe.
      </p>
      <h2>Learning and assessment</h2>
      <p>
        Generated material and marking can be wrong. Check important facts and course requirements against
        official sources. Practice results are study aids. They do not certify a grade or guarantee a result.
      </p>
      <h2>Content and connections</h2>
      <p>
        You keep rights to your material and allow the service to process it to provide the features you use.
        Don’t upload other people’s personal records, exam materials you lack permission to share or
        confidential information. Follow your school’s rules and the terms of each connected service.
      </p>
      <h2>Availability</h2>
      <p>
        The service may change or be interrupted. Keep your own backups. We may limit or suspend abusive use.
        You can disconnect or leave at any time. The{' '}
        <a href={repo + '/blob/main/LICENSE'}>software licence</a> applies to the source code.{' '}
        <a href="/support">Get support</a> if you have questions.
      </p>
    </Page>
  )
}
