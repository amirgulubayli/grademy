let activeAccount = ''
export function selectAccount(id: string) {
  activeAccount = id
}
export class RequestError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
// Wake other tabs without putting study data, names or account IDs in the message.
export function listenForChanges(check: () => void) {
  try {
    const channel = new BroadcastChannel('grademy-refresh')
    channel.onmessage = () => check()
    return () => channel.close()
  } catch {
    // Browsers without storage access still check on a timer and on focus.
    return () => {}
  }
}
function notifyTabs() {
  try {
    const channel = new BroadcastChannel('grademy-refresh')
    channel.postMessage('refresh')
    channel.close()
  } catch {
    // A blocked channel must never change the outcome of a save.
  }
}
export async function api<T = unknown>(
  path: string,
  data?: unknown,
  method = data === undefined ? 'GET' : 'POST',
): Promise<T> {
  if (!path.startsWith('/api/')) throw new Error('Expected a local API route')
  const response = await fetch(path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Grademy': '1',
      ...(activeAccount ? { 'X-Grademy-Account': activeAccount } : {}),
    },
    credentials: 'same-origin',
    cache: 'no-store',
    ...((path === '/api/connections' ||
      path === '/api/sync' ||
      path === '/api/sharing' ||
      path === '/api/workspace') &&
    method === 'GET' &&
    typeof AbortSignal.timeout === 'function'
      ? { signal: AbortSignal.timeout(20000) }
      : {}),
    body: data === undefined ? undefined : JSON.stringify(data),
  })
  const value = (await response.json().catch(() => null)) as { error?: string } | null
  if (!response.ok)
    throw new RequestError(
      response.status,
      value?.error || 'That change could not be saved. Please try again.',
    )
  if (
    method === 'POST' &&
    /^\/api\/(schedule$|course\/apply|study\/|profile$|papers|paper-practice$|paper-review$|import$|sharing$|effort$|checkins$|placement$|academic\/apply$)/.test(
      path,
    )
  ) {
    const input = data as { action?: string; confirm?: boolean } | undefined
    if (
      (path !== '/api/import' || input?.confirm) &&
      (path !== '/api/sharing' || !['preview', 'inspect'].includes(input?.action || ''))
    )
      notifyTabs()
  }
  return value as T
}
