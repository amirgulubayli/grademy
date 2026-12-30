import { bindings, defineConfig, triggers } from 'cf/config'

const id = process.env.GRADEMY_DB_ID
const reminders = process.env.GRADEMY_PUSH_ENABLED === 'on'
export default defineConfig({
  worker: {
    name: process.env.GRADEMY_WORKER || 'grademy-study',
    entrypoint: './src/worker.ts',
    compatibilityDate: '2026-12-10',
    compatibilityFlags: ['nodejs_compat', 'global_fetch_strictly_public'],
    workersDev: true,
    ...(reminders || process.env.GRADEMY_FEED_HOSTS
      ? { triggers: [triggers.scheduled({ schedule: '* * * * *' })] }
      : {}),
    env: {
      ...(process.env.GRADEMY_LTI ? { GRADEMY_LTI: bindings.text(process.env.GRADEMY_LTI) } : {}),
      ...(process.env.GRADEMY_FEED_HOSTS
        ? {
            GRADEMY_FEED_HOSTS: bindings.text(process.env.GRADEMY_FEED_HOSTS),
            GRADEMY_FEED_KEY: bindings.secret(),
          }
        : {}),
      ...(process.env.GRADEMY_MOODLE_HOSTS
        ? { GRADEMY_MOODLE_HOSTS: bindings.text(process.env.GRADEMY_MOODLE_HOSTS) }
        : {}),
      ...(reminders
        ? {
            GRADEMY_PUSH_ENABLED: bindings.text('on'),
            VAPID_SUBJECT: bindings.secret(),
            VAPID_PUBLIC_KEY: bindings.secret(),
            VAPID_PRIVATE_KEY: bindings.secret(),
          }
        : {}),
      DB: bindings.d1(id ? { id } : { name: process.env.GRADEMY_DB_NAME || 'grademy-study-live' }),
      ASSETS: bindings.assets(),
    },
    assets: { notFoundHandling: 'single-page-application', runWorkerFirst: true },
  },
})
