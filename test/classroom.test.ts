import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { localStudy, op } from './study-driver'
import type { SharingData } from '../src/domain/sharing'
import { competence } from '../src/domain/placement'

const topic = 'Compare two arguments'
const criterion = 'Anchor each comparison in the text'
const teacher = 'Sam Reviewer'
const comment = 'Reviewer annotation about a second passage'
const answer = 'Only the introduction was compared'
const step = 'Select evidence from both sides first'
const act = 'sharing'

async function setup(t: TestContext) {
  const study = localStudy(t)
  const { learner } = study
  const owner = await learner(teacher)
  const student = await learner('Robin')
  const other = await learner('Jordan')
  const view = (account = student) => account.api<SharingData>(act)
  const course = async (account = student, name = 'History') =>
    (
      await account.api<{ id: string }>('study/save_course', {
        operationId: op(),
        name,
        topics: [topic, 'A separate skill'],
      })
    ).id
  const subjectId = await course()
  await owner.api(act, { action: 'create', name: 'Private seminar' })
  const room = (await view(owner)).rooms[0].id
  async function enrol(guest = student, host = owner, scope = 'class', target = room) {
    const selection = { scope, target }
    const preview = await host.api(act, { ...selection, action: 'preview' })
    const { id, token } = await host.api<{ id: string; token: string }>(act, {
      action: 'invite',
      ...selection,
      ...preview,
      days: 7,
    })
    await guest.api(act, { action: 'claim', token })
    const claimant = (await view(host)).links.find((g) => g.id === id)!.claimant
    await host.api(act, { action: 'approve', id, claimant })
    return id
  }
  const membership = await enrol()
  await owner.api(act, {
    action: 'assign',
    id: room,
    topic,
    question: 'Compare the two passages.',
    due: '2027-01-18',
  })
  const assignment = (await view()).tasks[0].id
  const submit = { action: 'submit', id: assignment, membership, revision: 1, answer }
  await student.api(act, submit)
  const submission = (await view()).submissions[0].id
  const review = { action: 'feedback', id: submission, text: comment, decision: 'revise', criterion }
  const accept = {
    action: 'use_return',
    actor: student.account,
    operationId: op(),
    submission,
    subjectId,
    subjectVersion: 1,
    topic,
    step,
    confirm: true,
  }
  return {
    ...study,
    subjectId,
    owner,
    student,
    other,
    view,
    room,
    assignment,
    membership,
    course,
    enrol,
    submit,
    submission,
    review,
    accept,
  }
}

test('teacher counts use one current submission per member and separate missing, unreviewed and criterion decisions', async (t) => {
  const { db, owner, view, room, assignment, student, review, submit, now } = await setup(t)
  await owner.api(act, review)
  for (let n = 2; n <= 20; n++) {
    const guest = op(),
      member = op()
    await db
      .prepare('INSERT INTO users(id,name) VALUES(?,?)')
      .bind(guest, 'Learner ' + n)
      .run()
    await db
      .prepare(
        "INSERT INTO shares(id,owner,guest,room,scope,approved,claim_until,expires,snapshot) VALUES(?,?,?,?,'class',1,?,?,?)",
      )
      .bind(member, owner.account, guest, room, now() + 1000, now() + 10000, 'Class')
      .run()
    if (n > 16) continue
    const assessment = {
      criterion: n % 2 ? criterion : criterion.toUpperCase(),
      decision: n <= 6 ? 'revise' : n === 7 ? 'unclear' : 'met',
      reviewer: teacher,
      at: now(),
    }
    await db
      .prepare(
        'INSERT INTO submissions(id,assignment,membership,revision,answer,feedback,assessment) VALUES(?,?,?,1,?,?,?)',
      )
      .bind(op(), assignment, member, 'Submitted answer', 'Checked', JSON.stringify(assessment))
      .run()
  }
  const [result] = (await view(owner)).reviews
  assert.deepEqual(result, {
    assignment,
    members: 20,
    submitted: 16,
    reviewed: 16,
    awaiting: 0,
    missing: 4,
    criteria: [{ criterion, met: 9, revise: 6, unclear: 1 }],
  })
  assert.deepEqual((await view()).reviews, [])
  assert.equal((await view()).submissions.length, 1)
  await student.api(act, { ...submit, answer: 'Fresh answer', revision: 2 })
  const [next] = (await view(owner)).reviews
  assert.equal(next.reviewed, 15)
  assert.equal(next.submitted, 16)
  assert.equal(next.awaiting, 1)
  assert.equal(next.missing, 4)
  assert.equal(next.criteria[0].revise, 5)
})

