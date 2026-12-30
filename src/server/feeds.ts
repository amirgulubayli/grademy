import { moodleDeadlines } from './feeds-deadlines'
import { z } from 'zod'
import { applyAcademic, previewAcademic, readAcademic } from './academic'
import { applyAcademicSchema, previewAcademicSchema } from './academic-contracts'
import { ApiError, ensure, id, json, type Context } from './http'
import { getProfile, bytesToString, digest, stringToBytes, throttle } from './identity'

export type FeedConfig = { key: string; hosts: string }
type Feed = {
  id: string
  host: string
  source: 'Moodle' | 'University'
  checked: number
  auto: number
  background?: number
  refreshed?: number
  failed?: number
  upcoming?: ReturnType<typeof moodleDeadlines>
}
export type FeedList = { feeds: Feed[]; enabled: boolean; hosts: string[] }
const input = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('subscribe'),
    source: z.enum(['Moodle', 'University']),
    auto: z.boolean().default(false),
    url: z.string().trim().min(1).max(4096),
  }),
  z.strictObject({ action: z.literal('background'), id: z.uuid(), enabled: z.boolean() }),
  z.strictObject({ action: z.literal('disconnect'), id: z.uuid() }),
  z.strictObject({ action: z.literal('refresh'), id: z.uuid() }),
  z.strictObject({
    action: z.literal('apply'),
    id: z.uuid(),
    version: z.int().nonnegative(),
    previewId: z.string().max(96),
    ticket: z.string().max(148000),
    operationId: z.uuid(),
    confirm: z.literal(true),
  }),
])
const expired = 'This review is no longer available. Refresh the feed and review it again.'
const utf8 = new TextEncoder()

// Only instance operators can grant outbound access. Do not accept a suffix,
// wildcard, IP literal, arbitrary port or a redirect to a second destination.
function allowedHosts(config?: FeedConfig) {
  if (!config || !/^[a-f0-9]{64}$/i.test(config.key)) return []
  return config.hosts
    .toLowerCase()
    .split(',')
    .map((s) => s.trim())
    .filter(
      (s) =>
        /^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,63}$/.test(s) &&
        !/\.(localhost|local|internal|lan|home|arpa|onion)$/.test(s),
    )
}
function address(raw: string, hosts: string[], origin: string) {
  const url = URL.parse(raw)
  ensure(
    url &&
      url.protocol === 'https:' &&
      hosts.includes(url.hostname) &&
      url.hostname !== new URL(origin).hostname &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.hash,
    400,
    'Choose a private HTTPS calendar link from a host approved by this instance.',
  )
  return url
}

async function seal(key: CryptoKey, scope: string, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const bytes = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: utf8.encode(scope) },
      key,
      utf8.encode(text),
    ),
  )
  // Encode on 3-byte boundaries to stay below the runtime's argument limit.
  let result = bytesToString(iv)
  for (let i = 0; i < bytes.length; i += 12000) result += bytesToString(bytes.subarray(i, i + 12000))
  return result
}

async function unseal(key: CryptoKey, scope: string, value: string) {
  try {
    const bytes = stringToBytes(value)
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: utf8.encode(scope) },
      key,
      bytes.slice(12),
    )
    return new TextDecoder().decode(plain)
  } catch {
    throw new ApiError(409, scope.startsWith('url:') ? 'Reconnect this feed with a fresh link.' : expired)
  }
}

async function download(url: URL) {
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), 8000)
  try {
    const response = await fetch(url, {
      redirect: 'manual',
      credentials: 'omit',
      cache: 'no-store',
      signal: abort.signal,
      headers: { Accept: 'text/calendar' },
    })
    ensure(
      response.status === 200 && response.body,
      502,
      'Calendar unavailable. Check the private export link. Redirects and sign-in pages are unsupported.',
    )
    const reader = response.body.getReader()
    const decoder = new TextDecoder('utf-8', { fatal: true })
    let size = 0,
      text = ''
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.byteLength
      ensure(size <= 110000, 413, 'Choose a shorter calendar feed of up to 110 KB.')
      text += decoder.decode(chunk.value, { stream: true })
    }
    text += decoder.decode()
    ensure(
      /^BEGIN:VCALENDAR\r?\n/i.test(text) && /\nEND:VCALENDAR\s*$/i.test(text),
      400,
      'Choose an iCalendar export link.',
    )
    return text
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(502, 'Calendar download failed or timed out. Check the link and try again.')
  } finally {
    clearTimeout(timer)
    abort.abort()
  }
}

