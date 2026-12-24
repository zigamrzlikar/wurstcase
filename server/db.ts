import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { EventEmitter } from 'node:events'
import { DATA_DIR } from './config.ts'
import { ENOUGH_PEOPLE } from './evidence.ts'
import type { Ballot, Direction, Finding, Fix, Flow, Pain, Project, Proof, ProjectConfig, Run, RunEvent, RunKind, RunStatus, Settings, Thread, Trigger, Usage, AgentId, Origin, Work, Also } from './types.ts'

mkdirSync(DATA_DIR, { recursive: true })
const db = new DatabaseSync(join(DATA_DIR, 'factory.db'))
db.exec(`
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
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`)

for (const c of ['proof', 'pain', 'fix', 'origin', 'work', 'apart']) if (!db.prepare("SELECT 1 FROM pragma_table_info('findings') WHERE name = ?").get(c)) db.exec(`ALTER TABLE findings ADD COLUMN ${c} TEXT`)

if (!db.prepare("SELECT 1 FROM pragma_table_info('findings') WHERE name = 'merged_into'").get()) db.exec('ALTER TABLE findings ADD COLUMN merged_into INTEGER')
db.exec('CREATE INDEX IF NOT EXISTS findings_merged ON findings(merged_into) WHERE merged_into IS NOT NULL')

if (!db.prepare("SELECT 1 FROM pragma_table_info('runs') WHERE name = 'threads'").get()) db.exec('ALTER TABLE runs ADD COLUMN threads TEXT')

/** later: 1 is set aside, 2 was brought forward by you and stays. course: 1 serves the direction you chose, -1 does not fit it. */
for (const c of ['core', 'later', 'course']) if (!db.prepare("SELECT 1 FROM pragma_table_info('findings') WHERE name = ?").get(c)) db.exec(`ALTER TABLE findings ADD COLUMN ${c} INTEGER NOT NULL DEFAULT 0`)

/** Emits 'change' whenever stored state changes, so open pages can refresh. */
export const bus = new EventEmitter()
bus.setMaxListeners(0)
const changed = (what: string, id?: string | number) => bus.emit('change', { what, id })

const toProject = (r: any): Project => ({ id: r.id, name: r.name, repos: JSON.parse(r.repos), config: withDefaults(JSON.parse(r.config)), paused: !!r.paused, createdAt: r.created_at })
const withDefaults = (c: Partial<ProjectConfig>): ProjectConfig => { const d = defaultConfig(); return { ...d, ...c, schedule: { ...d.schedule, ...c.schedule } } }
const toRun = (r: any): Run => ({ id: r.id, projectId: r.project_id, kind: r.kind, status: r.status, trigger: r.trigger, params: JSON.parse(r.params), createdAt: r.created_at, startedAt: r.started_at, finishedAt: r.finished_at, error: r.error, cost: r.cost, output: r.output ? JSON.parse(r.output) : null, threads: r.threads ? JSON.parse(r.threads) : [] })
const mergedInto = db.prepare('SELECT id, title, kind, source, origin, created_at FROM findings WHERE merged_into = ? ORDER BY id')
const alsoOf = (id: number): Also[] => mergedInto.all(id).map((r: any) => ({ id: r.id, title: r.title, kind: r.kind, source: r.source, origin: r.origin ? JSON.parse(r.origin) : null, createdAt: r.created_at }))
const toFinding = (r: any): Finding => ({ id: r.id, projectId: r.project_id, runId: r.run_id, source: r.source, kind: r.kind, title: r.title, detail: r.detail, evidence: r.evidence, suggestion: r.suggestion, severity: r.severity, effort: r.effort, status: r.status, createdAt: r.created_at, seen: r.seen, proof: r.proof ? JSON.parse(r.proof) : null, pain: r.pain ? pains.get(r.project_id, r.pain) : null, fix: r.fix ? JSON.parse(r.fix) : null, origin: r.origin ? JSON.parse(r.origin) : null, work: r.work ? JSON.parse(r.work) : null, core: !!r.core, later: (r.later === 1 || (r.course === -1 && !r.core)) && r.status === 'new', course: r.course === 1 ? 'serves' : r.course === -1 && !r.core ? 'off' : null, into: r.merged_into ?? null, also: alsoOf(r.id), apart: r.apart ? JSON.parse(r.apart) : [], linearId: r.linear_id, linearIdentifier: r.linear_identifier, linearUrl: r.linear_url, linearState: r.linear_state, linearDone: !!r.linear_done })

