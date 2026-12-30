import { readCourse } from './course.js'
const endpoint = 'https://grademy.io/api/browser/update'
const alarm = 'grademy-courses'
async function send(token, body) {
  return fetch(endpoint, {
    method: 'POST',
    redirect: 'error',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  })
}
async function clear(token) {
  if ((await chrome.storage.local.get('token')).token !== token) return
  await chrome.storage.local.remove('token')
  await chrome.alarms.clear(alarm)
}
async function scan() {
  const { token } = await chrome.storage.local.get('token')
  if (!token) return
  const tabs = await chrome.tabs.query({ url: 'https://moodle.ucl.ac.uk/course/view.php*' })
  const courses = []
  for (const tab of tabs
    .filter((t) => !t.incognito && !t.discarded)
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))
    .slice(0, 4)) {
    try {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: readCourse,
      })
      if (result && !courses.some((c) => c.name === result.name))
        courses.push({
          name: result.name,
          sections: result.sections
            .slice(0, 12)
            .map((s) => ({ label: s.label, materials: s.materials.slice(0, 4) })),
        })
    } catch {
      /* A tab may have closed or changed origin. */
    }
  }
  if (!courses.length && !(await chrome.storage.local.get('hadCourses')).hadCourses) return 0
  const response = await send(token, { courses })
  if (response.status === 401) await clear(token)
  if (!response.ok) throw Error()
  await chrome.storage.local.set({ hadCourses: !!courses.length })
  return courses.length
}
let pending = Promise.resolve()
function refresh() {
  pending = pending.catch(() => {}).then(scan)
  return pending
}
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === alarm) void refresh().catch(() => {})
})
chrome.runtime.onStartup.addListener(async () => {
  if ((await chrome.storage.local.get('token')).token)
    await chrome.alarms.create(alarm, { periodInMinutes: 1 })
})
chrome.tabs.onUpdated.addListener((_id, change, tab) => {
  if (change.status === 'complete' && tab.url?.startsWith('https://moodle.ucl.ac.uk/course/view.php'))
    void refresh().catch(() => {})
})
chrome.tabs.onRemoved.addListener(() => {
  void refresh().catch(() => {})
})
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.url !== chrome.runtime.getURL('popup.html')) return
  async function run() {
    if (msg.action === 'stop') {
      const { token } = await chrome.storage.local.get('token')
      if (token) {
        await clear(token)
        await send(token, { action: 'stop' }).catch(() => {})
      }
      await chrome.permissions.remove({ origins: ['https://moodle.ucl.ac.uk/*', 'https://grademy.io/*'] })
      return { stopped: true }
    }
    if (msg.action === 'pair') {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (tab.incognito || !tab.url?.startsWith('https://grademy.io/app')) throw Error()
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: async () => {
          if (location.origin !== 'https://grademy.io' || location.pathname !== '/app') return
          const r = await fetch('/api/academic/browser', {
            method: 'POST',
            headers: { 'X-Grademy': '1', 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'pair' }),
          })
          if (r.ok) return (await r.json()).token
        },
      })
      if (!result) throw Error()
      await chrome.storage.local.set({ token: result, hadCourses: false })
      await chrome.alarms.create(alarm, { periodInMinutes: 1 })
      return { count: await refresh() }
    }
    throw Error()
  }
  run().then(reply, () => reply({ error: true }))
  return true
})
