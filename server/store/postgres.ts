/** The same records on Postgres, for many workspaces at once. The database itself keeps them apart: whoever forgets to ask for one workspace gets nothing. */
import { workspace } from '../scope.ts'
import { inUnit, leave, unit, type Row, type Sql, type Unit, type Value } from './sql.ts'

/** What this needs from a client, such as the `pg` package. The factory itself brings none. */
export interface PgClient { query: (text: string, values?: unknown[]) => Promise<{ rows: Row[]; rowCount: number | null; fields?: { name: string; dataTypeID: number }[] }>; release: (broken?: boolean | Error) => void }
export interface PgPool { connect: () => Promise<PgClient>; end: () => Promise<void> }

export const SCOPED = ['projects', 'runs', 'events', 'findings', 'pains', 'flows', 'ballots', 'directions', 'desks', 'pieces', 'decisions', 'settings']
const MINE = "current_setting('app.workspace', true)"
const W = `workspace TEXT NOT NULL DEFAULT ${MINE} CHECK (workspace <> '')`, ID = 'id BIGINT GENERATED ALWAYS AS IDENTITY', P = 'FOREIGN KEY (workspace, project_id) REFERENCES projects (workspace, id) ON DELETE CASCADE'
/** Run by the owner of the tables. `app` is the role the factory works with: it owns nothing and cannot step around the rules. */
export const postgresTables = (app: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(app)) throw new Error('The name of the role may only have small letters, digits and _')
  return `
CREATE TABLE IF NOT EXISTS projects (${W}, id TEXT NOT NULL, name TEXT NOT NULL, repos TEXT NOT NULL, config TEXT NOT NULL, paused INTEGER NOT NULL DEFAULT 0, created_at BIGINT NOT NULL, PRIMARY KEY (workspace, id));
CREATE TABLE IF NOT EXISTS runs (${W}, ${ID}, project_id TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL, trigger TEXT NOT NULL, params TEXT NOT NULL, created_at BIGINT NOT NULL, started_at BIGINT, finished_at BIGINT, error TEXT, cost DOUBLE PRECISION NOT NULL DEFAULT 0, output TEXT, threads TEXT, PRIMARY KEY (workspace, id), ${P});
CREATE INDEX IF NOT EXISTS runs_by_project ON runs (workspace, project_id, kind, id);
CREATE INDEX IF NOT EXISTS runs_open ON runs (workspace, id) WHERE status IN ('queued', 'running');
CREATE TABLE IF NOT EXISTS events (${W}, ${ID}, run_id BIGINT NOT NULL, ts BIGINT NOT NULL, type TEXT NOT NULL, text TEXT NOT NULL, PRIMARY KEY (workspace, id), FOREIGN KEY (workspace, run_id) REFERENCES runs (workspace, id) ON DELETE CASCADE);
CREATE INDEX IF NOT EXISTS events_by_run ON events (workspace, run_id, id);
CREATE TABLE IF NOT EXISTS findings (${W}, ${ID}, project_id TEXT NOT NULL, run_id BIGINT NOT NULL, source TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, detail TEXT NOT NULL, evidence TEXT NOT NULL, suggestion TEXT NOT NULL, severity TEXT NOT NULL, effort TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new', created_at BIGINT NOT NULL, seen INTEGER NOT NULL DEFAULT 1, fingerprint TEXT NOT NULL, linear_id TEXT, linear_identifier TEXT, linear_url TEXT, linear_state TEXT, linear_done INTEGER NOT NULL DEFAULT 0, proof TEXT, pain TEXT, fix TEXT, origin TEXT, work TEXT, apart TEXT, merged_into BIGINT, core INTEGER NOT NULL DEFAULT 0, later INTEGER NOT NULL DEFAULT 0, course INTEGER NOT NULL DEFAULT 0, promised INTEGER NOT NULL DEFAULT 0, team TEXT, milestone TEXT, PRIMARY KEY (workspace, id), UNIQUE (workspace, project_id, fingerprint), ${P});
ALTER TABLE findings ADD COLUMN IF NOT EXISTS team TEXT, ADD COLUMN IF NOT EXISTS milestone TEXT;
CREATE INDEX IF NOT EXISTS findings_merged ON findings (workspace, merged_into) WHERE merged_into IS NOT NULL;
CREATE TABLE IF NOT EXISTS pains (${W}, project_id TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (workspace, project_id, id), ${P});
CREATE TABLE IF NOT EXISTS flows (${W}, ${ID}, project_id TEXT NOT NULL, workflow TEXT NOT NULL, suggested INTEGER NOT NULL, state TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', trigger TEXT NOT NULL, created_at BIGINT NOT NULL, finished_at BIGINT, PRIMARY KEY (workspace, id), ${P});
CREATE INDEX IF NOT EXISTS flows_by_project ON flows (workspace, project_id, id);
CREATE TABLE IF NOT EXISTS ballots (${W}, ${ID}, project_id TEXT NOT NULL, finding_id BIGINT NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (workspace, id), ${P});
CREATE INDEX IF NOT EXISTS ballots_by_finding ON ballots (workspace, finding_id, id);
CREATE TABLE IF NOT EXISTS directions (${W}, ${ID}, project_id TEXT NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (workspace, id), ${P});
CREATE TABLE IF NOT EXISTS desks (${W}, project_id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (workspace, project_id), ${P});
CREATE TABLE IF NOT EXISTS pieces (${W}, ${ID}, project_id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (workspace, id), ${P});
CREATE INDEX IF NOT EXISTS pieces_by_project ON pieces (workspace, project_id, id);
CREATE TABLE IF NOT EXISTS decisions (${W}, ${ID}, project_id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (workspace, id), ${P});
CREATE INDEX IF NOT EXISTS decisions_by_project ON decisions (workspace, project_id, id);
CREATE TABLE IF NOT EXISTS settings (${W}, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (workspace, key));
${SCOPED.map(t => keptApart(t, app)).join('\n')}
`
}
/** Row-level security for one table, forced for its owner too. For tables another edition adds, with a column called workspace. */
export const keptApart = (table: string, app: string) => `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
ALTER TABLE ${table} FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_workspace ON ${table};
CREATE POLICY own_workspace ON ${table} USING (workspace = ${MINE}) WITH CHECK (workspace = ${MINE});
GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO ${app};`

