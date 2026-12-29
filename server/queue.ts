import { planOf, prepareApproved } from './rounds.ts'
import { dueNow } from './weekly.ts'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { DATA_DIR } from './config.ts'
import { activePersonas, isProven } from './evidence.ts'
import { join as joinFlow, resumeFlows, runStep, settle, startFlow, usualSet, wakeFlows, workflowOf } from './flows.ts'
import { afterwards, atomic, bus, findings, flows, projects, runs, settings } from './db.ts'
import { getKey, pushFinding, syncStates } from './linear.ts'
import { isEarly } from './early.ts'
import { ux, visual } from './design.ts'
import { fix, retest } from './fix.ts'
import { syncPulls, tidyClones } from './github.ts'
import { lookAtPulls } from './pulls.ts'
import { notify, pick } from './work.ts'
import { mergeSame } from './merge.ts'
import { propose } from './propose.ts'
import { compare, critique, expect, tryout } from './items.ts'
import { intake } from './intake.ts'
import { isOutside } from './told.ts'
import { chosen } from './fields.ts'
import { MARKETING_STAGES } from './marketing-stages.ts'
import { returnOld } from './pieces.ts'
import { resumeVotes, vote } from './vote.ts'
import { direction, resumeDirections } from './direction.ts'
import { after, JOBS as NAMES } from './workflow.ts'
import { heads } from './source.ts'
import { workshop } from './workshop.ts'
import { inWorkspace, perWorkspace } from './scope.ts'
import { jobs, quietly, type Claim } from './jobs.ts'
import { inUse, wishes } from './agents/index.ts'
import { AGENT_NAMES } from './agents/crew.ts'
import { STAGES as JOBS, type Open, type StageResult } from './stages.ts'
import type { Project, Run, RunKind, Trigger, Usage } from './types.ts'
import { filterEach, findEach, mapEach } from './each.ts'

const STAGES = { ...JOBS, ...MARKETING_STAGES, visual, ux, pick, vote, fix, retest, notify, intake, tryout, expect, critique, compare, propose, direction }
/** The jobs this process does now. */
const working = new Set<number>()
const DAY = 86_400_000

/** Adds a run, unless the same one is already waiting or running. */
export const enqueue = (projectId: string, kind: RunKind, trigger: Trigger, params: Run['params'] = {}): Promise<Run> => atomic(async () => {
  const same = (await runs.active()).find(r => r.projectId === projectId && r.kind === kind && r.params.personaId === params.personaId && r.params.findingId === params.findingId && (r.params.note ?? '') === (params.note ?? '') && r.params.ballot === params.ballot && r.params.piece === params.piece && r.params.change === params.change && r.params.market === params.market && r.params.review === params.review && !r.params.pictures === !params.pictures && (!['ask', 'decide', 'pick', 'notify', 'intake', 'verify'].includes(kind) || r.params.step === params.step))
  const set = params.set ?? (params.flow || params.step ? undefined : await usualSet((await projects.get(projectId))!, kind))
  const run = same ?? await runs.insert(projectId, kind, trigger, { ...params, ...(set && { set }) })
  if (!same) await jobs().enqueue(run)
  afterwards(pump)
  return run
})

export const startPersonas = async (p: Project, trigger: Trigger) => { const batch = Date.now(); return await mapEach(activePersonas(p.config.personas), async x => enqueue(p.id, 'persona', trigger, { personaId: x.id, batch })) }

/** Copies of a product that stay open after a visit, because somebody was brought in. By the visit that did so. */
const copies = new Map<number, Open>()
/** Closes the copies nobody is on the way to any more. */
async function closeCopies() {
  const active = await runs.active()
  for (const [by, copy] of copies) if (!working.has(by) && !active.some(r => r.params.guest?.by === by)) { copies.delete(by); copy.visit.stop() }
}
/** Sends the people a visit brought in to the same copy, unless the weekly limit is reached. */
async function bringIn(run: Run, { guests = [], copy }: StageResult, log: (type: string, text: string) => void) {
  if (!copy) return
  copies.set(run.id, copy)
  const hold = await holdNow()
  if (hold) return log('blocked', `${guests.map(g => g.who.name).join(' and ')} did not come: the weekly limit in Settings is reached.`)
  const { flow, step, note, set, batch } = run.params
  for (const guest of guests) {
    log('step', `Brings in ${guest.who.name}, ${guest.who.role}`)
    await atomic(async () => joinFlow(await enqueue(run.projectId, 'persona', run.trigger, { ...(flow && { flow }), ...(step && { step }), ...(note && { note }), ...(set && { set }), ...(batch && { batch }), personaId: guest.who.id, guest })))
  }
}

