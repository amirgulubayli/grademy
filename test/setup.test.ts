import assert from 'node:assert/strict'
import test from 'node:test'
import {
  notebookReturn,
  notebookFormats,
  notebookPrompt,
  notebookTransfer,
  type NotebookFormat,
} from '../src/domain/notebook'
import { lessonStarts, readSetup, repo, setupFor, setupLink } from '../src/web/setup'

const hosted = {
  origin: 'https://school.example:443/setup?code=private-code#invite=private-invite',
  worker: true,
}

test('Setup retains public choices through sign-in while leaving answers and secrets behind', () => {
  for (const [search, query] of [
    ['?ai=Claude&method=diagnose&mode=chat', 'ai=Claude&method=diagnose&mode=chat'],
    ['?ai=ChatGPT&method=draw&step=connect', 'ai=ChatGPT&method=draw&step=connect'],
    ['?ai=Claude&step=connect&mode=chat', 'ai=Claude&mode=chat'],
    ['?ai=NotebookLM&step=connect', 'ai=NotebookLM'],
    ['?ai=Gemini&step=https://example.org', 'ai=Gemini'],
    ['?ai=NotebookLM&format=Audio%20Overview&method=exam&mode=chat', 'ai=NotebookLM&format=Audio+Overview'],
    ['?ai=Gemini&format=Infographic&method=draw', 'ai=Gemini&method=draw'],
    ['?ai=__proto__&method=constructor&format=toString', 'ai=ChatGPT'],
    ['?ai=NotebookLM&format=constructor', 'ai=NotebookLM'],
  ]) {
    const choice = readSetup(search + '&code=secret&answer=private&redirect=https://example.org&connected=1')
    for (const [route, prefix] of [
      ['setup', '/setup?'],
      ['login', '/app?setup=1&'],
      ['signup', '/app?intent=create&setup=1&'],
    ] as const) {
      const next = setupLink(choice, route)
      assert.equal(next, prefix + query)
      assert.equal(setupLink(readSetup(new URL(next, hosted.origin).search)), '/setup?' + query)
    }
  }
  assert.equal(readSetup('', 'Claude').host, 'Claude')
})

