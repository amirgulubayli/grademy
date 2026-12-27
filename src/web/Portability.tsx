import { useState } from 'react'
import type { Workspace } from '../domain/types'
import { api } from './api'

type Report = {
  positions: number
  assessments: number
  rules: number
  blocks: number
  effort: number
  reminder: boolean
  subjects: number
  commitments: number
  notes: number
  skipped: number
  renamed: string[]
  week?: { days: number; pins: number; ignored: number }
  confirmed: boolean
}

export function Portability({ workspace, refresh }: { workspace: Workspace; refresh: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<{ report: Report; backup?: unknown; account: string }>()
  const account = workspace.profile.id
  const report = result?.account === account ? result.report : undefined
  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read this backup.')
    } finally {
      setBusy(false)
    }
  }
  async function download() {
    const data = await api<{ work: unknown[] }>('/api/export')
    if (!Array.isArray(data?.work)) throw new Error('Download failed. Try again.')
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'grademy-' + new Date().toISOString().slice(0, 10) + '.json'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
  async function preview(file: File) {
    setResult(undefined)
    if (file.size > 2_800_000) throw new Error('Choose a JSON file up to 2.8 MB.')
    let backup: unknown
    try {
      backup = JSON.parse(await file.text())
    } catch {
      throw new Error('Choose a valid Grademy JSON backup.')
    }
    const report = await api<Report>('/api/import', { backup })
    setResult({ backup, report, account })
  }
  async function confirm() {
    if (!result || result.account !== account) return
    const report = await api<Report>('/api/import', { backup: result.backup, confirm: true })
    setResult({ report, account })
    await refresh()
  }
  return (
    <section className="stack divided">
      <h3>Move your study record</h3>
      <p>
        Keep this backup private. It includes your subjects, lesson progress, timetable, assessments, saved
        work, logged time and submitted answers. Active timers, device keys, account details and sharing
        permissions stay on this account.
      </p>
      <div className="row">
        <button type="button" className="textlink" disabled={busy} onClick={() => run(download)}>
          Download JSON backup
        </button>
      </div>
      <label className="stack">
        Preview a Grademy backup
        <input
          type="file"
          accept=".json,application/json"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void run(() => preview(file))
          }}
        />
      </label>
      <p>
        Choose your own file to send it to this Grademy server for review. You can import up to 2.8 MB and 500
        entries, counting each paper question separately. Your account can hold up to 100 subjects.
      </p>
      <p>
        Imported work won’t change your grades, study totals or existing entries. Dates can affect your plan,
        but reminders stay off on a new account.
      </p>
      {report && (
        <div className="stack notice" role="status">
          <strong>
            {report.confirmed ? 'Imported' : 'Ready to add'} for {workspace.profile.name}
          </strong>
          <span>
            {report.subjects} subjects, {report.commitments} commitments, {report.notes} notes.{' '}
            {report.skipped} duplicates skipped.
          </span>
          {!!(report.positions + report.rules + report.blocks + report.assessments + report.effort) && (
            <span>
              {report.positions} lesson positions, {report.rules} timetable entries, {report.assessments}{' '}
              assessments, {report.blocks} planned blocks and {report.effort} historical time entries.
            </span>
          )}
          {report.reminder && (
            <span>Reminder preferences only. Choose whether to enable alerts in your account.</span>
          )}
          {report.week && (
            <p>
              {report.week.days
                ? report.week.days + ' days of availability and ' + report.week.pins + ' pins on new tasks.'
                : 'Your existing week stays as it is.'}{' '}
              {report.week.ignored > 0 && report.week.ignored + ' unavailable pins skipped.'} Review choices
              stay with the original evidence.
            </p>
          )}
          {!!report.renamed.length && (
            <span>Separate subjects with new names include {report.renamed.join(', ')}.</span>
          )}
          {!report.confirmed && (
            <div className="row">
              {!!(
                report.subjects +
                report.commitments +
                report.notes +
                (report.week?.days ?? 0) +
                report.positions +
                report.assessments +
                report.rules +
                report.blocks +
                report.effort +
                Number(report.reminder)
              ) && (
                <button type="button" className="solid" disabled={busy} onClick={() => run(confirm)}>
                  Confirm import
                </button>
              )}
              <button type="button" className="textlink" disabled={busy} onClick={() => setResult(undefined)}>
                Cancel
              </button>
            </div>
          )}
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
