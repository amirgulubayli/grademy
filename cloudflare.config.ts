import { bindings, defineConfig } from 'cf/config'

const id = process.env.GRADEMY_DB_ID
export default defineConfig({
  worker: {
    name: process.env.GRADEMY_WORKER || 'grademy-study',
    entrypoint: './src/worker.ts',
    compatibilityDate: '2026-12-10',
    compatibilityFlags: ['nodejs_compat', 'global_fetch_strictly_public'],
    workersDev: true,
    env: {
      DB: bindings.d1(id ? { id } : { name: process.env.GRADEMY_DB_NAME || 'grademy-study-live' }),
      ASSETS: bindings.assets(),
    },
    assets: { notFoundHandling: 'single-page-application', runWorkerFirst: true },
  },
})
