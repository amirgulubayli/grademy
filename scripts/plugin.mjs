import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, lstatSync } from 'node:fs'
import { strToU8, strFromU8, unzipSync, zipSync } from 'fflate'
import { parse } from 'yaml'

const path = (name) => new URL('../' + name, import.meta.url)
function read(name) {
  assert.ok(lstatSync(path(name)).isFile())
  return readFileSync(path(name), 'utf8').replaceAll('\r\n', '\n')
}
const plugin = JSON.parse(read('plugin.json'))
const manifest = JSON.parse(read('mcp.json'))
const origin = new URL(process.env.GRADEMY_PLUGIN_ORIGIN || plugin.homepage)
assert.ok(
  origin.protocol === 'https:' &&
    !origin.username &&
    !origin.password &&
    !origin.hash &&
    !origin.search &&
    origin.pathname === '/',
  'Use the exact public HTTPS origin for plugin builds',
)
plugin.homepage = origin.origin
const endpoint = manifest.mcpServers.grademy
endpoint.url = origin.origin + '/mcp'
const auth = endpoint.extensions['com.openai'].auth
auth.authorizationUrl = origin.origin + '/authorize'
auth.tokenUrl = origin.origin + '/oauth/token'
auth.registrationUrl = origin.origin + '/oauth/register'
const ui = plugin.extensions['com.openai'].interface
assert.equal(plugin.version, JSON.parse(read('package.json')).version)
assert.ok(ui.shortDescription.length <= 30 && ui.shortDescription.length > 0)
assert.equal(ui.category, 'Education & Research')
assert.ok(ui.defaultPrompt.length <= 3 && ui.defaultPrompt.every((s) => s.length <= 128))
assert.equal(endpoint.extensions['com.openai'].auth.client.mode, 'dcr')
assert.equal(endpoint.type, 'streamable-http')
const sources = [
  'assets/grademy.svg',
  'skills/grademy/SKILL.md',
  'skills/grademy/references/connected.md',
  'skills/grademy/references/teaching.md',
]
const files = Object.fromEntries(sources.map((n) => [n, strToU8(read(n))]))
for (const [file, value] of Object.entries({ 'plugin.json': plugin, 'mcp.json': manifest })) {
  files[file] = strToU8(JSON.stringify(value, null, 2) + '\n')
}
for (const key of ['composerIcon', 'logo']) assert.ok(files[ui[key].slice(2)])
const skill = strFromU8(files['skills/grademy/SKILL.md'])
const intro = parse(skill.split('---')[1])
assert.equal(intro.name, plugin.name)
assert.equal(typeof intro.description, 'string')
for (const ref of sources.slice(2)) assert.ok(skill.includes(ref.slice('skills/grademy/'.length)))
const archive = zipSync(files, { level: 9, mtime: new Date(2026, 0, 1) })
const unpacked = unzipSync(archive)
assert.deepEqual(Object.keys(unpacked), Object.keys(files))
for (const name of Object.keys(files)) assert.deepEqual(unpacked[name], files[name])
writeFileSync(path('public/grademy.zip'), archive)
console.log(
  'Validated grademy ' + plugin.version + ' · ' + Object.keys(files).length + ' files · ' + endpoint.url,
)
