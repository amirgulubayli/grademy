import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
const { outputFiles } = await build({
  entryPoints: ['src/widget.tsx'],
  outdir: 'dist-widget',
  bundle: true,
  write: false,
  minify: true,
  jsx: 'automatic',
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'eof',
})
const code = (ext) => outputFiles.find((f) => f.path.endsWith(ext)).text
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>grademy practice</title><style>
:root{color-scheme:light dark;--ink:var(--color-text-primary,light-dark(#211f1c,#eee));--surface:var(--color-background-primary,transparent);--dim:var(--color-text-secondary,light-dark(#69655f,#c1c1bd));--fine:color-mix(in srgb,var(--ink) 16%,transparent);--coral:#ef674c;--leaf:#29977f;--iris:#9383da}
*{box-sizing:border-box}body{font:15px/1.5 system-ui;color:var(--ink);padding:12px;margin:0;overflow-wrap:anywhere}small,p{color:var(--dim)}h2{font-size:18px;margin:.35em 0 1em}button,textarea{font:inherit;color:inherit;border:0;border-radius:7px;min-height:44px;padding:8px 14px;background:transparent}button:first-child{background:var(--ink);color:light-dark(white,#151515)}button{font-weight:650;cursor:pointer}button:disabled{opacity:.6}textarea{border:1px solid var(--fine);width:100%}label,footer{display:flex;align-items:center;gap:8px;min-height:40px}input{accent-color:var(--coral)}fieldset{border:0;padding:0;margin:0}fieldset label{border-bottom:1px solid var(--fine)}footer{margin-top:8px}p{font-size:14px;margin-bottom:0}
${code('.css')}</style></head><body><div id="root" aria-live="polite">Opening your question…</div><script>${code('.js').replaceAll('</script', '<\\/script')}</script></body></html>`
mkdirSync('src/generated', { recursive: true })
writeFileSync('src/generated/widget.ts', 'export const widget:string=' + JSON.stringify(html) + '\n')
// Ship the same reference in the hosted Worker, laptop server and plugin.
// Clients without resource support still get a short decision in each plan.
const guide = readFileSync('skills/grademy/references/teaching.md', 'utf8').replaceAll('\r\n', '\n')
writeFileSync(
  'src/generated/teaching.ts',
  'export const teachingGuide:string=' + JSON.stringify(guide) + '\n',
)
