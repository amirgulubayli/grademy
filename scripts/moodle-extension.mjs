import { readFileSync, writeFileSync } from 'node:fs'
import { zipSync, strToU8 } from 'fflate'

const files = ['manifest.json', 'background.js', 'course.js', 'popup.html', 'popup.js', 'LICENSE']
const zip = Object.fromEntries(
  files.map((name) => {
    const path = new URL('../' + (name === 'LICENSE' ? '' : 'extension/') + name, import.meta.url)
    return [name, strToU8(readFileSync(path, 'utf8').replaceAll('\r\n', '\n'))]
  }),
)
writeFileSync(
  new URL('../public/grademy-moodle.zip', import.meta.url),
  zipSync(zip, { mtime: new Date(2025, 0, 1) }),
)
