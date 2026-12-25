import { defineConfig, loadEnv } from 'vite'
import { cloudflare } from '@cloudflare/vite-plugin'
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
export default defineConfig(({ mode }) => ({
  define: {
    __GRADEMY_STUDY__: JSON.stringify({
      catalogue: process.env.GRADEMY_CATALOGUE !== 'off',
      adaptive: process.env.GRADEMY_ADAPTIVE !== 'off',
    }),
    __GRADEMY_EDGE__: configuredEdge(mode),
  },
  plugins: mode === 'worker' ? [cloudflare()] : [],
  build: { target: 'es2022', sourcemap: false },
  esbuild: { jsx: 'automatic' },
  server: { host: '127.0.0.1' },
}))
