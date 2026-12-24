import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { DATA_DIR } from './config.ts'
import { activePersonas, isProven } from './evidence.ts'
import { join as joinFlow, resumeFlows, runStep, settle, startFlow, usualSet, wakeFlows, workflowOf } from './flows.ts'
import { bus, findings, flows, projects, runs, settings } from './db.ts'
import { getKey, pushFinding, syncStates } from './linear.ts'
import { isEarly } from './early.ts'
import { ux, visual } from './design.ts'
import { fix, retest } from './fix.ts'
import { syncPulls, tidyClones } from './github.ts'
import { notify, pick } from './work.ts'
import { mergeSame } from './merge.ts'
import { propose } from './propose.ts'
import { compare, critique, expect, tryout } from './items.ts'
import { intake } from './intake.ts'
import { isOutside } from './told.ts'
import { chosen } from './fields.ts'
import { resumeVotes, vote } from './vote.ts'
import { direction, resumeDirections } from './direction.ts'
import { after, JOBS as NAMES } from './workflow.ts'
import { heads, refresh } from './source.ts'
import { inUse, wishes } from './agents/index.ts'
import { AGENT_NAMES } from './agents/crew.ts'
import { STAGES as JOBS, type Open, type StageResult } from './stages.ts'
import type { Project, Run, RunKind, Trigger, Usage } from './types.ts'

const STAGES = { ...JOBS, visual, ux, pick, vote, fix, retest, notify, intake, tryout, expect, critique, compare, propose, direction }
const working = new Map<number, AbortController>()
const DAY = 86_400_000

/** Adds a run, unless the same one is already waiting or running. */
export function enqueue(projectId: string, kind: RunKind, trigger: Trigger, params: Run['params'] = {}): Run {
  const same = runs.active().find(r => r.projectId === projectId && r.kind === kind && r.params.personaId === params.personaId && r.params.findingId === params.findingId && (r.params.note ?? '') === (params.note ?? '') && r.params.ballot === params.ballot && r.params.review === params.review && (!['ask', 'decide', 'pick', 'notify', 'intake', 'verify'].includes(kind) || r.params.step === params.step))
  const set = params.set ?? (params.flow || params.step ? undefined : usualSet(projects.get(projectId)!, kind))
  const run = same ?? runs.insert(projectId, kind, trigger, { ...params, ...(set && { set }) })
  queueMicrotask(pump)
  return run
}

export const startPersonas = (p: Project, trigger: Trigger) => { const batch = Date.now(); return activePersonas(p.config.personas).map(x => enqueue(p.id, 'persona', trigger, { personaId: x.id, batch })) }

/** Copies of a product that stay open after a visit, because somebody was brought in. By the visit that did so. */
const copies = new Map<number, Open>()
/** Closes the copies nobody is on the way to any more. */
function closeCopies() {
  const active = runs.active()
  for (const [by, copy] of copies) if (!working.has(by) && !active.some(r => r.params.guest?.by === by)) { copies.delete(by); copy.visit.stop() }
}
/** Sends the people a visit brought in to the same copy, unless the weekly limit is reached. */
function bringIn(run: Run, { guests = [], copy }: StageResult, log: (type: string, text: string) => void) {
  if (!copy) return
  copies.set(run.id, copy)
  const hold = holdNow()
  if (hold) return log('blocked', `${guests.map(g => g.who.name).join(' and ')} did not come: the weekly limit in Settings is reached.`)
  const { flow, step, note, set, batch } = run.params
  for (const guest of guests) {
    log('step', `Brings in ${guest.who.name}, ${guest.who.role}`)
    joinFlow(enqueue(run.projectId, 'persona', run.trigger, { ...(flow && { flow }), ...(step && { step }), ...(note && { note }), ...(set && { set }), ...(batch && { batch }), personaId: guest.who.id, guest }))
  }
}

export function cancel(id: number) {
  const run = runs.get(id)
  if (run?.status === 'queued') { runs.finish(id, 'cancelled', {}); settle(run); closeCopies() }
  working.get(id)?.abort()
}
export const cancelAll = () => { for (const c of working.values()) c.abort(); for (const c of copies.values()) c.visit.stop(); copies.clear() }
export function cancelProject(projectId: string) { for (const r of runs.active()) if (r.projectId === projectId) cancel(r.id) }

/** Two personas of one project would fight over its dev server, so a project runs one job at a time.
 *  Reading requests from another tool touches nothing of the project, so it goes on beside any other job.
 *  Somebody who was brought in goes first, because a copy of the product waits for them. */