test('An assistant without access has a two-line reply with one safe link and a way to start immediately', () => {
  for (const host of ['ChatGPT', 'Claude', 'Gemini']) {
    const { prompt, address, oauth, portable } = setupFor(host, hosted)
    assert.ok(oauth && !portable)
    assert.equal(address, 'https://school.example/mcp')
    const [condition, link, start, success, ...extra] = prompt.split('\n\n')
    assert.match(condition, /don’t have the get_study_context tool.*two lines.*no introduction/)
    assert.equal(
      link,
      `[Connect Grademy to ${host}](https://school.example/setup?ai=${host}&step=connect) to keep your progress across chats.`,
    )
    assert.equal(start, 'To start here without saving, tell me what you’re studying.')
    assert.match(success, /call it first.*fails.*same two lines/)
    assert.deepEqual(extra, [])
    assert.equal(prompt.match(/https:\/\//g)?.length, 1)
    assert.ok(!prompt.includes(address) && !prompt.includes(repo))
    assert.doesNotMatch(
      prompt,
      /OAuth|MCP|canSave|receipt|registration|bearer|local browser|reply “connected”/i,
    )
    assert.doesNotMatch(prompt, /private-code|private-invite|\.zip|save_course|workers\.dev/)
  }
})

test('An unrecognised client gets its own server address without a guessed provider or unsafe link', () => {
  const { prompt } = setupFor('Other](https://wrong.example)', hosted)
  assert.match(prompt, /https:\/\/school\.example\/mcp\n.*OAuth.*review access/)
  assert.doesNotMatch(prompt, /wrong\.example|private-code|private-invite/)
})

test('Laptop, loopback and reverse proxy setups keep secrets in the desktop client', () => {
  for (const [origin, worker] of [
    ['http://127.0.0.1:4173', false],
    ['https://localhost:5173', true],
    ['https://[::1]', true],
    ['https://tutor.example', false],
  ] as const) {
    const { prompt, address, oauth } = setupFor('ChatGPT', { origin, worker })
    assert.ok(!oauth)
    assert.equal(address, origin + '/mcp')
    assert.match(prompt, /desktop client.*\n.*\/mcp\n.*credential settings/)
    assert.doesNotMatch(prompt, /OAuth|chatgpt.com|workers\.dev/)
  }
})

test('A plain tutor can teach without credentials or a server', () => {
  for (const host of ['ChatGPT', 'Claude', 'Gemini']) {
    const { prompt, portable } = setupFor(host, { ...hosted, promptOnly: true })
    assert.ok(portable)
    assert.match(prompt, /Keep the answer, diagnosis and hints hidden/)
    assert.match(prompt, /Only when I say “finish”/)
    assert.match(prompt, /summary I can copy.*next unanswered question/)
    assert.match(prompt, /exam-style questions or a full mock paper/)
    assert.doesNotMatch(prompt, /get_study_context|OAuth|MCP|https:/)
  }
})

test('NotebookLM starts with an offline-capable guide and a separate format prompt', () => {
  const { prompt, portable } = setupFor('NotebookLM', hosted)
  assert.equal(portable, true)
  assert.equal(prompt, notebookPrompt('Quiz'))
  const prompts = new Set<string>()
  for (const name of Object.keys(notebookFormats) as NotebookFormat[]) {
    const value = notebookPrompt(name)
    prompts.add(value)
    assert.ok(value.includes(name) && value.includes(notebookFormats[name]))
    assert.match(value, /Learning guide in Markdown.+worked example.+practice questions/)
    assert.match(value, /ask before using get_course and get_study_brief/)
    assert.match(value, /Do not upload, save or share anything/)
    assert.doesNotMatch(value, /create_source|private-code|private-invite|https:|OAuth|MCP/)
  }
  assert.equal(prompts.size, 6)
  assert.match(notebookTransfer, /preview the exact guide and destination.+explicit approval.+create_source/)
  assert.match(notebookTransfer, /Never export the raw study brief/)
  assert.match(notebookTransfer, /Add sources manually/)
})

test('A single short prompt hands personalisation to the authorised connection', () => {
  for (const host of ['ChatGPT', 'Claude', 'Gemini'] as const) {
    const { prompt } = setupFor(host, hosted)
    assert.ok(prompt.length < 600)
    assert.match(prompt, /Ask before saving/i)
    assert.match(prompt, /Never invent progress or ask for credentials/)
    assert.match(prompt, /On success, suggest one next step/)
    assert.match(prompt, /ask what I’m studying/)
    assert.doesNotMatch(prompt, /private-code|private-invite|access_token|#invite/)
  }
})

test('Lesson examples carry one approved starting technique into the learner’s own chat', () => {
  const choices = Object.values(lessonStarts).map(([, instruction]) => instruction)
  for (const [method, [, instruction]] of Object.entries(lessonStarts)) {
    for (const promptOnly of [false, true]) {
      const { prompt } = setupFor('ChatGPT', { ...hosted, method, promptOnly })
      assert.deepEqual(
        choices.filter((text) => prompt.includes(text)),
        [instruction],
      )
      assert.doesNotMatch(prompt, /private-invite|private-code|£|percentages/i)
      if (!promptOnly) {
        assert.ok(prompt.includes('/setup?ai=ChatGPT&method=' + method + '&step=connect'))
        assert.ok(prompt.length < 800)
      } else assert.doesNotMatch(prompt, /get_study_context|OAuth|MCP|https:/)
    }
  }
  for (const method of ['private-code', 'constructor', '__proto__', 'toString', 'recall\nextra']) {
    assert.deepEqual(setupFor('Gemini', { ...hosted, method }), setupFor('Gemini', hosted))
  }
  assert.equal(setupFor('NotebookLM', { ...hosted, method: 'recall' }).prompt, notebookPrompt('Quiz'))
})

test('NotebookLM can bring a single question back without a connection or a verified mark', () => {
  assert.match(notebookReturn, /one question.*answer and any help/)
  assert.match(notebookReturn, /receipt.*editable recap/)
  assert.match(notebookReturn, /Do not assume/)
})
