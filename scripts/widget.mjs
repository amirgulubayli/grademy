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
.quick{max-width:680px;margin:auto}.quick small b{color:var(--ink)}.quick small b:before{content:'✳';margin-right:6px;color:var(--coral)}.quick h2{line-height:1.4;white-space:pre-wrap}.quick fieldset{padding:10px 0;min-width:0}.quick legend{font-weight:650;padding:0;white-space:pre-wrap}.picks,footer{display:flex;flex-wrap:wrap;gap:8px}.quick .picks button{color:var(--ink);background:transparent;border:1px solid var(--fine);font-weight:500;flex:auto;overflow-wrap:anywhere;max-width:100%}.quick .picks button[aria-pressed=true]{background:color-mix(in srgb,var(--leaf) 14%,transparent);border-color:var(--leaf);box-shadow:0 0 0 1px var(--leaf) inset}.quick .picks button[aria-pressed=true]:before{content:'✓ '}.quick .why{display:block;margin:10px 0}.quick textarea{display:block;box-sizing:border-box;margin-top:5px}.quick .cue{border-left:3px solid var(--coral);padding-left:10px}.quick footer>.chat-action:not(:first-child) button{background:transparent;color:var(--ink)}.chat-action{max-width:100%}.quick footer{align-items:flex-start;border-top:1px solid var(--fine);padding-top:12px}button:focus-visible{outline:3px solid var(--iris);outline-offset:2px}
.quick .sequence ol{list-style:none;padding:0;margin:8px 0;counter-reset:step}.sequence li,.order-status,.difficulty{display:flex;align-items:center;gap:8px}.sequence li{counter-increment:step;border-bottom:1px solid var(--fine)}.sequence li:before{content:counter(step) '.';color:var(--leaf);font-weight:650}.sequence li span{flex:1;min-width:0;overflow-wrap:anywhere}.quick .sequence li button,.quick .order-status button,.quick .difficulty button{background:transparent;color:var(--ink);min-height:44px;min-width:44px;font-size:14px}.quick .sequence li button{font-size:21px}.order-status{justify-content:space-between;min-height:44px}.sequence .picks{flex-direction:column;align-items:stretch}.quick .sequence .picks button{text-align:left}.difficulty{flex-wrap:wrap;margin-top:6px}.quick .difficulty button:hover,.sequence li button:hover,.order-status button:hover{text-decoration:underline}.quick .cue{border-inline-start:3px solid var(--leaf);padding-inline-start:12px;white-space:pre-wrap}.quick .chat-action{max-width:100%}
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
