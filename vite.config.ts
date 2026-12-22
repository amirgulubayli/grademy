import { defineConfig } from 'vite'
import plugin from './plugin.json'
import { cloudflare } from '@cloudflare/vite-plugin'
export default defineConfig(({ mode }) => ({
  plugins: mode === 'worker' ? [cloudflare()] : [],
  define: {
    'import.meta.env.VITE_GRADEMY_PLUGIN_ORIGIN': JSON.stringify(
      process.env.GRADEMY_PLUGIN_ORIGIN || plugin.homepage,
    ),
  },
  build: { target: 'es2022', sourcemap: false },
  esbuild: { jsx: 'automatic' },
  server: { host: '127.0.0.1' },
}))
