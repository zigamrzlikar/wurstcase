/** One file on this computer. It has one workspace and no users. */
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { inUnit, leave, unit, type Sql, type Unit } from './sql.ts'

const TABLES = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, repos TEXT NOT NULL, config TEXT NOT NULL, paused INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS runs (id INTEGER PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, kind TEXT NOT NULL, status TEXT NOT NULL, trigger TEXT NOT NULL, params TEXT NOT NULL, created_at INTEGER NOT NULL, started_at INTEGER, finished_at INTEGER, error TEXT, cost REAL NOT NULL DEFAULT 0, output TEXT);
CREATE INDEX IF NOT EXISTS runs_by_project ON runs(project_id, kind, id);
CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, run_id INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE, ts INTEGER NOT NULL, type TEXT NOT NULL, text TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS events_by_run ON events(run_id, id);
CREATE TABLE IF NOT EXISTS findings (id INTEGER PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, run_id INTEGER NOT NULL, source TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, detail TEXT NOT NULL, evidence TEXT NOT NULL, suggestion TEXT NOT NULL, severity TEXT NOT NULL, effort TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new', created_at INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 1, fingerprint TEXT NOT NULL, linear_id TEXT, linear_identifier TEXT, linear_url TEXT, linear_state TEXT, linear_done INTEGER NOT NULL DEFAULT 0, UNIQUE(project_id, fingerprint));
CREATE TABLE IF NOT EXISTS pains (project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (project_id, id));
CREATE TABLE IF NOT EXISTS flows (id INTEGER PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, workflow TEXT NOT NULL, suggested INTEGER NOT NULL, state TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', trigger TEXT NOT NULL, created_at INTEGER NOT NULL, finished_at INTEGER);
CREATE INDEX IF NOT EXISTS flows_by_project ON flows(project_id, id);
CREATE TABLE IF NOT EXISTS ballots (id INTEGER PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, finding_id INTEGER NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ballots_by_finding ON ballots(finding_id, id);
CREATE TABLE IF NOT EXISTS directions (id INTEGER PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, status TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS desks (project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pieces (id INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS pieces_by_project ON pieces(project_id, id);
CREATE TABLE IF NOT EXISTS decisions (id INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS decisions_by_project ON decisions(project_id, id);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`
function grow(db: DatabaseSync) {
  const add = (table: string, column: string, type: string) => { if (!db.prepare(`SELECT 1 FROM pragma_table_info('${table}') WHERE name = ?`).get(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`) }
  for (const c of ['proof', 'pain', 'fix', 'origin', 'work', 'apart', 'team', 'milestone']) add('findings', c, 'TEXT')
  add('findings', 'merged_into', 'INTEGER')
  db.exec('CREATE INDEX IF NOT EXISTS findings_merged ON findings(merged_into) WHERE merged_into IS NOT NULL')
  add('runs', 'threads', 'TEXT')
  /** later: 1 is set aside, 2 was brought forward by you and stays. course: 1 serves the direction you chose, -1 does not fit it. promised: 1 is offered to people and not built yet. */
  for (const c of ['core', 'later', 'course', 'promised']) add('findings', c, 'INTEGER NOT NULL DEFAULT 0')
  const read = (key: string) => { const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key); return r ? JSON.parse(r.value as string) : null }
  const write = (key: string, value: unknown) => db.prepare('INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value))
  // There used to be one record, for the agent that was chosen.
  const single = read('usage'), before = read('settings') ?? {}
  if (single) { write(`usage-${before.agent ?? 'claude'}`, single); db.exec("DELETE FROM settings WHERE key = 'usage'") }
  // A factory from before the set-up existed goes on as it was.
  const old = 'ready' in before ? [] : db.prepare('SELECT repos FROM projects ORDER BY created_at').all()
  if (old.length) write('settings', { ...before, ready: true, schedulerOn: before.schedulerOn ?? true, folders: [...new Set(old.flatMap(p => JSON.parse(p.repos as string).map((r: { path: string }) => dirname(r.path))))] })
}

export function sqlite(file: string): Sql {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file), known = new Map<string, ReturnType<DatabaseSync['prepare']>>()
  db.exec(TABLES); grow(db)
  const ask = (text: string) => { let s = known.get(text); if (!s) known.set(text, s = db.prepare(text)); return s }
  // There is one connection. While a unit is open, everybody else waits, or their change would be undone with it.
  let last: Promise<unknown> = Promise.resolve(), waiting = 0
  const alone = <T>(fn: () => Promise<T> | T): Promise<T> => { waiting++; const mine = last.then(fn).finally(() => { waiting-- }); last = mine.catch(() => {}); return mine }
  const say = async <T>(fn: () => T): Promise<T> => unit() || !waiting ? fn() : alone(fn)
  return {
    dialect: 'sqlite',
    all: (text, values = []) => say(() => ask(text).all(...values)),
    run: (text, values = []) => say(() => Number(ask(text).run(...values).changes)),
    async atomic(fn) {
      if (unit()) return fn()
      const u: Unit = { open: true, after: [], workspace: null }
      try {
        return await alone(async () => {
          db.exec('BEGIN IMMEDIATE')
          try { const r = await inUnit(u, fn); db.exec('COMMIT'); return r } catch (e) { u.after.length = 0; db.exec('ROLLBACK'); throw e }
        })
      } finally { leave(u) }
    },
    close: () => alone(() => db.close()),
  }
}
