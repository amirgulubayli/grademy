import assert from 'node:assert/strict'
import test from 'node:test'
import { expect } from '@playwright/test'
import { fits, openBrowser, visit } from './browser-kit.mjs'

test('Public journey from a deep link through both practice outcomes to a short setup', async (t) => {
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
    await link('Try a question').click()
    await expect(page.locator('#try')).toBeFocused()
    await button('Give me a hint').click()
    await button('8 N').click()
    await expect(page.getByText('Correct with a hint')).toBeVisible()
    await link('See the next lesson').click()
    await expect(page.locator('#plan')).toContainText('without a hint')
    await button('Try another').click()
    await button('5 N').click()
    await expect(page.getByText('Correct on your own')).toBeVisible()
    await expect(page.locator('#plan')).toContainText('a door')
    await button('Try another').click()
    await button('4 N').click()
    await expect(page.getByText('Needs another look')).toBeVisible()
    await expect(page.locator('#plan')).toContainText('turning effect')
    await button('Reset example').click()
    await button('9 N').click()
    await expect(page.getByText('Correct on your own')).toBeVisible()
    await button('Try another').click()
    await button('12 N').click()
    await expect(page.locator('#plan')).toContainText('seesaw')
    await page.getByText('Will it follow my curriculum?').click()
    await expect(page.getByText(/official syllabus/)).toBeVisible()
    await expect(page.getByRole('blockquote')).toHaveCount(1)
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
      await link('See the next chat').click()
      await expect(page.locator('#plan')).toBeInViewport()
      await link('Choose your AI').click()
      await button('Copy the prompt').waitFor()
      await expect(page.getByLabel('Suggested prompt')).toHaveCount(0)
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
