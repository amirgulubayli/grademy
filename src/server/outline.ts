import { z } from 'zod'
import { byName } from '../domain/course'
import { topicKey } from '../domain/evidence'
import type { CourseObjective, CourseSource } from '../domain/types'
import { ensure, id } from './http'
import { approach, calendar } from './contracts'

const ref = z.string().regex(/^[a-f0-9-]{32,36}$/)
const text = (n: number) => z.string().trim().max(n)
export const label = text(130).min(1)
export const objective = z.strictObject({
  id: ref,
  label,
  approach: approach.optional(),
  core: z.boolean().optional(),
  weight: z.int().min(1).max(100).optional(),
  module: text(130).default(''),
  aliases: z.array(label).max(40).default([]),
  requires: z.array(ref).max(20).default([]),
  retired: z.boolean().optional(),
})
export const origin = z.enum(['reported', 'material', 'publication', 'inference'])
export const sourceInput = z.strictObject({
  title: text(180).min(1),
  edition: text(110).default(''),
  location: text(160).default(''),
  url: text(800)
    .refine((s) => {
      if (!s) return true
      try {
        const u = new URL(s)
        return /^https?:$/.test(u.protocol) && !u.username && !u.password
      } catch {
        return false
      }
    }, 'Use a public http or https link without credentials.')
    .default(''),
  excerpt: text(1400).default(''),
  origin,
  issuer: text(150).default(''),
  observedAt: calendar.optional(),
  replaces: ref.optional(),
  topics: z.array(label).max(40).default([]),
})
export const sourceRecord = sourceInput.omit({ topics: true }).extend({
  observedAt: calendar,
  revision: z.number().int().positive(),
  id: ref,
  links: z.array(ref).max(40),
})
export const outlineSchema = z.array(objective).max(500)
export const materialSchema = z.array(sourceRecord).max(240)
export function validateCourse(outline: CourseObjective[], materials: CourseSource[]) {
  const lookup = new Map(outline.map((o) => [o.id, o]))
  ensure(
    outline.length <= 500 && lookup.size === outline.length,
    400,
    'Use up to 500 distinct objectives in one course.',
  )
  ensure(
    materials.length <= 240 && new TextEncoder().encode(JSON.stringify([outline, materials])).length < 420000,
    400,
    'Keep shorter extracts or split this course into modules.',
  )
  ensure(
    outline.reduce((sum, row) => sum + (row.retired ? 0 : (row.weight ?? 0)), 0) <= 100,
    400,
    'The active assessment weights total more than 100%. Check the syllabus.',
  )
  const names = new Set<string>()
  const visited = new Set<string>()
  const stack = new Set<string>()
  function visit(key: string) {
    if (visited.has(key)) return
    const row = lookup.get(key)
    ensure(row && !stack.has(key), 400, 'Use prerequisites in this course without circular links.')
    stack.add(key)
    for (const previous of row.requires) visit(previous)
    stack.delete(key)
    visited.add(key)
  }
  for (const row of outline) {
    ensure(row.aliases.length <= 40, 400, 'Too many old names for one objective.')
    for (const value of [row.label, ...row.aliases]) {
      const key = topicKey(value)
      ensure(
        !names.has(key),
        409,
        'An objective or an earlier name already uses “' + value + '”. Review the proposed links.',
      )
      names.add(key)
    }
    visit(row.id)
  }
  const sources = new Map<string, CourseSource>(),
    used = new Set<string>()
  for (const row of materials) {
    const previous = row.replaces ? sources.get(row.replaces) : null
    ensure(
      !sources.has(row.id) &&
        (!row.replaces || (previous && !used.has(row.replaces))) &&
        row.revision === (previous?.revision ?? 0) + 1,
      400,
      'Check the source version chain.',
    )
    ensure(
      row.links.every((k) => lookup.has(k)),
      400,
      'This source references an unknown objective.',
    )
    if (row.replaces) used.add(row.replaces)
    sources.set(row.id, row)
  }
}
export const newObjective = (name: string): CourseObjective => ({
  id: id(),
  label: name,
  aliases: [],
  requires: [],
  module: '',
})

// An ordinary flat edit can remove or re-add a label, never transfer its evidence
// to an unrelated one. A rename uses the explicit, reviewed change path.
export function flatEdit(current: CourseObjective[], topics: string[]) {
  const retained = new Set<string>()
  const next = topics.map((name) => {
    const match = byName({ outline: current }, name)
    if (!match) return newObjective(name)
    ensure(
      topicKey(match.label) === topicKey(name),
      409,
      'Use the current name “' + match.label + '” or rename that objective explicitly.',
    )
    retained.add(match.id)
    const row = { ...match, label: name }
    delete row.retired
    return row
  })
  next.push(...current.filter((o) => !retained.has(o.id)).map((o) => ({ ...o, retired: true })))
  validateCourse(next, [])
  return next
}
