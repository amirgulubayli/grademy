import { portableTutor } from '../domain/tutor'
import { notebookPrompt } from '../domain/notebook'

export const repo = 'https://github.com/amirgulubayli/grademy'

type SetupOptions = {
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
  }: SetupOptions = {},
) {
  const site = new URL(origin)
  const address = site.origin + '/mcp'
  const oauth =
    worker && site.protocol === 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(site.hostname)
  const portable = promptOnly || host === 'NotebookLM' || (host === 'Gemini' && !oauth)
  if (host === 'NotebookLM') return { portable, oauth, address, prompt: notebookPrompt('Quiz') }
  if (portable) return { portable, oauth, address, prompt: portableTutor }

  const manual =
    host === 'Claude'
      ? 'Use Connectors → Add custom connector.'
      : host === 'Gemini'
        ? 'On the web, look under Settings → Connected Apps → Custom apps.'
        : host === 'ChatGPT'
          ? 'Look for Add custom MCP server at https://chatgpt.com/plugins.'
          : 'Use the remote server settings in this client.'
  const connection = oauth
    ? [
        'Connect me to grademy via MCP. If already connected, skip setup.',
        address,
        'Use Streamable HTTP and OAuth with dynamic registration. Let me sign in and approve in my browser. If you can’t start setup, walk me through it. ' +
          manual,
      ]
    : [
        'Help me connect grademy via MCP in a desktop client on this laptop.',
        address,
        'Use Streamable HTTP. I’ll enter my bearer key in the client’s credential settings. A cloud chat cannot reach localhost.',
      ]
  const prompt = [
    ...connection,
    'Never ask for credentials in chat. Call get_study_context. Only confirm access if it succeeds. Respect canSave. Ask before saving and wait for a receipt.',
    'Resume my work or ask what I’m studying. Use any notes I already shared. Ask one question at a time. If you can’t connect, continue in chat and offer a recap I can copy.',
    'Project ' + repo,
  ].join('\n')
  return { portable, oauth, address, prompt }
}