export function defaultConfig(): ProjectConfig {
  return { bundle: null, source: 'folder', url: '', devCommand: '', devRepo: '', idea: '', phase: 'auto', allowWrites: false, skips: [], linearTeamId: '', linearProjectId: '', autoPush: false, evidence: false, direction: null, directionLater: 0, schedule: { refresh: 7, persona: 7, competitors: 30, complaints: 30 }, rivals: [], personas: [], workflow: null, places: null }
}

export const projects = {
  all: () => db.prepare('SELECT * FROM projects ORDER BY created_at').all().map(toProject),
  get: (id: string) => { const r = db.prepare('SELECT * FROM projects WHERE id = ?').get(id); return r ? toProject(r) : null },
  insert(p: Project) {
    db.prepare('INSERT INTO projects (id, name, repos, config, paused, created_at) VALUES (?,?,?,?,?,?)').run(p.id, p.name, JSON.stringify(p.repos), JSON.stringify(p.config), 0, p.createdAt)
    changed('project', p.id)
  },
  update(id: string, patch: { name?: string; config?: Partial<ProjectConfig>; paused?: boolean }) {
    const p = projects.get(id); if (!p) return null
    db.prepare('UPDATE projects SET name = ?, config = ?, paused = ? WHERE id = ?').run(patch.name ?? p.name, JSON.stringify({ ...p.config, ...patch.config }), Number(patch.paused ?? p.paused), id)
    changed('project', id)
    return projects.get(id)
  },
  remove(id: string) { db.prepare('DELETE FROM projects WHERE id = ?').run(id); changed('project', id) },
}

export const runs = {
  get: (id: number) => { const r = db.prepare('SELECT * FROM runs WHERE id = ?').get(id); return r ? toRun(r) : null },
  forProject: (id: string, limit = 60) => db.prepare('SELECT * FROM runs WHERE project_id = ? ORDER BY id DESC LIMIT ?').all(id, limit).map(toRun),
  recent: (limit = 100) => db.prepare('SELECT * FROM runs ORDER BY id DESC LIMIT ?').all(limit).map(toRun),
  active: () => db.prepare("SELECT * FROM runs WHERE status IN ('queued','running') ORDER BY id").all().map(toRun),
  forFinding: (id: number) => db.prepare("SELECT * FROM runs WHERE json_extract(params,'$.findingId') = ? ORDER BY id DESC LIMIT 60").all(id).map(toRun),
  latest(projectId: string, kind: RunKind, opts: { status?: RunStatus; personaId?: string; step?: string; before?: number } = {}) {
    const r = db.prepare(`SELECT * FROM runs WHERE project_id = ? AND kind = ? ${opts.status ? 'AND status = ?' : ''} ${opts.personaId ? "AND json_extract(params,'$.personaId') = ?" : ''} ${opts.step ? "AND json_extract(params,'$.step') = ?" : ''} ${opts.before ? 'AND id < ?' : ''} ORDER BY id DESC LIMIT 1`).get(...[projectId, kind, opts.status, opts.personaId, opts.step, opts.before].filter((v): v is string | number => !!v))
    return r ? toRun(r) : null
  },
  insert(projectId: string, kind: RunKind, trigger: Trigger, params: Run['params'] = {}) {
    const { lastInsertRowid } = db.prepare("INSERT INTO runs (project_id, kind, status, trigger, params, created_at) VALUES (?,?,'queued',?,?,?)").run(projectId, kind, trigger, JSON.stringify(params), Date.now())
    changed('run', Number(lastInsertRowid))
    return runs.get(Number(lastInsertRowid))!
  },
  start(id: number) { db.prepare("UPDATE runs SET status = 'running', started_at = ? WHERE id = ?").run(Date.now(), id); changed('run', id) },
  finish(id: number, status: RunStatus, r: { output?: unknown; error?: string; cost?: number }) {
    db.prepare('UPDATE runs SET status = ?, finished_at = ?, output = ?, error = ?, cost = ? WHERE id = ?').run(status, Date.now(), r.output === undefined ? null : JSON.stringify(r.output), r.error ?? null, r.cost ?? 0, id)
    changed('run', id)
  },
  /** Notes who works on it. The same start is told twice: first without the number of its conversation, then with it. */
  setThread(id: number, t: Thread) {
    const r = runs.get(id); if (!r) return
    db.prepare('UPDATE runs SET threads = ? WHERE id = ?').run(JSON.stringify([...r.threads.filter(x => x.at !== t.at || x.id), t]), id)
    changed('run', id)
  },
  log(id: number, type: string, text: string) {
    db.prepare('INSERT INTO events (run_id, ts, type, text) VALUES (?,?,?,?)').run(id, Date.now(), type, text.slice(0, 2000))
    changed('log', id)
  },
  events: (id: number) => db.prepare('SELECT id, run_id AS runId, ts, type, text FROM events WHERE run_id = ? ORDER BY id').all(id) as unknown as RunEvent[],
  lastEvent: (id: number) => (db.prepare('SELECT text FROM events WHERE run_id = ? ORDER BY id DESC LIMIT 1').get(id)?.text as string | undefined) ?? null,
  /** Runs cannot survive a restart of the server, so say so instead of leaving them spinning. */
  failInterrupted() { db.prepare("UPDATE runs SET status = 'failed', finished_at = ?, error = 'The factory was stopped during this run. Run it again.' WHERE status = 'running'").run(Date.now()) },
}

