import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { expect } from '@playwright/test'
import { chooseKey, fits, openBrowser, visit, local } from './browser-kit.mjs'

test('A first visit and setup still work when the optional session check fails', async (t) => {
  const browser = await openBrowser(t)
  const { context, page, link, button, errors } = await visit(browser, 390, 844)
  try {
    await page.route('**/api/auth/session', (route) =>
      route.fulfill({ status: 403, json: { error: 'Gateway unavailable' } }),
    )
    const failedSession = () =>
      page.waitForResponse(
        (res) => new URL(res.url()).pathname === '/api/auth/session' && res.status() === 403,
      )
    await Promise.all([failedSession(), page.goto('/')])
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Studying with AI, optimized for free.')
    await expect(page.locator('.hero .lede')).toHaveText(
      'Grademy helps your AI tutor pick up where you left off, explain a tricky idea another way and plan around your next exam.',
    )
    await expect(page.locator('meta[name=description]')).toHaveAttribute(
      'content',
      await page.locator('.hero .lede').innerText(),
    )
    await expect(link('Sign in')).toBeVisible()
    await Promise.all([failedSession(), link('Get Started').click()])
    assert.equal(new URL(page.url()).pathname, '/setup')
    await expect(button('Copy this prompt')).toBeVisible()
    await button('Claude').click()
    await expect(button('Claude')).toHaveAttribute('aria-pressed', 'true')
    await button('View prompt').click()
    await expect(page.getByLabel('Suggested prompt')).toHaveValue(/get_study_context/)
    if (local) {
      await button('Setup help').focus()
      await page.keyboard.press('Enter')
      await expect(button('Back to setup')).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(button('Setup help')).toBeFocused()
      await button('Setup help').click()
    } else await expect(link('Open Claude Connectors')).toBeVisible()
    await button('Use without connecting').click()
    await button('View prompt').click()
    await expect(page.getByLabel('Suggested prompt')).toHaveValue(/one useful question/)
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
  }
})

