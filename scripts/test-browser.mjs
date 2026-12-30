import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { existsSync } from 'node:fs'
const port = process.env.PORT || '44231'
// Keep the signup limit intact. Run the additional two-client journeys on
// their own in-memory instance, as the Worker test runner does for D1.
if (!process.env.GRADEMY_TEST_ORIGIN && process.argv.length === 2) {
  const intake = spawn(
    process.execPath,
    [
      process.argv[1],
      'test/session-consent.e2e.mjs',
      'test/recovery.e2e.mjs',
      'test/moodle-ui.e2e.mjs',
      'test/moodle-browser-import.e2e.mjs',
      'test/moodle-extension.e2e.mjs',
    ],
    {
      windowsHide: true,
      stdio: 'inherit',
    },
  )
  const [code] = await once(intake, 'exit')
  if (code !== 0) throw Error('Onboarding journeys failed')
}
let server
try {
  if (!process.env.GRADEMY_TEST_ORIGIN) {
    if (!existsSync('dist/index.html')) throw Error('Run npm run build before browser tests')
    const url = 'http://127.0.0.1:' + port
    server = spawn(process.execPath, ['--import', 'tsx', 'src/local.ts'], {
      windowsHide: true,
      stdio: 'inherit',
      env: {
        ...process.env,
        GRADEMY_BIND: '127.0.0.1',
        GRADEMY_DATABASE: ':memory:',
        GRADEMY_ORIGIN: url,
        PORT: port,
      },
    })
    process.env.GRADEMY_TEST_ORIGIN = url
    for (let i = 0; i < 450; i++) {
      if (server.exitCode !== null) throw Error('Isolated test server failed to start')
      if ((await fetch(url + '/api/health').catch(() => null))?.ok) break
      if (i === 449) throw Error('Test server failed its readiness check')
      await delay(100)
    }
  }
  const child = spawn(
    process.execPath,
    [
      '--test',
      '--test-concurrency=1',
      ...(process.argv.length > 2
        ? process.argv.slice(2)
        : [
            'test/public.e2e.mjs',
            'test/google.e2e.mjs',
            'test/study.e2e.mjs',
            'test/course.e2e.mjs',
            'test/placement.e2e.mjs',
            'test/academic.e2e.mjs',
            'test/checkins.e2e.mjs',
            'test/classroom.e2e.mjs',
            'test/tutor-plan.e2e.mjs',
            'test/sharing.e2e.mjs',
            'test/widget.e2e.mjs',
          ]),
    ],
    { stdio: 'inherit', windowsHide: true },
  )
  process.exitCode = (await once(child, 'exit'))[0] ?? 1
} finally {
  if (server?.exitCode === null) {
    server.kill()
    await once(server, 'exit')
  }
}