export async function cancel(id: number) {
  await atomic(async () => {
    const run = await runs.get(id)
    if (run?.status === 'queued') { await runs.finish(id, 'cancelled', {}); await settle(run); await closeCopies() }
  })
  await jobs().cancel(id)
}
export const cancelAll = () => { void jobs().close(); for (const c of copies.values()) c.visit.stop(); copies.clear() }
export async function cancelProject(projectId: string) { for (const r of await runs.active()) if (r.projectId === projectId) await cancel(r.id) }

/** One look at the queue at a time. Whoever asks meanwhile gets one more. */
let looking = false, again = false
/** Takes every job that may start now. Another edition calls it when its workers hear of new ones. */
export async function pump() {
  // The demo shows jobs and starts none.
  if (process.env.FACTORY_DEMO === '1') return
  if (looking) { again = true; return }
  looking = true
  try {
    do {
      again = false
      for (let c = await jobs().claim(); c; c = await jobs().claim()) { const mine = c; working.add(mine.run.id); void inWorkspace(mine.workspace, () => execute(mine)).catch(e => console.error(`Job ${mine.run.id}: ${(e as Error).message}`)) }
    } while (again)
  } catch (e) { console.error(`Queue: ${(e as Error).message}`) } finally { looking = false }
}

/** A database that is away for a moment must not leave a job or a workflow open for good. */
async function insist<T>(work: () => Promise<T>): Promise<T> { for (let i = 0; ; i++) try { return await work() } catch (e) { if (i === 2) throw e; await new Promise(r => setTimeout(r, 200 * 5 ** i)) } }

async function execute(c: Claim) {
  const { run, signal } = c, beat = jobs().every
  // Somebody else has the job once this worker was away for too long. Then nothing of its work is kept.
  let mine = true, over = false
  const pulse = beat ? setInterval(() => void jobs().heartbeat(c).catch(e => console.error(`Job ${run.id}: ${(e as Error).message}`)), beat) : null
  // Whoever works does not wait for the notes, but they stay in order and are there before the job counts as over.
  let noted: Promise<unknown> = Promise.resolve()
  const note = (write: () => Promise<unknown>) => { noted = noted.then(write).catch(e => console.error(`Notes of job ${run.id}: ${(e as Error).message}`)) }
  const log = (type: string, text: string) => note(async () => { if (await runs.get(run.id)) await runs.log(run.id, type, text) })
  try {
    const project = (await projects.get(run.projectId))!
    const r = await wishes.run({ note: run.kind === 'ask' || run.kind === 'notify' ? undefined : run.params.note, set: run.params.set, kind: run.kind, run: run.id, name: await nameFor(run, project), thread: t => note(() => runs.setThread(run.id, t)) }, () => STAGES[run.kind]({ run, project, signal, log, copy: run.params.guest && copies.get(run.params.guest.by) }))
    if (!await projects.get(project.id)) return void r.copy?.visit.stop()
    mine = await jobs().heartbeat(c)
    if (!mine) return void r.copy?.visit.stop()
    await bringIn(run, r, log)
    const added = await findings.add(project.id, run.id, r.findings ?? [])
    if (added.length || r.output?.added?.length) { const n = await mergeSame(project.id); if (n) log('note', `${n} ${n === 1 ? 'was' : 'were'} merged with something that says the same.`) }
    if (run.kind === 'analyse' && !isEarly(r.output, (await projects.get(project.id))!.config.phase)) await findings.bringAllBack(project.id)
    await noted
    // Paid work is not given up because the database was away for a moment.
    mine = await insist(() => jobs().finish(c, { output: r.output, cost: r.cost }))
    if (!mine) return
    over = true
    const { config } = (await projects.get(project.id))!
    // With evidence on, only what held up goes to Linear on its own.
    const ready = !config.evidence ? added : run.kind === 'verify' ? await filterEach(r.output.checked.map((x: any) => x.id), async (id: number) => { const f = await findings.get(id); return f && f.status === 'new' && isProven(f) }) : []
    // What outsiders ask for goes nowhere until somebody here says yes.
    const ours = await filterEach(ready, async (id: number) => { const f = await findings.get(id); return f && !isOutside(f) })
    if (ours.length && config.autoPush && await getKey()) for (const id of ours) {
      await findings.setStatus(id, 'accepted')
      await pushFinding(id).catch(async e => log('blocked', `Not sent to Linear: ${e.message}`))
    }
    // Inside a workflow the next step follows from the workflow.
    if (run.kind === 'complaints' && config.evidence && !run.params.flow) await startPersonas((await projects.get(project.id))!, run.trigger)
    // A round you asked for ends with what you asked for. One that started by itself also stops at the weekly limit.
    if (run.kind === 'verify' && r.output.left && !run.params.flow) {
      const hold = run.trigger === 'manual' ? null : await holdNow()
      if (hold) log('blocked', `${r.output.left} findings are not checked yet: the weekly limit in Settings is reached.`)
      else await enqueue(project.id, 'verify', run.trigger, run.params.ids ? { ids: run.params.ids } : {})
    }
    // Nobody has to say yes, so the build follows at once, in the same step.
    if (run.kind === 'propose' && !r.output.waits) await atomic(async () => joinFlow(await enqueue(project.id, 'fix', run.trigger, run.params)))
    if (run.kind === 'fix' && r.output.opened && !await triesLater(run)) await enqueue(project.id, 'retest', run.trigger, { findingId: run.params.findingId })
  } catch (e) {
    const err = e as Error & { cost?: number }
    await noted
    const how = signal.aborted ? 'cancelled' : 'failed'
    // What follows from a job is part of it, so a failure there counts, although the job was handed in already.
    if (over) await insist(() => runs.finish(run.id, how, { error: err.message, cost: err.cost }))
    else mine = await insist(() => jobs().fail(c, how, { error: err.message, cost: err.cost }))
  } finally {
    if (pulse) clearInterval(pulse)
    working.delete(run.id)
    // One of these that fails must not keep the others from happening, or the queue would stand still.
    const then = (what: string, work: () => Promise<unknown>) => quietly(`${what} after job ${run.id}`, work)
    if (mine) await then('the workflow', () => insist(() => settle(run)))
    await then('copies', closeCopies)
    if (mine && run.kind !== 'verify' && !signal.aborted) await then('checks', () => checkWhatIsNew(run))
    void pump()
  }
}

