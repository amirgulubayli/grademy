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
    body: data === undefined ? undefined : JSON.stringify(data),
  })
  const value = (await response.json().catch(() => null)) as { error?: string } | null
  if (!response.ok)
    throw new RequestError(
      response.status,
      value?.error || 'That change could not be saved. Please try again.',
    )
  return value as T
}
