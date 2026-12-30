import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
test('optional extension only shares eligible open courses, clears closed tabs and stops after unlink', async () => {
  const listeners: Record<string, Function> = {}
  const on = (key: string) => ({ addListener: (fn: Function) => (listeners[key] = fn) })
  const storage: Record<string, unknown> = {}
  const uploads: string[] = []
  let tabs = [{ id: 2, incognito: true }, { id: 3, discarded: true }, { id: 4 }]
  const chrome = {
    alarms: { create: async () => {}, clear: async () => {}, onAlarm: on('alarm') },
    runtime: { onMessage: on('message'), getURL: (s: string) => s, onStartup: on('startup') },
    permissions: { remove: async () => {} },
    storage: {
      local: {
        get: async () => storage,
        set: async (v: object) => Object.assign(storage, v),
        remove: async (k: string) => delete storage[k],
      },
    },
    tabs: {
      query: async ({ url }: { url?: string }) => {
        assert.equal(url, 'https://moodle.ucl.ac.uk/course/view.php*')
        return tabs
      },
      onRemoved: on('closed'),
      onUpdated: on('updated'),
    },
    scripting: {
      executeScript: async ({ target }: { target: { tabId: number } }) => {
        assert.equal(target.tabId, 4)
        return [
          {
            result: {
              name: 'Calculus',
              sections: [{ label: 'Limits', materials: ['Sheet'] }],
              private: 'excluded',
            },
          },
        ]
      },
    },
  }
  const script = readFileSync('extension/background.js', 'utf8').replace(/^import .*\n/, '')
  runInNewContext(script + '\nglobalThis.run=refresh', {
    chrome,
    readCourse: () => {},
    AbortSignal,
    fetch: async (url: string, init: RequestInit) => {
      assert.equal(url, 'https://grademy.io/api/browser/update')
      assert.equal(init.credentials, 'omit')
      uploads.push(String(init.body))
      return new Response('{}')
    },
    listeners,
  })
  const tick = async () => {
    listeners.alarm({ name: 'grademy-courses' })
    await new Promise((r) => setImmediate(r))
  }
  await tick()
  assert.equal(uploads.length, 0)
  storage.token = 'synthetic'
  await tick()
  assert.deepEqual(JSON.parse(uploads[0]), {
    courses: [{ name: 'Calculus', sections: [{ label: 'Limits', materials: ['Sheet'] }] }],
  })
  tabs = []
  await tick()
  assert.equal(uploads[1], '{"courses":[]}')
  await new Promise((resolve) => listeners.message({ action: 'stop' }, { url: 'popup.html' }, resolve))
  await tick()
  assert.equal(uploads.length, 3)
  assert.equal(storage.token, undefined)
})