export async function feedsRoute(ctx: Context, req: Request, config?: FeedConfig) {
  const {
    db,
    user: { id: owner },
    now,
  } = ctx
  const hosts = allowedHosts(config)
  if (req.method === 'GET') {
    const { results } = await db
      .prepare(
        `SELECT f.id,f.source,f.host,f.checked,f.auto,m.refreshed,m.failed,m.deadlines,m.feed IS NOT NULL AS background
FROM calendar_feeds f LEFT JOIN moodle_calendar m ON m.owner=f.owner AND m.feed=f.id WHERE f.owner=? ORDER BY f.checked DESC`,
      )
      .bind(owner)
      .all<Feed & { deadlines: string | null }>()
    return json({
      feeds: results.map(({ deadlines, ...f }) => ({ ...f, upcoming: JSON.parse(deadlines ?? '[]') })),
      enabled: !!hosts.length,
      hosts,
    } satisfies FeedList)
  }
  ensure(req.method === 'POST', 405, 'Use POST to update feeds.')
  const p = input.parse(await req.json())
  if (p.action === 'disconnect') {
    await db.prepare('DELETE FROM calendar_feeds WHERE owner=? AND id=?').bind(owner, p.id).run()
    return json({ disconnected: true })
  }
  if (p.action === 'background' && !p.enabled) {
    await db.prepare('DELETE FROM moodle_calendar WHERE owner=? AND feed=?').bind(owner, p.id).run()
    return json({ enabled: false })
  }
  ensure(config && hosts.length, 409, 'Feed access is disabled on this instance.')
  if (p.action === 'background') {
    {
      const result = await db
        .prepare(
          "INSERT OR IGNORE INTO moodle_calendar(owner,feed,due) SELECT owner,id,? FROM calendar_feeds WHERE owner=? AND id=? AND source='Moodle'",
        )
        .bind(now, owner, p.id)
        .run()
      ensure(result.meta.changes, 409, 'Refresh the list and choose an unlinked Moodle calendar.')
    }
    return json({ enabled: p.enabled })
  }
  const key = await crypto.subtle.importKey(
    'raw',
    Uint8Array.from(config.key.match(/../g)!, (x) => parseInt(x, 16)),
    'AES-GCM',
    false,
    ['encrypt', 'decrypt'],
  )
  const feedId = p.action === 'subscribe' ? id() : p.id
  const scope = owner + ':' + feedId
  const stored =
    p.action === 'subscribe'
      ? null
      : await db
          .prepare('SELECT secret,checked,source FROM calendar_feeds WHERE owner=? AND id=?')
          .bind(owner, feedId)
          .first<{ secret: string; checked: number; source: Feed['source'] }>()
  ensure(stored || p.action === 'subscribe', 404, 'Feed not found.')
  const url = address(
    p.action === 'subscribe' ? p.url : await unseal(key, 'url:' + scope, stored!.secret),
    hosts,
    ctx.origin,
  )
  const proposal = (version: number, ics: string) =>
    previewAcademicSchema.parse({
      version,
      change: { snapshot: { calendar: 'feed-' + feedId, kind: 'busy', ics } },
    })
  const reviewScope = (checked: number, version: number, previewId: string) =>
    ['review', scope, checked, version, previewId].join(':')
  if (p.action === 'apply') {
    ensure(stored && now - stored.checked <= 600000, 409, expired)
    const ics = await unseal(key, reviewScope(stored.checked, p.version, p.previewId), p.ticket)
    return json(
      await applyAcademic(
        ctx,
        applyAcademicSchema.parse({
          ...proposal(p.version, ics),
          operationId: p.operationId,
          previewId: p.previewId,
          confirm: true,
        }),
        'dashboard',
      ),
    )
  }
  await throttle(db, 'feeds:' + owner, now, 12, 60)
  const ics = await download(url)
  const source = p.action === 'subscribe' ? p.source : stored!.source
  const deadlines = source === 'Moodle' ? moodleDeadlines(ics, ctx.user.timezone, url) : []
  const state = await readAcademic(ctx)
  const preview = await previewAcademic(ctx, proposal(state.version, ics), 'dashboard')
  const ticket = preview.canApply
    ? await seal(key, reviewScope(now, preview.version, preview.previewId), ics)
    : ''
  if (p.action === 'subscribe') {
    const result = await db
      .prepare(
        `INSERT OR IGNORE INTO calendar_feeds(owner,id,source,host,secret,fingerprint,checked,auto)
      SELECT ?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM calendar_feeds WHERE owner=?) < 8`,
      )
      .bind(
        owner,
        feedId,
        p.source,
        url.hostname,
        await seal(key, 'url:' + scope, url.href),
        await digest(JSON.stringify([owner, url.href])),
        now,
        +p.auto,
        owner,
      )
      .run()
    ensure(result.meta.changes, 409, 'This feed is already connected or all eight feed slots are in use.')
  } else {
    const result = await db
      .prepare('UPDATE calendar_feeds SET checked=? WHERE owner=? AND id=? AND checked<=?')
      .bind(now, owner, feedId, now)
      .run()
    ensure(result.meta.changes, 409, expired)
  }
  if (source === 'Moodle') await storeCalendar(db, owner, feedId, now, deadlines)
  return json({ id: feedId, ticket, preview, deadlines, before: state.rules })
}

