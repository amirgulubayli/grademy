import assert from 'node:assert/strict'
import test from 'node:test'
import { repo, setupFor } from '../src/web/setup'

const hosted = {
  origin: 'https://school.example:443/setup?code=private-code#invite=private-invite',
  worker: true,
}

test('A hosted prompt connects directly, asks for approval and checks access without a write', () => {
  for (const host of ['ChatGPT', 'Claude', 'Gemini', 'Other']) {
    const { prompt, address, oauth, portable } = setupFor(host, hosted)
    assert.ok(oauth && !portable)
    assert.equal(address, 'https://school.example/mcp')
    assert.ok(prompt.includes(address) && prompt.includes(repo))
    assert.match(prompt, /MCP.*\n.*\/mcp\n.*OAuth.*approve/)
    assert.match(prompt, /Only confirm access after get_study_context succeeds/)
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

test('Manual handovers do not ask Gemini or NotebookLM to connect a server', () => {
  for (const host of ['Gemini', 'NotebookLM']) {
    const { prompt, portable } = setupFor(host, { ...hosted, promptOnly: host === 'Gemini' })
    assert.ok(portable)
    assert.match(prompt, /summary I can copy.*next unanswered question/)
    assert.doesNotMatch(prompt, /get_study_context|OAuth|MCP|https:/)
  }
})
