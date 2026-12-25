import type { Calculation } from '../domain/types'
import { ensure } from './http'

// The question and key are derived together. No expression, target answer,
// prompt text or unit conversion is ever accepted from a model.
export function calculationItem({ operation, rows, unit }: Calculation) {
  const sum = rows.reduce((n, r) => n + r.value, 0)
  const [a, b] = rows.map((r) => r.value)
  ensure(
    new Set(rows.map((r) => r.label.toLowerCase())).size === rows.length,
    400,
    'Give the rows distinct labels.',
  )
  ensure(
    ![unit, ...rows.map((r) => r.label)].some((v) => /[\r\n\u0000-\u001f]/.test(v)),
    400,
    'Keep each label on one line.',
  )
  ensure(
    operation === 'sum' || operation === 'mean' || rows.length === 2,
    400,
    'Use exactly two rows for this calculation.',
  )
  let question = '',
    hint = '',
    working = '',
    numerator = sum,
    denominator = 1
  switch (operation) {
    case 'difference':
      question = 'Subtract the first value from the second.'
      numerator = b - a
      working = b + ' − (' + a + ')'
      hint = 'Start at the first value. Is the second higher or lower?'
      break
    case 'ratio':
      ensure(a !== 0, 400, 'The first value must be nonzero for a ratio.')
      question = 'Divide the second value by the first.'
      numerator = b
      denominator = a
      working = b + ' ÷ (' + a + ')'
      hint = 'Which value is the denominator?'
      break
    case 'percent-change':
      ensure(a > 0, 400, 'Use a positive starting value for percentage change.')
      numerator = (b - a) * 100
      denominator = a
      question =
        'Find the percentage change from the first value to the second. Use a negative sign for a fall. Omit the % symbol.'
      working = '(' + b + ' − ' + a + ') × 100 ÷ ' + a
      hint = 'Use the starting value as the baseline.'
      break
    case 'mean':
      denominator = rows.length
      working = '(' + rows.map((r) => r.value).join(' + ') + ') ÷ ' + rows.length
      question = 'Find the arithmetic mean of the values.'
      hint = 'Count the values, including any zero.'
      break
    case 'sum':
      question = 'What is the total of these values?'
      working = rows.map((r) => r.value).join(' + ')
      hint = 'Include each row once, keeping its sign.'
  }
  if (denominator < 0) {
    numerator = -numerator
    denominator = -denominator
  }
  let x = Math.abs(numerator),
    y = denominator
  while (y) [x, y] = [y, x % y]
  const solution = String(numerator / x) + (denominator === x ? '' : '/' + denominator / x)
  const prompt = [
    unit ? 'Values in ' + unit : 'Values',
    ...rows.map((r, i) => i + 1 + '. ' + r.label + ' = ' + r.value),
    question,
    'Give an exact number or fraction without units.',
  ].join('\n')
  return {
    prompt,
    solution,
    hint,
    explanation:
      working +
      ' = ' +
      solution +
      '. This checks the calculation only. Explain what the result allows you to conclude.',
  }
}

type Rate = { label: string; count: number; total: number }
// Compare cross-products while they are exact integers. Display rounding never
// determines which rate is larger. The supplied values may be hypothetical.
export function checkExample(input: { calculation?: Calculation; compareRates?: Rate[] }) {
  const { calculation, compareRates } = input
  ensure(
    Boolean(calculation) !== Boolean(compareRates),
    400,
    'Choose one calculation or one comparison of rates.',
  )
  const scope =
    'Arithmetic only. Check the inputs against the source, label assumptions and judge the explanation separately. No attempt recorded.'
  if (calculation) {
    const { solution, explanation } = calculationItem(calculation)
    return { result: solution, working: explanation, scope }
  }
  const [first, second] = compareRates!
  ensure(
    first.label.toLowerCase() !== second.label.toLowerCase(),
    400,
    'Use different labels for the groups.',
  )
  const larger = (value: number) => (value === 0 ? 'equal' : value > 0 ? 'first' : 'second')
  const largerCount = larger(first.count - second.count)
  const largerRate = larger(first.count * second.total - second.count * first.total)
  return {
    rates: compareRates!.map((row) => ({
      ...row,
      ratio: row.count + '/' + row.total,
      percentApprox: Math.round((row.count * 1e8) / row.total) / 1e6,
    })),
    largerCount,
    largerRate,
    reversal: largerRate !== 'equal' && largerCount !== 'equal' && largerRate !== largerCount,
    scope,
  }
}
