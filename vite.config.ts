import { defineConfig } from 'vite'
import { cloudflare } from '@cloudflare/vite-plugin'
export default defineConfig(({ mode }) => ({
  plugins: mode === 'worker' ? [cloudflare()] : [],
  build: { target: 'es2022', sourcemap: false },
  esbuild: { jsx: 'automatic' },
  server: { host: '127.0.0.1' },
}))
