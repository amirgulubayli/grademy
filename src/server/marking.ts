// Only compare quantities in a small, well-defined grammar. No expression
// evaluation, floating-point rounding, guessed unit conversions or tolerance.
function quantity(text: string) {
  const match =
    /^([+-]?)(?:(\d{1,60})\s*\/\s*(\d{1,60})|(\d{1,60})(?:\.(\d{0,60}))?|\.(\d{1,60}))\s*([a-zA-Z°µ]+[²³]?|%)?$/u.exec(
      text.trim().replace(/^−/, '-'),
    )
  if (!match) return
  const [, sign, numerator, denominator, units, decimals, subunit, suffix = ''] = match
  const fraction = decimals ?? subunit ?? ''
  const a = BigInt(numerator ?? (units ?? '0') + fraction) * (sign === '-' ? -1n : 1n)
  const b = denominator ? BigInt(denominator) : 10n ** BigInt(fraction.length)
  if (!b) return
  return { a, b, unit: suffix }
}
export const normalise = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en')
export const quantityKey = (s: string) => !!quantity(s)
export function matchesKey(answer: string, key: string, choice = false): boolean | null {
  if (choice) return answer === key
  const target = quantity(key)
  if (!target) return normalise(answer) === normalise(key)
  const actual = quantity(answer)
  if (!actual || actual.unit !== target.unit) return null
  return actual.a * target.b === target.a * actual.b
}
