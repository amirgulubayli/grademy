// Render the built dashboard with an in-memory fictional record. No hosted API calls.
import { chromium } from '@playwright/test'
import { readFileSync, existsSync, mkdirSync } from 'node:fs'
import { resolve, sep, extname } from 'node:path'
import { openLocalDatabase } from '../src/server/local-db.ts'
import { handle } from '../src/server/app.ts'
import { change } from '../src/server/actions.ts'
import { workspace } from '../src/server/records.ts'
import { syncStatus } from '../src/server/sync.ts'
import { checkInView } from '../src/server/checkins.ts'
import assert from 'node:assert/strict'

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
const save = (action, args, ago, minutesAgo = 0) =>
  change({ db, origin, user, now: now - day * ago - minutesAgo * 60000 }, action, {
    operationId: crypto.randomUUID(),
    ...args,
  })
const courses = [
  ['Maths', 'Differentiation', 'Linear equations', 'Area'],
  ['Physics', 'Moments', 'Forces', 'Waves'],
  ['Biology', 'Respiration', 'Osmosis', 'Cells', 'Enzymes', 'Photosynthesis'],
  ['Economics', 'Elasticity', 'Inflation', 'Demand and supply'],
]
const ids = []
for (const [name, ...topics] of courses) {
  const { id } = await save(
    'save_course',
    { name, topics, deadline: name === 'Physics' ? '2026-06-07' : '' },
    30,
  )
  ids.push(id)
}
await save(
  'save_commitment',
  {
    subjectId: ids[2],
    title: 'Respiration worksheet',
    topic: 'Respiration',
    minutes: 10,
    date: '2026-06-06',
  },
  1,
)
const duration = [
  35, 28, 53, 39, 0, 22, 48, 27, 37, 21, 0, 51, 31, 15, 22, 42, 28, 51, 38, 0, 20, 34, 26, 42, 19, 27, 0, 33,
]
for (let i = 0; i < duration.length; i++) {
  const time = duration[i]
  if (!time) continue
  let elapsed = 0
  for (let j = 0; j < 3; j++) {
    const n = (i + j + 1) % 4
    const subjectId = ids[n]
    const labels = courses[n].slice(1)
    const topic = labels[i % labels.length]
    const minutes = Math.floor(time / 3) + (j < time % 3 ? 1 : 0)
    // Build back from the end of the session. Earlier questions finish
    // exactly when the next question starts, including on longer days.
    const end = elapsed
    elapsed += minutes
    if (i > 0 && (j === 2 || i % 4 === 2)) {
      await save(
        'record_study',
        {
          subjectId,
          topic,
          title: topic + ' · Worked example',
          kind: 'lesson',
          mode: 'explain',
          prompt: 'Compared two methods and explained the first step.',
          next: 'Try a different example without notes.',
          minutes,
          timeKind: 'reported',
        },
        i,
        end,
      )
      continue
    }
    let q
    try {
      q = await save('start_practice', { subjectId, topic }, i, end)
    } catch (e) {
      if (e.status !== 422) throw e
      await save(
        'record_study',
        {
          subjectId,
          topic,
          title: topic + ' · Review',
          kind: 'lesson',
          mode: 'teach-back',
          prompt: 'Explained the key steps in my own words.',
          minutes,
          timeKind: 'reported',
        },
        i,
        end,
      )
      continue
    }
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
        minutes,
        timeKind: 'reported',
        help: (i === 0 && n === 2) || (i % 5 === 1 && j === 0) ? 'assisted' : 'independent',
      },
      i,
      end,
    )
  }
}
const context = { db, origin, user, now }
const study = await workspace(context)
const data = { ...study, sync: await syncStatus(context), checkins: await checkInView(context, study) }
assert.equal(
  study.work.reduce((sum, w) => sum + w.minutes, 0),
  duration.reduce((sum, n) => sum + n, 0),
)
const output = process.argv.includes('--verify') ? 'test-results/gallery' : 'docs/images'
const browser = await chromium.launch({
  channel: existsSync(chromium.executablePath()) ? undefined : 'chrome',
})
try {
  mkdirSync(output, { recursive: true })
  const page = await browser.newPage({
    viewport: { width: 1240, height: 1200 },
    colorScheme: 'light',
    locale: 'en-GB',
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/*', async (route) => {
    const { origin: domain, pathname: path } = new URL(route.request().url())
    if (domain !== origin) return route.abort()
    if (path === '/api/auth/session') return route.fulfill({ json: { profile: user } })
    if (path === '/api/workspace') return route.fulfill({ json: data })
    if (path === '/api/sync') return route.fulfill({ json: data.sync })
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
  // End each viewport on a complete row, above the fixed bottom navigation.
  const frame = async (last, gap) => {
    await page.mouse.move(12, 12)
    // Changing the height can cross a breakpoint and change both the
    // navigation height and row spacing. Measure again at the final width.
    for (let pass = 0; pass < 4; pass++) {
      const height = await last.evaluate((node, gap) => {
        const dock = document.querySelector('.dock').getBoundingClientRect()
        return Math.ceil(innerHeight - dock.top + node.getBoundingClientRect().bottom + gap)
      }, gap)
      if (page.viewportSize().height === height) break
      await page.setViewportSize({ width: 1240, height })
    }
    const covered = await last.evaluate(
      (node) =>
        node.getBoundingClientRect().bottom > document.querySelector('.dock').getBoundingClientRect().top,
    )
    assert.equal(covered, false, 'Keep the final row clear of the bottom navigation')
  }
  for (const name of ['overview', 'progress']) {
    await page.goto(origin + '/app#' + name)
    await page
      .locator(name === 'overview' ? '.subject-row' : '.recent-row')
      .first()
      .waitFor({ timeout: 6000 })
    await page.evaluate(async () => {
      await document.fonts.ready
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    })
    await frame(page.locator(name === 'overview' ? '.subject-row' : '.practice-options > summary').last(), 12)
    await page.screenshot({ path: output + '/' + name + '.png', animations: 'disabled' })
  }
  await page.goto(origin + '/app#history')
  await page.getByRole('button', { name: 'Sessions', exact: true }).click()
  await page.locator('.sessions details summary').first().click()
  await page.evaluate(() => document.fonts.ready)
  await frame(page.locator('.sessions > div > details').nth(5), 1)
  await page.screenshot({ path: output + '/sessions.png', animations: 'disabled' })
  await page.setViewportSize({ width: 1240, height: 945 })
  await page.goto(origin + '/#try')
  await page.getByRole('button', { name: 'Connect the dots', exact: true }).click()
  await page.getByRole('button', { name: 'Give me a hint' }).click()
  await page.getByRole('button', { name: '75%', exact: true }).click()
  await page.getByText('Correct with a hint.', { exact: true }).waitFor()
  await page.evaluate(() => document.fonts.ready)
  const lesson = page.locator('#try')
  await lesson.evaluate((node) => node.scrollIntoView({ block: 'center' }))
  const box = await lesson.boundingBox()
  await page.screenshot({
    path: output + '/lesson.png',
    clip: { x: box.x - 58, y: box.y + 3, width: box.width + 116, height: box.height - 6 },
    animations: 'disabled',
  })
  assert.deepEqual(errors, [])
  console.log('Captured the built interface with fictional results for ' + courses.length + ' subjects.')
} finally {
  await browser.close()
}