async function storeCalendar(
  db: D1Database,
  owner: string,
  feed: string,
  now: number,
  items: ReturnType<typeof moodleDeadlines>,
  claim?: number,
) {
  const deadlines = items
    .filter((d) => Date.parse(d.dueDate + 'T00:00Z') >= now - 86400000)
    .sort((a, b) => (a.dueDate + a.dueTime).localeCompare(b.dueDate + b.dueTime))
    .slice(0, 30)
  await db
    .prepare(
      'UPDATE moodle_calendar SET refreshed=?,due=?,failed=NULL,deadlines=? WHERE owner=? AND feed=? AND (refreshed IS NULL OR refreshed<=?) AND (? IS NULL OR due=?)',
    )
    .bind(now, now + 3600000, JSON.stringify(deadlines), owner, feed, now, claim ?? null, claim ?? null)
    .run()
}
export async function scheduledCalendars(
  db: D1Database,
  now: number,
  config?: FeedConfig,
  origin = 'https://grademy.io',
) {
  const hosts = allowedHosts(config)
  if (!config || !hosts.length) return
  const { results } = await db
    .prepare(
      'SELECT m.owner,m.feed,m.due,f.secret FROM moodle_calendar m JOIN calendar_feeds f ON m.owner=f.owner AND m.feed=f.id WHERE m.due<=? ORDER BY m.due LIMIT 4',
    )
    .bind(now)
    .all<{ owner: string; feed: string; due: number; secret: string }>()
  if (!results.length) return
  const key = await crypto.subtle.importKey(
    'raw',
    Uint8Array.from(config.key.match(/../g)!, (x) => parseInt(x, 16)),
    'AES-GCM',
    false,
    ['decrypt'],
  )
  await Promise.all(
    results.map(async ({ owner, feed, due, secret }) => {
      const claim = now + 900000
      const result = await db
        .prepare('UPDATE moodle_calendar SET due=? WHERE owner=? AND feed=? AND due=?')
        .bind(claim, owner, feed, due)
        .run()
      if (!result.meta.changes) return
      try {
        const user = await getProfile(db, owner)
        if (!user) return
        const url = address(await unseal(key, 'url:' + owner + ':' + feed, secret), hosts, origin)
        const items = moodleDeadlines(await download(url), user.timezone, url)
        await storeCalendar(db, owner, feed, now, items, claim)
      } catch {
        await db
          .prepare('UPDATE moodle_calendar SET failed=? WHERE owner=? AND feed=? AND due=?')
          .bind(now, owner, feed, claim)
          .run()
      }
    }),
  )
}
export async function calendarTutorContext(ctx: Context) {
  const { results } = await ctx.db
    .prepare(
      'SELECT refreshed,deadlines FROM moodle_calendar WHERE owner=? AND refreshed>=? AND failed IS NULL',
    )
    .bind(ctx.user.id, ctx.now - 7200000)
    .all<{ refreshed: number; deadlines: string }>()
  return results
    .flatMap((r) =>
      (JSON.parse(r.deadlines) as ReturnType<typeof moodleDeadlines>).map((d) => ({
        ...d,
        checked: r.refreshed,
      })),
    )
    .sort((a, b) => (a.dueDate + a.dueTime).localeCompare(b.dueDate + b.dueTime))
    .slice(0, 10)
}