/** What the conversation is called in the agent's own program. */
async function nameFor(run: Run, p: Project) {
  const about = run.params.findingId ? (await findings.get(run.params.findingId))?.title : typeof run.params.title === 'string' ? run.params.title : p.config.personas.find(x => x.id === run.params.personaId)?.name ?? run.params.guest?.who.name
  return [p.name, NAMES[run.kind]?.label, about].filter(Boolean).join(' · ').replace(/\s+/g, ' ').slice(0, 120)
}

/** Whether a later step of the same workflow tries the change. */
async function triesLater(run: Run) {
  const w = run.params.flow && run.params.step ? (await flows.get(run.params.flow))?.workflow : null, behind = w && after(w, run.params.step!)
  return !!w && w.steps.some(s => (s.kind === 'retest' || s.kind === 'compare') && behind!.has(s.id))
}

/** Checks new findings once the project's other jobs are finished, so repeats and complaints are known by then. */
export async function checkWhatIsNew({ projectId, trigger }: Pick<Run, 'projectId' | 'trigger'>) {
  if ((await projects.get(projectId))?.config.evidence && !await flows.active(projectId) && !(await runs.active()).some(r => r.projectId === projectId) && (await findings.unchecked(projectId)).length) await enqueue(projectId, 'verify', trigger)
}

/** Why scheduled jobs are waiting, or null when they may run. */
export function holdReason(usage: Usage, limit: number, now = Date.now(), whose = 'your plan'): string | null {
  const stale = usage.sevenDayResetsAt !== null && usage.sevenDayResetsAt * 1000 < now
  if (usage.sevenDay === null || stale || usage.sevenDay < limit) return null
  return `Scheduled jobs are waiting: ${Math.round(usage.sevenDay * 100)}% of ${whose}'s weekly allowance is used and the limit is ${Math.round(limit * 100)}%.`
}

/** The same, for every agent that works by itself here. */
export async function holdNow(now = Date.now()) {
  const all = await inUse(), limit = (await settings.get()).weeklyUsageLimit
  for (const id of all) { const why = holdReason(await settings.usage(id), limit, now, all.length > 1 ? `your ${AGENT_NAMES[id]} plan` : undefined); if (why) return why }
  return null
}

export const isDue = (last: Run | null, days: number, now = Date.now()) => days > 0 && !!last && now - last.createdAt >= days * DAY