const toFlow = (r: any): Flow => ({ id: r.id, projectId: r.project_id, workflow: JSON.parse(r.workflow), suggested: !!r.suggested, state: JSON.parse(r.state), status: r.status, trigger: r.trigger, createdAt: r.created_at, finishedAt: r.finished_at })
export const flows = {
  get: (id: number) => { const r = db.prepare('SELECT * FROM flows WHERE id = ?').get(id); return r ? toFlow(r) : null },
  latest: (projectId: string) => { const r = db.prepare('SELECT * FROM flows WHERE project_id = ? ORDER BY id DESC LIMIT 1').get(projectId); return r ? toFlow(r) : null },
  active: (projectId: string) => { const r = db.prepare("SELECT * FROM flows WHERE project_id = ? AND status = 'active' ORDER BY id DESC LIMIT 1").get(projectId); return r ? toFlow(r) : null },
  allActive: () => db.prepare("SELECT * FROM flows WHERE status = 'active' ORDER BY id").all().map(toFlow),
  recent: (limit = 60) => db.prepare('SELECT * FROM flows ORDER BY id DESC LIMIT ?').all(limit).map(toFlow),
  insert(f: Pick<Flow, 'projectId' | 'workflow' | 'suggested' | 'state' | 'trigger'>) {
    const { lastInsertRowid } = db.prepare('INSERT INTO flows (project_id, workflow, suggested, state, trigger, created_at) VALUES (?,?,?,?,?,?)').run(f.projectId, JSON.stringify(f.workflow), Number(f.suggested), JSON.stringify(f.state), f.trigger, Date.now())
    return flows.get(Number(lastInsertRowid))!
  },
  save(f: Flow) {
    db.prepare('UPDATE flows SET workflow = ?, state = ?, status = ?, finished_at = ? WHERE id = ?').run(JSON.stringify(f.workflow), JSON.stringify(f.state), f.status, f.status === 'active' ? null : f.finishedAt ?? Date.now(), f.id)
    changed('flow', f.id)
  },
}

export const fingerprint = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

