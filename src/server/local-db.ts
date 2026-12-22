import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { readFileSync, readdirSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const migrations = fileURLToPath(new URL('../../migrations/', import.meta.url))

/** The small, synchronous SQLite subset used by our D1 queries. A batch is atomic. */
export function openLocalDatabase(file: string): D1Database {
  if (file !== ':memory:') mkdirSync(dirname(resolve(file)), { recursive: true, mode: 0o700 })
  const raw = new DatabaseSync(file)
  raw.exec(
    'PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS grademy_migrations(name TEXT PRIMARY KEY)',
  )
  for (const name of readdirSync(migrations)
    .filter((n) => n.endsWith('.sql'))
    .sort()) {
    if (raw.prepare('SELECT 1 FROM grademy_migrations WHERE name=?').get(name)) continue
    raw.exec('BEGIN IMMEDIATE')
    try {
      raw.exec(readFileSync(resolve(migrations, name), 'utf8'))
      raw.prepare('INSERT INTO grademy_migrations VALUES(?)').run(name)
      raw.exec('COMMIT')
    } catch (e) {
      raw.exec('ROLLBACK')
      throw e
    }
  }
  class LocalStatement {
    constructor(
      private sql: string,
      private values: SQLInputValue[] = [],
    ) {}
    bind(...args: SQLInputValue[]) {
      return new LocalStatement(this.sql, args)
    }
    execute() {
      const stmt = raw.prepare(this.sql)
      const rows = stmt.all(...this.values)
      const meta = raw.prepare('SELECT changes() AS changes, last_insert_rowid() AS last_row_id').get()!
      return {
        success: true,
        results: rows.map((row) => ({ ...row })),
        meta: { ...meta, changes: /^\s*SELECT/i.test(this.sql) ? 0 : meta.changes },
      }
    }
    async run() {
      return this.execute()
    }
    async all() {
      return this.execute()
    }
    async first(column?: string) {
      const row = raw.prepare(this.sql).get(...this.values)
      if (!row) return null
      return column ? row[column] : { ...row }
    }
    async raw() {
      return this.execute().results.map((row) => Object.values(row))
    }
  }
  return {
    prepare(sql: string) {
      return new LocalStatement(sql)
    },
    async exec(sql: string) {
      raw.exec(sql)
      return { count: 1, duration: 0 }
    },
    async batch(statements: LocalStatement[]) {
      raw.exec('BEGIN IMMEDIATE')
      try {
        const results = statements.map((statement) => statement.execute())
        raw.exec('COMMIT')
        return results
      } catch (e) {
        raw.exec('ROLLBACK')
        throw e
      }
    },
  } as unknown as D1Database
}
