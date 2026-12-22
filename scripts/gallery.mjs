// Render the built dashboard with an in-memory fictional record. No hosted API calls.
import { chromium } from '@playwright/test'
import { readFileSync, existsSync, mkdirSync } from 'node:fs'
import { resolve, sep, extname } from 'node:path'
import { openLocalDatabase } from '../src/server/local-db.ts'
import { handle } from '../src/server/app.ts'
import { change } from '../src/server/actions.ts'
import { workspace } from '../src/server/records.ts'

const db = openLocalDatabase(':memory:')
const origin = 'https://grademy.invalid'
const now = Date.parse('2026-06-05T16:30:00Z')
const day = 86400000
const signUp = await handle(
  new Request(origin + '/api/auth/create', {
    method: 'POST',
    body: JSON.stringify({ name: 'Maya Chen', role: 'student', adult: true, timezone: 'Europe/London' }),
    headers: { 'content-type': 'application/json', 'x-grademy': '1', origin },
  }),
  { db, origin, ip: 'example' },
)
const { profile: user } = await signUp.json()
const save = (action, args, ago) =>
  change({ db, origin, user, now: now - day * ago }, action, { operationId: crypto.randomUUID(), ...args })
const courses = [
  ['Maths', 'Differentiation'],
  ['Physics', 'Moments'],
  ['Biology', 'Osmosis'],
  ['Economics', 'Elasticity'],
]
const ids = []
for (const [name, topic] of courses) {
  const { id } = await save(
    'save_course',
    { name, topics: [topic], deadline: name === 'Physics' ? '2026-06-07' : '' },
    30,
  )
  ids.push(id)
}
const duration = [
  35, 28, 53, 39, 0, 22, 48, 27, 37, 21, 0, 51, 31, 15, 22, 42, 28, 51, 38, 0, 20, 34, 26, 42, 19, 27, 0, 33,
]
for (let i = 0; i < duration.length; i++) {
  const time = duration[i]
  if (!time) continue
  for (let j = 0; j < 3; j++) {
    const n = (i + j + 1) % 4
    const subjectId = ids[n]
    const topic = courses[n][1]
    const q = await save('start_practice', { subjectId, topic }, i + j * 0.006)
    const { answer_key } = await db.prepare('SELECT answer_key FROM work WHERE id=?').bind(q.id).first()
    const wrong = !!((i === 0 && n === 1) || (i + 2 * j) % 8 === 4)
    const row = await db.prepare('SELECT choices FROM work WHERE id=?').bind(q.id).first()
    const answer = wrong
      ? row.choices
        ? JSON.parse(row.choices).find((c) => c !== answer_key)
        : '3.25'
      : answer_key
    await save(
      'submit_attempt',
      {
        id: q.id,
        version: q.version,
        answer,
        minutes: Math.floor(time / 3) + (j < time % 3 ? 1 : 0),
        timeKind: 'reported',
        help: i % 5 === 1 && j === 0 ? 'assisted' : 'independent',
      },
      i + j * 0.006,
    )
  }
}
const data = await workspace({ db, origin, user, now })
const browser = await chromium.launch({
  channel: existsSync(chromium.executablePath()) ? undefined : 'chrome',
})
try {
  mkdirSync('docs/images', { recursive: true })
  const page = await browser.newPage({
    viewport: { width: 1240, height: 945 },
    colorScheme: 'light',
    locale: 'en-GB',
  })
  await page.route('**/*', async (route) => {
    const { origin: domain, pathname: path } = new URL(route.request().url())
    if (domain !== origin) return route.abort()
    if (path === '/api/auth/session') return route.fulfill({ json: { profile: user } })
    if (path === '/api/workspace') return route.fulfill({ json: data })
    const file = resolve('dist', ['/', '/app', '/setup'].includes(path) ? 'index.html' : path.slice(1))
    if (!file.startsWith(resolve('dist') + sep) || !existsSync(file)) return route.abort()
    const mime = {
      '.svg': 'image/svg+xml',
      '.css': 'text/css',
      '.js': 'text/javascript',
      '.woff2': 'font/woff2',
      '.html': 'text/html',
    }
    await route.fulfill({ body: readFileSync(file), contentType: mime[extname(file)] })
  })
  for (const name of ['overview', 'progress']) {
    await page.goto(origin + '/app#' + name)
    await page
      .locator(name === 'overview' ? '.subject-row' : '.suggestion')
      .first()
      .waitFor({ timeout: 6000 })
    await page.evaluate(async () => {
      await document.fonts.ready
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    })
    await page.screenshot({ path: 'docs/images/' + name + '.png', animations: 'disabled' })
  }
  await page.goto(origin + '/app#history')
  await page.getByRole('button', { name: 'Sessions', exact: true }).click()
  await page.locator('.sessions details summary').first().click()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: 'docs/images/sessions.png', animations: 'disabled' })
  await page.goto(origin + '/#try')
  await page.getByRole('button', { name: 'Give me a hint' }).click()
  await page.getByRole('button', { name: '8 N', exact: true }).click()
  await page.evaluate(() => document.fonts.ready)
  const lesson = page.locator('#try')
  await lesson.evaluate((node) => node.scrollIntoView({ block: 'center' }))
  const box = await lesson.boundingBox()
  await page.screenshot({
    path: 'docs/images/lesson.png',
    clip: { x: box.x - 58, y: box.y + 3, width: box.width + 116, height: box.height - 6 },
    animations: 'disabled',
  })
  console.log('Captured the built interface with fictional results for ' + courses.length + ' subjects.')
} finally {
  await browser.close()
}
