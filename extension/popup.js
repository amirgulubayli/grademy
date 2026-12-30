import { readCourse } from './course.js'
const get = (id) => document.getElementById(id)
const status = get('status'),
  name = get('name'),
  button = get('download')
function box(title, material = false) {
  const row = document.createElement('label')
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.checked = !material
  if (material) row.className = 'material'
  row.append(input, document.createTextNode(title))
  get('options').append(row)
  return input
}
async function openCourse() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readCourse })
  if (!result) throw Error()
  name.value = result.name
  const rows = result.sections.map(({ label, materials }) => {
    const input = box(label)
    const items = materials.map((title) => ({ title, check: box(title, true) }))
    input.onchange = () => {
      for (const item of items) item.check.disabled = !input.checked
    }
    return { label, input, items }
  })
  function review() {
    const sections = rows
      .filter((row) => row.input.checked)
      .map((row) => ({
        label: row.label,
        materials: row.items.filter((i) => i.check.checked).map((i) => i.title),
      }))
    const titles = sections.flatMap((s) => s.materials.map((m) => s.label + ' — ' + m))
    const problem =
      !name.value.trim() || !sections.length
        ? 'Choose a course name and at least one section.'
        : titles.join('\n').length > 1110
          ? 'Choose fewer material titles to fit the course notes.'
          : ''
    button.disabled = !!problem
    status.textContent =
      problem ||
      sections.length + ' sections · ' + titles.length + ' material titles. Uncheck anything private.'
    return { format: 'grademy-moodle-v1', name: name.value.trim(), sections }
  }
  get('review').hidden = false
  get('review').addEventListener('input', review)
  review()
  button.onclick = () => {
    const data = review()
    if (button.disabled) return
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
    link.download = 'grademy-moodle.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    status.textContent = 'Open Grademy to review your file before saving.'
  }
}
async function start() {
  if (!chrome.storage?.local) return openCourse()
  const active = (await chrome.tabs.query({ active: true, currentWindow: true }))[0]
  const linked = !!(await chrome.storage.local.get('token')).token
  const pair = get('pair'),
    stop = get('stop'),
    result = get('result')
  const show = (enabled) => {
    pair.hidden = enabled
    stop.hidden = !enabled
    get('intro').hidden = enabled
    result.textContent = enabled ? 'Linked. Open a UCL Moodle course and ask your tutor about it.' : ''
  }
  get('link').hidden = false
  show(linked)
  pair.onclick = async () => {
    if (!active.url?.startsWith('https://grademy.io/app')) {
      await chrome.tabs.create({ url: 'https://grademy.io/app?from=moodle#progress' })
      return
    }
    try {
      if (
        !(await chrome.permissions.request({
          origins: ['https://moodle.ucl.ac.uk/*', 'https://grademy.io/*'],
        }))
      )
        throw Error()
      const response = await chrome.runtime.sendMessage({ action: 'pair' })
      if (response?.error || !response) throw Error()
      show(true)
      if (response.count)
        result.textContent = 'Linked. Your tutor can now see ' + response.count + ' open Moodle course(s).'
    } catch {
      result.textContent = 'Sign in to Grademy, allow both sites and try again.'
    }
  }
  stop.onclick = async () => {
    await chrome.runtime.sendMessage({ action: 'stop' })
    show(false)
    result.textContent = 'Tab sharing stopped.'
  }
  if (active.url?.startsWith('https://grademy.io/app')) {
    status.hidden = true
    return
  }
  if (!linked) pair.textContent = 'Open Grademy to link this browser'
  if (active.url?.includes('/course/view.php')) return openCourse()
  status.hidden = true
}
start().catch(() => {
  status.textContent =
    'Open a Moodle course over HTTPS, expand the sections you need and click the extension again.'
})
