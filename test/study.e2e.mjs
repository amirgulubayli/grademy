import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { expect } from '@playwright/test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { chooseKey, fits, openBrowser, visit, local, origin } from './browser-kit.mjs'

test('Copy a setup prompt, recover from a blocked clipboard and switch assistants', async (t) => {
  const browser = await openBrowser(t)
  const { page, context, button, link, errors } = await visit(browser, 360, 800)
  try {
    await page.goto('/?code=never-copy-this#invite=private-invite')
    await expect(link('See us on GitHub')).toHaveAttribute('href', 'https://github.com/amirgulubayli/grademy')
    await expect(button('Copy MCP setup prompt')).toHaveCount(0)
    await page.locator('.partners').getByRole('link', { name: 'ChatGPT' }).click()
    await button('Copy this prompt').click()
    await button('Copied').waitFor()
    // Windows clipboards use CRLF, while HTML textarea values always use LF.
    const prompt = (await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n')
    assert.ok(prompt.includes(origin + (local ? '/mcp' : '/setup?ai=ChatGPT&step=connect')))
    assert.match(prompt, /get_study_context/)
    assert.doesNotMatch(prompt, /never-copy-this|private-invite|\.zip/)
    await fits(page, 'setup after copy')
    await page.goto('/setup?code=never-copy-this#invite=private-invite')
    await expect(link('Sign in')).toHaveAttribute('href', '/app?setup=1&ai=ChatGPT')
    await expect(button('ChatGPT')).toHaveAttribute('aria-pressed', 'true')
    await expect(button('Save my place')).toHaveCount(0)
    await expect(button('Start in my AI')).toHaveCount(0)
    await expect(page.getByLabel('Suggested prompt')).toHaveCount(0)
    await button('Copy this prompt').click()
    await button('Copied').waitFor()
    assert.equal((await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n'), prompt)
    await button('View prompt').click()
    await expect(page.getByLabel('Suggested prompt')).toHaveValue(prompt)
    await button('Hide prompt').click()
    if (local) await button('Setup help').click()
    else {
      const guide = prompt.match(/\[Connect Grademy to ChatGPT\]\(([^)]+)\)/)?.[1]
      assert.equal(guide, origin + '/setup?ai=ChatGPT&step=connect')
      await expect(page.locator('.connection-steps li')).toHaveCount(3)
      const steps = await page.locator('.connection-steps').innerText()
      const heading = await page.locator('h1').innerText()
      await page.goto(guide)
      await expect(button('Copy this prompt')).toBeVisible()
      await expect(page.locator('h1')).toHaveText(heading)
      await expect(page.locator('.setup-intro')).toContainText('Already sent the prompt in ChatGPT?')
      assert.equal(await page.locator('.connection-steps').innerText(), steps)
      await expect(button('Back to setup')).toHaveCount(0)
      await expect(link('Open ChatGPT Plugins')).toHaveAttribute('href', 'https://chatgpt.com/plugins')
      await expect(link('Sign in')).toHaveAttribute('href', '/app?setup=1&ai=ChatGPT&step=connect')
      await expect(link('Start a new chat')).toHaveAttribute('href', 'https://chatgpt.com/')
      await fits(page, 'ChatGPT connection guide')
    }
    await expect(page.locator('.server-url code')).toHaveText(origin + '/mcp')
    await button('Copy address').click()
    await page.locator('.server-url').getByRole('button', { name: 'Copied' }).waitFor()
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), origin + '/mcp')
    await button('Use without connecting').click()
    await expect(link('Sign in')).toHaveAttribute('href', '/app?setup=1&ai=ChatGPT&mode=chat')
    await button('Copy this prompt').click()
    await button('Copied').waitFor()
    const plain = await page.evaluate(() => navigator.clipboard.readText())
    assert.match(plain, /one useful question/)
    assert.doesNotMatch(plain, /get_study_context|https:|OAuth|MCP|private-invite/)
    await button('Connect instead').click()
    await button('Claude').click()
    if (!local) await expect(link('Open Claude')).toHaveAttribute('href', 'https://claude.ai/new')
    await button('NotebookLM').click()
    await button('View prompt').click()
    await expect(page.getByLabel('Suggested prompt')).toHaveValue(/Learning guide in Markdown/)
    await page.getByLabel('NotebookLM format').selectOption('Audio Overview')
    await expect(page.getByLabel('Suggested prompt')).toHaveCount(0)
    await button('View prompt').click()
    await expect(page.getByLabel('Suggested prompt')).toHaveValue(/Audio Overview/)
    await button('Copy this prompt').click()
    await expect
      .poll(async () => page.evaluate(() => navigator.clipboard.readText()))
      .toContain('spoken walkthrough')
    await fits(page, 'NotebookLM audio guide')
    await expect(page.locator('.server-url')).toHaveCount(0)
    await button('Setup help').click()
    await button('Copy transfer prompt').click()
    await expect
      .poll(async () => page.evaluate(() => navigator.clipboard.readText()))
      .toContain('get_study_brief')
    await button('Gemini').click()
    await expect(page.getByLabel('Suggested prompt')).toHaveCount(0)
    if (!local) {
      await button('View prompt').click()
      await expect(page.getByLabel('Suggested prompt')).toHaveValue(/ai=Gemini&step=connect/)
      await button('Use without connecting').click()
    }
    await button('View prompt').click()
    await expect(page.getByLabel('Suggested prompt')).toHaveValue(/summary I can copy/)
    await expect(page.locator('.server-url')).toHaveCount(0)
    await fits(page, 'manual handover')
    await page.goto('/setup')
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined })
    })
    await button('Copy this prompt').click()
    await expect(page.getByLabel('Copy manually')).toHaveValue(prompt)
    await fits(page, 'clipboard fallback')
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
  }
})

