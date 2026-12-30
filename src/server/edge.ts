import { isIP } from 'node:net'
import { digest } from './identity'
import { json } from './http'

export type TrustedEdge = { origin: string; digest: string }

const publicPage = /^\/(?:(?:setup|privacy|terms|support|auth\/callback)\/?)?$/
const publicFile =
  /^\/(?:assets\/[\w-]+\.(?:js|css)|[\w-]+\.(?:svg|woff2)|(?:percentages|notices)\.txt|google-signin\.png|grademy(?:-moodle)?\.zip|study-push\.js|manifest\.webmanifest)$/

// These routes only read the published bundle. Build a fresh request so that
// no account, gateway or query data is passed to the static file store.
export function publicAssetRequest(request: Request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null
  const url = new URL(request.url)
  if (publicPage.test(url.pathname)) url.pathname = '/'
  else if (!publicFile.test(url.pathname)) return null
  url.search = ''
  const headers = new Headers()
  for (const name of [
    'Accept',
    'Accept-Encoding',
    'If-None-Match',
    'If-Modified-Since',
    'Range',
    'If-Range',
  ]) {
    const value = request.headers.get(name)
    if (value !== null) headers.set(name, value)
  }
  return new Request(url, { method: request.method, headers })
}

// The visitor is only a rate-limit key. Parse socket addresses without counting
// each source port separately. Never infer a port from the end of a bare IPv6 IP.
function visitorKey(value: string | null) {
  if (!value) return 'shared-gateway'
  if (value.length > 53) return null
  const bracketed = /^\[([a-f\d:.]+)\](?::(\d{1,5}))?$/i.exec(value)
  const socket = bracketed ?? /^([\d.]+):(\d{1,5})$/.exec(value)
  if (socket?.[2] && Number(socket[2]) > 65535) return null
  const host = socket?.[1] ?? value
  if (!/^[a-f\d:.]+$/i.test(host)) return null
  const family = isIP(host)
  if (family === 4 && !bracketed) return host
  if (family === 6) return new URL('https://[' + host + ']').hostname.slice(1, -1)
  return null
}

// A reverse proxy may supply one preconfigured origin and the visitor address.
// Never derive the OAuth issuer or passkey RP from caller-controlled headers.
export async function edgeRequest(request: Request, edge?: TrustedEdge) {
  const secret = request.headers.get('X-Grademy-Edge')
  if (secret === null) return { request, ip: request.headers.get('CF-Connecting-IP') || 'local' }
  if (!edge || !/^[\w-]{43}$/.test(secret) || (await digest(secret)) !== edge.digest) return null
  const target = new URL(edge.origin)
  if (target.protocol !== 'https:' || target.origin !== edge.origin) return null
  const visitor = visitorKey(request.headers.get('X-Grademy-Visitor'))
  if (!visitor) return null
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

// Keep credentials, the incoming URL and OAuth parameters out of error pages.
export function gatewayError(request: Request) {
  const message = 'Grademy couldn’t verify this connection. Please try again in a moment.'
  if (request.method !== 'GET' || !request.headers.get('Accept')?.includes('text/html'))
    return json({ error: message }, 403)
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Connection issue · Grademy</title>
<style>body{font:1.1rem/1.55 system-ui;max-width:31rem;margin:14vh auto;padding:0 1.5rem;color:#202522}a{color:inherit}</style>
<main><strong>Grademy</strong><p>${message}</p><a href="">Try again</a></main></html>`,
    {
      status: 403,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy':
          "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      },
    },
  )
}
