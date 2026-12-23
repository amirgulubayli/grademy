import { OAuthAuthorizationServer } from '@cloudflare/workers-oauth-provider'
import { z } from 'zod'
import { ensure, ApiError, json } from './http'

const scopes = ['study:read', 'study:write', 'offline_access']
type OAuthProps = { host: string; statusId?: string }
type Storage = { OAUTH_KV: KVNamespace }

/** Use the same primary as study records so a revoked grant disappears immediately.
 * These are the JSON/text operations used by workers-oauth-provider. */
function store(db: D1Database) {
  return {
    async get(name: string, options?: { type?: string } | string) {
      const row = await db
        .prepare('SELECT value FROM oauth_store WHERE name=? AND (expires IS NULL OR expires>?)')
        .bind(name, Date.now())
        .first<{ value: string }>()
      if (!row) return null
      return (typeof options === 'string' ? options : options?.type) === 'json'
        ? JSON.parse(row.value)
        : row.value
    },
    async put(
      name: string,
      value: string,
      options?: { expiration?: number; expirationTtl?: number; metadata?: unknown },
    ) {
      if (typeof value !== 'string') throw new TypeError('Expected text')
      const expires = options?.expiration
        ? options.expiration * 1000
        : options?.expirationTtl
          ? Date.now() + options.expirationTtl * 1000
          : null
      await db
        .prepare(
          'INSERT INTO oauth_store(name,value,expires,metadata) VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value,expires=excluded.expires,metadata=excluded.metadata',
        )
        .bind(name, value, expires, options?.metadata ? JSON.stringify(options.metadata) : null)
        .run()
    },
    async delete(name: string) {
      await db.prepare('DELETE FROM oauth_store WHERE name=?').bind(name).run()
    },
    async list(options: { prefix?: string; cursor?: string; limit?: number } = {}) {
      const size = Math.min(1000, options.limit || 1000)
      const prefix = options.prefix || ''
      const { results } = await db
        .prepare(
          'SELECT name,metadata,expires FROM oauth_store WHERE name>? AND name>=? AND name<? AND (expires IS NULL OR expires>?) ORDER BY name LIMIT ?',
        )
        .bind(options.cursor || '', prefix, prefix + '\uffff', Date.now(), size + 1)
        .all<{ name: string; metadata: string | null; expires: number | null }>()
      const keys = results.slice(0, size).map((k) => ({
        name: k.name,
        metadata: k.metadata ? JSON.parse(k.metadata) : undefined,
        expiration: k.expires ? Math.ceil(k.expires / 1000) : undefined,
      }))
      return results.length <= size
        ? { keys, list_complete: true }
        : { keys, list_complete: false, cursor: keys.at(-1)!.name }
    },
  } as unknown as KVNamespace
}

function withCookies(body: unknown, headers: Headers) {
  const response = json(body)
  for (const cookie of headers.getSetCookie()) response.headers.append('Set-Cookie', cookie)
  return response
}

function providerName(uri: string) {
  const host = new URL(uri).hostname.toLowerCase()
  if (['chatgpt.com', 'chat.openai.com', 'platform.openai.com', 'auth.openai.com'].includes(host))
    return 'ChatGPT'
  if (['claude.ai', 'claude.com'].includes(host)) return 'Claude'
  if (host === 'gemini.google.com') return 'Gemini'
  // Google's account linking callback is shared across products. Surface the actual return host at consent.
  if (host === 'oauth-redirect.googleusercontent.com') return 'Google Connected Apps'
  return 'Connected assistant'
}