test('private practice uses only approved wording, preserves the lesson and keeps the original return after a revision', async (t) => {
  const { subjectId, owner, student, other, view, course, enrol, submit, review, accept, submission } =
    await setup(t)
  const second = await course(student, 'Languages')
  await enrol(other, student, 'family', subjectId)
  const tutor = await student.connect('Read only', false)
  await student.api('placement', {
    action: 'start',
    subjectId,
    version: 0,
    subjectVersion: 1,
    operationId: op(),
    confirm: true,
    session: {
      topic,
      route: 'teach',
      step: 'My private checkpoint',
      question: 'What is your opening point?',
    },
  })
  await owner.api(act, review)
  assert.deepEqual((await view()).goals, [])
  assert.doesNotMatch(
    JSON.stringify(await tutor('get_study_context', { subjectId })),
    /Select evidence|Reviewer annotation/,
  )
  const before = (await student.web()).placements![0]
  const receipt = await student.api(act, accept)
  assert.deepEqual(await student.api(act, accept), receipt)
  await student.api(act, { ...accept, step: 'Different wording' }, 409)
  const data = await student.web()
  assert.equal(data.placements![0].practice?.submission, submission)
  assert.deepEqual(data.placements![0].session, before.session)
  assert.equal(data.placements![0].version, before.version)
  assert.equal(
    competence(
      data,
      data.subjects.find((s) => s.id === subjectId)!,
    ).independent,
    0,
  )
  const context = await tutor<{ next: { teaching: { first: string } } }>('get_study_context', { subjectId })
  assert.match(context.next.teaching.first, /Select evidence from both sides first/)
  const exposure = new RegExp([comment, teacher, answer, submission, criterion, 'Private seminar'].join('|'))
  assert.doesNotMatch(JSON.stringify(context), exposure)
  assert.doesNotMatch(JSON.stringify(await tutor('get_placement', { subjectId })), exposure)
  assert.doesNotMatch(
    JSON.stringify(await tutor('get_study_context', { subjectId: second, topic })),
    /Select evidence|My private/,
  )
  assert.doesNotMatch(
    JSON.stringify(await tutor('get_study_context', { subjectId, topic: 'A separate skill' })),
    /Select evidence|My private/,
  )
  assert.doesNotMatch(JSON.stringify(await student.api('export')), new RegExp(exposure.source + '|' + step))
  assert.doesNotMatch(JSON.stringify(await view(owner)), /Select evidence|My private|History|Languages/)
  assert.doesNotMatch(
    JSON.stringify(await view(other)),
    new RegExp(exposure.source + '|Select evidence|My private|Languages'),
  )
  assert.equal((await view(owner)).submissions.length, 1)
  await student.api(act, {
    ...submit,
    revision: 2,
    answer: 'The learner deliberately submits another version.',
  })
  const returned = await view()
  assert.equal(returned.goals.length, 1)
  assert.equal(returned.goals[0].revision, 1)
  assert.equal(returned.goals[0].submission, submission)
  assert.equal(returned.submissions.find((r) => r.id === submission)?.assessment?.reviewer, teacher)
  const remove = {
    action: 'remove_return',
    operationId: op(),
    actor: student.account,
    id: receipt.id,
    confirm: true,
  }
  await other.api(act, { ...remove, actor: other.account }, 409)
  await student.api(act, remove)
  assert.deepEqual((await student.web()).placements![0], before)
  assert.equal((await view(owner)).submissions.length, 2)
  assert.doesNotMatch(JSON.stringify(await tutor('get_study_context', { subjectId })), /Select evidence/)
})

test('only the assigned guest can opt in after a return and only for a current course, with immediate revocation', async (t) => {
  const { owner, student, other, subjectId, view, course, enrol, membership, accept, review } = await setup(t)
  const wrong = await course(other)
  await enrol(other)
  await student.api(act, accept, 409)
  await owner.api(act, { ...review, criterion: undefined })
  await other.api(act, { ...accept, actor: other.account, subjectId: wrong }, 409)
  await student.api(act, { ...accept, subjectId: wrong }, 404)
  await student.api(act, { ...accept, actor: other.account }, 409)
  await student.api(act, { ...accept, topic: 'Wrong skill' }, 400)
  await student.api(act, { ...accept, subjectVersion: 2 }, 409)
  await student.api(act, { ...accept, confirm: false }, 400)
  assert.equal((await view()).submissions[0].returnedBy, teacher)
  assert.deepEqual((await view()).goals, [])
  const race = await Promise.all([student.api(act, accept), student.api(act, accept)])
  assert.deepEqual(race[0], race[1])
  assert.equal((await view()).goals.length, 1)
  await student.api(act, { ...accept, operationId: op() }, 409)
  assert.equal((await student.web()).placements![0].version, 0)
  assert.equal((await student.web()).placements![0].subjectId, subjectId)
  assert.equal((await student.api('export')).placements, undefined)
  await owner.api(act, { action: 'revoke', id: membership })
  assert.deepEqual((await view()).goals, [])
  assert.deepEqual((await student.web()).placements, [])
  assert.deepEqual((await view()).tasks, [])
  assert.deepEqual((await view(owner)).submissions, [])
  await student.api(act, { ...accept, operationId: op() }, 409)
})

test('an expired or archived class no longer affects connected practice, even when old submissions remain stored', async (t) => {
  const { owner, student, advance, view, accept, review, room, db } = await setup(t)
  await owner.api(act, review)
  await student.api(act, accept)
  advance(7 * 86400000 + 1)
  assert.deepEqual((await view()).goals, [])
  assert.deepEqual((await student.web()).placements, [])
  const [summary] = (await view(owner)).reviews
  assert.equal(summary.members, 0)
  assert.equal(summary.reviewed, 0)
  await owner.api(act, { action: 'archive', id: room })
  assert.equal(await db.prepare('SELECT count(*) FROM classroom_goals').first('count(*)'), 0)
})