export function next(queue: Run[], running: Run[], limit: number): Run | null {
  if (running.length >= limit) return null
  const free = queue.filter(r => !running.some(x => x.projectId === r.projectId && (x.kind === 'intake') === (r.kind === 'intake')))
  return free.find(r => r.params?.guest) ?? free[0] ?? null
}

function pump() {
  // The demo shows jobs and starts none.
  if (process.env.FACTORY_DEMO === '1') return
  for (;;) {
    const active = runs.active(), running = active.filter(r => r.status === 'running')
    const run = next(active.filter(r => r.status === 'queued'), running, settings.get().concurrency)
    if (!run) return
    void execute(run)
  }
}

async function execute(run: Run) {
  const ac = new AbortController()
  working.set(run.id, ac)
  runs.start(run.id)
  const project = projects.get(run.projectId)!
  const log = (type: string, text: string) => { if (runs.get(run.id)) runs.log(run.id, type, text) }
  try {
    const r = await wishes.run({ note: run.kind === 'ask' || run.kind === 'notify' ? undefined : run.params.note, set: run.params.set, kind: run.kind, name: nameFor(run, project), thread: t => runs.setThread(run.id, t) }, () => STAGES[run.kind]({ run, project, signal: ac.signal, log, copy: run.params.guest && copies.get(run.params.guest.by) }))
    if (!projects.get(project.id)) return void r.copy?.visit.stop()
    bringIn(run, r, log)
    const added = findings.add(project.id, run.id, r.findings ?? [])
    if (added.length || r.output?.added?.length) { const n = mergeSame(project.id); if (n) log('note', `${n} ${n === 1 ? 'was' : 'were'} merged with something that says the same.`) }
    if (run.kind === 'analyse' && !isEarly(r.output, projects.get(project.id)!.config.phase)) findings.bringAllBack(project.id)
    runs.finish(run.id, 'done', { output: r.output, cost: r.cost })
    const { config } = projects.get(project.id)!
    // With evidence on, only what held up goes to Linear on its own.
    const ready = !config.evidence ? added : run.kind === 'verify' ? r.output.checked.map((x: any) => x.id).filter((id: number) => { const f = findings.get(id); return f && f.status === 'new' && isProven(f) }) : []
    // What outsiders ask for goes nowhere until somebody here says yes.
    const ours = ready.filter((id: number) => { const f = findings.get(id); return f && !isOutside(f) })
    if (ours.length && config.autoPush && await getKey()) for (const id of ours) {
      findings.setStatus(id, 'accepted')
      await pushFinding(id).catch(e => log('blocked', `Not sent to Linear: ${e.message}`))
    }
    // Inside a workflow the next step follows from the workflow.
    if (run.kind === 'complaints' && config.evidence && !run.params.flow) startPersonas(projects.get(project.id)!, run.trigger)
    // A round you asked for ends with what you asked for. One that started by itself also stops at the weekly limit.
    if (run.kind === 'verify' && r.output.left && !run.params.flow) {
      const hold = run.trigger === 'manual' ? null : holdNow()
      if (hold) log('blocked', `${r.output.left} findings are not checked yet: the weekly limit in Settings is reached.`)
      else enqueue(project.id, 'verify', run.trigger, run.params.ids ? { ids: run.params.ids } : {})
    }
    // Nobody has to say yes, so the build follows at once, in the same step.
    if (run.kind === 'propose' && !r.output.waits) joinFlow(enqueue(project.id, 'fix', run.trigger, run.params))
    if (run.kind === 'fix' && r.output.opened && !triesLater(run)) enqueue(project.id, 'retest', run.trigger, { findingId: run.params.findingId })
  } catch (e) {
    const err = e as Error & { cost?: number }
    if (runs.get(run.id)) runs.finish(run.id, ac.signal.aborted ? 'cancelled' : 'failed', { error: err.message, cost: err.cost })
  } finally {
    working.delete(run.id)
    settle(run)
    closeCopies()
    if (run.kind !== 'verify' && !ac.signal.aborted) checkWhatIsNew(run)
    queueMicrotask(pump)
  }
}

/** What the conversation is called in the agent's own program. */
function nameFor(run: Run, p: Project) {
  const about = run.params.findingId ? findings.get(run.params.findingId)?.title : typeof run.params.title === 'string' ? run.params.title : p.config.personas.find(x => x.id === run.params.personaId)?.name ?? run.params.guest?.who.name
  return [p.name, NAMES[run.kind]?.label, about].filter(Boolean).join(' · ').replace(/\s+/g, ' ').slice(0, 120)
}

