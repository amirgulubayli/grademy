import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronRight, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ConnectionStatusLine } from './ConnectionStatus'
import type { Profile } from '../domain/types'
import { Doodles, Marker } from './Artwork'
import { assistants, Brand, Mark, Copy, homes, count } from './ui'
import { StudyStory } from './StudyStory'
import { lessonStarts, readSetup, repo, setupFor, setupLink, type SetupChoice } from './setup'
import { Sketch } from './StudySketches'
import { NotebookSteps, PromptControls } from './NotebookGuide'
import { notebookReturn, notebookTransfer } from '../domain/notebook'
import './site.css'

export function Header({
  profile,
  marketing = false,
  signIn = '/app',
  backToSetup,
}: {
  profile?: Profile | null
  marketing?: boolean
  signIn?: string
  backToSetup?: string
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
        <a className="textlink" href={backToSetup ?? '/'}>
          <ArrowLeft size={16} /> {backToSetup ? 'Back to setup' : 'Back home'}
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
            <p className="lede">
              Grademy helps your AI tutor pick up where you left off, explain a tricky idea another way and
              plan around your next exam.
            </p>
            <div className="actions">
              <a href="/setup" className="solid coral">
                Get Started <ArrowRight size={20} />
              </a>
              <a className="outline" href={repo} target="_blank" rel="noreferrer">
                <Mark name="GitHub" /> See us on GitHub
              </a>
            </div>
            <p className="cost">Use the AI subscription you already have.</p>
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
              Grademy is free and open source<span>.</span>
            </h2>
            <p>Keep your study record here, or run your own copy of Grademy on your laptop.</p>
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

const settings = {
  ChatGPT: ['ChatGPT Plugins', 'https://chatgpt.com/plugins'],
  Claude: ['Claude Connectors', 'https://claude.ai/customize/connectors'],
  Gemini: ['Gemini Connected Apps', 'https://gemini.google.com/apps'],
} as const

function ConnectionSteps({
  host,
  address,
  method,
}: {
  host: keyof typeof settings
  address: string
  method: SetupChoice['method']
}) {
  const [label, url] = settings[host]
  const firstMessage = method ? lessonStarts[method][1] : 'What should I practise today?'
  return (
    <ol className="connection-steps">
      <li>
        <h3>Copy the server address</h3>
        <div className="server-url">
          <code>{address}</code>
          <Copy label="Copy address" value={address} />
        </div>
      </li>
      <li>
        <h3>
          <a href={url} rel="noreferrer" target="_blank">
            Open {label} <ArrowUpRight size={16} />
          </a>
        </h3>
        {host === 'ChatGPT' ? (
          <>
            <p>
              Choose <strong>+ → Add custom MCP server</strong>. Name it <strong>Grademy</strong> and paste
              the address. Select <strong>OAuth</strong> and, if asked, <strong>Dynamic</strong> registration.
            </p>
            <p>
              Choose <strong>Create as a plugin</strong>, review the tools and install Grademy.
            </p>
          </>
        ) : host === 'Claude' ? (
          <p>
            Choose <strong>+ Add → Add custom connector</strong> and paste the address. Select{' '}
            <strong>OAuth</strong> and <strong>Automatic registration (DCR)</strong>, then connect.
          </p>
        ) : (
          <p>
            Under <strong>Custom apps</strong>, paste the address and follow the prompts to connect Grademy.
          </p>
        )}
        <p>Sign in to Grademy when prompted and review access.</p>
      </li>
      <li>
        <h3>
          <a href={homes[host]} target="_blank" rel="noreferrer">
            Start a new chat <ArrowUpRight size={16} />
          </a>
        </h3>
        <p>
          {host === 'Claude' ? (
            <>
              Turn on <strong>Grademy</strong> under <strong>+ → Connectors</strong>.
            </>
          ) : (
            <>
              Type <strong>@</strong> and select <strong>Grademy</strong>.
            </>
          )}{' '}
          Try “{firstMessage}”
        </p>
      </li>
    </ol>
  )
}

export function SetupGuide({
  profile,
  choice,
  compact = false,
  onSelect,
  onDone,
}: {
  onDone?: () => void
  profile?: Profile
  choice: SetupChoice
  compact?: boolean
  onSelect: (next: SetupChoice) => void
}) {
  const { host, method, plain, format } = choice
  const [openedHere, setOpenedHere] = useState(false)
  const [copiedPrompt, copied] = useState(false)
  const { portable, oauth, address, prompt } = setupFor(host, { promptOnly: plain, method })
  const notebook = host === 'NotebookLM'
  const desktop = !oauth && !portable
  const direct = oauth && !portable
  const help = !direct && (openedHere || !!choice.connect)
  const canToggle = !notebook && (oauth || host !== 'Gemini')
  const intro = portable
    ? `Paste the prompt into ${host} to study without connecting. You can save a recap in History when you finish.`
    : desktop
      ? 'Paste this prompt into an AI app on this laptop. It will guide you through connecting to your local study record.'
      : choice.connect
        ? `Already sent the prompt in ${host}? Skip to “Copy address” below to connect Grademy and keep your progress across chats.`
        : `Paste this prompt into ${host} to start a lesson. To pick up where you left off in future chats, connect Grademy once using the steps below.`
  const controls = (
    <PromptControls
      value={prompt}
      onCopied={() => {
        onSelect(choice)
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
  )
  const guide =
    direct && host !== 'NotebookLM' ? (
      <section className="inline-connection">
        <h2>Connect Grademy to {host}</h2>
        <ConnectionSteps host={host} address={address} method={method} />
      </section>
    ) : undefined
  const helpButton = useRef<HTMLButtonElement>(null)
  const returning = useRef(false)
  useEffect(() => {
    if (!help && returning.current) {
      returning.current = false
      helpButton.current?.focus()
    }
  }, [help])
  function select(next: SetupChoice) {
    onSelect(next)
    if (!compact) history.replaceState(history.state, '', setupLink(next))
  }
  function showHelp(open: boolean) {
    setOpenedHere(open)
    if (choice.connect) select({ ...choice, connect: open })
  }
  function change(fields: Partial<SetupChoice>) {
    select({ ...choice, connect: false, ...fields })
    setOpenedHere(false)
    copied(false)
  }
  return (
    <div className={'setup-guide stack' + (compact ? ' compact' : '')}>
      <div className="host-options" role="group" aria-label="Your AI">
        {assistants.map((n) => (
          <button
            key={n}
            aria-pressed={host === n}
            onClick={() => host !== n && change({ host: n, plain: false })}
          >
            <Mark name={n} />
            {n}
          </button>
        ))}
      </div>
      {help ? (
        <div className="setup-help stack">
          <button
            type="button"
            autoFocus={openedHere}
            className="textlink start"
            onClick={() => {
              returning.current = true
              showHelp(false)
            }}
          >
            <ArrowLeft size={15} /> Back to setup
          </button>
          {notebook ? (
            <>
              <h2>Bring a question back to your tutor</h2>
              <p>
                NotebookLM results don’t sync automatically. Paste the return prompt in your tutor chat with
                the question, your answer and any hints you used.
              </p>
              <Copy label="Copy return prompt" value={notebookReturn} variant="textlink" />
              <h2>Send your guide to a notebook</h2>
              <p>
                If your assistant has a NotebookLM connection, use the transfer prompt to review the guide and
                its destination before you approve the upload.
              </p>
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
              <h2>Connect on this laptop</h2>
              <div className="server-url">
                <code>{address}</code>
                <Copy label="Copy address" value={address} variant="textlink" />
              </div>
              <p>
                Choose Streamable HTTP in your desktop app and put a{' '}
                <a href="/app#connections">connection key</a> in its private bearer token field. Never paste a
                key into a chat.
              </p>
              <p>To check the connection, ask your tutor, “Which subjects can you see in Grademy?”</p>
              {canToggle && (
                <div className="setup-alternative row">
                  <button className="textlink start" onClick={() => change({ plain: true })}>
                    Use without connecting <ArrowRight size={14} />
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <h2>Save your work</h2>
              <p>
                Ask your tutor for a recap at the end of your lesson. In History, choose{' '}
                <strong>Paste a recap</strong> to review it before saving.
              </p>
            </>
          )}
          {portable && (
            <a className="textlink" href="/app#study-pass">
              One-time study pass <ArrowRight size={14} />
            </a>
          )}
          {!compact && !direct && (
            <a className="textlink" href={repo + '#run-locally'}>
              Run locally <ArrowUpRight size={14} />
            </a>
          )}
        </div>
      ) : (
        <>
          {notebook ? (
            <NotebookSteps
              format={format}
              select={(format) => change({ format })}
              onCopied={() => {
                onSelect(choice)
                count(profile, 'copy_prompt')
              }}
            />
          ) : (
            <div className="start-here" key={host + String(portable) + (method || '')}>
              {method && (
                <button
                  className="lesson-choice"
                  onClick={() => change({ method: undefined })}
                  aria-label={'Clear lesson choice, ' + lessonStarts[method][0]}
                >
                  {lessonStarts[method][0]} <X size={14} />
                </button>
              )}
              {!portable && profile ? (
                <ConnectionStatusLine
                  key={profile.id + host}
                  profile={profile}
                  host={host}
                  watch={copiedPrompt || !!choice.connect}
                  oauth={oauth}
                  intro={intro}
                  guide={guide}
                >
                  {controls}
                </ConnectionStatusLine>
              ) : (
                <>
                  <p className="setup-intro" role="status">
                    {intro}
                  </p>
                  {controls}
                  {guide}
                </>
              )}
            </div>
          )}
          <div className="setup-end apart">
            {direct ? (
              <button className="textlink" onClick={() => change({ plain: true })}>
                Use without connecting <ArrowRight size={14} />
              </button>
            ) : (
              <button ref={helpButton} type="button" className="textlink" onClick={() => showHelp(true)}>
                Setup help <ArrowRight size={14} />
              </button>
            )}
            {portable && canToggle ? (
              <button type="button" className="textlink" onClick={() => change({ plain: false })}>
                Connect instead
              </button>
            ) : (
              !compact &&
              (profile || !oauth) && (
                <a className="textlink" href={profile ? '/app#progress' : setupLink(choice, 'signup')}>
                  {profile ? 'View progress' : 'Create a free account'} <ArrowRight size={14} />
                </a>
              )
            )}
            {onDone && (
              <button className="textlink" onClick={onDone}>
                View progress <ArrowRight size={15} />
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}

export function Setup({ profile }: { profile: Profile | null }) {
  const [selected, setSelected] = useState<SetupChoice>()
  const choice = selected ?? readSetup(location.search, profile?.preferences.host)
  return (
    <div className="public public-page">
      <Header profile={profile} signIn={setupLink(choice, 'login')} />
      <main className="reading connect-page">
        <div className="public-heading">
          <h1>{choice.host === 'NotebookLM' ? 'Set up NotebookLM' : 'Connect your AI'}</h1>
          <Sketch kind="chat" />
        </div>
        <SetupGuide profile={profile || undefined} choice={choice} onSelect={setSelected} />
      </main>
      <Footer />
    </div>
  )
}

export function Page({ children, title }: { children: ReactNode; title: string }) {
  return (
    <div className="public public-page">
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
      <Page title="Help with Grademy">
        <h2>How do I start a lesson?</h2>
        <p>
          <a href="/setup">Choose your AI</a> and paste the setup prompt into a chat. Once you’re connected,
          send your tutor a question, a photo of your working or a page from your syllabus. If it has web
          access, it can also check the official syllabus for your exam board.
        </p>
        <h2>What if my AI can’t connect?</h2>
        <p>
          Choose your AI on the <a href="/setup">setup page</a> and open <strong>Setup help</strong> for
          instructions. If you prefer to study in a regular chat, select{' '}
          <strong>Use without connecting</strong> and ask your tutor for a recap at the end.
        </p>
        <h2>Why hasn’t my lesson appeared in History?</h2>
        <p>
          Check <a href="/app#connections">AI connections</a> to see whether your tutor can save work and when
          it last did so. If the lesson is missing, ask for a recap and choose <strong>Paste a recap</strong>{' '}
          in <a href="/app#history">History</a>. You’ll need a subject to save it under.
        </p>
        <h2>Can I use Google with my existing account?</h2>
        <p>
          To keep your existing subjects and progress, sign in with your usual method first. Open{' '}
          <a href="/app#security">Sign-in and security</a> and choose <strong>Link Google</strong>.
        </p>
        <h2>How do I get back into my account?</h2>
        <p>
          Try your linked Google account first. If you saved a key, choose <strong>Use a saved key</strong>{' '}
          for a passkey or a private sign-in key. If you signed in within the last 15 minutes, you can replace
          a lost key in Sign-in and security. Otherwise, keep any open session and download a backup under
          Account → Your data. Importing a backup into another account won’t restore access to the original
          account.
        </p>
        <h2>What does Grademy cost?</h2>
        <p>
          Grademy is free to use with your existing AI subscription. Your AI provider sets its own prices and
          decides which accounts can connect.
        </p>
        <h2>Can I keep my work on my own computer?</h2>
        <p>
          The <a href={repo + '/releases/latest/download/grademy-local.zip'}>laptop edition</a> stores your
          study record on your computer. You can review it offline, even if your AI needs an internet
          connection.
        </p>
        <h2 className="support-contact">Report a problem</h2>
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
        <h2>Moodle and calendars</h2>
        <p>
          If you link the browser extension, connected tutors can see recent UCL Moodle course names, headings
          and material titles from up to four open course tabs. Access to a snapshot expires after two and a
          half minutes without updates. Stop sharing from the extension or Grademy. Signing out ends the link.
        </p>
        <p>
          One-time course imports use your school token only for that request. If you choose ongoing sync, we
          encrypt the token and keep the latest course outlines, resource titles, assignment dates, submission
          status, grades and short feedback where your school allows them. Your connected tutors can read a
          selection of these details. We do not download files or submitted answers.
        </p>
        <p>
          We encrypt private calendar links. If you enable hourly Moodle calendar checks, we keep upcoming
          deadline titles and times for your tutors. You can stop these checks or disconnect a course feed
          under Timetable and assessments. Disconnecting removes the saved connection and its snapshot. It
          cannot recall information already shared with an assistant or remove work you saved separately.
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
          study periods. With your approval, tutors can save skill names, a short question description, the
          result, help used and the type of mistake. These estimates stay private to you and your connected
          tutors. A time estimate, a timer and your own report are recorded separately. Connected tutors can
          use this information to plan the next session. Sharing a class answer lets your teacher see that
          submission. Your private practice, confidence and timetable stay outside the class and family views.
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
