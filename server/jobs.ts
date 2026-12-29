/** Who does the waiting jobs, and when. On your own computer one process does them all. */
import { atomic, runs, settings } from './db.ts'
import { inWorkspace, LOCAL, workspace } from './scope.ts'
import type { Run } from './types.ts'

/** A job somebody took. `signal` ends when it should stop, because it was cancelled or somebody else has it now. */
export interface Claim { run: Run; workspace: string; signal: AbortSignal }
export interface Jobs {
  /** A job was saved and waits. Runs inside the unit of work that saved it. */
  enqueue: (run: Run) => Promise<void>
  /** Takes the next job that may start, for this worker alone. */
  claim: () => Promise<Claim | null>
  /** How often a worker says that it is still there, in milliseconds. Null when nobody has to. */
  every: number | null
  /** Says so. False when the job is not this worker's any more; its signal has ended then. */
  heartbeat: (c: Claim) => Promise<boolean>
  /** Both are false when somebody else has the job by now. Then nothing of what this worker did may be kept. */
  finish: (c: Claim, r: { output?: unknown; cost?: number }) => Promise<boolean>
  fail: (c: Claim, status: 'failed' | 'cancelled', r: { error?: string; cost?: number }) => Promise<boolean>
  /** Stops a job that is being done, wherever that is. One that still waits is ended by whoever cancels it. */
  cancel: (id: number) => Promise<void>
  /** Runs `work` again and again, once each time however many workers there are, and for every workspace. */
  schedule: (name: string, at: { first: number; every: number }, work: () => Promise<unknown>) => void
  /** Before the first job: what is left of the last time. */
  open: () => Promise<void>
  /** Takes nothing any more and stops what is going. */
  close: () => Promise<void>
}

/** Two personas of one project would fight over its dev server, so a project runs one job at a time.
 *  Reading requests from another tool touches nothing of the project, so it goes on beside any other job.
 *  Somebody who was brought in goes first, because a copy of the product waits for them. */
export function next(queue: Run[], running: Run[], limit: number): Run | null {
  if (running.length >= limit) return null
  const free = queue.filter(r => !running.some(x => x.projectId === r.projectId && (x.kind === 'intake') === (r.kind === 'intake')))
  return free.find(r => r.params?.guest) ?? free[0] ?? null
}
/** Takes the next job of the workspace in scope by these rules, or null. Nobody else gets the same one. */
export const takeNext = () => atomic(async () => {
  const active = await runs.active(), run = next(active.filter(r => r.status === 'queued'), active.filter(r => r.status === 'running'), (await settings.get()).concurrency)
  return run && await runs.start(run.id) ? (await runs.get(run.id))! : null
})

/** What the clock starts has nobody who hears about a failure, and it must not end the factory. The next round tries again. */
export const quietly = (name: string, work: () => Promise<unknown>) => Promise.resolve().then(work).then(() => {}, e => console.error(`${name}: ${(e as Error).message}`))

export function here(): Jobs {
  const going = new Map<number, AbortController>(), clocks = new Set<NodeJS.Timeout>()
  let closed = false
  const over = async (c: Claim, status: 'done' | 'failed' | 'cancelled', r: { output?: unknown; cost?: number; error?: string }) => {
    if (!going.delete(c.run.id)) return false
    if (await runs.get(c.run.id)) await runs.finish(c.run.id, status, r)
    return true
  }
  return {
    enqueue: async () => {},
    async claim() {
      const run = closed ? null : await takeNext()
      if (!run) return null
      const ac = new AbortController()
      going.set(run.id, ac)
      return { run, workspace: workspace() ?? LOCAL, signal: ac.signal }
    },
    every: null, heartbeat: async c => going.has(c.run.id),
    finish: (c, r) => over(c, 'done', r), fail: (c, status, r) => over(c, status, r),
    cancel: async id => going.get(id)?.abort(),
    schedule(name, at, work) {
      const round = () => void quietly(name, () => inWorkspace(LOCAL, work))
      clocks.add(setTimeout(() => { round(); clocks.add(setInterval(round, at.every).unref()) }, at.first).unref())
    },
    open: () => runs.failInterrupted(),
    async close() { closed = true; for (const t of clocks) clearTimeout(t); for (const c of going.values()) c.abort() },
  }
}

let doing: Jobs | null = null
export const useJobs = (j: Jobs) => { doing = j }
export const jobs = (): Jobs => doing ??= here()
