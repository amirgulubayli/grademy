import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { openBrowser } from './browser-kit.mjs'
import { readCourse } from '../extension/course.js'

test('Moodle course detection, permission boundary, selection and a private download', async (t) => {
  const browser = await openBrowser(t)
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  await page.route('https://school.test/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `
  <body id="page-course-view-topics">
    <header><h1>Methods 3</h1></header>
    <li data-for="section"><h3 class="sectionname">Fourier series</h3>
      <div class="activityname"><a href="/mod/resource/view.php?token=private"><span class="instancename">Problem sheet <span class="accesshide">File</span></span></a></div>
      <div class="activityname" hidden><a>Hidden sheet</a></div>
      <div class="activityname"><a>https://example.test/private</a></div>
    </li>
    <li data-for="section"><h3 class="sectionname">Waves</h3></li>
    <li data-for="section" style="display:none"><h3>Staff only</h3></li>
    <input name="password" value="secret">
  </body>`,
    }),
  )
  await page.goto('https://school.test/login/index.php')
  assert.equal(await page.evaluate(readCourse), null)
  await page.goto('https://school.test/course/view.php?id=55')
  const result = await page.evaluate(readCourse)
  assert.deepEqual(result, {
    name: 'Methods 3',
    sections: [
      { label: 'Fourier series', materials: ['Problem sheet'] },
      { label: 'Waves', materials: [] },
    ],
  })
  // Browser automation cannot click the native toolbar. Exercise the popup with the
  // active-tab response from the real DOM above and verify the browser download.
  const popup = await browser.newPage()
  popup.setDefaultTimeout(6000)
  await popup.addInitScript((data) => {
    window.chrome.tabs = { query: async () => [{ id: 1 }] }
    window.chrome.scripting = { executeScript: async () => [{ result: data }] }
  }, result)
  await popup.route('https://popup.test/**', async (route) => {
    const file = new URL(route.request().url()).pathname.slice(1)
    assert.ok(['popup.html', 'popup.js', 'course.js'].includes(file))
    await route.fulfill({ path: 'extension/' + file })
  })
  await popup.goto('https://popup.test/popup.html')
  await popup.getByLabel('Waves').uncheck()
  await popup.getByLabel('Problem sheet').check()
  const file = popup.waitForEvent('download')
  await popup.getByRole('button', { name: 'Download outline' }).click()
  const download = await file
  assert.equal(download.suggestedFilename(), 'grademy-moodle.json')
  assert.deepEqual(JSON.parse(await readFile(await download.path(), 'utf8')), {
    format: 'grademy-moodle-v1',
    name: 'Methods 3',
    sections: result.sections.slice(0, 1),
  })
})
