/** Everything the factory remembers, on any database. No other file writes a query. */
import { USUAL_DAYS } from '../weekly.ts'
import { EventEmitter } from 'node:events'
import { ENOUGH_PEOPLE } from '../evidence.ts'
import { workspace } from '../scope.ts'
import type { Decision, Desk, Piece } from '../pieces-types.ts'
import type { AgentId, Also, Ballot, Direction, Finding, Fix, Flow, Origin, Pain, Project, ProjectConfig, Proof, Run, RunEvent, RunKind, RunStatus, Settings, Thread, Trigger, Usage, Work } from '../types.ts'
import { afterwards, words, type Row, type Sql, type Value } from './sql.ts'

/** Emits 'change' whenever stored state changes, so open pages can refresh. It says whose it was, and pages are only told about their own. */
export const bus = new EventEmitter()
bus.setMaxListeners(0)
export const tell = (what: string, id?: string | number) => { const w = workspace(); afterwards(() => bus.emit('change', { what, id }, w)) }

export function defaultConfig(): ProjectConfig {
  return { bundle: null, source: 'folder', url: '', devCommand: '', devRepo: '', idea: '', phase: 'auto', allowWrites: false, skips: [], linearTeamId: '', linearProjectId: '', autoPush: false, evidence: false, direction: null, directionLater: 0, schedule: { refresh: 7, persona: 7, competitors: 30, complaints: 30 }, pace: 10, targets: {}, again: { shape: 'live', status: 'queued', since: 0 }, rivals: [], personas: [], workflow: null, places: null }
}
export const fingerprint = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
export type NewFinding = Pick<Finding, 'source' | 'kind' | 'title' | 'detail' | 'evidence' | 'suggestion' | 'severity' | 'effort'> & { pain?: string; core?: boolean; promised?: boolean }
/** What you kept, sent on, or somebody asked for or works on is left as it is. */
export const mayTurn = (f: Finding) => f.status === 'new' && !f.linearId && !f.origin && !f.fix && !f.work && !f.into && !f.core

const json = (v: string | null) => v ? JSON.parse(v) : null
const withDefaults = (c: Partial<ProjectConfig>): ProjectConfig => { const d = defaultConfig(); return { ...d, ...c, schedule: { ...d.schedule, ...c.schedule }, again: { ...d.again, ...c.again } } }
const toProject = (r: Row): Project => ({ id: r.id, name: r.name, repos: JSON.parse(r.repos), config: withDefaults(JSON.parse(r.config)), paused: !!r.paused, createdAt: r.created_at })
const toRun = (r: Row): Run => ({ id: r.id, projectId: r.project_id, kind: r.kind, status: r.status, trigger: r.trigger, params: JSON.parse(r.params), createdAt: r.created_at, startedAt: r.started_at, finishedAt: r.finished_at, error: r.error, cost: r.cost, output: json(r.output), threads: json(r.threads) ?? [] })
const toFlow = (r: Row): Flow => ({ id: r.id, projectId: r.project_id, workflow: JSON.parse(r.workflow), suggested: !!r.suggested, state: JSON.parse(r.state), status: r.status, trigger: r.trigger, createdAt: r.created_at, finishedAt: r.finished_at })
const toAlso = (r: Row): Also => ({ id: r.id, title: r.title, kind: r.kind, source: r.source, origin: json(r.origin), createdAt: r.created_at })
const toBallot = (r: Row): Ballot => ({ ...JSON.parse(r.data), id: r.id, projectId: r.project_id, findingId: r.finding_id, status: r.status })
const toDirection = (r: Row): Direction => ({ ...JSON.parse(r.data), id: r.id, projectId: r.project_id, status: r.status })
const toFinding = (r: Row, pain: Pain | null, also: Also[]): Finding => ({ id: r.id, projectId: r.project_id, runId: r.run_id, source: r.source, kind: r.kind, title: r.title, detail: r.detail, evidence: r.evidence, suggestion: r.suggestion, severity: r.severity, effort: r.effort, status: r.status, createdAt: r.created_at, seen: r.seen, proof: json(r.proof), pain, fix: json(r.fix), origin: json(r.origin), work: json(r.work), core: !!r.core, promised: !!r.promised, later: (r.later === 1 || (r.course === -1 && !r.core)) && r.status === 'new', course: r.course === 1 ? 'serves' : r.course === -1 && !r.core ? 'off' : null, team: r.team ?? null, milestone: r.milestone ?? null, into: r.merged_into ?? null, also, apart: json(r.apart) ?? [], linearId: r.linear_id, linearIdentifier: r.linear_identifier, linearUrl: r.linear_url, linearState: r.linear_state, linearDone: !!r.linear_done })

