import { digest } from './identity'

export type TrustedEdge = { origin: string; digest: string }

// A reverse proxy may supply one preconfigured origin and the visitor address.
// Never derive the OAuth issuer or passkey RP from caller-controlled headers.
export async function edgeRequest(request: Request, edge?: TrustedEdge) {
  const secret = request.headers.get('X-Grademy-Edge')
  if (secret === null) return { request, ip: request.headers.get('CF-Connecting-IP') || 'local' }
  const visitor = request.headers.get('X-Grademy-Visitor') || ''
  if (
    !edge ||
    !/^[\w-]{43}$/.test(secret) ||
    !/^[a-fA-F0-9:.]{2,45}$/.test(visitor) ||
    (await digest(secret)) !== edge.digest
  )
    return null
  const target = new URL(edge.origin)
  if (target.protocol !== 'https:' || target.origin !== edge.origin) return null
  const original = new URL(request.url)
  target.pathname = original.pathname
  target.search = original.search
  const forwarded = new Request(target.href, request)
  for (const field of [
    'X-Grademy-Edge',
    'X-Grademy-Visitor',
    'Forwarded',
    'X-Forwarded-Host',
    'X-Forwarded-For',
    'X-Forwarded-Proto',
  ])
    forwarded.headers.delete(field)
  return { request: forwarded, ip: visitor }
}