test('One paste, sign-in in a second tab and an SDK save appear in Progress', { skip: !local }, async (t) => {
  const browser = await openBrowser(t)
  const { page, api, button, link, cleanup, errors } = await visit(browser, 390, 844)
  const client = new Client({ name: 'Local study client', version: '1.0.0' })
  const refocus = () => page.evaluate(() => window.dispatchEvent(new Event('focus')))
  const status = page.locator('.connection-line [role=status]')
  try {
    await page.goto('/setup?ai=Claude')
    await expect(button('Claude')).toHaveAttribute('aria-pressed', 'true')
    await expect(link('Create a free account')).toHaveAttribute(
      'href',
      '/app?intent=create&setup=1&ai=Claude',
    )
    await button('Copy this prompt').click()
    await button('Copied').waitFor()
    await expect(status).toHaveCount(0)
    // Another tab signed in through the same browser session. No second paste.
    await api('/api/auth/create', { name: 'Alex Sample', adult: true })
    await refocus()
    await expect(status).toHaveText('Waiting for access')
    await expect(link('View progress')).toBeVisible()
    const { key } = await api('/api/connections/key', { label: 'Study laptop', canWrite: true })
    await button('Check connection').click()
    await expect(status).toHaveText('Study laptop · Key created')
    await client.connect(
      new StreamableHTTPClientTransport(new URL(origin + '/mcp'), {
        requestInit: { headers: { Authorization: 'Bearer ' + key } },
      }),
    )
    const first = await client.callTool({ name: 'get_study_context', arguments: {} })
    assert.equal(first.structuredContent?.canSave, true)
    assert.match(first.structuredContent?.opening?.instruction, /What are you studying today/)
    assert.deepEqual(first.structuredContent.subjects, [])
    await refocus()
    await expect(status).toHaveText('Study laptop · Connected')
    const course = await client.callTool({
      name: 'save_course',
      arguments: {
        operationId: crypto.randomUUID(),
        name: 'Geography',
        topics: ['River systems'],
      },
    })
    const subjectId = course.structuredContent?.id
    assert.ok(subjectId)
    await page.goto('/app?setup=1&ai=Claude')
    await expect(button('Claude')).toHaveAttribute('aria-pressed', 'true')
    await expect(status).toHaveText(/^Study laptop · Saved /)
    const lesson = await client.callTool({
      name: 'record_study',
      arguments: {
        operationId: crypto.randomUUID(),
        subjectId,
        mode: 'visual',
        topic: 'River systems',
        kind: 'lesson',
        title: 'A bend in the river',
        prompt: 'Trace the faster current.',
        minutes: 14,
        timeKind: 'reported',
      },
    })
    assert.ok(lesson.structuredContent?.id)
    await button('View progress').click()
    await expect(page.locator('.week-stats')).toContainText('14m')
    await expect(page.getByRole('region', { name: 'Recent work' })).toContainText('A bend in the river')
    await expect(page.locator('.practice-options')).not.toHaveAttribute('open', '')
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Progress')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await fits(page, 'first tutor save')
    assert.deepEqual(errors, [])
  } finally {
    await client.close()
    await cleanup()
  }
})