export function recordsOn(sql: Sql) {
  const one = async (text: string, ...values: Value[]): Promise<Row | null> => (await sql.all(text, values))[0] ?? null
  const all = (text: string, ...values: Value[]) => sql.all(text, values)
  const run = (text: string, ...values: Value[]) => sql.run(text, values)
  const field = (column: string, key: string) => words(sql.dialect).field(column, key), most = (a: string, b: string) => words(sql.dialect).most(a, b)
  const made = async (text: string, ...values: Value[]) => Number((await one(`${text} RETURNING id`, ...values))!.id)

  const projects = {
    all: async () => (await all('SELECT * FROM projects ORDER BY created_at')).map(toProject),
    get: async (id: string) => { const r = await one('SELECT * FROM projects WHERE id = ?', id); return r && toProject(r) },
    async insert(p: Project) {
      await run('INSERT INTO projects (id, name, repos, config, paused, created_at) VALUES (?,?,?,?,?,?)', p.id, p.name, JSON.stringify(p.repos), JSON.stringify(p.config), 0, p.createdAt)
      tell('project', p.id)
    },
    update: (id: string, patch: { name?: string; config?: Partial<ProjectConfig>; paused?: boolean }) => sql.atomic(async () => {
      const p = await projects.get(id); if (!p) return null
      await run('UPDATE projects SET name = ?, config = ?, paused = ? WHERE id = ?', patch.name ?? p.name, JSON.stringify({ ...p.config, ...patch.config }), Number(patch.paused ?? p.paused), id)
      tell('project', id)
      return projects.get(id)
    }),
    async remove(id: string) { await run('DELETE FROM projects WHERE id = ?', id); tell('project', id) },
  }

  const runs = {
    get: async (id: number) => { const r = await one('SELECT * FROM runs WHERE id = ?', id); return r && toRun(r) },
    forProject: async (id: string, limit = 60) => (await all('SELECT * FROM runs WHERE project_id = ? ORDER BY id DESC LIMIT ?', id, limit)).map(toRun),
    recent: async (limit = 100) => (await all('SELECT * FROM runs ORDER BY id DESC LIMIT ?', limit)).map(toRun),
    active: async () => (await all("SELECT * FROM runs WHERE status IN ('queued','running') ORDER BY id")).map(toRun),
    forFinding: async (id: number) => (await all(`SELECT * FROM runs WHERE ${field('params', 'findingId')} = ? ORDER BY id DESC LIMIT 60`, String(id))).map(toRun),
    async latest(projectId: string, kind: RunKind, opts: { status?: RunStatus; personaId?: string; step?: string; before?: number } = {}) {
      const r = await one(`SELECT * FROM runs WHERE project_id = ? AND kind = ? ${opts.status ? 'AND status = ?' : ''} ${opts.personaId ? `AND ${field('params', 'personaId')} = ?` : ''} ${opts.step ? `AND ${field('params', 'step')} = ?` : ''} ${opts.before ? 'AND id < ?' : ''} ORDER BY id DESC LIMIT 1`, ...[projectId, kind, opts.status, opts.personaId, opts.step, opts.before].filter((v): v is string | number => !!v))
      return r && toRun(r)
    },
    async insert(projectId: string, kind: RunKind, trigger: Trigger, params: Run['params'] = {}) {
      const id = await made("INSERT INTO runs (project_id, kind, status, trigger, params, created_at) VALUES (?,?,'queued',?,?,?)", projectId, kind, trigger, JSON.stringify(params), Date.now())
      tell('run', id)
      return (await runs.get(id))!
    },
    /** Takes a waiting job. False when somebody else has it, or it is not waiting any more. */
    async start(id: number) { const mine = await run("UPDATE runs SET status = 'running', started_at = ? WHERE id = ? AND status = 'queued'", Date.now(), id); if (mine) tell('run', id); return mine > 0 },
    async finish(id: number, status: RunStatus, r: { output?: unknown; error?: string; cost?: number }) {
      await run('UPDATE runs SET status = ?, finished_at = ?, output = ?, error = ?, cost = ? WHERE id = ?', status, Date.now(), r.output === undefined ? null : JSON.stringify(r.output), r.error ?? null, r.cost ?? 0, id)
      tell('run', id)
    },
    /** Notes who works on it. The same start is told twice: first without the number of its conversation, then with it. */
    setThread: (id: number, t: Thread) => sql.atomic(async () => {
      const r = await runs.get(id); if (!r) return
      await run('UPDATE runs SET threads = ? WHERE id = ?', JSON.stringify([...r.threads.filter(x => x.at !== t.at || x.id), t]), id)
      tell('run', id)
    }),
    async log(id: number, type: string, text: string) {
      await run('INSERT INTO events (run_id, ts, type, text) VALUES (?,?,?,?)', id, Date.now(), type, text.slice(0, 2000))
      tell('log', id)
    },
    events: async (id: number) => (await all('SELECT id, run_id, ts, type, text FROM events WHERE run_id = ? ORDER BY id', id)).map((r): RunEvent => ({ id: r.id, runId: r.run_id, ts: r.ts, type: r.type, text: r.text })),
    lastEvent: async (id: number) => ((await one('SELECT text FROM events WHERE run_id = ? ORDER BY id DESC LIMIT 1', id))?.text as string | undefined) ?? null,
    /** Runs cannot survive a restart of the server, so say so instead of leaving them spinning. */
    async failInterrupted() { await run("UPDATE runs SET status = 'failed', finished_at = ?, error = 'The factory was stopped during this run. Run it again.' WHERE status = 'running'", Date.now()) },
  }

  const flows = {
    get: async (id: number) => { const r = await one('SELECT * FROM flows WHERE id = ?', id); return r && toFlow(r) },
    latest: async (projectId: string) => { const r = await one('SELECT * FROM flows WHERE project_id = ? ORDER BY id DESC LIMIT 1', projectId); return r && toFlow(r) },
    active: async (projectId: string) => { const r = await one("SELECT * FROM flows WHERE project_id = ? AND status = 'active' ORDER BY id DESC LIMIT 1", projectId); return r && toFlow(r) },
    allActive: async () => (await all("SELECT * FROM flows WHERE status = 'active' ORDER BY id")).map(toFlow),
    recent: async (limit = 60) => (await all('SELECT * FROM flows ORDER BY id DESC LIMIT ?', limit)).map(toFlow),
    async insert(f: Pick<Flow, 'projectId' | 'workflow' | 'suggested' | 'state' | 'trigger'>) {
      return (await flows.get(await made('INSERT INTO flows (project_id, workflow, suggested, state, trigger, created_at) VALUES (?,?,?,?,?,?)', f.projectId, JSON.stringify(f.workflow), Number(f.suggested), JSON.stringify(f.state), f.trigger, Date.now())))!
    },
    async save(f: Flow) {
      await run('UPDATE flows SET workflow = ?, state = ?, status = ?, finished_at = ? WHERE id = ?', JSON.stringify(f.workflow), JSON.stringify(f.state), f.status, f.status === 'active' ? null : f.finishedAt ?? Date.now(), f.id)
      tell('flow', f.id)
    },
  }

  const pains = {
    get: async (projectId: string, id: string): Promise<Pain | null> => json((await one('SELECT data FROM pains WHERE project_id = ? AND id = ?', projectId, id))?.data ?? null),
    forProject: async (projectId: string): Promise<Pain[]> => (await all('SELECT data FROM pains WHERE project_id = ?', projectId)).map(r => JSON.parse(r.data) as Pain).sort((a, b) => b.people - a.people),
    /** A complaint heard again gains the new quotes and keeps the old ones. One quote per person counts. */
    add: (projectId: string, items: Omit<Pain, 'people'>[]) => sql.atomic(async () => {
      const kept: Pain[] = []
      for (const p of items) {
        const old = await pains.get(projectId, p.id), quotes = [...new Map([...old?.quotes ?? [], ...p.quotes].map(q => [q.item, q])).values()]
        if (quotes.length < ENOUGH_PEOPLE) continue
        const pain = { ...p, quotes, people: quotes.length }
        if (old) await run('UPDATE pains SET data = ? WHERE project_id = ? AND id = ?', JSON.stringify(pain), projectId, p.id)
        else await run('INSERT INTO pains (project_id, id, data) VALUES (?,?,?)', projectId, p.id, JSON.stringify(pain))
        kept.push(pain)
      }
      tell('pain')
      return kept
    }),
  }

  /** Findings with what belongs to them: the complaint behind each, and what was merged into it. */
  async function shaped(rows: Row[]): Promise<Finding[]> {
    if (!rows.length) return []
    const alone = rows.length === 1, also = new Map<number, Also[]>(), heard = new Map<string, Pain>()
    for (const r of alone ? await all('SELECT id, title, kind, source, origin, created_at, merged_into FROM findings WHERE merged_into = ? ORDER BY id', rows[0].id) : await all('SELECT id, title, kind, source, origin, created_at, merged_into FROM findings WHERE merged_into IS NOT NULL ORDER BY id')) also.set(r.merged_into, [...also.get(r.merged_into) ?? [], toAlso(r)])
    const about = rows.filter(r => r.pain)
    if (alone && about.length) { const p = await pains.get(rows[0].project_id, rows[0].pain); if (p) heard.set(`${rows[0].project_id} ${rows[0].pain}`, p) }
    else for (const id of new Set(about.map(r => r.project_id as string))) for (const r of await all('SELECT id, data FROM pains WHERE project_id = ?', id)) heard.set(`${id} ${r.id}`, JSON.parse(r.data))
    return rows.map(r => toFinding(r, heard.get(`${r.project_id} ${r.pain}`) ?? null, also.get(r.id) ?? []))
  }

  const findings = {
    get: async (id: number): Promise<Finding | null> => (await shaped(await all('SELECT * FROM findings WHERE id = ?', id)))[0] ?? null,
    /** What was merged into another one is left out here and in the next. */
    all: async () => shaped(await all('SELECT * FROM findings WHERE merged_into IS NULL ORDER BY id DESC')),
    forProject: async (id: string) => shaped(await all('SELECT * FROM findings WHERE project_id = ? AND merged_into IS NULL ORDER BY id DESC', id)),
    /** The finding to work with: itself, or the one it was merged into. */
    now: async (id: number): Promise<Finding | null> => { const f = await findings.get(id); return f?.into ? findings.get(f.into) : f },
    /** Makes two reports of the same thing one. Returns why that cannot be, or null when it is done. */
    merge: (id: number, to: number): Promise<string | null> => sql.atomic(async () => {
      const f = await findings.get(id), t = await findings.now(to)
      if (!f || !t || f.into || f.id === t.id) return 'These two are not both open any more'
      if (f.projectId !== t.projectId) return 'Only findings of the same project can be merged'
      if (f.fix) return 'Work on this one has begun, so merge the other one into it'
      // Your yes goes along, but never to words from outside that you have not said yes to.
      if (f.status === 'accepted' && t.status === 'new') { if (t.origin && t.origin.type !== 'hand') return 'Keep the other one first'; await run("UPDATE findings SET status = 'accepted' WHERE id = ?", t.id) }
      await run('UPDATE findings SET merged_into = ? WHERE id = ? OR merged_into = ?', t.id, f.id, f.id)
      await run(`UPDATE findings SET seen = seen + ?, core = ${most('core', '?')}, promised = ${most('promised', '?')}, pain = COALESCE(pain, ?), team = COALESCE(team, ?), milestone = COALESCE(milestone, ?) WHERE id = ?`, f.seen, Number(f.core), Number(f.promised), f.pain?.id ?? null, f.team ?? null, f.milestone ?? null, t.id)
      tell('finding', t.id)
      return null
    }),
    /** Takes two apart again, or says they were never the same. They are not put together by themselves after that. */
    part: (id: number, from: number) => sql.atomic(async () => {
      const f = await findings.get(id), t = await findings.get(from)
      if (!f || !t) return
      if (f.into === t.id) {
        await run(`UPDATE findings SET merged_into = NULL, proof = CASE WHEN ${field('proof', 'verdict')} = 'duplicate' THEN NULL ELSE proof END WHERE id = ?`, f.id)
        await run(`UPDATE findings SET seen = ${most('1', 'seen - ?')} WHERE id = ?`, f.seen, t.id)
      }
      await run('UPDATE findings SET apart = ? WHERE id = ?', JSON.stringify([...new Set([...f.apart, t.id])]), f.id)
      tell('finding', f.id)
    }),
    /** Puts findings with a team or into a milestone of your choice. Null leaves it to the factory again. */
    place: (ids: number[], to: Pick<Finding, 'team' | 'milestone'>) => sql.atomic(async () => {
      for (const id of ids) for (const k of ['team', 'milestone'] as const) if (to[k] !== undefined) await run(`UPDATE findings SET ${k} = ? WHERE id = ?`, to[k], id)
      tell('finding')
    }),
    async setEffort(id: number, effort: Finding['effort']) { await run('UPDATE findings SET effort = ? WHERE id = ?', effort, id); tell('finding', id) },
    /** Adds new findings. One that was reported before only counts up, so a dismissed finding stays dismissed. */
    add: (projectId: string, runId: number, items: NewFinding[]) => sql.atomic(async () => {
      const added: number[] = []
      for (const f of items) {
        const fp = fingerprint(f.title)
        const pain = f.pain && await pains.get(projectId, f.pain) ? f.pain : null
        // A check may have corrected the title, so the current one counts as well as the first.
        const old = (await all('SELECT id, title FROM findings WHERE project_id = ? AND merged_into IS NULL ORDER BY id DESC', projectId)).find(x => fingerprint(x.title) === fp)?.id ?? (await one('SELECT id FROM findings WHERE project_id = ? AND fingerprint = ?', projectId, fp))?.id
        if (old) {
          await run(`UPDATE findings SET seen = seen + 1, pain = COALESCE(pain, ?), core = ${most('core', '?')}, promised = ${most('promised', '?')}, later = CASE WHEN ? = 1 AND later = 1 THEN 0 ELSE later END WHERE id = ?`, pain, Number(!!f.core), Number(!!f.promised), Number(!!f.core || !!f.promised), old)
          const to = (await findings.get(old))?.into
          if (to) await run('UPDATE findings SET seen = seen + 1 WHERE id = ?', to)
          continue
        }
        added.push(await made('INSERT INTO findings (project_id, run_id, source, kind, title, detail, evidence, suggestion, severity, effort, created_at, fingerprint, pain, core, promised) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', projectId, runId, f.source, f.kind, f.title, f.detail, f.evidence, f.suggestion, f.severity, f.effort, Date.now(), fp, pain, Number(!!f.core), Number(!!f.promised)))
      }
      tell('finding')
      return added
    }),
    /** Still open and never checked. Launch tasks and core features are plans, not claims, and what waits is checked when its time comes. */
    unchecked: async (projectId: string) => (await findings.forProject(projectId)).filter(f => f.status !== 'dismissed' && !f.proof && f.kind !== 'launch' && !f.core && !f.later).reverse(),
    setProof: (id: number, proof: Proof, patch: { title?: string; detail?: string; suggestion?: string; severity?: string; effort?: string; promised?: boolean; pain?: string | null } = {}) => sql.atomic(async () => {
      const f = await findings.get(id); if (!f) return
      await run(`UPDATE findings SET proof = ?, title = ?, detail = ?, suggestion = ?, severity = ?, effort = ?, promised = ${most('promised', '?')}, pain = COALESCE(?, pain) WHERE id = ?`, JSON.stringify(proof), patch.title || f.title, patch.detail || f.detail, patch.suggestion || f.suggestion, patch.severity || f.severity, patch.effort || f.effort, Number(!!patch.promised), patch.pain ?? null, id)
      if (proof.duplicateOf) await findings.merge(id, proof.duplicateOf)
      tell('finding', id)
    }),
    /** Adds one request from another tool. The tool's own key tells whether it is here already, and a dismissed one stays dismissed. */
    take: (projectId: string, runId: number, f: NewFinding, origin: Origin): Promise<{ id: number; fresh: boolean }> => sql.atomic(async () => {
      const old = (await one(`SELECT id FROM findings WHERE project_id = ? AND ${field('origin', 'key')} = ? AND COALESCE(${field('origin', 'feed')}, ${field('origin', 'name')}) = ?`, projectId, origin.key, origin.feed ?? origin.name))?.id as number | undefined
      if (old) { await run('UPDATE findings SET origin = ? WHERE id = ?', JSON.stringify(origin), old); tell('finding', old); return { id: old, fresh: false } }
      // Two people may give two requests the same title, and both count.
      const fp = `${origin.feed ?? origin.name} ${origin.key} ${fingerprint(f.title)}`
      const id = await made('INSERT INTO findings (project_id, run_id, source, kind, title, detail, evidence, suggestion, severity, effort, created_at, fingerprint, origin) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', projectId, runId, f.source, f.kind, f.title, f.detail, f.evidence, f.suggestion, f.severity, f.effort, Date.now(), fp, JSON.stringify(origin))
      tell('finding')
      return { id, fresh: true }
    }),
    async setWork(id: number, work: Work) { await run('UPDATE findings SET work = ? WHERE id = ?', JSON.stringify(work), id); tell('finding', id) },
    async setFix(id: number, fix: Fix) { await run('UPDATE findings SET fix = ? WHERE id = ?', JSON.stringify(fix), id); tell('finding', id) },
    setWeight: (id: number, w: Pick<Proof, 'harm' | 'reach'>, pain: string | null) => sql.atomic(async () => {
      const f = await findings.get(id); if (!f?.proof) return
      await run('UPDATE findings SET proof = ?, pain = ? WHERE id = ?', JSON.stringify({ ...f.proof, ...w }), pain, id)
      tell('finding', id)
    }),
    /** Something found before turns out to be part of the core. What to do about it is only rewritten while you have not decided on it. */
    setCore: (id: number, f: Pick<Finding, 'severity' | 'effort' | 'suggestion'>, promised = false) => sql.atomic(async () => {
      await run(`UPDATE findings SET core = 1, promised = ${most('promised', '?')}, later = CASE later WHEN 1 THEN 0 ELSE later END, severity = ?, seen = seen + 1 WHERE id = ?`, Number(promised), f.severity, id)
      await run("UPDATE findings SET effort = ?, suggestion = ? WHERE id = ? AND status = 'new' AND linear_id IS NULL", f.effort, f.suggestion, id)
      tell('finding', id)
    }),
    /** It asked to take an offer away. Now it asks to build what is offered. Only while nobody has decided on it. */
    turn: (id: number, f: Pick<Finding, 'title' | 'detail' | 'suggestion' | 'severity' | 'effort'>): Promise<boolean> => sql.atomic(async () => {
      const old = await findings.get(id)
      if (!old || !mayTurn(old)) return false
      await run("UPDATE findings SET kind = 'feature', title = ?, detail = ?, suggestion = ?, severity = ?, effort = ?, core = 1, promised = 1, later = 0, proof = ?, seen = seen + 1 WHERE id = ?", f.title, f.detail, f.suggestion, f.severity, f.effort, old.proof && JSON.stringify({ ...old.proof, was: old.proof.was ?? old.title }), id)
      tell('finding', id)
      return true
    }),
    /** Sets open findings aside. One you kept, dismissed or brought forward stays where you put it. */
    setAside: (projectId: string, ids: number[]) => sql.atomic(async () => {
      let n = 0
      for (const id of ids) n += await run("UPDATE findings SET later = 1 WHERE id = ? AND project_id = ? AND status = 'new' AND later = 0 AND core = 0 AND promised = 0 AND origin IS NULL AND linear_id IS NULL", id, projectId)
      tell('finding')
      return n
    }),
    async bringForward(id: number) { await run(`UPDATE findings SET later = 2, course = ${most('course', '0')} WHERE id = ?`, id); tell('finding', id) },
    /** The core works, so everything that waited counts again. */
    async bringAllBack(projectId: string) { if (await run('UPDATE findings SET later = 0 WHERE project_id = ? AND later = 1', projectId)) tell('finding') },
    /** Fits the open findings to the direction you chose. Only new ones are set aside: what you kept, what somebody asked for and the core stay. */
    setCourse: (projectId: string, serves: number[], off: number[]) => sql.atomic(async () => {
      await findings.endCourse(projectId)
      const moved = { serves: 0, off: 0 }
      for (const id of serves) moved.serves += await run("UPDATE findings SET course = 1 WHERE id = ? AND project_id = ? AND status != 'dismissed'", id, projectId)
      for (const id of off) moved.off += await run("UPDATE findings SET course = -1 WHERE id = ? AND project_id = ? AND status = 'new' AND later = 0 AND course = 0 AND core = 0 AND origin IS NULL AND linear_id IS NULL", id, projectId)
      tell('finding')
      return moved
    }),
    /** A step towards the direction serves it. */
    async serve(id: number) { await run('UPDATE findings SET course = 1 WHERE id = ?', id); tell('finding', id) },
    /** Without a direction everything counts as it did before. */
    async endCourse(projectId: string) { if (await run('UPDATE findings SET course = 0 WHERE project_id = ? AND course != 0', projectId)) tell('finding') },
    /** How many findings each run was the first to report. */
    perRun: async () => Object.fromEntries((await all('SELECT run_id, count(*) AS n FROM findings GROUP BY run_id')).map(r => [r.run_id, Number(r.n)])) as Record<number, number>,
    async setStatus(id: number, status: string) { await run('UPDATE findings SET status = ? WHERE id = ?', status, id); tell('finding', id) },
    async setLinear(id: number, l: { id: string; identifier?: string | null; url?: string | null; state?: string | null; done?: boolean }) {
      await run('UPDATE findings SET linear_id = ?, linear_identifier = ?, linear_url = ?, linear_state = ?, linear_done = ? WHERE id = ?', l.id, l.identifier ?? null, l.url ?? null, l.state ?? null, Number(!!l.done), id)
      tell('finding', id)
    },
  }

  const ballots = {
    get: async (id: number) => { const r = await one('SELECT * FROM ballots WHERE id = ?', id); return r && toBallot(r) },
    all: async () => (await all('SELECT * FROM ballots ORDER BY id DESC')).map(toBallot),
    /** The newest vote about a finding. One that was stopped no longer says anything. */
    forFinding: async (id: number) => { const r = await one("SELECT * FROM ballots WHERE finding_id = ? AND status != 'stopped' ORDER BY id DESC LIMIT 1", id); return r && toBallot(r) },
    ofStep: async (flow: number, step: string) => (await ballots.all()).filter(b => b.flow === flow && b.step === step),
    async insert(b: Omit<Ballot, 'id'>) {
      const id = await made('INSERT INTO ballots (project_id, finding_id, status, data) VALUES (?,?,?,?)', b.projectId, b.findingId, b.status, JSON.stringify(b))
      tell('ballot', id)
      return (await ballots.get(id))!
    },
    async save(b: Ballot) { await run('UPDATE ballots SET status = ?, data = ? WHERE id = ?', b.status, JSON.stringify(b), b.id); tell('ballot', b.id) },
  }

  const directions = {
    get: async (id: number) => { const r = await one('SELECT * FROM directions WHERE id = ?', id); return r && toDirection(r) },
    all: async () => (await all('SELECT * FROM directions ORDER BY id DESC')).map(toDirection),
    latest: async (projectId: string) => { const r = await one('SELECT * FROM directions WHERE project_id = ? ORDER BY id DESC LIMIT 1', projectId); return r && toDirection(r) },
    async insert(d: Omit<Direction, 'id'>) {
      const id = await made('INSERT INTO directions (project_id, status, data) VALUES (?,?,?)', d.projectId, d.status, JSON.stringify(d))
      tell('direction', id)
      return (await directions.get(id))!
    },
    async save(d: Direction) { await run('UPDATE directions SET status = ?, data = ? WHERE id = ?', d.status, JSON.stringify(d), d.id); tell('direction', d.id) },
  }

  /** What marketing keeps for a project between runs. An agent gets no way to write here: jobs and your own clicks do. */
  const desks = {
    async get(projectId: string): Promise<Desk> { const r = await one('SELECT data FROM desks WHERE project_id = ?', projectId); return { address: '', rules: '', budget: '', goal: '', market: '', replies: '', wish: '', counted: false, markets: [], handover: null, notes: [], ideas: [], hooks: [], proposals: [], viewers: [], patterns: [], watch: [], fits: [], campaigns: [], leftOut: [], last: 0, ...(r && JSON.parse(r.data)) } },
    /** Reads, changes and saves in one go, so a job that took long never writes over what you did meanwhile. */
    change: (projectId: string, fn: (d: Desk) => void | Promise<void>): Promise<Desk> => sql.atomic(async () => {
      const d = await desks.get(projectId); await fn(d)
      if (!await run('UPDATE desks SET data = ? WHERE project_id = ?', JSON.stringify(d), projectId)) await run('INSERT INTO desks (project_id, data) VALUES (?,?)', projectId, JSON.stringify(d))
      tell('desk', projectId)
      return d
    }),
  }
  const toPiece = (r: any): Piece => ({ ...JSON.parse(r.data), id: r.id, projectId: r.project_id })
  /** Who answered what, and when. There is no way to change or remove one. */
  const decisions = {
    async add(d: Omit<Decision, 'id'>) { return await made('INSERT INTO decisions (project_id, data) VALUES (?,?)', d.projectId, JSON.stringify(d)) },
    forProject: async (projectId: string, most = 300): Promise<Decision[]> => (await all('SELECT * FROM decisions WHERE project_id = ? ORDER BY id DESC LIMIT ?', projectId, most)).map(r => ({ ...JSON.parse(r.data), id: Number(r.id) })),
  }
  const pieces = {
    get: async (id: number) => { const r = await one('SELECT * FROM pieces WHERE id = ?', id); return r && toPiece(r) },
    forProject: async (projectId: string) => (await all('SELECT * FROM pieces WHERE project_id = ? ORDER BY id DESC', projectId)).map(toPiece),
    async insert(p: Omit<Piece, 'id'>) { const id = await made('INSERT INTO pieces (project_id, data) VALUES (?,?)', p.projectId, JSON.stringify(p)); tell('piece', id); return (await pieces.get(id))! },
    async save(p: Piece) { await run('UPDATE pieces SET data = ? WHERE id = ?', JSON.stringify(p), p.id); tell('piece', p.id); return p },
  }

  const read = async <T,>(key: string, fallback: T): Promise<T> => { const r = await one('SELECT value FROM settings WHERE key = ?', key); return r ? { ...fallback, ...JSON.parse(r.value) } : fallback }
  const write = (key: string, value: unknown) => sql.atomic(async () => { if (!await run('UPDATE settings SET value = ? WHERE key = ?', JSON.stringify(value), key)) await run('INSERT INTO settings (key, value) VALUES (?,?)', key, JSON.stringify(value)); tell('settings') })
  const settings = {
    get: () => read<Settings>('settings', { days: USUAL_DAYS, agent: 'claude', apiBilling: false, folders: [], knowledge: '', keepOut: [], ready: false, model: 'sonnet', effort: '', build: { agent: '', model: '', effort: '' }, concurrency: 2, maxCostPerRun: 3, weeklyUsageLimit: 0.7, schedulerOn: false, plans: 'M', pictures: { on: true, detail: 'medium' }, voters: [{ id: 'me', name: 'Me' }], connections: [], feeds: [], alerts: { asking: true, failed: true, vote: true, to: 'mac' } }),
    set: (patch: Partial<Settings>) => sql.atomic(async () => write('settings', { ...await settings.get(), ...patch })),
    /** The limits of one agent's plan, as it last told them. */
    usage: async (id?: AgentId) => read<Usage>(`usage-${id ?? (await settings.get()).agent}`, { fiveHour: null, sevenDay: null, sevenDayResetsAt: null, at: 0 }),
    setUsage: async (u: Usage, id?: AgentId) => write(`usage-${id ?? (await settings.get()).agent}`, u),
  }

  return { projects, runs, flows, pains, findings, ballots, directions, desks, pieces, decisions, settings }
}
export type Records = ReturnType<typeof recordsOn>
