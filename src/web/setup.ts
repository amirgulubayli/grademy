import { notebookPrompt } from '../domain/notebook'
import { setupPrompt, studyMethods } from '../domain/prompts'
import type { Profile, Subject } from '../domain/types'

export const repo = 'https://github.com/amirgulubayli/grademy'

type SetupOptions = {
  profile?: Profile
  subjects?: Subject[]
  origin?: string
  worker?: boolean
  promptOnly?: boolean
}

// Keep the server address independent of invite fragments, OAuth parameters and learner data.
// Only the Worker ships OAuth. A laptop behind an HTTPS proxy still uses a private connection key.
export function setupFor(
  host: string,
  {
    profile,
    subjects = [],
    origin = location.origin,
    worker = import.meta.env.MODE === 'worker',
    promptOnly = false,
  }: SetupOptions = {},
) {
  const site = new URL(origin)
  const address = site.origin + '/mcp'
  const oauth =
    worker && site.protocol === 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(site.hostname)
  const portable = promptOnly || host === 'NotebookLM' || (host === 'Gemini' && !oauth)
  const lesson = profile
    ? setupPrompt(profile, subjects)
    : 'Be my grademy tutor. Use my saved work, syllabus and deadlines to choose where to begin. Explain the choice in one sentence, then resume my unfinished question or start one new one. If I’m new, ask what I’m studying, check the course against my materials or an official syllabus if available, and confirm it with me. Follow my working, try a different explanation when I’m stuck and check the idea later without hints. Ask before saving.'
  if (host === 'NotebookLM') return { portable, oauth, address, prompt: notebookPrompt('Quiz') }
  if (portable) {
    const instructions =
      'Be my grademy tutor. Ask what I’m studying if you don’t already know. Start with one useful question and wait for my attempt. Ask about my method before giving a hint. If I get stuck, change the explanation and check again with a new example.'
    return {
      portable,
      oauth,
      address,
      prompt:
        instructions +
        '\n' +
        studyMethods +
        '\nKeep this session in chat. Finish with one editable summary I can copy to grademy including my topic, first attempt, hints, revised answer, how we practised, any feedback I volunteered and my next unanswered question. Leave out private details and solutions to the next question.',
    }
  }
  const manual =
    host === 'Claude'
      ? 'In Claude, guide me through Connectors → + Add → Add custom connector.'
      : host === 'Gemini'
        ? 'In Gemini on the web, use Settings → Connected Apps → Custom apps. If this option is unavailable, teach in chat and finish with a short summary I can copy into grademy, including the topic, my attempt, hints and next unanswered question.'
        : host === 'ChatGPT'
          ? 'In ChatGPT, guide me through https://chatgpt.com/plugins → + → Add custom MCP server.'
          : 'Show me where to add a Streamable HTTP server in my client.'
  const connection = oauth
    ? [
        'Hey, can you set up grademy as a private MCP connection for me?',
        address,
        'Use Streamable HTTP and OAuth with dynamic registration. Start setup if you can and let me sign in to grademy and approve it in the browser. Otherwise show me the steps. ' +
          manual,
      ]
    : [
        'Hey, can you help me set up grademy as a local MCP server in a desktop client on my laptop?',
        address,
        'Use Streamable HTTP. Show me where to enter a private bearer token in the client’s credential settings. A cloud chat cannot reach localhost.',
      ]
  const prompt = [
    ...connection,
    'Never ask for credentials in chat. If already connected, skip setup. Only confirm access after get_study_context succeeds. Tell me whether canSave is true. If this chat already contains a lesson, offer to save the topic, what I tried, any help and my next step without repeating setup. Ask before writing. Say saved only after a successful receipt. If unavailable, continue here and offer a short editable handover with the next unanswered question.',
    'The source is at ' + repo,
    lesson,
    ...(profile ? [] : [studyMethods]),
  ].join('\n')
  return { portable, oauth, address, prompt }
}