/** Starts the pipeline when the code moved on. Asks at most once an hour. */
const askedAt = perWorkspace(() => new Map<string, number>())
async function refreshIfChanged(p: Project, indexed: Run, now: number) {
  const asked = askedAt()
  if (now - (asked.get(p.id) ?? 0) < 3_600_000) return
  asked.set(p.id, now)
  if (p.config.source === 'remote') await workshop().fetch(p).catch(e => console.error(`${p.name}: ${e.message}`))
  if (indexed.output?.repos?.map((r: any) => r.head).join() !== heads(p)) await startFlow(p.id, 'schedule')
}

/** Marketing that comes round again. One step at a time for each project, in its order. A round you started yourself goes on while automatic jobs are off. */
export async function rounds(now = Date.now(), off = false) {
  for (const p of await projects.all()) {
    if (p.config.again.status === 'excluded') continue
    const { again } = p.config, itself = !off && !p.paused && again.status === 'active'
    if (!itself && (!again.asked || now - again.asked.at > 2 * DAY)) continue
    if (itself) await prepareApproved(p.id)
    if ((await runs.active()).some(r => r.projectId === p.id)) continue
    const next = dueNow(await planOf(itself ? p : { ...p, config: { ...p.config, again: { ...again, status: 'queued' } } }, undefined, now))
    if (next) await enqueue(p.id, next.kind, again.asked?.round === next.round ? 'manual' : 'schedule')
  }
}

export async function tick(now = Date.now()) {
  const s = await settings.get()
  await rounds(now, !s.schedulerOn || !!await holdNow(now))
  if (!s.schedulerOn || await holdNow(now)) return
  for (const p of await projects.all()) {
    if (p.paused || (await runs.active()).some(r => r.projectId === p.id)) continue
    const { schedule } = p.config, look = await flows.active(p.id) ? undefined : await findEach((await workflowOf(p)).steps, async s => { if (s.kind !== 'intake') return false; const h = chosen<number>('intake', s.set, 'every'), last = await runs.latest(p.id, 'intake', { step: s.id }); return h > 0 && !!last && now - last.createdAt >= h * 3_600_000 })
    if (look) { await runStep(p, look, 'schedule'); continue }
    const indexed = await runs.latest(p.id, 'index')
    if (isDue(indexed, schedule.refresh, now)) void quietly(`a look at the code of ${p.name}`, () => refreshIfChanged(p, indexed!, now))
    if (p.config.evidence && isDue(await runs.latest(p.id, 'complaints'), schedule.complaints, now)) { await enqueue(p.id, 'complaints', 'schedule'); continue }
    if (isDue(await runs.latest(p.id, 'persona'), schedule.persona, now)) { await startPersonas(p, 'schedule'); continue }
    if (isDue(await runs.latest(p.id, 'competitors'), schedule.competitors, now)) await enqueue(p.id, 'competitors', 'schedule')
  }
}

const linear = perWorkspace(() => ({ error: null as string | null }))
/** Why Linear could not be asked the last time, or null. */
export const linearError = () => linear().error
async function sync() {
  // A pull request from the cloud is tried here, like any other.
  for (const f of await syncPulls().catch(e => { console.error(`Pull requests: ${e.message}`); return [] })) await enqueue(f.projectId, 'retest', 'schedule', { findingId: f.id })
  await lookAtPulls()
  await returnOld()
  await wakeFlows()
  try { await tidyClones() } catch (e) { console.error(`Clones: ${(e as Error).message}`) }
  try { await syncStates(); linear().error = null } catch (e) { linear().error = (e as Error).message } bus.emit('change', { what: 'linear' }) }

/** Goes on with what a stop interrupted, in the workspace that is in scope. */
export async function resume() {
  await resumeVotes()
  await resumeDirections()
  await resumeFlows()
  await wakeFlows()
}
/** What happens by itself, in every workspace. */
export function startClocks() {
  jobs().schedule('jobs that are due', { first: 5000, every: 60_000 }, tick)
  // A pause ends on time, also while automatic jobs are off or on hold.
  jobs().schedule('pauses', { first: 20_000, every: 20_000 }, wakeFlows)
  jobs().schedule('other tools', { first: 6000, every: 5 * 60_000 }, sync)
}
/** For the one process on your own computer. */
export async function startScheduler() {
  await jobs().open()
  await resume()
  rmSync(join(DATA_DIR, 'work'), { recursive: true, force: true })
  await pump()
  startClocks()
}