export function oauth(origin: string, db: D1Database, execution: ExecutionContext) {
  const resource = origin + '/mcp'
  const env = { OAUTH_KV: store(db) }
  const auth = new OAuthAuthorizationServer<Storage>({
    issuer: origin,
    resources: [resource],
    defaultResource: resource,
    scopesSupported: scopes,
    authorizeEndpoint: '/authorize',
    tokenEndpoint: '/oauth/token',
    clientRegistrationEndpoint: '/oauth/register',
    accessTokenTTL: 3600,
    refreshTokenTTL: 90 * 86400,
    refreshTokenIdleTTL: 30 * 86400,
    clientRegistrationTTL: 180 * 86400,
    allowTokenExchangeGrant: false,
    clientIdMetadataDocumentEnabled: false,
    allowPrivateUseRedirectUris: false,
    clientRegistrationCallback: ({ clientMetadata: m }) => {
      if (
        !Array.isArray(m.redirect_uris) ||
        m.redirect_uris.length > 10 ||
        (typeof m.client_name === 'string' && m.client_name.length > 128)
      ) {
        return {
          code: 'invalid_client_metadata',
          description: 'Supply a short client name and at most ten redirects.',
        }
      }
    },
  })
  const api = auth.getOAuthApi(env)
  return {
    route: (request: Request) => auth.fetch(request, env, execution),
    async validate(token: string) {
      const access = await auth.validateToken<OAuthProps>(resource, token, env).catch(() => null)
      if (!access || !access.scope.includes('study:read')) return null
      return {
        owner: access.userId,
        host: access.props.host,
        canWrite: access.scope.includes('study:write'),
        connection: access.props.statusId ? 'oauth:' + access.props.statusId : undefined,
      }
    },
    async offer(input: unknown) {
      const { search } = z.object({ search: z.string().startsWith('?').max(8192) }).parse(input)
      try {
        const request = await api.parseAuthRequest(new Request(origin + '/authorize' + search))
        ensure(
          request.codeChallenge && request.codeChallengeMethod === 'S256',
          400,
          'The connection must use PKCE with S256.',
        )
        if (!request.scope.length) request.scope = ['study:read']
        ensure(
          request.scope.includes('study:read') && request.scope.every((s) => scopes.includes(s)),
          400,
          'The assistant requested an unavailable permission.',
        )
        const { clientName, redirectHost, redirectIsLoopback, scope } = await api.describeConsent(request)
        const flow = await api.beginConsent(request)
        return withCookies(
          { clientName, redirectHost, redirectIsLoopback, scope, handle: flow.handle },
          flow.headers,
        )
      } catch (e) {
        if (e instanceof ApiError) throw e
        throw new ApiError(400, 'This connection link is invalid. Start again in your AI tool.')
      }
    },
    async decide(req: Request, owner: string, input: unknown) {
      const { handle, allow } = z
        .object({ handle: z.string().min(1).max(20000), allow: z.boolean() })
        .parse(input)
      try {
        if (!allow) {
          const denied = await api.denyConsent(req, handle)
          return withCookies({ redirect: denied.redirectTo }, denied.headers)
        }
        const decision = await api.approveConsent(req, handle)
        const request = decision.request
        const host = providerName(request.redirectUri)
        // Independent grants to one client must never share an activity indicator.
        const statusId = crypto.randomUUID()
        const result = await api.completeAuthorization({
          request,
          userId: owner,
          scope: request.scope,
          metadata: { host, domain: new URL(request.redirectUri).hostname, statusId },
          props: { host, statusId },
          revokeExistingGrants: false,
        })
        return withCookies({ redirect: result.redirectTo }, decision.headers)
      } catch {
        throw new ApiError(400, 'The connection request expired. Reopen it from your assistant.')
      }
    },
    async list(owner: string) {
      const grants = await api.listUserGrants(owner, { limit: 100 })
      return grants.items.map((g) => ({
        id: g.id,
        scope: g.scope,
        host: g.metadata?.host || 'Connected assistant',
        statusId: g.metadata?.statusId as string | undefined,
        domain: g.metadata?.domain,
        createdAt: g.createdAt,
      }))
    },
    async revoke(owner: string, grantId: string) {
      ensure(/^[A-Za-z0-9_-]{1,256}$/.test(grantId), 400, 'Invalid connection.')
      await api.revokeGrant(grantId, owner)
      return json({ ok: true })
    },
  }
}
export type OAuth = ReturnType<typeof oauth>
