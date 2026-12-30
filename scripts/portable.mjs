import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { zipSync, strToU8, unzipSync } from 'fflate'
import { createHash } from 'node:crypto'
import { relative, resolve, sep } from 'node:path'

// Ship only the compiled application, public assets, schema, licences and a plain-text launcher.
const root = process.cwd()
const files = {}
const add = (name, bytes) => {
  assert.ok(!name.includes('..') && !name.startsWith('/') && !name.includes('\\'))
  files[name] = typeof bytes === 'string' ? strToU8(bytes) : new Uint8Array(bytes)
}
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const bundle = await build({
  entryPoints: ['src/local.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22.21',
  write: false,
  banner: {
    js: "import {createRequire as loadModule} from 'node:module';const require=loadModule(import.meta.url);",
  },
  legalComments: 'eof',
  minify: true,
  logLevel: 'warning',
})
add('src/server/grademy.mjs', bundle.outputFiles[0].contents)
add(
  'start.mjs',
  `import {homedir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
process.env.GRADEMY_DATABASE ||= join(homedir(),'.grademy','study.sqlite')
await import('./src/server/grademy.mjs')
`,
)
add(
  'README.txt',
  `grademy ${pkg.version}

Install Node.js 22.21 or newer. Unzip this entire folder, open a terminal here and run

  node start.mjs

Open http://127.0.0.1:4173 in your browser. Leave the terminal running while you study.
Use Ctrl+C to stop. No npm install, public account or remote database is required.
Local sign-in keys work only on this instance. Keep your key in a password manager.
The database lives in .grademy/study.sqlite in your home directory. Back it up
after stopping the process. Treat it like a private document. Export from Account
if you want to transfer selected study work to another instance.

A local MCP client can use http://127.0.0.1:4173/mcp with a separate bearer key
created under Account > AI connections. Never paste either key into chat.
The bundled service listens on the loopback address by default. Keep it private.

Source and configuration
https://github.com/amirgulubayli/grademy
`,
)
add('LICENSE', readFileSync('LICENSE'))
for (const dir of ['migrations', 'dist']) {
  for (const f of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (!f.isFile()) continue
    const file = relative(root, resolve(f.parentPath, f.name)).split(sep).join('/')
    if (
      dir === 'migrations'
        ? !/^migrations\/\d+_\w+\.sql$/.test(file)
        : !/^dist\/(?:assets\/[\w.-]+\.(?:css|js)|[\w.-]+\.(?:html|svg|woff2|txt|png)|study-push\.js|manifest\.webmanifest)$/.test(
            file,
          )
    )
      continue
    add(file, readFileSync(file))
  }
}
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'))
const notices = []
for (const [path, info] of Object.entries(lock.packages)) {
  if (!path || info.dev || !existsSync(path)) continue
  const license = readdirSync(path).find((n) => /^(licen[sc]e|copying)(\..+)?$/i.test(n))
  assert.ok(license, 'Missing licence in ' + path)
  notices.push(
    path.split('node_modules/').at(-1) +
      ' ' +
      info.version +
      ' · ' +
      info.license +
      '\n' +
      readFileSync(path + '/' + license, 'utf8'),
  )
}
add('THIRD_PARTY.txt', notices.join('\n\n'))
assert.ok(files['dist/index.html'] && files['migrations/0001_core.sql'])
const bytes = zipSync(files, { level: 7, mtime: new Date(2026, 0, 1) })
const decoded = unzipSync(bytes)
assert.deepEqual(Object.keys(decoded), Object.keys(files))
for (const key of Object.keys(files)) assert.deepEqual(decoded[key], files[key])
mkdirSync('build', { recursive: true })
writeFileSync('build/grademy-local.zip', bytes)
const all = {
  'grademy-local.zip': bytes,
  'grademy.zip': readFileSync('public/grademy.zip'),
  'grademy-moodle.zip': readFileSync('public/grademy-moodle.zip'),
}
writeFileSync(
  'build/SHA256SUMS',
  Object.entries(all)
    .map(([name, content]) => createHash('sha256').update(content).digest('hex') + '  ' + name + '\n')
    .join(''),
)
console.log(
  'Packaged ' + Object.keys(files).length + ' files including licences in ' + bytes.length + ' bytes',
)
