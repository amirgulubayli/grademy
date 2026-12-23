import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Script } from 'node:vm'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = (path) => readFileSync(resolve(root, path), 'utf8')
// GitHub's source ZIP has no repository metadata. Limit the fallback to
// shipped source directories, skipping dependencies, local data and symlinks.
function archiveFiles(prefix = '') {
  const paths = []
  for (const entry of readdirSync(resolve(root, prefix), { withFileTypes: true })) {
    const name = prefix + entry.name
    if (entry.isFile()) paths.push(name)
    else if (entry.isDirectory() && (prefix || sourceDirs.has(entry.name)) && entry.name !== 'node_modules')
      paths.push(...archiveFiles(name + '/'))
  }
  return paths
}
const sourceDirs = new Set([
  '.github',
  'assets',
  'docs',
  'evals',
  'examples',
  'migrations',
  'public',
  'scripts',
  'skills',
  'src',
  'test',
])
const files = existsSync(resolve(root, '.git'))
  ? execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], {
      cwd: root,
      encoding: 'utf8',
    })
      .split('\0')
      .filter(Boolean)
  : archiveFiles()

let links = 0
for (const file of files.filter((path) => path.endsWith('.md'))) {
  const body = read(file)
  assert(!body.includes('\\n\\n'), file + ' has an escaped paragraph break')
  assert.equal((body.match(/^```/gm) ?? []).length % 2, 0, file + ' has an unclosed code fence')
  for (const [, href] of body.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    if (href.startsWith('https://')) continue
    const [path, fragment] = href.split('#')
    const target = path ? resolve(root, dirname(file), decodeURIComponent(path)) : resolve(root, file)
    const name = relative(root, target).replaceAll('\\', '/')
    assert(files.includes(name) && existsSync(target), file + ' has a missing target ' + href)
    if (fragment) {
      const headings = [...read(name).matchAll(/^#+\s+(.+)$/gm)].map(([, title]) =>
        title
          .toLowerCase()
          .trim()
          .replace(/[^a-z0-9 -]/g, '')
          .replaceAll(' ', '-'),
      )
      assert(headings.includes(fragment), file + ' has a missing fragment ' + href)
    }
    links++
  }
}
console.log('Checked ' + links + ' local links')

const lesson = JSON.parse(read('examples/handover.json'))
assert.equal(lesson.fictional, true)
assert.equal(lesson.history[1].revisionOf, lesson.history[0].id)
const review = lesson.reviewOnly
const attempts = [...lesson.history, review]
const unaided = attempts.filter((item) => item.help === 'none-recorded')
assert.equal(unaided.length, review.expectedIndependentTotal)
assert.equal(
  unaided.filter((item) => item.response === item.expected).length,
  review.expectedIndependentCorrect,
)
assert.equal(attempts.filter((item) => item.help === 'hint').length, review.expectedAssistedTotal)
assert.equal(lesson.history[0].expected, 30 * 0.3)
assert.equal(review.expected, 40 * 0.2)
assert(!Object.hasOwn(lesson.resume, 'expected'))
assert(!Object.hasOwn(lesson.resume, 'response'))
console.log('Checked fictional handover, hint boundaries and numerical example')

const html = read('docs/preview.html')
assert(html.includes(lesson.resume.question))
const handover = read('examples/continue.md')
assert(handover.includes(lesson.resume.question))
assert(!handover.includes(review.expected + ' ' + lesson.unit), 'Keep the new solution out of the handover')
assert(!/<(?:script|link|iframe|img)\b[^>]*(?:src|href)\s*=/i.test(html))
const script = html.match(/<script>([\s\S]*?)<\/script>/)
assert(script, 'Preview script missing')
new Script(script[1], { filename: 'preview.html' })
assert(read('skills/grademy/SKILL.md').startsWith('---\nname: grademy\ndescription:'))
console.log('Checked preview syntax, self-contained markup and tutor brief header')

const landing = read('docs/mockup.html')
const dashboard = read('docs/dashboard.html')
const mark = read('public/grademy.svg')
assert.equal(mark, read('assets/grademy.svg'))
assert.equal(mark.match(/<path /g)?.length, 6)
assert.ok(mark.includes('M24.64 36.25Q19.78 44.14 10.52 44.4'))
for (const mockup of [landing, dashboard]) {
  for (const [path] of mark.matchAll(/<path [^>]+>/g)) assert.ok(mockup.includes(path))
}
assert(landing.includes('href="dashboard.html"'), 'Sign-in must point to the separate dashboard')
assert(
  !/id="dock"|class="showcase"|function overview\(/.test(landing),
  'Keep student views off the landing page',
)
assert(dashboard.includes('id="dock"') && !dashboard.includes('id="marketingNav"'))
assert(dashboard.includes("Student:['Overview','Subjects','Progress','History','Sharing']"))
const progress = dashboard.slice(
  dashboard.indexOf('function progress()'),
  dashboard.indexOf('function matches('),
)
const history = dashboard.slice(
  dashboard.indexOf('function matches('),
  dashboard.indexOf('function supporter()'),
)
assert(
  progress.includes('Suggested practice') &&
    progress.includes('Suggested prompt') &&
    progress.includes("'Copy prompt','copy'"),
)
assert(dashboard.includes("'View progress','Progress'") && dashboard.includes('Progress:progress'))
assert(history.includes('id="papersOnly"') && history.includes("x.kind==='Timed paper'"))
assert(
  history.includes("'New paper','paper'") &&
    history.includes('Submitted') &&
    !history.includes('Suggested practice'),
)
for (const [filename, markup] of [
  ['mockup.html', landing],
  ['dashboard.html', dashboard],
]) {
  const body = markup.match(/<script>([\s\S]*?)<\/script>/)
  assert(body, filename + ' script missing')
  new Script(body[1], { filename })
  assert(!/@@\w+@@/.test(markup), 'Unresolved mockup asset')
  const logos = markup
    .match(/^const logos=\[(.+)\]$/m)?.[1]
    .slice(1, -1)
    .split("','")
  assert.equal(logos?.length, 4)
  assert(logos.every((src) => /^data:image\/svg\+xml;base64,[A-Za-z0-9+/]+=*$/.test(src)))
  const offline = markup.replaceAll('src="${logos[i]}"', '').replaceAll('href="dashboard.html"', '')
  assert(
    !/\b(?:src|href)=["'](?!data:)|url\((?!data:|#[\w-]+\))/i.test(offline),
    filename + ' should work offline',
  )
  assert.equal((markup.match(/data:font\/woff2;base64,/g) ?? []).length, filename === 'mockup.html' ? 2 : 1)
}
console.log('Checked separate landing and dashboard mockups, script syntax and embedded assets')