/** Whether a later step of the same workflow tries the change. */
function triesLater(run: Run) {
  const w = run.params.flow && run.params.step ? flows.get(run.params.flow)?.workflow : null, behind = w && after(w, run.params.step!)
  return !!w && w.steps.some(s => (s.kind === 'retest' || s.kind === 'compare') && behind!.has(s.id))
}

/** Checks new findings once the project's other jobs are finished, so repeats and complaints are known by then. */
export function checkWhatIsNew({ projectId, trigger }: Pick<Run, 'projectId' | 'trigger'>) {
  if (projects.get(projectId)?.config.evidence && !flows.active(projectId) && !runs.active().some(r => r.projectId === projectId) && findings.unchecked(projectId).length) enqueue(projectId, 'verify', trigger)
}

/** Why scheduled jobs are waiting, or null when they may run. */
export function holdReason(usage: Usage, limit: number, now = Date.now(), whose = 'your plan'): string | null {
  const stale = usage.sevenDayResetsAt !== null && usage.sevenDayResetsAt * 1000 < now
  if (usage.sevenDay === null || stale || usage.sevenDay < limit) return null
  return `Scheduled jobs are waiting: ${Math.round(usage.sevenDay * 100)}% of ${whose}'s weekly allowance is used and the limit is ${Math.round(limit * 100)}%.`
}

/** The same, for every agent that works by itself here. */
export function holdNow(now = Date.now()) {
  const all = inUse(), limit = settings.get().weeklyUsageLimit
  for (const id of all) { const why = holdReason(settings.usage(id), limit, now, all.length > 1 ? `your ${AGENT_NAMES[id]} plan` : undefined); if (why) return why }
  return null
}

export const isDue = (last: Run | null, days: number, now = Date.now()) => days > 0 && !!last && now - last.createdAt >= days * DAY

/** Starts the pipeline when the code moved on. Asks at most once an hour. */
const asked = new Map<string, number>()
async function refreshIfChanged(p: Project, indexed: Run, now: number) {
  if (now - (asked.get(p.id) ?? 0) < 3_600_000) return
  asked.set(p.id, now)
  if (p.config.source === 'remote') await refresh(p).catch(e => console.error(`${p.name}: ${e.message}`))
  if (indexed.output?.repos?.map((r: any) => r.head).join() !== heads(p)) startFlow(p.id, 'schedule')
}

export function tick(now = Date.now()) {
  const s = settings.get()
  if (!s.schedulerOn || holdNow(now)) return
  for (const p of projects.all()) {
    if (p.paused || runs.active().some(r => r.projectId === p.id)) continue
    const { schedule } = p.config, look = flows.active(p.id) ? undefined : workflowOf(p).steps.find(s => { if (s.kind !== 'intake') return false; const h = chosen<number>('intake', s.set, 'every'), last = runs.latest(p.id, 'intake', { step: s.id }); return h > 0 && !!last && now - last.createdAt >= h * 3_600_000 })
    if (look) { runStep(p, look, 'schedule'); continue }
    const indexed = runs.latest(p.id, 'index')
    if (isDue(indexed, schedule.refresh, now)) void refreshIfChanged(p, indexed!, now)
    if (p.config.evidence && isDue(runs.latest(p.id, 'complaints'), schedule.complaints, now)) { enqueue(p.id, 'complaints', 'schedule'); continue }
    if (isDue(runs.latest(p.id, 'persona'), schedule.persona, now)) { startPersonas(p, 'schedule'); continue }
    if (isDue(runs.latest(p.id, 'competitors'), schedule.competitors, now)) enqueue(p.id, 'competitors', 'schedule')
  }
}

export let linearError: string | null = null
async function sync() {
  // A pull request from the cloud is tried here, like any other.
  for (const f of await syncPulls().catch(e => { console.error(`Pull requests: ${e.message}`); return [] })) enqueue(f.projectId, 'retest', 'schedule', { findingId: f.id })
  wakeFlows()
  try { tidyClones() } catch (e) { console.error(`Clones: ${(e as Error).message}`) }
  try { await syncStates(); linearError = null } catch (e) { linearError = (e as Error).message } bus.emit('change', { what: 'linear' }) }

export function startScheduler() {
  runs.failInterrupted()
  resumeVotes()
  resumeDirections()
  resumeFlows()
  wakeFlows()
  rmSync(join(DATA_DIR, 'work'), { recursive: true, force: true })
  pump()
  setInterval(tick, 60_000).unref()
  // A pause ends on time, also while automatic jobs are off or on hold.
  setInterval(wakeFlows, 20_000).unref()
  setInterval(sync, 5 * 60_000).unref()
  setTimeout(() => { tick(); void sync() }, 5000).unref()
}