test('Setup, passkey, progress, graph, draft recovery, a timed paper and a backup', async (t) => {
  const browser = await openBrowser(t)
  const { page, button, link, api, errors, context, cleanup } = await visit(browser, 390, 844)
  let key
  let stage = 'start'
  const snap = async (label) => {
    stage = label
    await page.evaluate(() => document.fonts.ready)
    await fits(page, label)
    if (process.env.GRADEMY_CAPTURE === '1')
      await page.screenshot({ path: 'test-results/' + label + '.png', animations: 'disabled' })
  }
  try {
    await page.goto('/')
    await link('Get Started').waitFor()
    await snap('landing-phone')
    await link('Get Started').click()
    await button('Copy this prompt').waitFor()
    assert.equal(new URL(page.url()).pathname, '/setup')
    if (local) await link('Create a free account').click()
    else {
      await link('Sign in').click()
    }
    await chooseKey(page)
    await page.getByRole('heading', { name: 'Create your account' }).waitFor()
    await snap('signup-phone')
    await expect(page.getByLabel('How will you use Grademy?').locator('option')).toHaveText([
      'I’m studying',
      'I’m a parent',
      'I’m a teacher or tutor',
    ])
    await page.locator('[name=name]').fill('Alex Sample')
    await page.locator('[name=terms]').check()
    const cdp = await context.newCDPSession(page)
    await cdp.send('WebAuthn.enable')
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    })
    await button('Create free account').click()
    key = await page.locator('.auth-key').textContent()
    assert.ok(key.startsWith('GM-'))
    if (!local) {
      stage = 'passkey'
      await button(/Add a passkey/).click()
      await button('Passkey added').waitFor()
    }
    await button('I’ve saved my key').click()
    const setup = page.getByRole('dialog', { name: 'Connect your AI' })
    await expect(setup).toBeVisible()
    await snap('setup-phone')
    await button('Copy this prompt').click()
    await button('Copied').waitFor()
    const onboarding = await page.evaluate(() => navigator.clipboard.readText())
    assert.ok(
      onboarding.includes(origin + (local ? '/mcp' : '/setup?ai=')) &&
        onboarding.includes('get_study_context'),
    )
    assert.ok(!onboarding.includes(key) && !onboarding.includes('Alex Sample'))
    await expect(setup.getByText('Waiting for access')).toBeVisible()
    await button('View progress').click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Progress')
    await expect(page.getByRole('heading', { name: /^Welcome, Alex/ })).toBeVisible()
    await expect(page.locator('.week-stats')).toHaveCount(0)
    await snap('empty-phone')
    await button('Add a subject').click()
    await page.getByLabel('Subject name').fill('Maths')
    await page.getByRole('textbox', { name: 'Topics', exact: true }).fill('Differentiation')
    await page.getByRole('dialog').getByRole('button', { name: 'Add subject' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const maths = page.getByRole('region', { name: 'Saved subjects' }).getByRole('link', { name: /Maths/ })
    await expect(maths).toContainText('1 topic')
    await expect(maths).not.toContainText('1 topics')
    await expect(page.getByRole('heading', { name: /^Welcome, Alex/ })).toHaveCount(0)
    await expect(page.locator('article.suggestion:visible')).toHaveCount(1)
    await maths.click()
    await link('Suggested practice').focus()
    await page.keyboard.press('Enter')
    const practiceSummary = page.locator('article.suggestion').first()
    await expect(practiceSummary).toBeFocused()
    await expect(practiceSummary).toBeInViewport()
    const courseId = (await api('/api/workspace')).subjects[0].id
    await expect(page.getByLabel('Filter progress by subject')).toHaveValue(courseId)
    await expect(page.locator('article.suggestion').first()).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page.locator('.practice-options')).toHaveJSProperty('open', false)
    await button('Sync status').click()
    await button('Check now').click()
    await expect(button('Check now')).toBeEnabled()
    await button('Close').click()
    await expect(page.locator('.practice-options')).toHaveJSProperty('open', false)
    await link('Progress').click()
    await expect(page.getByLabel('Filter progress by subject')).toHaveCount(0)
    await page.locator('.practice-options > summary').click()
    assert.equal(await page.locator('nav.dock a').nth(2).textContent(), 'Progress')
    const firstPractice = page.locator('article.suggestion').first()
    await firstPractice.getByRole('button', { name: 'Copy prompt' }).waitFor()
    await snap('progress-phone')
    await firstPractice.getByRole('button', { name: 'Copy prompt' }).click()
    const practicePrompt = await page.evaluate(() => navigator.clipboard.readText())
    assert.match(practicePrompt, /Differentiation/)
    await firstPractice.getByRole('button', { name: 'Practice options' }).click()
    await expect(page.getByLabel('Suggested prompt')).toHaveValue(practicePrompt)
    await button('Try a quick question here').click()
    await page.getByLabel('Your answer').waitFor()
    await snap('graph-phone')
    const slider = page.getByRole('slider').first()
    const previous = await slider.inputValue()
    await slider.press('ArrowRight')
    assert.notEqual(await slider.inputValue(), previous)
    await button('Reset').click()
    await page.getByLabel('Your answer').fill('4')
    await button('Save draft').click()
    await page.getByText('Draft saved.').waitFor()
    await page.reload()
    await page.locator('.recent-row').filter({ hasText: 'Draft' }).first().click()
    await expect(page.getByLabel('Your answer')).toHaveValue('4')
    await button('Get a hint').click()
    await page.getByText('Hint recorded.').waitFor()
    const revealed = (await api('/api/workspace')).work[0].shownHint
    assert.ok(revealed)
    await page.reload()
    await page.locator('.recent-row').filter({ hasText: 'Draft' }).first().click()
    const shownHint = page.getByRole('note', { name: 'Hint received' })
    await expect(shownHint).toBeVisible()
    await expect(shownHint).toContainText(revealed)
    await expect(button('Get a hint')).toHaveCount(0)
    await expect(page.getByLabel('I used help')).toBeDisabled()
    await expect(page.getByLabel('I used help')).toBeChecked()
    await page.getByLabel('Your answer').fill('7')
    await page.getByLabel('Time spent in minutes').fill('9')
    await button('Submit answer').click()
    await page.getByText('Saved in History.').waitFor()
    await expect(page.getByText('First working', { exact: true })).toBeVisible()
    const beforeReport = (await api('/api/workspace')).work[0]
    await page.getByText('Tell my tutor', { exact: true }).click()
    await page.getByLabel('What would help next?').selectOption('choose')
    await page.getByLabel('Which step? (optional)').fill('Finding the slope at just one point')
    await button('Save tutor feedback').click()
    await expect(page.getByText('Tutor feedback saved.')).toBeVisible()
    await fits(page, 'tutor feedback')
    const updated = await api('/api/workspace')
    assert.equal(updated.plan.suggestions[0].teaching.method, 'contrast')
    assert.equal(updated.work[0].updatedAt, beforeReport.updatedAt)
    assert.equal(updated.work[0].correct, beforeReport.correct)
    await button('Close').click()
    await page.reload()
    await expect(page.locator('.recent-row').first()).toContainText('With help')
    await page.getByText('Last 7 days', { exact: true }).click()
    await expect(page.getByRole('region', { name: 'Last 7 days' })).toContainText('9m')
    await expect(page.locator('.week-stats dd')).toHaveText(['9m', '1', '—'])
    await expect(page.locator('article.suggestion:visible')).toHaveCount(1)
    await expect(page.locator('article.suggestion').first()).toContainText('Compare two cases')
    await firstPractice.getByRole('button', { name: 'Practice options' }).click()
    await page.getByText(/How we’ll practise/).click()
    await expect(page.getByRole('dialog')).toContainText('Tell my tutor')
    await fits(page, 'teaching guidance')
    await button('Last attempt').click()
    await page.getByText(/Tell my tutor · I’m unsure/).click()
    await expect(page.getByLabel('Which step? (optional)')).toHaveValue('Finding the slope at just one point')
    await button('Remove feedback').click()
    await expect(page.getByText('Tutor feedback removed.')).toBeVisible()
    assert.equal((await api('/api/workspace')).work[0].reflection, undefined)
    await page.getByText('Correct this result', { exact: true }).click()
    await page.getByLabel('Your judgement').selectOption('no')
    await page.getByLabel('Reason for correction').fill('Count the coefficient carefully.')
    await button('Save correction').click()
    await expect(page.getByText('Correction · Needs work')).toBeVisible()
    await expect(page.getByText('Original feedback', { exact: true })).toBeVisible()
    await page.getByText('Continue in a different AI', { exact: true }).click()
    await page.getByLabel('Edit what goes to the next chat').fill('Please check my method.')
    await button('Copy handover').click()
    await expect
      .poll(async () => page.evaluate(() => navigator.clipboard.readText()))
      .toBe('Please check my method.')
    await page.getByLabel('Include my first working').check()
    await button('Copy handover').click()
    await expect
      .poll(async () => page.evaluate(() => navigator.clipboard.readText()))
      .toContain('First working (quoted): "4"')
    await fits(page, 'edited handover')
    await link('See suggested practice').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(practiceSummary).toBeFocused()
    await expect(practiceSummary).toBeInViewport()
    await expect(page.getByLabel('Filter progress by subject')).toHaveValue(courseId)
    // Returning to the same subject focuses the lead recommendation without opening alternatives.
    await page.keyboard.press('Enter')
    await expect(page.locator('.practice-options')).toHaveJSProperty('open', false)
    await page.getByRole('region', { name: 'Recent work' }).getByRole('button').first().click()
    await link('See suggested practice').click()
    await expect(practiceSummary).toBeFocused()
    await expect(page.locator('.practice-options')).toHaveJSProperty('open', false)
    const record = await api('/api/workspace')
    assert.equal(record.work[0].help, 'assisted')
    assert.equal(record.work[0].minutes, 9)
    assert.deepEqual(
      [record.work[0].firstAnswer, record.work[0].answer, record.work[0].marker],
      ['4', '7', 'self'],
    )
    await link('Overview').click()
    await page.getByRole('heading', { name: 'Overview' }).waitFor()
    await snap('overview-phone')
    for (const section of ['Subjects', 'Progress', 'History', 'Sharing']) {
      await link(section).click()
      await page.getByRole('heading', { name: section, exact: true }).waitFor()
      await snap(section.toLowerCase() + '-saved-phone')
    }
    await link('History').click()
    await page.setViewportSize({ width: 320, height: 690 })
    await expect(button('Paste a recap')).toBeVisible()
    const correctedLabel = 'Correction (unverified) · With help'
    await expect(page.locator('.history')).toContainText(correctedLabel)
    await snap('history-320')
    await page.setViewportSize({ width: 390, height: 844 })
    await button('Sessions').click()
    await button('Paste a recap').click()
    await page.getByLabel('Session recap').fill('I revised the equation of a tangent in a notebook.')
    await page.getByLabel('How did you practise?').selectOption('worked-example')
    await page.getByLabel('Next step').fill('Try a different curve.')
    await page.getByLabel('Minutes studied').fill('7')
    await button('Save recap').click()
    await expect(page.getByText(/Another activity already reports/)).toBeVisible()
    assert.equal((await api('/api/workspace')).work.length, record.work.length)
    await expect(page.getByLabel('Session recap')).toHaveValue(
      'I revised the equation of a tangent in a notebook.',
    )
    await page.getByLabel('Minutes studied').fill('0')
    await button('Save recap').click()
    await page.getByText('I revised the equation of a tangent in a notebook.', { exact: true }).waitFor()
    const afterRecap = await api('/api/workspace')
    assert.equal(afterRecap.work.length, record.work.length + 1)
    assert.equal(afterRecap.work[0].teachingMethod, 'worked-example')
    assert.equal(afterRecap.work[0].minutes, 0)
    assert.equal(afterRecap.work.find((w) => w.id === record.work[0].id).minutes, 9)
    await button('Close').click()
    await page.locator('.sessions details>summary').first().click()
    await expect(page.locator('.sessions details').first()).toContainText(correctedLabel)
    await page.locator('.sessions .study-summary>summary').first().click()
    await expect(page.getByLabel('Study summary', { exact: true }).first()).toHaveValue(/Recap/)
    await snap('sessions-phone')
    await link('Subjects').click()
    await button(/Maths/).first().click()
    await page.getByText('Study summary', { exact: true }).click()
    const note = page.waitForEvent('download')
    await button('Download Markdown').click()
    const summary = await readFile(await (await note).path(), 'utf8')
    assert.ok(summary.includes('Maths') && summary.includes('Recap') && !summary.includes(key))
    await button('Review a one-time subject pass').click()
    const review = page.getByLabel('Review what you’ll share')
    await expect(review).toHaveValue(summary.trim())
    await fits(page, 'reviewed pass')
    await button('Create one-time pass').click()
    await button('Copy one-time prompt').click()
    const copy = await page.evaluate(() => navigator.clipboard.readText())
    assert.ok(copy.includes(origin + '/api/study-pass') && !copy.includes(key))
    const body = JSON.parse(copy.split(/\r?\n/)[1])
    assert.equal(body.phrase.split(' ').length, 6)
    const consume = await fetch(origin + '/api/study-pass', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    assert.equal(consume.status, 200)
    assert.equal((await consume.json()).markdown, summary.trim())
    await button('Refresh status').click()
    await expect(button('Create one-time pass')).toBeVisible()
    await button('Create one-time pass').click()
    await button('Replace active pass').click()
    await button('Revoke pass').click()
    await expect(page.getByText('Pass revoked.', { exact: true })).toBeVisible()
    await button('Close').click()
    await button('Add deadline').click()
    await page.getByLabel('Task', { exact: true }).fill('Mock exam')
    await page.getByLabel('Due date').fill('2031-11-07')
    await button('Save deadline').click()
    await page.getByText('Export to calendar', { exact: true }).click()
    await button('Copy for Gemini').click()
    await expect.poll(async () => page.evaluate(() => navigator.clipboard.readText())).toContain('Mock exam')
    const ics = page.waitForEvent('download')
    await button('Download .ics').click()
    const calendar = await readFile(await (await ics).path(), 'utf8')
    assert.match(calendar, /DTSTART;VALUE=DATE:20311107/)
    assert.ok(calendar.includes('Mock exam') && !calendar.includes(key))
    // Setup links must also work when this tab already has the dashboard open.
    await page.goto('/app#connections')
    await expect(page.getByRole('heading', { name: 'AI connections' })).toBeVisible()
    await page.goto('/app#study-pass')
    await expect(review).toHaveValue(/Maths/)
    await expect(page).toHaveURL(/\/app#progress$/)
    await button('Close').click()
    await link('History').click()
    await button('Papers').click()
    await button('New paper').click()
    await page
      .locator('select')
      .filter({ has: page.locator('option[value=rates]') })
      .selectOption('rates')
    await button('Save and preview').click()
    await button('Start timer').click()
    await page.locator('#gp-question').waitFor()
    await snap('paper-phone')
    if (await page.getByRole('radio').count()) await page.getByRole('radio').first().check()
    else await page.getByLabel('Number only').fill('12')
    await button('Flag').click()
    await button('Next question').click()
    await expect(page.getByText('Saved', { exact: true })).toBeVisible()
    await page.reload()
    await page.getByText(/^Question 2 ·/).waitFor()
    await button('Previous').click()
    await button('Flagged').waitFor()
    page.once('dialog', (d) => d.accept())
    await button('Submit paper').click()
    await page.getByText(/marks checked against/).waitFor()
    await snap('review-phone')
    await expect(button('Practise this mistake').first()).toBeVisible()
    await page.getByRole('button', { name: /Try a fresh question on/ }).click()
    await expect(page.getByRole('dialog')).toContainText('released paper question')
    await button('Try a quick question here').click()
    await expect(button(/From .*Q1/)).toBeVisible()
    const retry = (await api('/api/workspace')).work.find((w) => w.relatedId)
    assert.equal(retry.topic, 'Unit rates')
    assert.match(retry.relatedId, /-0$/)
    assert.doesNotMatch(retry.prompt, /84 labels/)
    await button('Close').click()
    await button('Account and settings').click()
    await button(/Your data/).click()
    const download = page.waitForEvent('download')
    await button('Download JSON backup').click()
    const bytes = await readFile(await (await download).path())
    assert.ok(bytes.includes('Differentiation') && !bytes.includes(key))
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: bytes })
    await page.getByText(/duplicates skipped/).waitFor()
    await button('Close').click()
    await page.setViewportSize({ width: 1366, height: 900 })
    await link('Overview').click()
    await page.getByRole('heading', { name: 'Overview' }).waitFor()
    await snap('overview-desktop')
    await link('Progress').click()
    await page.getByRole('heading', { name: 'Progress' }).waitFor()
    await snap('progress-desktop')
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.setViewportSize({ width: 360, height: 740 })
    await snap('progress-dark')
    await button('Account and settings').click()
    await button('Sign out').click()
    await page.waitForURL('**/')
    await link('Sign in').click()
    if (local) {
      await page.locator('input[name=key]').fill(key)
      await button('Use my sign-in key').click()
    } else {
      await chooseKey(page, false)
      await button('Use a saved passkey').click()
    }
    await page.getByRole('heading', { name: 'Progress', exact: true }).waitFor()
    const active = await api('/api/workspace')
    assert.equal(active.subjects[0].name, 'Maths')
    assert.ok(active.work.some((w) => w.paperId))
    assert.deepEqual(errors, [])
  } catch (e) {
    const msg = await page
      .getByRole('alert')
      .first()
      .textContent({ timeout: 400 })
      .catch(() => '')
    t.diagnostic('Screen ' + stage + ' ' + (msg || '') + ' ' + errors.join(', '))
    const text = await page
      .locator('body')
      .innerText()
      .catch(() => '')
    if (!text.includes('GM-') && !text.includes('gmy_')) t.diagnostic(text.slice(-510))
    throw e
  } finally {
    if (key && !(await api('/api/auth/session')).profile) await api('/api/auth/key', { key })
    await cleanup()
  }
})

