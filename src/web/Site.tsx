import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronRight } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { Profile, Subject } from '../domain/types'
import { Doodles, Marker } from './Artwork'
import { assistants, Brand, Mark, Copy, Prompt, homes } from './ui'
import { repo, setupFor } from './setup'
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
              One personal tutor across your favourite AI tools. <br />
              Keep your lessons, deadlines and progress together.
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
          <section id="how" className="example">
            <h2>One lesson, two conversations.</h2>
            <div className="conversation">
              <div>
                <small>Monday · In ChatGPT</small>
                <blockquote>“I can draw a tangent. How do I find its gradient?”</blockquote>
                <p>You work through an example with a hint.</p>
              </div>
              <svg
                viewBox="0 0 104 50"
                aria-hidden="true"
                fill="none"
                stroke="var(--coral)"
                strokeLinecap="round"
                strokeWidth="2.6"
              >
                <path d="M4 41Q22 -2 44 22Q53 39 42 39C29 39 39 -8 93 38" strokeDasharray="6 5" />
                <path d="M79 36L96 42L93 26" />
              </svg>
              <div>
                <small>Thursday · In Claude</small>
                <blockquote>“Let’s try a new curve. Can you find the gradient on your own?”</blockquote>
                <p>Your tutor picks up the saved question and checks what you remember.</p>
              </div>
            </div>
            <a className="textlink" href="/setup">
              See how to switch assistants <ArrowRight size={16} />
            </a>
          </section>
          <section id="faq" className="faq">
            <h2>Before you get started</h2>
            <details>
              <summary>Do I need a paid AI plan?</summary>
              <p>
                grademy is free and open source. Use the prompt in an ordinary chat or connect a compatible
                assistant. Your AI provider controls its own features and usage limits.
              </p>
            </details>
            <details>
              <summary>How do I pick up where I left off?</summary>
              <p>
                Connect each supported assistant to the same grademy account and ask it to check your latest
                work. In a chat without a connection, copy a handover from History. You decide what to bring
                across.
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
  const { portable, oauth, address, prompt } = setupFor(host, { profile, subjects })
  return (
    <div className={'setup-guide stack' + (compact ? ' compact' : '')}>
      <div className="host-options" aria-label="Your AI">
        {assistants.map((n) => (
          <button key={n} aria-pressed={host === n} onClick={() => set(n)}>
            <Mark name={n} />
            {n}
          </button>
        ))}
      </div>
      <div className="step">
        <span>1</span>
        <div className="stack">
          <h3>{portable ? 'Try the tutor in ' + host : 'Paste this into ' + host}</h3>
          {portable ? (
            <p>
              Copy the prompt into {host === 'NotebookLM' ? 'a notebook with your sources' : 'a new chat'}.
              Tell it what you’re studying and how much time you have.
            </p>
          ) : oauth ? (
            <p>
              Copy the prompt and send it in a new chat. It includes the grademy MCP address. Your assistant
              can guide you through setup. You approve access yourself.
            </p>
          ) : (
            <p>
              Ask {host} to help you connect a desktop MCP client to this laptop. Cloud chats can’t reach
              localhost.
            </p>
          )}
          <Prompt profile={profile} host={host} value={prompt} />
        </div>
      </div>
      <div className="step">
        <span>2</span>
        <div className="stack">
          <h3>
            {portable
              ? 'Carry your work between chats'
              : oauth
                ? 'Approve the connection'
                : 'Connect on your laptop'}
          </h3>
          {!profile && (
            <p>
              <a href={'/app?intent=create&ai=' + host}>Create your free account</a> or{' '}
              <a href="/app">sign in</a> to save your progress.
            </p>
          )}
          {portable ? (
            <p>
              {host} works here with a copied prompt. At the end of the session, ask for the topic, your
              answer, any hints and the next question. Save the summary from History. You can copy it to your
              next chat at any time.
            </p>
          ) : !oauth ? (
            <p>
              This is a local installation. Create a connection key in Account → AI connections. Use the
              address below with a desktop MCP client that accepts a bearer token. Keep the key out of chat.
            </p>
          ) : host === 'Claude' ? (
            <p>
              If you need to add it yourself, open Claude’s <b>Connectors</b> and choose{' '}
              <b>+ Add → Add custom connector</b>. Paste the address below and check the name is grademy.
              Choose OAuth with automatic registration (DCR). Sign in to grademy and review the permissions.
            </p>
          ) : (
            <>
              <p>
                If you need to add it yourself, open{' '}
                <a href="https://chatgpt.com/plugins" rel="noreferrer" target="_blank">
                  ChatGPT Plugins
                </a>{' '}
                and choose <b>+ → Add custom MCP server</b>. Name it grademy, describe it as a personal study
                tutor and paste the address below. Choose OAuth with dynamic registration.
              </p>
              <p>
                Review the warning, choose <b>Create as a plugin</b> and check the tools. Install it for
                yourself, then select <b>@grademy</b> in a new chat. Sign in to grademy when prompted and
                review access.
              </p>
              <small>
                Custom servers depend on your account and workspace. If the option is missing, try a lesson
                and save the summary in History.
              </small>
            </>
          )}
          {!portable && (
            <div className="server-url">
              <code>{address}</code>
              <Copy label="Copy address" value={address} />
            </div>
          )}
          {!portable && (
            <p>
              Ask “Use grademy to check my subjects.” Look for a successful <b>get_study_context</b> call. A
              new account can return an empty list.
            </p>
          )}
        </div>
      </div>
      <div className="step">
        <span>3</span>
        <div className="stack">
          <h3>Say “Go, let’s get started.”</h3>
          <p>
            The tutor picks an approach for the task, from worked examples to diagrams, recall or exam
            questions. Tell it when you need a different explanation. It uses the tools your assistant makes
            available.
          </p>
          <p>
            Ask for one project per subject and chats for lessons, practice and revision. Where a project
            needs to be created manually, your tutor can give you the names and instructions to paste in.
          </p>
          <small>
            Save only what you want to keep. A connected session can resume on another device after the
            assistant confirms a save.
          </small>
        </div>
      </div>
      {!compact && (
        <div className="row">
          <a className="solid" href={profile ? '/app#progress' : '/app?intent=create&ai=' + host}>
            {profile ? 'Open Progress' : 'Create a free account'}
            <ArrowRight size={16} />
          </a>
          <a className="textlink" href={repo + '#run-locally'}>
            Run it yourself <ArrowUpRight size={16} />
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
        <p className="dim">Start in the AI you already use. You can add another one later.</p>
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
        <h2>Operating the service</h2>
        <p>
          Cloudflare runs the hosted application and database. Essential cookies keep you signed in and secure
          connection requests. The service processes network addresses for delivery and short-term abuse
          prevention. We use time-limited rate counters. Optional analytics are off by default. If enabled,
          weekly totals count actions such as copying a prompt or completing a check. Those counters contain
          no account identifiers, answers or subject names.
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
