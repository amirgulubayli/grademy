import assert from 'node:assert/strict'
import test from 'node:test'
import { expect } from '@playwright/test'
import { fits, openBrowser, visit } from './browser-kit.mjs'

test('Role-specific tabs, private invitations, a class, feedback and withdrawal', async (t) => {
  const browser = await openBrowser(t)
  const seats = []
  const join = async (role) => {
    const seat = await visit(browser, 360, 800)
    seats.push(seat)
    await seat.api('/api/auth/create', { role, name: 'Alex Sample', timezone: 'Europe/London', adult: true })
    await seat.page.goto('/app')
    return seat
  }
  const nav = (s, name) => s.page.locator('nav.dock').getByRole('link', { name, exact: true }).click()
  async function invite(sender, recipient, scope) {
    await nav(sender, 'Sharing')
    await sender.page.getByLabel('What to share').selectOption(scope)
    const choice = sender.page.locator('fieldset').locator('select').nth(1)
    await expect(choice.locator('option').nth(1)).toBeAttached()
    await choice.selectOption({ index: 1 })
    await sender.button('Preview as recipient').click()
    await sender.button('Create one-use link').click()
    const url = await sender.page.locator('input[readonly]').inputValue()
    assert.ok(url.includes('#invite='))
    await recipient.page.goto(url)
    await recipient.button('Request access as Alex Sample').click()
    await recipient.button('Withdraw request').waitFor()
    await sender.button('Refresh').click()
    await sender.button('Approve Alex Sample').click()
    await sender.button('Stop sharing').first().waitFor()
    await recipient.button('Refresh').click()
    await recipient.button('Leave').first().waitFor()
  }
  try {
    const learner = await join('student')
    await learner.page.locator('.dock').waitFor()
    const { id: subjectId } = await learner.api('/api/study/save_course', {
      operationId: crypto.randomUUID(),
      name: 'Physics',
      topics: ['Moments'],
    })
    const question = await learner.api('/api/study/issue_activity', {
      operationId: crypto.randomUUID(),
      subjectId,
      mode: 'practice',
      title: 'An original question',
      topic: 'Moments',
      prompt: 'An 8 N force is perpendicular at 0.5 m. Give the moment in Nm.',
      solution: '4',
    })
    await learner.api('/api/study/submit_attempt', {
      operationId: crypto.randomUUID(),
      id: question.id,
      version: 1,
      answer: '4',
      help: 'independent',
    })
    await learner.page.reload()
    const parent = await join('parent')
    await parent.page.getByRole('heading', { name: 'Family', exact: true }).waitFor()
    await invite(learner, parent, 'family')
    await nav(parent, 'Updates')
    await parent.page.getByText(/1 completed checks?/).waitFor()
    assert.equal(await parent.page.getByText(/perpendicular/).count(), 0)
    await fits(parent.page, 'Updates')
    await learner.button('Stop sharing').click()
    await expect(learner.button('Stop sharing')).toHaveCount(0)
    await parent.button('Refresh').click()
    await parent.page.getByText('Waiting for a family invitation').waitFor()
    const tutor = await join('tutor')
    await tutor.page.getByRole('heading', { name: 'Learners', exact: true }).waitFor()
    await tutor.button('Account and settings').click()
    await tutor.button(/Teaching preferences/).click()
    await expect(tutor.page.locator('select[name=role] option')).toHaveText([
      'Student',
      'Parent',
      'Teacher or tutor',
    ])
    await expect(tutor.page.locator('select[name=role]')).toHaveValue('tutor')
    await tutor.button('Close').click()
    await invite(learner, tutor, 'tutor')
    const teachingLinks = ['Learners', 'Classes', 'Assignments', 'Sharing']
    await expect(tutor.page.locator('.dock a')).toHaveText(teachingLinks)
    await nav(tutor, 'Learners')
    await tutor.page.getByText('Review answer and suggest a next step').click()
    await tutor.page.getByLabel('Next step for Alex Sample').fill('Explain the lever arm.')
    await tutor.button('Share suggestion').click()
    await tutor.button('Replace suggestion').waitFor()
    await tutor.page.goto('/app#sessions')
    await expect(tutor.page.getByRole('heading', { name: 'Learners', exact: true })).toBeVisible()
    await fits(tutor.page, 'Teaching workspace')
    await nav(tutor, 'Classes')
    await expect(tutor.page.getByLabel('Class name')).toBeVisible()
    await learner.button('Refresh').click()
    await learner.page.getByText(/Explain the lever arm/).waitFor()
    await learner.button('Stop sharing').click()
    await expect(learner.button('Stop sharing')).toHaveCount(0)
    const teacher = await join('teacher')
    await expect(teacher.page.locator('.dock a')).toHaveText(teachingLinks)
    await nav(teacher, 'Learners')
    await teacher.page.getByText('Waiting for a learner').waitFor()
    await expect(teacher.page.getByText(/perpendicular/)).toHaveCount(0)
    await nav(teacher, 'Classes')
    await teacher.page.getByLabel('Class name').fill('Physics seminar')
    await teacher.button('Create class').click()
    await teacher.page.getByRole('heading', { name: 'Physics seminar' }).waitFor()
    await fits(teacher.page, 'Classes')
    await invite(teacher, learner, 'class')
    await nav(teacher, 'Assignments')
    await teacher.page.getByText('New assignment').click()
    await teacher.page.getByLabel('Topic').fill('Turning forces')
    await teacher.page.getByLabel('Question').fill('How could you double the moment?')
    await teacher.page
      .getByLabel('Due date')
      .fill(new Date(Date.now() + 86400000 * 5).toISOString().slice(0, 10))
    await teacher.button('Publish to Physics seminar').click()
    await teacher.page.getByText('How could you double the moment?').waitFor()
    await learner.button('Refresh').click()
    assert.equal((await learner.api('/api/workspace')).commitments.length, 0)
    await learner.page.getByText('Add to my plan', { exact: true }).click()
    await learner.page.getByLabel('My subject').selectOption(subjectId)
    await learner.page.getByLabel('Minutes remaining').fill('12')
    await learner.button('Add deadline to my plan').click()
    await learner.page.getByText('Assignment added to your private plan.').waitFor()
    const tasks = (await learner.api('/api/workspace')).commitments
    assert.equal(tasks.length, 1)
    assert.deepEqual(
      [tasks[0].subjectId, tasks[0].title, tasks[0].minutes],
      [subjectId, 'Turning forces', 12],
    )
    assert.equal((await teacher.api('/api/workspace')).commitments.length, 0)
    assert.doesNotMatch(JSON.stringify(await teacher.api('/api/sharing')), new RegExp(tasks[0].id))
    await learner.page.getByLabel(/Only this response/).fill('Double the force.')
    await learner.button('Submit answer').click()
    await learner.page.getByText('Awaiting review').waitFor()
    await teacher.button('Refresh').click()
    await teacher.page.getByLabel('Feedback for Alex Sample').fill('Good. Keep distance and angle fixed.')
    await teacher.button('Publish feedback').click()
    await teacher.page.getByText(/Keep distance and angle fixed/).waitFor()
    await learner.button('Refresh').click()
    await learner.button('Submit revision').waitFor()
    learner.page.once('dialog', (d) => d.accept())
    await learner.button('Leave').click()
    await expect(learner.button('Leave')).toHaveCount(0)
    assert.equal((await teacher.api('/api/sharing')).submissions.length, 0)
    for (const seat of seats) assert.deepEqual(seat.errors, [])
  } finally {
    await Promise.all(seats.map((s) => s.cleanup()))
  }
})