test('Landing, interactive teaching, sample progress, recall and notebook setup', async (t) => {
  const browser = await openBrowser(t)
  const { context, page, button, link, errors } = await visit(browser)
  const shot = async (label, fullPage = false) => {
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.images].map((image) => image.decode()))
    })
    await fits(page, label)
    if (process.env.GRADEMY_CAPTURE === '1')
      await page.screenshot({ path: 'test-results/' + label + '.png', fullPage, animations: 'disabled' })
  }
  try {
    await page.goto('/#how')
    const chapter = page.locator('#how')
    await expect(chapter).toBeInViewport()
    await expect(chapter).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(chapter.getByRole('link', { name: 'setup prompt' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/setup$/)
    await expect(button('Copy this prompt')).toBeVisible()
    await page.goBack()
    await expect(chapter).toBeInViewport()
    await link('Try a sample question').click()
    const practice = page.locator('#try')
    await expect(practice).toBeFocused()
    await expect(practice).toContainText('One topic, infinite ways to learn it.')
    await expect(page.locator('#courses')).toHaveText('From preschool to postgraduate research.')
    await expect(button('Active recall')).toHaveAttribute('aria-pressed', 'true')
    const answer = page.getByLabel('Your answer', { exact: true })
    await expect(practice).toContainText('25% of 40')
    await answer.fill('20')
    await answer.press('Enter')
    await expect(practice).toContainText('Have another look.')
    await expect(button('Try “Worked example”')).toBeVisible()
    await button('New question').click()
    await expect(practice).toContainText('20% of 100')
    await expect(answer).toHaveValue('')
    await button('Give me a hint').click()
    await answer.fill('20')
    await button('Check').click()
    await expect(practice).toContainText('Correct with a hint.')
    await button('New question').click()
    await expect(practice).toContainText('75% of 160')
    await answer.fill('120')
    await button('Check').click()
    await expect(practice).toContainText('Correct on your own.')
    await button('Try “Apply it”').click()
    await button('25% off').click()
    await expect(practice).toContainText('saves you £3 more')
    await button('Connect the dots').click()
    await button('75%').click()
    await expect(button('Try “Spot the error”')).toBeVisible()
    await button('Reset example').click()
    await button('Give me a hint').click()
    await button('75%').click()
    await expect(practice).toContainText('Correct with a hint')
    await button('Try “Draw it”').click()
    await expect(practice.getByRole('img')).toHaveAccessibleName('Three of five equal strips are shaded.')
    await button('60%').click()
    await expect(practice).toContainText('Correct on your own')
    await button('Worked example').click()
    await button('£30').click()
    await expect(practice).toContainText('Have another look')
    await button('Reset example').click()
    await button('£24').click()
    await expect(practice).toContainText('Correct on your own')
    await button('Spot the error').click()
    await button('Took off £25').click()
    await expect(practice).toContainText('Correct on your own')
    await button('Teach it back').click()
    await button('Show one explanation').click()
    await expect(practice).toContainText('The base changes.')
    await button('Exam question').click()
    await button('Show mark scheme').click()
    await expect(practice).toContainText('£90')
    await expect(page.locator('#progress')).toContainText('28 of 33')
    await button('Day 7').click()
    await expect(page.locator('#progress')).toContainText('15 of 17')
    const slider = page.getByRole('slider')
    await slider.press('Home')
    for (let i = 1; i <= 14; i++) {
      await expect(slider).toHaveAttribute('aria-valuetext', new RegExp('^Day ' + i + ', '))
      if (i < 14) await slider.press('ArrowRight')
    }
    await expect(page.locator('#progress')).toContainText('Goal met')
    for (const [name, phrase] of [
      ['With a hint', 'still due'],
      ['Missed it', 'Revisit'],
      ['Recalled it', 'nine days'],
    ]) {
      await button(name).click()
      await expect(page.locator('#recall').getByRole('status')).toContainText(phrase)
    }
    await expect(page.locator('#sharing')).toContainText('Teachers & tutors')
    await expect(page.locator('main')).not.toContainText('18 and over')
    await expect(page.locator('main')).not.toContainText('How your next chat might start')
    await expect(page.locator('main')).not.toContainText('Copy MCP setup prompt')
    await page.goto('/support')
    await expect(page.locator('main')).toContainText('official syllabus')
    await page.goto('/#notebook')
    await expect(page.locator('#notebook')).toBeFocused()
    await expect(page.locator('#notebook').locator('select, textarea, button')).toHaveCount(0)
    await link('Make a learning guide').click()
    await expect(button('NotebookLM')).toHaveAttribute('aria-pressed', 'true')
    const downloading = page.waitForEvent('download')
    await link('Download an example guide').click()
    const example = await downloading
    assert.equal(example.suggestedFilename(), 'grademy-percentages.md')
    assert.deepEqual(await readFile(await example.path()), await readFile('public/percentages.txt'))
    const format = page.getByLabel('NotebookLM format')
    for (const name of [
      'Quiz',
      'Audio Overview',
      'Video Overview',
      'Flashcards',
      'Infographic',
      'Slide Deck',
    ]) {
      await format.selectOption(name)
      await button('View prompt').click()
      const guide = await page.getByLabel('Suggested prompt').inputValue()
      assert.ok(guide.includes(name) && guide.includes('Learning guide in Markdown'))
      await button('Copy this prompt').click()
      await expect
        .poll(async () =>
          (await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n'),
        )
        .toBe(guide)
      await button('Hide prompt').click()
    }
    await page.reload()
    await expect(button('NotebookLM')).toHaveAttribute('aria-pressed', 'true')
    await expect(format).toHaveValue('Slide Deck')
    await expect(link('Sign in')).toHaveAttribute('href', '/app?setup=1&ai=NotebookLM&format=Slide+Deck')
    await expect(page.getByText('Start in ChatGPT or Claude')).toBeVisible()
    await page.goto('/privacy')
    await expect(page.locator('main')).toContainText('18 and over')
    await page.goto('/terms')
    await expect(page.locator('main')).toContainText('18 and over')
    await page.goto('/')
    for (const [width, height, scheme] of [
      [1280, 900, 'light'],
      [390, 844, 'light'],
      [320, 680, 'dark'],
      [768, 930, 'dark'],
    ]) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await page.setViewportSize({ width, height })
      await page.evaluate(() => window.scrollTo(0, 0))
      await expect(link('How it works')).toBeVisible()
      await shot('public-' + width, true)
      await link('How it works').focus()
      await page.keyboard.press('Enter')
      await expect(chapter).toBeInViewport()
      await link('Try a sample question').click()
      await expect(page.locator('#try')).toBeInViewport()
      await button('Spot the error').click()
      await button('Added the discount').click()
      await fits(page, 'lesson feedback ' + width)
      await link('Try on my topic').click()
      await button('View prompt').click()
      const custom = page.getByLabel('Suggested prompt')
      await expect(custom).toHaveValue(/plausible mistake/)
      await expect(custom).not.toHaveValue(/Added the discount|£80/)
      await button('Claude').click()
      await expect(link('Sign in')).toHaveAttribute('href', '/app?setup=1&ai=Claude&method=diagnose')
      await button('View prompt').click()
      await expect(custom).toHaveValue(/plausible mistake/)
      await button('Copy this prompt').click()
      await expect(button('Copied')).toBeVisible()
      await button('Clear lesson choice, Spot the error').click()
      await expect(button('Copy this prompt')).toBeVisible()
      assert.equal(new URL(page.url()).search, '?ai=Claude')
      await button('View prompt').click()
      await expect(custom).not.toHaveValue(/plausible mistake/)
      await fits(page, 'guide prompt ' + width)
      await button('NotebookLM').click()
      await shot('notebook-' + width, true)
      await page.goto('/app?intent=create')
      await chooseKey(page)
      await button('Create free account').waitFor()
      const agreement = page.getByRole('checkbox')
      await expect(agreement).toHaveAccessibleName(
        'I agree to the beta terms and have read the privacy notice.',
      )
      await expect(agreement).toHaveJSProperty('required', true)
      await expect(agreement).not.toBeChecked()
      await expect(link('beta terms')).toHaveAttribute('href', '/terms')
      await expect(link('privacy notice')).toHaveAttribute('href', '/privacy')
      await shot('register-' + width, true)
      await button('Sign in').click()
      await chooseKey(page, false)
      await button('Use my sign-in key').waitFor()
      await shot('signin-' + width, true)
      await page.goto('/')
      await link('Get Started').click()
      await button('Copy this prompt').waitFor()
      assert.equal(new URL(page.url()).pathname, '/setup')
      await expect(page.locator('main')).not.toContainText('Create your account')
      await expect(page.getByLabel('Suggested prompt')).toHaveCount(0)
      await expect(page.locator('.setup-guide details')).toHaveCount(0)
      await shot('connect-' + width, true)
      await button('View prompt').click()
      await expect(page.getByLabel('Suggested prompt')).toBeVisible()
      await fits(page, 'expanded prompt')
      await button('Claude').click()
      await expect(page.getByLabel('Suggested prompt')).toHaveCount(0)
      await page.reload()
      await expect(button('Claude')).toHaveAttribute('aria-pressed', 'true')
      await page.goto('/')
    }
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
  }
})
