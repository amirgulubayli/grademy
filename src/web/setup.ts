import { portableTutor } from '../domain/tutor'
import { notebookFormats, notebookPrompt, type NotebookFormat } from '../domain/notebook'

export const repo = 'https://github.com/amirgulubayli/grademy'

// Only these public lesson choices can travel from a landing-page example into a prompt.
export const lessonStarts = {
  recall: ['Active recall', 'Ask one closed-book question. Wait for my answer before offering help.'],
  connect: ['Connect the dots', 'Ask me to connect a new idea to one I know, then check the link.'],
  draw: ['Draw it', 'Sketch a labelled diagram. Ask me to predict what changes.'],
  worked: ['Worked example', 'Model one step, then leave the next step for me to try.'],
  diagnose: ['Spot the error', 'Show a plausible mistake. Let me find and fix it before you explain.'],
  explain: ['Teach it back', 'Ask me to explain the idea in my words. Probe one gap in my explanation.'],
  apply: ['Apply it', 'Give me a new situation and ask which approach fits and why.'],
  exam: ['Exam question', 'Write an original exam-style question. Hide the mark scheme until I try.'],
} as const

export type LessonStart = keyof typeof lessonStarts

export function lessonStart(value?: string | null): LessonStart | undefined {
  return value && Object.hasOwn(lessonStarts, value) ? (value as LessonStart) : undefined
}

export const assistants = ['ChatGPT', 'Claude', 'Gemini', 'NotebookLM'] as const
export type SetupChoice = {
  host: (typeof assistants)[number]
  method?: LessonStart
  format: NotebookFormat
  plain: boolean
  connect?: boolean
}

// Keep the same starting point through sign-in. Never forward a return URL,
// a pasted answer, the clipboard state or a claim that access was granted.
export function readSetup(search: string, preferred?: string): SetupChoice {
  const params = new URLSearchParams(search)
  const host =
    assistants.find((a) => a === params.get('ai')) ?? assistants.find((a) => a === preferred) ?? 'ChatGPT'
  const format = params.get('format')
  const plain = host !== 'NotebookLM' && params.get('mode') === 'chat'
  return {
    host,
    method: lessonStart(params.get('method')),
    format: format && Object.hasOwn(notebookFormats, format) ? (format as NotebookFormat) : 'Quiz',
    plain,
    ...(host !== 'NotebookLM' && !plain && params.get('step') === 'connect' && { connect: true }),
  }
}

export function setupLink(choice: SetupChoice, route: 'setup' | 'login' | 'signup' = 'setup') {
  const params = new URLSearchParams()
  if (route === 'signup') params.set('intent', 'create')
  if (route !== 'setup') params.set('setup', '1')
  params.set('ai', choice.host)
  if (choice.host === 'NotebookLM') {
    if (choice.format !== 'Quiz') params.set('format', choice.format)
  } else {
    if (choice.method) params.set('method', choice.method)
    if (choice.plain) params.set('mode', 'chat')
    else if (choice.connect) params.set('step', 'connect')
  }
  return (route === 'setup' ? '/setup?' : '/app?') + params.toString()
}

type SetupOptions = {
  method?: string
  origin?: string
  worker?: boolean
  promptOnly?: boolean
}

// The assistant reads the course and teaching instructions over MCP after consent.
// The clipboard never needs an account ID, subject, invite, callback or secret.
export function setupFor(
  host: string,
  {
    origin = location.origin,
    worker = import.meta.env.MODE === 'worker',
    promptOnly = false,
    method,
  }: SetupOptions = {},
) {
  const site = new URL(origin)
  const address = site.origin + '/mcp'
  const oauth =
    worker && site.protocol === 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(site.hostname)
  const portable = promptOnly || host === 'NotebookLM' || (host === 'Gemini' && !oauth)
  if (host === 'NotebookLM') return { portable, oauth, address, prompt: notebookPrompt('Quiz') }
  const choice = lessonStart(method)
  const first = choice ? lessonStarts[choice][1] : ''
  if (portable) return { portable, oauth, address, prompt: [portableTutor, first].filter(Boolean).join('\n') }

  // A chat without tools needs one working link. Putting the configuration
  // alongside that link encourages assistants to repeat it as a checklist.
  const selected = assistants.find((a) => a === host)
  if (oauth && selected) {
    const guide =
      site.origin + setupLink({ host: selected, method: choice, format: 'Quiz', plain: false, connect: true })
    const prompt = [
      'Help me study with Grademy. If you don’t have the get_study_context tool, reply with just the next two lines and no introduction.',
      `[Connect Grademy to ${selected}](${guide}) to keep your progress across chats.`,
      'To start here without saving, tell me what you’re studying.',
      [
        'If you have the tool, call it first. If it fails, use the same two lines. Never invent progress or ask for credentials. On success, suggest one next step or ask what I’m studying. Ask before saving.',
        first || 'Once I give a topic, start with one question. Skip menus and setup.',
      ].join(' '),
    ].join('\n\n')
    return { portable, oauth, address, prompt }
  }

  const prompt = [
    oauth
      ? 'Help me connect Grademy in this client.'
      : 'Help me connect Grademy in a desktop client on this laptop.',
    address,
    oauth
      ? 'Use Streamable HTTP and OAuth. Let me review access in my browser.'
      : 'Use Streamable HTTP. I’ll enter my bearer key in the client’s credential settings. A cloud chat cannot reach localhost.',
    'Never ask for credentials. Call get_study_context. Only confirm access if it succeeds. Respect canSave. Ask before saving and wait for a receipt.',
    'Use get_lesson_plan to suggest one next step, or ask what I’m studying.',
    first || 'Ask one question at a time. Check later without hints.',
    'If you can’t connect, continue in chat and offer a recap I can copy.',
  ].join('\n')
  return { portable, oauth, address, prompt }
}
