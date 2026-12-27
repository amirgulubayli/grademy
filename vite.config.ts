import { defineConfig, loadEnv } from 'vite'
import { cloudflare } from '@cloudflare/vite-plugin'
import { studyOptions } from './src/server/study-options'
function configuredEdge(mode: string) {
  if (mode !== 'worker') return 'undefined'
  const { GRADEMY_EDGE_ORIGIN: origin, GRADEMY_EDGE_DIGEST: digest } = loadEnv(
    mode,
    process.cwd(),
    'GRADEMY_EDGE_',
  )
  if (!origin && !digest) return 'undefined'
  if (
    !origin ||
    !digest ||
    !/^https:\/\//.test(origin) ||
    new URL(origin).origin !== origin ||
    !/^[\w-]{43}$/.test(digest)
  )
    throw Error('Configure an exact HTTPS origin and a base64url edge digest together.')
  return JSON.stringify({ origin, digest })
}
function configuredGoogle(mode: string) {
  if (mode !== 'worker') return 'undefined'
  const {
    GRADEMY_GOOGLE_URL: url,
    GRADEMY_GOOGLE_PUBLISHABLE_KEY: publishableKey,
    GRADEMY_GOOGLE_ORIGIN: origin,
  } = loadEnv(mode, process.cwd(), 'GRADEMY_GOOGLE_')
  if (!url && !publishableKey && !origin) return 'undefined'
  if (
    !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url || '') ||
    !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey || '') ||
    !origin?.startsWith('https://') ||
    new URL(origin).origin !== origin
  )
    throw Error('Google sign-in requires a Supabase URL, publishable key and exact HTTPS site origin.')
  return JSON.stringify({ url, publishableKey, origin })
}
export default defineConfig(({ mode }) => ({
  define: {
    __GRADEMY_STUDY__: JSON.stringify(studyOptions(process.env)),
    __GRADEMY_EDGE__: configuredEdge(mode),
    __GRADEMY_GOOGLE__: configuredGoogle(mode),
  },
  plugins: mode === 'worker' ? [cloudflare()] : [],
  build: { target: 'es2022', sourcemap: false },
  esbuild: { jsx: 'automatic' },
  server: { host: '127.0.0.1' },
}))
