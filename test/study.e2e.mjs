import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { expect } from '@playwright/test'
import { fits, openBrowser, visit, local, origin } from './browser-kit.mjs'

test('Copy a setup prompt, recover from a blocked clipboard and switch assistants', async (t) => {
  const browser = await openBrowser(t)
  const { page, context, button, link, errors } = await visit(browser, 360, 800)
  try {
    await page.goto('/?code=never-copy-this#invite=private-invite')
    await expect(link('See us on GitHub')).toHaveAttribute('href', 'https://github.com/amirgulubayli/grademy')
    await button('Copy MCP setup prompt').click()
    await button('Copied').waitFor()
    // Windows clipboards use CRLF, while HTML textarea values always use LF.
    const prompt = (await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n')
    assert.ok(prompt.includes(origin + '/mcp'))
    assert.match(prompt, /get_study_context/)
    assert.doesNotMatch(prompt, /never-copy-this|private-invite|\.zip/)
    if (local) await link('See laptop setup').waitFor()
    else await expect(link('Paste in ChatGPT')).toHaveAttribute('href', 'https://chatgpt.com/')
    await fits(page, 'landing after copy')
    await link('Get Started').click()
    await expect(page.getByLabel('Suggested prompt')).toHaveValue(prompt)
    await expect(page.locator('.server-url code')).toHaveText(origin + '/mcp')
    await button('Copy address').click()
    await button('Copied').waitFor()
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), origin + '/mcp')
    await button('Claude').click()
    await expect(link('Open Claude')).toHaveAttribute('href', 'https://claude.ai/new')
    await button('NotebookLM').click()
    await expect(page.getByLabel('Suggested prompt')).toHaveValue(/notebook sources/)
    await expect(page.locator('.server-url')).toHaveCount(0)
    await button('Gemini').click()
    await expect(page.getByLabel('Suggested prompt')).toHaveValue(/summary I can copy/)
    await expect(page.locator('.server-url')).toHaveCount(0)
    await fits(page, 'manual handover')
    await page.goto('/')
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined })
    })
    await button('Copy MCP setup prompt').click()
    await expect(page.getByLabel('Copy manually')).toHaveValue(prompt)
    await fits(page, 'clipboard fallback')
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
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
    await page.getByText('Where do you study?').waitFor()
    await snap('setup-phone')
    await link('Create a free account').click()
    await page.locator('[name=name]').fill('Alex Sample')
    await page.locator('[name=adult]').check()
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
    await button('Add my first subject').click()
    await page.getByLabel('Subject name').fill('Maths')
    await page.getByLabel('Topics').fill('Differentiation')
    await page.getByRole('dialog').getByRole('button', { name: 'Add subject' }).click()
    await page.getByText('Study in your own chat').waitFor()
    await snap('tutorial-phone')
    await button('Copy setup prompt').click()
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /Maths/)
    await button('Close').click()
    assert.equal(await page.locator('nav.dock a').nth(2).textContent(), 'Progress')
    await button('View suggested prompt').first().waitFor()
    await snap('progress-phone')
    await button('View suggested prompt').first().click()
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
    await button('Continue').first().click()
    await expect(page.getByLabel('Your answer')).toHaveValue('4')
    await button('Get a hint').click()
    await page.getByText('Hint recorded.').waitFor()
    await expect(page.getByLabel('I used help')).toBeChecked()
    await page.getByLabel('Time spent in minutes').fill('9')
    await button('Submit answer').click()
    await page.getByText('Saved in History.').waitFor()
    await button('Close').click()
    const record = await api('/api/workspace')
    assert.equal(record.work[0].help, 'assisted')
    assert.equal(record.work[0].minutes, 9)
    await link('Overview').click()
    await page.getByRole('heading', { name: 'Overview' }).waitFor()
    await snap('overview-phone')
    for (const section of ['Subjects', 'Progress', 'History', 'Sharing']) {
      await link(section).click()
      await page.getByRole('heading', { name: section, exact: true }).waitFor()
      await snap(section.toLowerCase() + '-saved-phone')
    }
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
    } else await button('Sign in with a passkey').click()
    await page.getByRole('heading', { name: 'Overview' }).waitFor()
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
