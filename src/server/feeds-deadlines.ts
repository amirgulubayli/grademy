import { calendarEvents, parseCalendarTime } from './academic-calendar'

export type MoodleDeadline = { title: string; dueDate: string; dueTime: string; timezone: string }

// Point events are suggestions only. Do not infer duration, study effort, completion
// or course membership. Ambiguous revisions and recurring tasks need manual review.
export function moodleDeadlines(ics: string, timezone: string, url: URL) {
  const rows = calendarEvents(ics, true)
  const candidates: MoodleDeadline[] = []
  const secrets = [
    ...url.searchParams.values(),
    ...url.pathname.split('/').filter((p) => p.length >= 12),
  ].filter(Boolean)
  for (const event of rows) {
    const one = (name: string) => event.get(name)?.[0]
    const uid = one('UID')?.value
    if (
      !uid ||
      uid.length > 600 ||
      rows.filter((e) => e.get('UID')?.[0].value === uid).length !== 1 ||
      ['RRULE', 'RDATE', 'RECURRENCE-ID', 'EXRULE', 'EXDATE'].some((k) => event.has(k)) ||
      ['CANCELLED', 'TENTATIVE'].includes(one('STATUS')?.value.toUpperCase() ?? '') ||
      ['DTSTART', 'DTEND', 'DURATION', 'UID', 'STATUS'].some((k) => (event.get(k)?.length ?? 0) > 1)
    )
      continue
    const duration = one('DURATION')
    if (duration && !/^P(?:0D|T(?:0H)?(?:0M)?(?:0S)?)$/i.test(duration.value)) continue
    try {
      const start = parseCalendarTime(one('DTSTART'), timezone)
      if (start.allDay || (one('DTEND') && parseCalendarTime(one('DTEND'), start.timezone).at !== start.at))
        continue
      const summary = (one('SUMMARY')?.value ?? '')
        .replace(/\\[nN]/g, ' ')
        .replace(/\\([,;\\])/g, '$1')
        .replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '')
        .trim()
      const title =
        !summary ||
        /:\/\/|(?:token|key|auth)=/i.test(summary) ||
        secrets.some((part) => summary.includes(part))
          ? 'Moodle deadline'
          : summary.slice(0, 140)
      candidates.push({ title, dueDate: start.date, dueTime: start.time, timezone: start.timezone })
    } catch {
      // The calendar preview already reports malformed or unsupported events.
    }
  }
  return candidates
}
