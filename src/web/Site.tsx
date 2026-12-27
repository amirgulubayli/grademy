import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronRight, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { ConnectionStatusLine } from './ConnectionStatus'
import type { Profile } from '../domain/types'
import { Doodles, Marker } from './Artwork'
import { assistants, Brand, Mark, Copy, homes, count } from './ui'
import { StudyStory } from './StudyStory'
import { lessonStart, lessonStarts, repo, setupFor } from './setup'
import { NotebookSteps, PromptControls } from './NotebookGuide'
import { notebookReturn, notebookTransfer } from '../domain/notebook'
import './site.css'

export function Header({
  profile,
  marketing = false,
  signIn = '/app',
}: {
  profile?: Profile | null
  marketing?: boolean
  signIn?: string
}) {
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
        <a href={profile ? '/app' : signIn} className="solid">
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
  return (
    <div className="marketing">
      <div className="public">
        <Header profile={profile} marketing />
        <main>
          <section className="hero">
            <Doodles />
            <h1>
              Studying with AI, <br />
              optimized for{' '}
              <span className="em">
                free.
                <Marker />
              </span>
            </h1>
            <p className="lede">Your tutor learns what works for you.</p>
            <div className="actions">
              <a href="/setup" className="solid coral">
                Get Started <ArrowRight size={20} />
              </a>
              <a className="outline" href={repo} target="_blank" rel="noreferrer">
                <Mark name="GitHub" /> See us on GitHub
              </a>
            </div>
            <p className="cost">Works with your existing AI subscription.</p>
            <div className="partners" aria-label="Setup options">
              {assistants.map((name) => (
                <a key={name} href={'/setup?ai=' + name}>
                  <Mark name={name} /> {name}
                </a>
              ))}
            </div>
          </section>
          <StudyStory />
          <section id="faq" tabIndex={-1} className="chapter last-action">
            <h2>
              Free to use. Open source<span>.</span>
            </h2>
            <div className="row">
              <a href="/setup" className="solid coral">
                Set up your tutor <ArrowRight size={17} />
              </a>
              <a href={repo + '#run-locally'} className="textlink" rel="noreferrer" target="_blank">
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

export const selectedAssistant = () =>
  assistants.find((x) => x === new URLSearchParams(location.search).get('ai'))

const signUp = '/app?intent=create&setup=1'

export function SetupGuide({
  profile,
  initial,
  compact = false,
  onSelect,
}: {
  profile?: Profile
  initial?: string
  compact?: boolean
  onSelect?: (host: string) => void
}) {
  const [choice, set] = useState(initial)
  const host = choice || assistants.find((a) => a === profile?.preferences.host) || 'ChatGPT'
  const [plain, choosePlain] = useState(false)
  const [help, showHelp] = useState(false)
  const [copiedPrompt, copied] = useState(false)
  const [method, setMethod] = useState(() =>
    compact ? undefined : lessonStart(new URLSearchParams(location.search).get('method')),
  )
  const { portable, oauth, address, prompt } = setupFor(host, { promptOnly: plain, method })
  function clearMethod() {
    setMethod(undefined)
    copied(false)
    const url = new URL(location.href)
    url.searchParams.delete('method')
    history.replaceState(history.state, '', url)
  }
  const notebook = host === 'NotebookLM'
  const desktop = !oauth && !portable
  const canToggle = !notebook && (oauth || host !== 'Gemini')
  function change(n: string) {
    if (host === n) return
    set(n)
    onSelect?.(n)
    showHelp(false)
    choosePlain(false)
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
      {help ? (
        <div className="setup-help stack">
          <button type="button" className="textlink start" onClick={() => showHelp(false)}>
            <ArrowLeft size={15} /> Back to setup
          </button>
          {notebook ? (
            <>
              <h2>Working with NotebookLM</h2>
              <p>
                Ask your tutor to make a guide from your course. Add it as a source in NotebookLM and paste
                the second prompt into Studio.
              </p>
              <Copy label="Copy return prompt" value={notebookReturn} variant="textlink" />
              <Copy label="Copy transfer prompt" value={notebookTransfer} variant="textlink" />
              <a
                className="textlink"
                href="https://developers.google.com/notebook/docs/mcp"
                rel="noreferrer"
                target="_blank"
              >
                Google’s MCP guide <ArrowUpRight size={14} />
              </a>
            </>
          ) : !portable ? (
            <>
              <h2>{desktop ? 'Connect on this laptop' : 'Add grademy manually'}</h2>
              <div className="server-url">
                <code>{address}</code>
                <Copy label="Copy address" value={address} variant="textlink" />
              </div>
              {desktop ? (
                <p>
                  Choose Streamable HTTP. Add a <a href="/app#connections">connection key</a> in the client’s
                  bearer token field. Keep keys out of chat.
                </p>
              ) : (
                <>
                  {host === 'Gemini' ? (
                    <p>
                      Gemini → Settings → Connected Apps → Custom apps.{' '}
                      <a
                        href="https://support.google.com/gemini/answer/17209137"
                        target="_blank"
                        rel="noreferrer"
                      >
                        Check availability
                      </a>
                    </p>
                  ) : host === 'Claude' ? (
                    <p>Claude → Connectors → Add → Add custom connector.</p>
                  ) : (
                    <p>
                      <a href="https://chatgpt.com/plugins" target="_blank" rel="noreferrer">
                        ChatGPT Plugins
                      </a>{' '}
                      → + → Add custom MCP server.
                    </p>
                  )}
                  <p>Paste the address. Choose OAuth with automatic registration, then sign in to grademy.</p>
                </>
              )}
              <p>Ask “Check my grademy subjects” to verify access.</p>
              {canToggle && (
                <button
                  className="textlink start"
                  onClick={() => {
                    choosePlain(true)
                    copied(false)
                    showHelp(false)
                  }}
                >
                  Use without connecting <ArrowRight size={14} />
                </button>
              )}
            </>
          ) : (
            <>
              <h2>Save your work</h2>
              <p>In History, open Sessions and choose Paste a recap.</p>
            </>
          )}
          {portable && (
            <a className="textlink" href="/app#study-pass">
              One-time study pass <ArrowRight size={14} />
            </a>
          )}
          {!compact && (
            <a className="textlink" href={repo + '#run-locally'}>
              Run locally <ArrowUpRight size={14} />
            </a>
          )}
        </div>
      ) : (
        <>
          {notebook ? (
            <NotebookSteps onCopied={() => count(profile, 'copy_prompt')} />
          ) : (
            <div className="start-here" key={host + String(portable) + (method || '')}>
              {method && (
                <button
                  className="lesson-choice"
                  onClick={clearMethod}
                  aria-label={'Clear lesson choice, ' + lessonStarts[method][0]}
                >
                  {lessonStarts[method][0]} <X size={14} />
                </button>
              )}
              <PromptControls
                value={prompt}
                onCopied={() => {
                  set(host)
                  copied(true)
                  count(profile, 'copy_prompt')
                }}
              >
                {desktop ? (
                  <a href="/app#connections" className="textlink">
                    Connection keys <ArrowRight size={15} />
                  </a>
                ) : (
                  <a className="textlink" href={homes[host]} target="_blank" rel="noreferrer">
                    Open {host} <ArrowUpRight size={15} />
                  </a>
                )}
              </PromptControls>
              {(copiedPrompt || portable) && (
                <small className="setup-note" role="status">
                  {portable
                    ? 'Chat only · Save a recap in History.'
                    : desktop
                      ? 'Paste into your desktop AI.'
                      : 'Paste into ' + host + ', then approve access.'}
                </small>
              )}
              {!portable && profile && (
                <ConnectionStatusLine
                  key={profile.id + host}
                  profile={profile}
                  host={host}
                  watch={copiedPrompt}
                  oauth={oauth}
                />
              )}
            </div>
          )}
          <div className="setup-end apart">
            <button type="button" className="textlink" onClick={() => showHelp(true)}>
              Setup help <ArrowRight size={14} />
            </button>
            {portable && canToggle ? (
              <button
                type="button"
                className="textlink"
                onClick={() => {
                  choosePlain(false)
                  copied(false)
                }}
              >
                Connect instead
              </button>
            ) : (
              !compact &&
              (profile || !oauth) && (
                <a className="textlink" href={profile ? '/app#progress' : signUp + '&ai=' + host}>
                  {profile ? 'View progress' : 'Create a free account'} <ArrowRight size={14} />
                </a>
              )
            )}
          </div>
        </>
      )}
    </div>
  )
}

export function Setup({ profile }: { profile: Profile | null }) {
  const [selected, setSelected] = useState<string | undefined>(selectedAssistant)
  return (
    <div className="public">
      <Header profile={profile} signIn={'/app?setup=1&ai=' + (selected || 'ChatGPT')} />
      <main className="reading connect-page">
        <h1>{selected === 'NotebookLM' ? 'Set up NotebookLM' : 'Connect your AI'}</h1>
        <SetupGuide profile={profile || undefined} initial={selected} onSelect={setSelected} />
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
        <h2>Can I use my own syllabus?</h2>
        <p>
          Share your course and exam board or a reading list. A tutor with web access can check the official
          syllabus with you.
        </p>
        <h2>What’s free?</h2>
        <p>Grademy is free. Your AI provider sets its own prices and connection limits.</p>
        <h2>Can I work offline?</h2>
        <p>
          <a href={repo + '/releases/latest/download/grademy-local.zip'}>Download the laptop edition</a> for a
          local record.
        </p>
        <h2>Already have a grademy account?</h2>
        <p>
          Sign in with your usual method. In Account → Sign-in and security, choose Link Google. That keeps
          your existing subjects and progress together.
        </p>
        <h2>Can’t get back in?</h2>
        <p>
          Use your linked Google account, a registered passkey or your private sign-in key. If you’re still
          signed in somewhere, add a passkey or replace your key in Account. Without a working sign-in method,
          we can’t identify the record as yours.
        </p>
        <h2>My latest lesson is missing</h2>
        <p>
          Check that your AI is connected to the same account. Ask it to read your last saved item. A prompt
          on its own can’t save a chat. Use History → Sessions → Paste a recap if you need to save it
          manually.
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
          check for your sign-in key if you set one up. We don’t need your AI password.
        </p>
        <h2>Google sign-in is optional</h2>
        <p>
          If you choose Google, Google and Supabase Auth process your identity, including your name and email
          address. We use them to verify the account and show you who’s signing in. Your study record keeps a
          one-way reference to your Google ID and the name you choose. Signing in sends no study history to
          Google or Supabase Auth.
        </p>
        <p>
          A temporary cookie and this tab’s storage let you return to the page you started from. You can
          unlink Google in Sign-in and security after saving a sign-in key. Unlinking or deleting your study
          record removes the link here. It doesn’t delete provider accounts or their sign-in records.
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
