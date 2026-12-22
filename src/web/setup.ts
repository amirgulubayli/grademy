import { setupPrompt } from '../domain/prompts'
import type { Profile, Subject } from '../domain/types'

export const repo = 'https://github.com/amirgulubayli/grademy'

type SetupOptions = {
  profile?: Profile
  subjects?: Subject[]
  origin?: string
  worker?: boolean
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
  }: SetupOptions = {},
) {
  const site = new URL(origin)
  const address = site.origin + '/mcp'
  const oauth =
    worker && site.protocol === 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(site.hostname)
  const portable = host === 'Gemini' || host === 'NotebookLM'
  const lesson = profile
    ? setupPrompt(profile, subjects)
    : 'Resume my unfinished question or ask what I’m studying. Let me try one question before giving a hint. Ask before saving.'
  if (portable) {
    const instructions =
      host === 'NotebookLM'
        ? 'Tutor me using my notebook sources. Cite the page or passage for each explanation. Ask one question, wait for my attempt, then explain the step I missed.'
        : lesson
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
      : host === 'ChatGPT'
        ? 'In ChatGPT, guide me through https://chatgpt.com/plugins → + → Add custom MCP server.'
        : 'Show me where to add a Streamable HTTP server in my client.'
  const connection = oauth
    ? [
        'Hey, can you set up grademy as a private MCP connection for me?',
        address,
        'Use Streamable HTTP and OAuth with dynamic registration. Start setup if you can and let me approve it. If you need me to add it manually, show me how. ' +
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
