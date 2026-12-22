import type { Work } from './types'

export function eligible(w: Work) {
  return w.status === 'completed' && w.help === 'independent' && w.marker === 'key' && w.correct !== null
}
export function aggregate(rows: Work[]) {
  let time = 0,
    timed = 0,
    estimated = 0,
    reported = 0,
    checks = 0,
    assisted = 0,
    independent = 0,
    right = 0,
    unverified = 0
  for (const w of rows) {
    if (w.status === 'open') continue
    time += w.minutes
    if (w.timeKind === 'timed') timed += w.minutes
    if (w.timeKind === 'estimated') estimated += w.minutes
    if (w.timeKind === 'reported') reported += w.minutes
    if (!['paper', 'check', 'graph'].includes(w.kind) || !w.answer) continue
    checks++
    if (w.help === 'assisted') assisted++
    else if (eligible(w)) {
      independent++
      if (w.correct) right++
    } else unverified++
  }
  return {
    time,
    timed,
    estimated,
    reported,
    checks,
    assisted,
    independent,
    right,
    unverified,
    accuracy: independent ? Math.round((100 * right) / independent) : null,
  }
}
export function report(work: Work[], end: number, range: number, timezone: string) {
  const formatter = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone })
  const today = Date.parse(formatter.format(end))
  const buckets = new Map<string, Work[]>()
  for (const item of work) {
    const date = formatter.format(item.updatedAt)
    if (!buckets.has(date)) buckets.set(date, [])
    buckets.get(date)!.push(item)
  }
  function period(previous: boolean, subject?: string) {
    let active = 0
    const data = Array.from({ length: range }, (_, i) => {
      const date = new Date(today - (range * (previous ? 2 : 1) - 1 - i) * 86400000)
        .toISOString()
        .slice(0, 10)
      const rows = (buckets.get(date) || []).filter((w) => !subject || subject === w.subjectId)
      const daily = aggregate(rows)
      if (daily.time || daily.checks || rows.some((w) => w.kind === 'lesson')) active++
      return { date, rows, active, ...daily }
    })
    return { data, active, ...aggregate(data.flatMap((d) => d.rows)) }
  }
  return { current: period(false), past: period(true), subject: (id: string) => period(false, id) }
}
