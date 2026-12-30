import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readMoodleFile } from '../src/web/MoodleExtension'
import { course } from '../src/server/contracts'
const outline = {
  format: 'grademy-moodle-v1',
  name: 'Methods 3',
  sections: [
    { label: 'Fourier series', materials: ['Practice sheet 2'] },
    { label: 'PDEs', materials: [] },
  ],
}
test('Moodle browser outlines contain only reviewed course fields and fit the save schema', () => {
  const result = readMoodleFile(JSON.stringify(outline))
  assert.deepEqual(result.topics, ['Fourier series', 'PDEs'])
  assert.match(result.source, /Fourier series — Practice sheet 2/)
  assert.ok(course.safeParse({ ...result, operationId: crypto.randomUUID() }).success)
})
test('Moodle browser outlines reject hidden instructions in extra fields, links and duplicates', () => {
  for (const data of [
    { ...outline, token: 'private' },
    { ...outline, name: 'https://example.org' },
    { ...outline, sections: [...outline.sections, { label: 'pdes', materials: [] }] },
    { ...outline, sections: [{ label: 'A', materials: ['sesskey=secret'] }] },
    { ...outline, sections: [{ label: 'A', materials: Array(60).fill('a'.repeat(100)) }] },
    { ...outline, name: 'x\nhidden' },
  ])
    assert.throws(() => readMoodleFile(JSON.stringify(data)))
  assert.throws(() => readMoodleFile('x'.repeat(65000)))
  assert.throws(() => readMoodleFile('not JSON'))
})
test('Moodle extension limits optional access to UCL Moodle and Grademy', () => {
  const manifest = JSON.parse(readFileSync('extension/manifest.json', 'utf8'))
  assert.equal(manifest.manifest_version, 3)
  assert.deepEqual(manifest.permissions, ['activeTab', 'scripting', 'storage', 'alarms'])
  assert.deepEqual(manifest.optional_host_permissions, ['https://moodle.ucl.ac.uk/*', 'https://grademy.io/*'])
  for (const key of ['host_permissions', 'content_scripts', 'externally_connectable'])
    assert.ok(!(key in manifest))
  assert.match(manifest.content_security_policy.extension_pages, /connect-src https:\/\/grademy\.io;/)
})
