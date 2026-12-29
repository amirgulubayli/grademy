import assert from 'node:assert/strict'
import type { TestContext } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { openLocalDatabase } from '../src/server/local-db'
import { handle } from '../src/server/app'
import type { Workspace } from '../src/domain/types'
import type { StudyOptions } from '../src/server/http'

export const op = () => crypto.randomUUID()
export function localStudy(t: TestContext, clock = '2027-01-11T12:00:00Z', options: StudyOptions = {}) {
  const db = openLocalDatabase(':memory:')
  const origin = 'https://studio.test'
  let now = Date.parse(clock)
  t.mock.method(Date, 'now', () => now)
  const advance = (ms: number) => {
    now += ms
  }
  const route = (url: URL | Request | string, init?: RequestInit) =>
    handle(new Request(url, init), {
      db,
      origin,
      options,
      ip: 'local',
      staticFile: async () => new Response(''),
    })
  const clients: Client[] = []
  t.after(async () => {
    await Promise.all(clients.map((c) => c.close()))
  })
  async function learner(name = 'Student') {
    let cookie = ''
    let account = ''
    async function api<T = Record<string, unknown>>(path: string, body?: unknown, status = 200): Promise<T> {
      const res = await route(origin + '/api/' + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          origin,
          cookie,
          'X-Grademy': '1',
          'Content-Type': 'application/json',
          ...(account ? { 'X-Grademy-Account': account } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie')!.split(';')[0]
      const data = (await res.json()) as T
      assert.equal(res.status, status, path + ' ' + String((data as { error?: string }).error || ''))
      return data
    }
    const web = () => api<Workspace>('workspace')
    const { key: signInKey } = await api('auth/create', { name, timezone: 'Europe/London', adult: true })
    account = (await web()).profile.id
    async function connect(label: string, canWrite = true) {
      const { key } = await api('connections/key', { label, canWrite })
      const client = new Client({ name: label, version: '1.0.0' })
      clients.push(client)
      await client.connect(
        new StreamableHTTPClientTransport(new URL(origin + '/mcp'), {
          fetch: route as typeof fetch,
          requestInit: { headers: { Authorization: 'Bearer ' + key } },
        }),
      )
      return async <T = Record<string, unknown>>(
        name: string,
        args: Record<string, unknown> = {},
        fails = false,
      ) => {
        advance(100)
        const result = await client.callTool({ name, arguments: args })
        assert.equal(
          !!result.isError,
          fails,
          name + ' ' + (result.isError ? JSON.stringify(result.content).slice(0, 280) : 'unexpected success'),
        )
        return result.structuredContent as T
      }
    }
    async function signInAgain() {
      await api('auth/logout', {})
      await api('auth/key', { key: signInKey })
    }
    return { api, web, connect, account, signInAgain }
  }
  return { db, origin, learner, route, advance, now: () => now }
}