/** Question marks become numbers. The queries have none inside their texts. */
const numbered = new Map<string, string>()
const forPg = (text: string) => { let t = numbered.get(text); if (!t) { let n = 0; numbered.set(text, t = text.replace(/\?/g, () => `$${++n}`)) } return t }
/** Big numbers come as text. Ids and times are far below the point where a number gets inexact. */
const BIG = 20
function plain({ rows, fields = [] }: Awaited<ReturnType<PgClient['query']>>): Row[] {
  const big = fields.filter(f => f.dataTypeID === BIG).map(f => f.name)
  if (big.length) for (const r of rows) for (const k of big) if (typeof r[k] === 'string') r[k] = Number(r[k])
  return rows
}
/** Postgres keeps no zero character, neither as it is nor written out in JSON. */
const clean = (v: Value) => typeof v === 'string' ? v.replace(/\0/g, '').replace(/(?<!\\)((?:\\\\)*)\\u0000/g, '$1') : v

export function postgres(pool: PgPool): Sql {
  const whose = () => { const w = workspace(); if (!w) throw new Error('No workspace is chosen, so no record can be read or changed'); return w }
  /** A connection that sees one workspace, for one transaction. Whoever changes something is alone in the workspace, so nothing gets between a read and its save.
   *  The choice ends with it, so the next one to use the connection starts with nothing. */
  async function within<T>(w: string, alone: boolean, fn: (c: PgClient) => Promise<T>): Promise<T> {
    const c = await pool.connect()
    let broken: Error | undefined
    try {
      await c.query('BEGIN')
      await c.query("SELECT set_config('app.workspace', $1, true)", [w])
      if (alone) await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 7))', [w])
      const r = await fn(c)
      await c.query('COMMIT')
      return r
    } catch (e) { await c.query('ROLLBACK').catch(x => { broken = x }); throw e } finally { c.release(broken) }
  }
  const ask = async (text: string, values: Value[] = []) => {
    const w = whose(), u = unit(), t = forPg(text), v = values.map(clean)
    if (u && u.workspace !== w) throw new Error('One unit of work cannot reach into two workspaces')
    return u ? (u.own as PgClient).query(t, v) : within(w, !/^\s*SELECT\b/i.test(text), c => c.query(t, v))
  }
  return {
    dialect: 'postgres',
    all: async (text, values) => plain(await ask(text, values)),
    run: async (text, values) => (await ask(text, values)).rowCount ?? 0,
    async atomic(fn) {
      const w = whose(), open = unit()
      if (open) { if (open.workspace !== w) throw new Error('One unit of work cannot reach into two workspaces'); return fn() }
      const u: Unit = { open: true, after: [], workspace: w }
      try { return await within(w, true, c => { u.own = c; return inUnit(u, fn) }) } catch (e) { u.after.length = 0; throw e } finally { leave(u) }
    },
    close: () => pool.end(),
  }
}