export const pains = {
  get: (projectId: string, id: string): Pain | null => { const r = db.prepare('SELECT data FROM pains WHERE project_id = ? AND id = ?').get(projectId, id); return r ? JSON.parse(r.data as string) : null },
  forProject: (projectId: string): Pain[] => db.prepare('SELECT data FROM pains WHERE project_id = ?').all(projectId).map(r => JSON.parse(r.data as string) as Pain).sort((a, b) => b.people - a.people),
  /** A complaint heard again gains the new quotes and keeps the old ones. One quote per person counts. */
  add(projectId: string, items: Omit<Pain, 'people'>[]) {
    const kept: Pain[] = []
    for (const p of items) {
      const quotes = [...new Map([...pains.get(projectId, p.id)?.quotes ?? [], ...p.quotes].map(q => [q.item, q])).values()]
      if (quotes.length < ENOUGH_PEOPLE) continue
      const pain = { ...p, quotes, people: quotes.length }
      db.prepare('INSERT INTO pains (project_id, id, data) VALUES (?,?,?) ON CONFLICT(project_id, id) DO UPDATE SET data = excluded.data').run(projectId, p.id, JSON.stringify(pain))
      kept.push(pain)
    }
    changed('pain')
    return kept
  },
}

export type NewFinding = Pick<Finding, 'source' | 'kind' | 'title' | 'detail' | 'evidence' | 'suggestion' | 'severity' | 'effort'> & { pain?: string; core?: boolean }
export const findings = {
  get: (id: number) => { const r = db.prepare('SELECT * FROM findings WHERE id = ?').get(id); return r ? toFinding(r) : null },
  /** What was merged into another one is left out here and in the next. */
  all: () => db.prepare('SELECT * FROM findings WHERE merged_into IS NULL ORDER BY id DESC').all().map(toFinding),
  forProject: (id: string) => db.prepare('SELECT * FROM findings WHERE project_id = ? AND merged_into IS NULL ORDER BY id DESC').all(id).map(toFinding),
  /** The finding to work with: itself, or the one it was merged into. */
  now: (id: number): Finding | null => { const f = findings.get(id); return f?.into ? findings.get(f.into) : f },
  /** Makes two reports of the same thing one. Returns why that cannot be, or null when it is done. */
  merge(id: number, to: number): string | null {
    const f = findings.get(id), t = findings.now(to)
    if (!f || !t || f.into || f.id === t.id) return 'These two are not both open any more'
    if (f.projectId !== t.projectId) return 'Only findings of the same project can be merged'
    if (f.fix) return 'Work on this one has begun, so merge the other one into it'
    // Your yes goes along, but never to words from outside that you have not said yes to.
    if (f.status === 'accepted' && t.status === 'new') { if (t.origin && t.origin.type !== 'hand') return 'Keep the other one first'; db.prepare("UPDATE findings SET status = 'accepted' WHERE id = ?").run(t.id) }
    db.prepare('UPDATE findings SET merged_into = ? WHERE id = ? OR merged_into = ?').run(t.id, f.id, f.id)
    db.prepare('UPDATE findings SET seen = seen + ?, core = MAX(core, ?), pain = COALESCE(pain, ?) WHERE id = ?').run(f.seen, Number(f.core), f.pain?.id ?? null, t.id)
    changed('finding', t.id)
    return null
  },
  /** Takes two apart again, or says they were never the same. They are not put together by themselves after that. */
  part(id: number, from: number) {
    const f = findings.get(id), t = findings.get(from)
    if (!f || !t) return
    if (f.into === t.id) {
      db.prepare("UPDATE findings SET merged_into = NULL, proof = CASE WHEN json_extract(proof, '$.verdict') = 'duplicate' THEN NULL ELSE proof END WHERE id = ?").run(f.id)
      db.prepare('UPDATE findings SET seen = MAX(1, seen - ?) WHERE id = ?').run(f.seen, t.id)
    }
    db.prepare('UPDATE findings SET apart = ? WHERE id = ?').run(JSON.stringify([...new Set([...f.apart, t.id])]), f.id)
    changed('finding', f.id)
  },
  setEffort(id: number, effort: Finding['effort']) { db.prepare('UPDATE findings SET effort = ? WHERE id = ?').run(effort, id); changed('finding', id) },
  /** Adds new findings. One that was reported before only counts up, so a dismissed finding stays dismissed. */
  add(projectId: string, runId: number, items: NewFinding[]) {
    const added: number[] = []
    for (const f of items) {
      const fp = fingerprint(f.title)
      const pain = f.pain && pains.get(projectId, f.pain) ? f.pain : null
      // A check may have corrected the title, so the current one counts as well as the first.
      const old = findings.forProject(projectId).find(x => fingerprint(x.title) === fp)?.id ?? db.prepare('SELECT id FROM findings WHERE project_id = ? AND fingerprint = ?').get(projectId, fp)?.id
      if (old) { db.prepare('UPDATE findings SET seen = seen + 1, pain = COALESCE(pain, ?), core = MAX(core, ?), later = CASE WHEN ? AND later = 1 THEN 0 ELSE later END WHERE id = ?').run(pain, Number(!!f.core), Number(!!f.core), old as number); const to = findings.get(old as number)?.into; if (to) db.prepare('UPDATE findings SET seen = seen + 1 WHERE id = ?').run(to); continue }
      const r = db.prepare('INSERT INTO findings (project_id, run_id, source, kind, title, detail, evidence, suggestion, severity, effort, created_at, fingerprint, pain, core) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(projectId, runId, f.source, f.kind, f.title, f.detail, f.evidence, f.suggestion, f.severity, f.effort, Date.now(), fp, pain, Number(!!f.core))
      added.push(Number(r.lastInsertRowid))
    }
    changed('finding')
    return added
  },
  /** Still open and never checked. Launch tasks and core features are plans, not claims, and what waits is checked when its time comes. */
  unchecked: (projectId: string) => findings.forProject(projectId).filter(f => f.status !== 'dismissed' && !f.proof && f.kind !== 'launch' && !f.core && !f.later).reverse(),
  setProof(id: number, proof: Proof, patch: { title?: string; detail?: string; suggestion?: string; severity?: string; pain?: string | null } = {}) {
    const f = findings.get(id); if (!f) return
    db.prepare('UPDATE findings SET proof = ?, title = ?, detail = ?, suggestion = ?, severity = ?, pain = COALESCE(?, pain) WHERE id = ?').run(JSON.stringify(proof), patch.title || f.title, patch.detail || f.detail, patch.suggestion || f.suggestion, patch.severity || f.severity, patch.pain ?? null, id)
    if (proof.duplicateOf) findings.merge(id, proof.duplicateOf)
    changed('finding', id)
  },
  /** Adds one request from another tool. The tool's own key tells whether it is here already, and a dismissed one stays dismissed. */
  take(projectId: string, runId: number, f: NewFinding, origin: Origin): { id: number; fresh: boolean } {
    const old = db.prepare("SELECT id FROM findings WHERE project_id = ? AND json_extract(origin, '$.key') = ? AND COALESCE(json_extract(origin, '$.feed'), json_extract(origin, '$.name')) = ?").get(projectId, origin.key, origin.feed ?? origin.name)?.id
    if (old) { db.prepare('UPDATE findings SET origin = ? WHERE id = ?').run(JSON.stringify(origin), old as number); changed('finding', old as number); return { id: old as number, fresh: false } }
    // Two people may give two requests the same title, and both count.
    const fp = `${origin.feed ?? origin.name} ${origin.key} ${fingerprint(f.title)}`
    const r = db.prepare('INSERT INTO findings (project_id, run_id, source, kind, title, detail, evidence, suggestion, severity, effort, created_at, fingerprint, origin) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run(projectId, runId, f.source, f.kind, f.title, f.detail, f.evidence, f.suggestion, f.severity, f.effort, Date.now(), fp, JSON.stringify(origin))
    changed('finding')
    return { id: Number(r.lastInsertRowid), fresh: true }
  },
  setWork(id: number, work: Work) { db.prepare('UPDATE findings SET work = ? WHERE id = ?').run(JSON.stringify(work), id); changed('finding', id) },
  setFix(id: number, fix: Fix) { db.prepare('UPDATE findings SET fix = ? WHERE id = ?').run(JSON.stringify(fix), id); changed('finding', id) },
  setWeight(id: number, w: Pick<Proof, 'harm' | 'reach'>, pain: string | null) {
    const f = findings.get(id); if (!f?.proof) return
    db.prepare('UPDATE findings SET proof = ?, pain = ? WHERE id = ?').run(JSON.stringify({ ...f.proof, ...w }), pain, id)
    changed('finding', id)
  },
  /** Something found before turns out to be part of the core. What to do about it is only rewritten while you have not decided on it. */
  setCore(id: number, f: Pick<Finding, 'severity' | 'effort' | 'suggestion'>) {
    db.prepare('UPDATE findings SET core = 1, later = CASE later WHEN 1 THEN 0 ELSE later END, severity = ?, seen = seen + 1 WHERE id = ?').run(f.severity, id)
    db.prepare("UPDATE findings SET effort = ?, suggestion = ? WHERE id = ? AND status = 'new' AND linear_id IS NULL").run(f.effort, f.suggestion, id)
    changed('finding', id)
  },
  /** Sets open findings aside. One you kept, dismissed or brought forward stays where you put it. */
  setAside(projectId: string, ids: number[]) {
    const put = db.prepare("UPDATE findings SET later = 1 WHERE id = ? AND project_id = ? AND status = 'new' AND later = 0 AND core = 0 AND origin IS NULL AND linear_id IS NULL"), n = ids.reduce((k, id) => k + Number(put.run(id, projectId).changes), 0)
    changed('finding')
    return n
  },
  bringForward(id: number) { db.prepare('UPDATE findings SET later = 2, course = MAX(course, 0) WHERE id = ?').run(id); changed('finding', id) },
  /** The core works, so everything that waited counts again. */
  bringAllBack(projectId: string) { if (db.prepare('UPDATE findings SET later = 0 WHERE project_id = ? AND later = 1').run(projectId).changes) changed('finding') },
  /** Fits the open findings to the direction you chose. Only new ones are set aside: what you kept, what somebody asked for and the core stay. */
  setCourse(projectId: string, serves: number[], off: number[]) {
    findings.endCourse(projectId)
    const up = db.prepare("UPDATE findings SET course = 1 WHERE id = ? AND project_id = ? AND status != 'dismissed'"), out = db.prepare("UPDATE findings SET course = -1 WHERE id = ? AND project_id = ? AND status = 'new' AND later = 0 AND course = 0 AND core = 0 AND origin IS NULL AND linear_id IS NULL")
    const count = (ids: number[], s: typeof up) => ids.reduce((k, id) => k + Number(s.run(id, projectId).changes), 0), moved = { serves: count(serves, up), off: count(off, out) }
    changed('finding')
    return moved
  },
  /** A step towards the direction serves it. */
  serve(id: number) { db.prepare('UPDATE findings SET course = 1 WHERE id = ?').run(id); changed('finding', id) },
  /** Without a direction everything counts as it did before. */
  endCourse(projectId: string) { if (db.prepare('UPDATE findings SET course = 0 WHERE project_id = ? AND course != 0').run(projectId).changes) changed('finding') },
  /** How many findings each run was the first to report. */
  perRun: () => Object.fromEntries(db.prepare('SELECT run_id, count(*) AS n FROM findings GROUP BY run_id').all().map(r => [r.run_id as number, r.n as number])) as Record<number, number>,
  setStatus(id: number, status: string) { db.prepare('UPDATE findings SET status = ? WHERE id = ?').run(status, id); changed('finding', id) },
  setLinear(id: number, l: { id: string; identifier?: string | null; url?: string | null; state?: string | null; done?: boolean }) {
    db.prepare('UPDATE findings SET linear_id = ?, linear_identifier = ?, linear_url = ?, linear_state = ?, linear_done = ? WHERE id = ?').run(l.id, l.identifier ?? null, l.url ?? null, l.state ?? null, Number(!!l.done), id)
    changed('finding', id)
  },
}

const toBallot = (r: any): Ballot => ({ ...JSON.parse(r.data), id: r.id, projectId: r.project_id, findingId: r.finding_id, status: r.status })
export const ballots = {
  get: (id: number) => { const r = db.prepare('SELECT * FROM ballots WHERE id = ?').get(id); return r ? toBallot(r) : null },
  all: () => db.prepare('SELECT * FROM ballots ORDER BY id DESC').all().map(toBallot),
  /** The newest vote about a finding. One that was stopped no longer says anything. */
  forFinding: (id: number) => { const r = db.prepare("SELECT * FROM ballots WHERE finding_id = ? AND status != 'stopped' ORDER BY id DESC LIMIT 1").get(id); return r ? toBallot(r) : null },
  ofStep: (flow: number, step: string) => ballots.all().filter(b => b.flow === flow && b.step === step),
  insert(b: Omit<Ballot, 'id'>) {
    const { lastInsertRowid } = db.prepare('INSERT INTO ballots (project_id, finding_id, status, data) VALUES (?,?,?,?)').run(b.projectId, b.findingId, b.status, JSON.stringify(b))
    changed('ballot', Number(lastInsertRowid))
    return ballots.get(Number(lastInsertRowid))!
  },
  save(b: Ballot) { db.prepare('UPDATE ballots SET status = ?, data = ? WHERE id = ?').run(b.status, JSON.stringify(b), b.id); changed('ballot', b.id) },
}

const toDirection = (r: any): Direction => ({ ...JSON.parse(r.data), id: r.id, projectId: r.project_id, status: r.status })
export const directions = {
  get: (id: number) => { const r = db.prepare('SELECT * FROM directions WHERE id = ?').get(id); return r ? toDirection(r) : null },
  all: () => db.prepare('SELECT * FROM directions ORDER BY id DESC').all().map(toDirection),
  latest: (projectId: string) => { const r = db.prepare('SELECT * FROM directions WHERE project_id = ? ORDER BY id DESC LIMIT 1').get(projectId); return r ? toDirection(r) : null },
  insert(d: Omit<Direction, 'id'>) {
    const { lastInsertRowid } = db.prepare('INSERT INTO directions (project_id, status, data) VALUES (?,?,?)').run(d.projectId, d.status, JSON.stringify(d))
    changed('direction', Number(lastInsertRowid))
    return directions.get(Number(lastInsertRowid))!
  },
  save(d: Direction) { db.prepare('UPDATE directions SET status = ?, data = ? WHERE id = ?').run(d.status, JSON.stringify(d), d.id); changed('direction', d.id) },
}

const read = <T,>(key: string, fallback: T): T => { const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key); return r ? { ...fallback, ...JSON.parse(r.value as string) } : fallback }
const write = (key: string, value: unknown) => { db.prepare('INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value)); changed('settings') }
export const settings = {
  get: () => read<Settings>('settings', { agent: 'claude', apiBilling: false, folders: [], knowledge: '', keepOut: [], ready: false, model: 'sonnet', effort: '', build: { agent: '', model: '', effort: '' }, concurrency: 2, maxCostPerRun: 3, weeklyUsageLimit: 0.7, schedulerOn: false, plans: 'M', voters: [{ id: 'me', name: 'Me' }], connections: [], feeds: [], alerts: { asking: true, failed: true, vote: true, to: 'mac' } }),
  set: (patch: Partial<Settings>) => write('settings', { ...settings.get(), ...patch }),
  /** The limits of one agent's plan, as it last told them. */
  usage: (id: AgentId = settings.get().agent) => read<Usage>(`usage-${id}`, { fiveHour: null, sevenDay: null, sevenDayResetsAt: null, at: 0 }),
  setUsage: (u: Usage, id: AgentId = settings.get().agent) => write(`usage-${id}`, u),
}
// There used to be one record, for the agent that was chosen.
const single = db.prepare("SELECT value FROM settings WHERE key = 'usage'").get()
if (single) { settings.setUsage(JSON.parse(single.value as string)); db.exec("DELETE FROM settings WHERE key = 'usage'") }

// A factory from before the set-up existed goes on as it was.
if (!settings.get().ready) {
  const old = projects.all(), had = db.prepare("SELECT value FROM settings WHERE key = 'settings'").get(), before = had ? JSON.parse(had.value as string) : {}
  if (old.length && !('ready' in before)) settings.set({ ready: true, schedulerOn: before.schedulerOn ?? true, folders: [...new Set(old.flatMap(p => p.repos.map(r => dirname(r.path))))] })
}
