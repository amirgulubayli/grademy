import { setupPrompt } from '../domain/prompts'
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
  if (portable) {
    const instructions =
      host === 'NotebookLM'
        ? 'Tutor me using my notebook sources. Cite the page or passage for each explanation. Ask one question, wait for my attempt, then explain the step I missed.'
        : 'Be my grademy tutor. Ask what I’m studying, then give me one question at a time. Wait for my attempt before helping. Check what I remember with a new question.'
    return {
      portable,
      oauth,
      address,
      prompt:
        instructions +
        '\nKeep this session in chat. Finish with a short summary I can copy to grademy including my topic, attempt, hints and next unanswered question.',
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
    'Never ask for credentials in chat. If already connected, skip setup. Only confirm access after get_study_context succeeds. If unavailable, offer a lesson without syncing.',
    'The source is at ' + repo,
    lesson,
  ].join('\n')
  return { portable, oauth, address, prompt }
}

export const notebookTransfer =
  'Help me add my grademy progress to a Gemini Notebook. Ask me to pick one subject. Use get_study_brief for that subject and show me the exact summary before sharing. If you have the Gemini Notebook MCP tools, let me choose the notebook. Only after my approval, create a new Markdown source using create_source. Do not replace an existing source or send other work. If either connection is unavailable, guide me through Subjects → Study summary → Download Markdown in grademy, then Add sources in my notebook. Never ask for credentials in chat.'
