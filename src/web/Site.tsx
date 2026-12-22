import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronRight } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { Profile, Subject } from '../domain/types'
import { Doodles, Marker } from './Artwork'
import { assistants, Brand, Mark, Copy, homes, count } from './ui'
import { StudyStory } from './StudyStory'
import { repo, setupFor, notebookTransfer } from './setup'
import './site.css'

export function Header({ profile, marketing = false }: { profile?: Profile | null; marketing?: boolean }) {
  return (
    <header className="top apart">
      <Brand />
      {marketing && (
        <nav aria-label="Main">
          <a href="#how">How it works</a>
          <a href="/setup">Integrations</a>
          <a href="#faq">FAQ</a>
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
      if (!['how', 'faq', 'plan', 'try'].includes(id)) return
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
              grademy turns the AI you already use into a tutor that knows your syllabus, learns how you think
              and plans what to teach you next.
            </p>
            <div className="actions">
              <a href="/setup" className="solid coral">
                Get Started <ArrowRight size={20} />
              </a>
              <a className="outline" href={repo} target="_blank" rel="noreferrer">
                <Mark name="GitHub" /> See us on GitHub
              </a>
            </div>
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
          <section id="faq" className="faq" tabIndex={-1} aria-labelledby="faq-title">
            <h2 id="faq-title">Before you get started</h2>
            <details>
              <summary>Do I need a paid AI plan?</summary>
              <p>
                grademy is free and open source. Use the prompt in an ordinary chat or connect a compatible
                assistant. Your AI provider controls its own features and usage limits.
              </p>
            </details>
            <details>
              <summary>How does my tutor get to know me?</summary>
              <p>
                Your tutor uses the work you save. It can see where you needed a hint, which explanations you
                prefer and what you still remember a week later. If a sketch helped with one topic, it can try
                a sketch again and check whether you can solve a new problem on your own.
              </p>
            </details>
            <details>
              <summary>Will it follow my curriculum?</summary>
              <p>
                Give your tutor the course name and exam board, or share your reading list. It can check an
                official syllabus when it has web access, or work from your materials. You confirm the topics
                and dates before it saves them. That gives it a starting point for lessons, practice papers
                and revision across subjects.
              </p>
            </details>
            <details>
              <summary>How do I pick up where I left off?</summary>
              <p>
                Sign in to the same grademy account when each assistant connects. Say “Let’s get started.”
                Your tutor can open your last saved question and see the work you’ve already tried. If your
                chat can’t connect, copy a study summary from Subjects and bring back a recap.
              </p>
            </details>
            <details>
              <summary>Can I use Gemini or NotebookLM?</summary>
              <p>
                Add grademy as a Gemini custom app on eligible accounts. For NotebookLM, add a study summary
                as a source. You can bring a recap back after studying.{' '}
                <a href="/setup?ai=Gemini">See Google options</a>.
              </p>
            </details>
            <details>
              <summary>Does grademy see all my chats?</summary>
              <p>
                No. A connection can read saved study work and submit selected questions, answers and notes
                with your permission. You can revoke it from your account.{' '}
                <a href="/privacy">See what is stored.</a>
              </p>
            </details>
            <details>
              <summary>Can I run it on my laptop?</summary>
              <p>
                Yes. Run the same study tools with a local SQLite database. Remote AI services need a
                reachable HTTPS endpoint to connect.{' '}
                <a href={repo + '/releases/latest/download/grademy-local.zip'}>Download the laptop edition</a>{' '}
                or <a href={repo + '#run-locally'}>read the guide</a>.
              </p>
            </details>
          </section>
          <section className="last-action">
            <h2>Meet your tutor</h2>
            <p>Start by telling it what you’re studying. It’ll take the lead from there.</p>
            <div className="row">
              <a href="/setup" className="solid coral">
                Set up your tutor <ArrowRight size={17} />
              </a>
              <a href={repo} className="textlink" rel="noreferrer" target="_blank">
                Explore the source <ArrowUpRight size={15} />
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
  const [promptOnly, choosePlain] = useState(false)
  const [shown, show] = useState(false)
  const { portable, oauth, address, prompt } = setupFor(host, { profile, subjects, promptOnly })
  const start = profile ? '/app#progress' : '/app?intent=create&ai=' + host
  const notebook = host === 'NotebookLM'
  const canToggle = !notebook && (oauth || host !== 'Gemini')
  function change(n: string) {
    set(n)
    show(false)
    choosePlain(false)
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
      <div className="start-here" key={'start-' + host + String(portable)}>
        <p>
          {notebook
            ? 'Paste into a notebook with your course sources.'
            : 'Paste into a new ' + host + ' chat.'}
        </p>
        <div className="row">
          <Copy label="Copy the prompt" value={prompt} onCopied={() => count(profile, 'copy_prompt')} />
          <a className="textlink" href={homes[host]} target="_blank" rel="noreferrer">
            Open {host} <ArrowUpRight size={15} />
          </a>
        </div>
        <button className="textlink view-prompt" aria-expanded={shown} onClick={() => show(!shown)}>
          {shown ? 'Hide prompt' : 'View prompt'} <ChevronRight size={14} />
        </button>
        {shown && (
          <textarea
            aria-label="Suggested prompt"
            rows={7}
            readOnly
            onFocus={(e) => e.currentTarget.select()}
            value={prompt}
          />
        )}
        {oauth && !portable && (
          <small>When {host} opens grademy, sign in or create an account and approve access.</small>
        )}
      </div>
      {host === 'Gemini' && oauth && !portable && (
        <small>
          Custom apps require a US personal account, age 18+, English and History on.{' '}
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
                In grademy, open Subjects → a subject → Study summary. Review it, then copy it or download
                Markdown. In Gemini Notebook (NotebookLM), choose Add sources.
              </p>
              <p>
                If your assistant already has both MCP connections, ask it to add the approved summary as a
                source.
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
            {portable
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
        {canToggle && (
          <button
            className="textlink"
            onClick={() => {
              choosePlain(!promptOnly)
              show(false)
            }}
          >
            {promptOnly ? 'Switch to MCP setup' : 'Use a prompt without connecting'} <ArrowRight size={14} />
          </button>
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
          maintainers. Self-hosted operators control their own copies.
        </p>
        <h2>What we keep</h2>
        <p>
          Your chosen name, time zone, settings, subjects, dates, selected material, attempts, answers,
          feedback and saved diagrams support your lessons and progress. Use a nickname. We store public
          passkey details and a one-way check for your sign-in key. We don’t need an email address or a
          password for your AI account.
        </p>
        <h2>Your choices</h2>
        <p>
          Connected assistants can read your saved study record and, when authorised, write study work. They
          cannot invite people or delete your account. Only share material you’re allowed to use. Your AI
          provider handles the chat under its own policies. grademy has no automatic access to your whole
          conversation history.
        </p>
        <p>
          Sharing starts off. You can inspect access, revoke it or leave a class. A recipient can keep a copy
          of material you previously shared. We don’t use your study record for model training.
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