test('Progress follows an overdue assignment, a linked topic and a confirmed course edit', async (t) => {
  const browser = await openBrowser(t)
  const { page, api, button, link, errors, cleanup } = await visit(browser, 360, 780)
  try {
    await api('/api/auth/create', { name: 'Alex Sample', timezone: 'Europe/London', adult: true })
    const { id: subjectId } = await api('/api/study/save_course', {
      name: 'Biology',
      topics: ['Photosynthesis', 'Respiration'],
      goal: 'Explain gas exchange',
      deadline: '2031-05-20',
      operationId: crypto.randomUUID(),
    })
    await api('/api/study/save_commitment', {
      operationId: crypto.randomUUID(),
      subjectId,
      title: 'Sheet 7',
      date: '2024-01-01',
      minutes: 5,
    })
    await page.goto('/app#progress')
    await expect(page.locator('article.suggestion:visible')).toHaveCount(1)
    const first = page.locator('article.suggestion').first()
    await expect(first).toContainText('Sheet 7')
    await expect(first).toContainText('5 min')
    await first.getByRole('button', { name: 'Practice options' }).click()
    await expect(page.getByLabel('Suggested prompt')).toHaveValue(/Ask which part/)
    await expect(button('Try a quick question here')).toHaveCount(0)
    await button('Close').click()
    await button('Reschedule or finish').click()
    await page.getByLabel('Linked topic').selectOption('Respiration')
    await page.getByLabel('Minutes remaining').fill('6')
    await page.getByLabel('Due date').fill(new Date(Date.now() + 86400000).toISOString().slice(0, 10))
    await button('Save deadline').click()
    await expect(first).toContainText('Respiration')
    await expect(first).toContainText('6 min')
    await expect(button('Reschedule or finish')).toHaveCount(0)
    await first.getByRole('button', { name: 'Practice options' }).click()
    await expect(page.getByLabel('Suggested prompt')).toHaveValue(/6 min on "Respiration".*Sheet 7/)
    // Deliberately delay the save until after Close. The saved question should
    // appear in Progress without reopening over a newer screen.
    const gate = Promise.withResolvers()
    await page.route(
      '**/api/study/start_practice',
      async (route) => {
        await gate.promise
        await route.continue()
      },
      { times: 1 },
    )
    try {
      await Promise.all([
        page.waitForRequest('**/api/study/start_practice'),
        button('Try a quick question here').click(),
      ])
      await button('Close').click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
    } finally {
      gate.resolve()
    }
    await expect(button('Open draft')).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await button('Open draft').click()
    await expect(button('Submit answer')).toBeVisible()
    await expect(page.getByRole('dialog')).toContainText('Respiration')
    await fits(page, 'linked homework')
    await button('Close').click()
    await link('Subjects').click()
    await button(/Biology/)
      .first()
      .click()
    await button(/Photosynthesis/)
      .first()
      .click()
    await expect(page.getByLabel('Suggested prompt')).toHaveValue(/on "Photosynthesis"/)
    await button('Close').click()
    await button('Edit').click()
    await page.getByRole('textbox', { name: 'Topics', exact: true }).fill('Photosynthesis')
    await page.getByLabel('Exam or target date').fill('')
    const confirmation = page.getByLabel(/Remove from the outline/)
    await expect(confirmation).toBeVisible()
    await button('Save changes').click()
    await expect(page.getByRole('dialog')).toBeVisible()
    assert.equal((await api('/api/workspace')).subjects[0].topics.length, 2)
    await confirmation.check()
    await button('Save changes').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const after = await api('/api/workspace')
    assert.deepEqual(after.subjects[0].topics, ['Photosynthesis'])
    assert.equal(after.subjects[0].deadline, '')
    assert.equal(after.work[0].topic, 'Respiration')
    assert.equal(after.commitments[0].minutes, 6)
    assert.equal(after.plan.suggestions[0].needsTaskTopic, true)
    await fits(page, 'course update')
    // An open form must not overwrite another device's change to save permissions.
    await button('Account and settings').click()
    await button(/Teaching preferences/).click()
    await page.getByLabel('Instructions for connected tutors').fill('Keep my draft visible.')
    const { id: owner, ...profile } = after.profile
    await api('/api/profile', {
      ...profile,
      preferences: { ...profile.preferences, minutes: 45, pauseSaves: true },
    })
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(page.getByRole('alert')).toContainText('preferences changed')
    await expect(button('Save preferences')).toBeDisabled()
    await expect(page.getByLabel('Instructions for connected tutors')).toHaveValue('Keep my draft visible.')
    await button('Close').click()
    await link('Progress').click()
    await expect(page.getByLabel('Study time available')).toHaveValue('45')
    await expect(page.getByText(/AI saves are paused/)).toBeVisible()
    await button('Sync status').click()
    await expect(page.getByRole('dialog')).toContainText('You’ve paused saves from your AI assistants')
    await expect(button('Copy end-of-session prompt')).toHaveCount(0)
    assert.deepEqual(errors, [])
  } finally {
    await cleanup()
  }
})
