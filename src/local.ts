import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, extname, sep } from 'node:path'
import { openLocalDatabase } from './server/local-db'
import { handle, maxBody } from './server/app'
import { clearExpired } from './server/identity'
import { scheduledMoodleSync } from './server/moodle-sync'
import { scheduledCalendars } from './server/feeds'
import { runCheckIns } from './server/checkin-dispatch'
import { pushConfig } from './server/push'
import { studyOptions } from './server/study-options'

const host = process.env.GRADEMY_BIND || '127.0.0.1'
const port = Number(process.env.PORT || 4173)
const origin = new URL(process.env.GRADEMY_ORIGIN || 'http://' + host + ':' + port).origin
const allowed = new URL(origin)
if (allowed.protocol !== 'https:' && !['127.0.0.1', 'localhost', '[::1]'].includes(allowed.hostname)) {
  throw new Error('Use a loopback address or set GRADEMY_ORIGIN to your public HTTPS URL.')
}
const root = resolve('dist')
const db = openLocalDatabase(process.env.GRADEMY_DATABASE || 'data/grademy.sqlite')
const push = pushConfig(process.env)
const study = studyOptions(process.env)
const mime: Record<string, string> = {
  '.js': 'text/javascript;charset=utf-8',
  '.html': 'text/html;charset=utf-8',
  '.css': 'text/css;charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.zip': 'application/zip',
  '.txt': 'text/plain;charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
}
async function staticFile(r: Request) {
  const path = decodeURIComponent(new URL(r.url).pathname)
  const file = resolve(root, '.' + (extname(path) ? path : '/index.html'))
  if (!file.startsWith(root + sep) || !mime[extname(file)])
    return new Response('Missing file', { status: 404 })
  try {
    return new Response(new Uint8Array(await readFile(file)), {
      headers: { 'Content-Type': mime[extname(file)] },
    })
  } catch {
    return new Response('Run npm run build first.', { status: 404 })
  }
}
await clearExpired(db, Date.now())
const server = createServer(async (req, res) => {
  try {
    if (
      req.headers.host !== allowed.host ||
      !req.url?.startsWith('/') ||
      new URL(req.url, origin).origin !== origin
    ) {
      res.writeHead(403).end()
      return
    }
    const blocks: Buffer[] = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > (req.url === '/api/import' ? 3_000_000 : maxBody)) {
        res.writeHead(413).end()
        return
      }
      blocks.push(chunk)
    }
    const headers = new Headers()
    for (const [key, value] of Object.entries(req.headers)) {
      if (typeof value === 'string') headers.set(key, value)
      else if (value) for (const s of value) headers.append(key, s)
    }
    const request = new Request(new URL(req.url, origin), {
      method: req.method,
      headers,
      body: size ? new Uint8Array(Buffer.concat(blocks)) : undefined,
    })
    const response = await handle(request, {
      options: study,
      lti: process.env.GRADEMY_LTI,
      moodleHosts: process.env.GRADEMY_MOODLE_HOSTS,
      feeds:
        process.env.GRADEMY_FEED_KEY && process.env.GRADEMY_FEED_HOSTS
          ? { key: process.env.GRADEMY_FEED_KEY, hosts: process.env.GRADEMY_FEED_HOSTS }
          : undefined,
      push,
      db,
      origin,
      ip: req.socket.remoteAddress || 'local',
      staticFile,
      background: (p) => void p.catch(() => {}),
    })
    res.statusCode = response.status
    response.headers.forEach((v, k) => {
      if (k !== 'set-cookie') res.setHeader(k, v)
    })
    const cookies = response.headers.getSetCookie()
    if (cookies.length) res.setHeader('Set-Cookie', cookies)
    res.end(Buffer.from(await response.arrayBuffer()))
  } catch {
    res.writeHead(400).end('Could not read the request.')
  }
})
server.listen(port, host, () => console.log('grademy listening at ' + origin))
// Opt-in only. An always-running local instance uses the same bounded due queue as the Worker.
const feeds =
  process.env.GRADEMY_FEED_KEY && process.env.GRADEMY_FEED_HOSTS
    ? { key: process.env.GRADEMY_FEED_KEY, hosts: process.env.GRADEMY_FEED_HOSTS }
    : undefined
if (push || feeds) {
  let busy = false
  const tick = async () => {
    if (busy) return
    busy = true
    try {
      if (feeds)
        await Promise.all([
          scheduledMoodleSync(db, Date.now(), process.env.GRADEMY_MOODLE_HOSTS, feeds.key),
          scheduledCalendars(db, Date.now(), feeds, origin),
        ])
      if (!push) return
      const summary = await runCheckIns(db, push, { study })
      if (summary.errors) console.warn('Study checks needing another read', summary.errors)
    } catch {
      console.warn('Could not refresh study reminders. Check the local database and migration status.')
    } finally {
      busy = false
    }
  }
  void tick()
  const timer = setInterval(() => void tick(), 60_000)
  server.on('close', () => clearInterval(timer))
}
