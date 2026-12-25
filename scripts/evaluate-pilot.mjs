import { readFileSync } from 'node:fs'
import { cardFor, loadMaterials, sample, schedules, validateRecipe } from '../evals/pilot/materials.mjs'
import { reportPilot } from '../evals/pilot/report.mjs'
import { syntheticPilot } from '../evals/pilot/synthetic.mjs'

const print = (value) => console.log(JSON.stringify(value, null, 2))
const stdin = () => {
  if (process.stdin.isTTY) throw new Error('Pipe a fictional JSON fixture into the command.')
  const raw = readFileSync(0, 'utf8')
  if (raw.length > 1_000_000) throw new Error('Fixture too large.')
  return JSON.parse(raw.replace(/^\uFEFF/, ''))
}

function show(report) {
  const f = report.invitations
  console.log(report.label)
  console.log(
    f.invited +
      ' invited · ' +
      f.eligible +
      ' eligible · ' +
      f.consented +
      ' opted in · ' +
      f.withdrawn +
      ' withdrawn · ' +
      f.retained +
      ' retained',
  )
  console.log(
    report.fullyCounterbalanced
      ? 'All 12 schedules equally represented.'
      : 'Incomplete rotation. Inspect the missing schedules.',
  )
  console.log(report.unit)
  for (const [name, r] of Object.entries(report.byCondition)) {
    console.log(
      '\n' +
        name +
        ' · ' +
        r.sessions +
        ' sessions · ' +
        r.completed +
        ' completed · ' +
        r.skipped +
        ' skipped · ' +
        r.interrupted +
        ' interrupted',
    )
    console.log(
      'First useful instruction ' +
        (r.instruction.medianSeconds === null ? 'unobserved' : r.instruction.medianSeconds + ' s median') +
        ' · ' +
        r.instruction.observed +
        ' observed · ' +
        r.instruction.missing +
        ' missing · ' +
        r.hints +
        ' hints',
    )
    console.log(
      r.placement.tooEasy +
        ' too easy · ' +
        r.placement.tooHard +
        ' too hard · ' +
        r.placement.unknown +
        ' unknown · ' +
        r.checkpoints.lost +
        '/' +
        r.checkpoints.tested +
        ' checkpoints lost',
    )
    for (const [label, v] of [
      ['24–48 h', r.recall],
      ['7+ days', r.transfer],
    ]) {
      const range = v.eligibleSuccessBounds?.map((x) => (x * 100).toFixed(1) + '%').join(' to ') ?? 'unknown'
      console.log(
        label +
          ' · ' +
          v.eligible +
          ' eligible · ' +
          v.invited +
          ' invited · ' +
          v.optedOut +
          ' opted out · ' +
          v.returned +
          ' returned · ' +
          v.attempted +
          ' attempted · ' +
          v.independent +
          ' first unaided · ' +
          v.disagreements +
          ' disagreements · ' +
          v.abstentions +
          ' with abstentions',
      )
      console.log(
        '  ' +
          v.successful +
          ' successful · ' +
          v.unsuccessful +
          ' unsuccessful · ' +
          v.missing +
          ' unknown · eligible range ' +
          range,
      )
    }
  }
  console.log(
    '\nRanges vary the missing outcomes between both extremes. Use --json for all counts by task family.',
  )
}

function main([mode, ...params]) {
  if (mode === '--card' && params.length >= 1 && params.length <= 2) return print(cardFor(...params))
  if (params.length) throw new Error('Unexpected arguments.')
  if (mode === '--recipe-stdin') return print(validateRecipe(stdin()))
  if (mode === '--recipe') return print(validateRecipe(sample('recipe.json')))
  if (mode === '--schedules') return print(schedules())
  if (mode === '--fixture') return print(syntheticPilot())
  if (mode === '--help')
    return console.log(
      'node scripts/evaluate-pilot.mjs [--json | --fixture | --stdin | --schedules | --card KEY [lesson|recall|transfer] | --recipe | --recipe-stdin]',
    )
  if (mode !== undefined && mode !== '--json' && mode !== '--stdin') throw new Error('Unknown command.')
  loadMaterials()
  validateRecipe(sample('recipe.json'))
  const report = reportPilot(mode === '--stdin' ? stdin() : syntheticPilot())
  if (mode) return print(report)
  show(report)
}

try {
  main(process.argv.slice(2))
} catch (error) {
  // Never echo the submitted fixture, which may contain unintended fields.
  const location = error.issues?.[0]?.path
    .filter((x) => typeof x === 'number' || /^[A-Za-z]+$/.test(x))
    .join('.')
  console.error(
    'Invalid pilot input' + (location ? ' at ' + location : '') + '. Use --help and evals/pilot/README.md.',
  )
  process.exitCode = 1
}
