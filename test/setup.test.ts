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

test('A hosted prompt connects directly, asks for approval and checks access without a write', () => {
  for (const host of ['ChatGPT', 'Claude', 'Gemini', 'Other']) {
    const { prompt, address, oauth, portable } = setupFor(host, hosted)
    assert.ok(oauth && !portable)
    assert.equal(address, 'https://school.example/mcp')
    assert.ok(prompt.includes(address) && prompt.includes(repo))
    assert.match(prompt, /MCP.*\n.*\/mcp\n.*OAuth.*approve/)
    assert.match(prompt, /Call get_study_context\. Only confirm access if it succeeds/)
    assert.match(prompt, /Never ask for credentials/)
    assert.doesNotMatch(prompt, /private-code|private-invite|\.zip|save_course|workers\.dev/)
    assert.equal(prompt.includes('chatgpt.com/plugins'), host === 'ChatGPT')
    assert.equal(prompt.includes('Add custom connector'), host === 'Claude')
    assert.equal(prompt.includes('Connected Apps → Custom apps'), host === 'Gemini')
  }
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
    assert.ok(prompt.length < 800)
    assert.match(prompt, /Ask before saving and wait for a receipt/)
    assert.match(prompt, /Respect canSave/)
    assert.match(prompt, /get_lesson_plan/)
    assert.match(prompt, /If you can’t connect, continue in chat/)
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
        assert.match(prompt, /deadlines, mistakes and due reviews/)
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
