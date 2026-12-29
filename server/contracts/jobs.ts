/** What a queue has to do, whoever keeps it. `workers` gives that many of them on the same records: one where a single process does everything. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Jobs } from '../jobs.ts'
import { inWorkspace, workspace } from '../scope.ts'
import type { Records } from '../store/records.ts'
import type { Project, Run } from '../types.ts'

export interface JobsSetup {
  records: Records; defaultConfig: () => Project['config']; atomic: <T>(fn: () => Promise<T>) => Promise<T>
  workers: Jobs[]; workspace: string
  /** The worker is gone without a word, and as much time went by as it takes to notice. Only for queues that outlive a worker. */
  crash?: (worker: number) => Promise<void>
}
export function jobsContract(name: string, open: () => Promise<JobsSetup>) {
  let setup: Promise<JobsSetup> | null = null, n = 0
  const it = (what: string, fn: (s: JobsSetup, add: (kind?: Run['kind'], project?: string) => Promise<Run>) => Promise<unknown>) => test(`${name}: ${what}`, async t => {
    const s = await (setup ??= open())
    await inWorkspace(s.workspace, async () => {
      const own = `job${++n}`, put = async (id: string) => { if (!await s.records.projects.get(id)) await s.records.projects.insert({ id, name: id, repos: [], paused: false, createdAt: 1, config: s.defaultConfig() }) }
      await fn(s, async (kind = 'index', project = own) => { await put(project); return s.atomic(async () => { const r = await s.records.runs.insert(project, kind, 'manual', {}); await s.workers[0].enqueue(r); return r }) })
      // Nothing is left for the next one.
      for (const w of s.workers) for (let c = await w.claim(); c; c = await w.claim()) await w.finish(c, {})
      assert.deepEqual((await s.records.runs.active()).map(r => r.id), [], 'a job was left over')
    })
  })
  const status = async (s: JobsSetup, id: number) => (await s.records.runs.get(id))!.status

  it('a job is taken by one worker and is over with what it brought', async (s, add) => {
    const r = await add(), all = (await Promise.all([...s.workers, ...s.workers].map(w => w.claim()))).filter(Boolean)
    assert.deepEqual(all.map(c => c!.run.id), [r.id]); assert.equal(await status(s, r.id), 'running')
    const c = all[0]!, w = (await Promise.all(s.workers.map(async w => await w.heartbeat(c) ? w : null))).find(Boolean)!
    assert.equal(c.workspace, s.workspace)
    assert.equal(await w.finish(c, { output: { ok: 1 }, cost: .5 }), true)
    const done = (await s.records.runs.get(r.id))!
    assert.deepEqual([done.status, done.output, done.cost], ['done', { ok: 1 }, .5])
    assert.equal(await w.finish(c, { output: { ok: 2 } }), false, 'only once'); assert.deepEqual((await s.records.runs.get(r.id))!.output, { ok: 1 })
  })
  it('a job that fails says why', async (s, add) => {
    const r = await add(), c = (await s.workers[0].claim())!
    assert.equal(await s.workers[0].fail(c, 'failed', { error: 'Broke', cost: .1 }), true)
    const f = (await s.records.runs.get(r.id))!; assert.deepEqual([f.status, f.error, f.cost], ['failed', 'Broke', .1])
  })
  it('a project does one job at a time, and the settings say how many go at once', async (s, add) => {
    await s.records.settings.set({ concurrency: 2 })
    const [a, , b, c] = [await add('index', 'x'), await add('plan', 'x'), await add('index', 'y'), await add('index', 'z')], w = s.workers[0]
    const one = (await w.claim())!, two = (await w.claim())!
    assert.deepEqual([one.run.id, two.run.id, await w.claim()], [a.id, b.id, null])
    await w.finish(two, {}); const three = (await w.claim())!
    assert.equal(three.run.id, c.id); await w.finish(one, {}); await w.finish(three, {})
  })
  it('a job that is cancelled while it is done hears of it', async (s, add) => {
    const r = await add(), w = s.workers[0], c = (await w.claim())!
    assert.equal(c.signal.aborted, false)
    await s.workers.at(-1)!.cancel(r.id); await w.heartbeat(c)
    assert.equal(c.signal.aborted, true); assert.equal(await w.fail(c, 'cancelled', { error: 'Cancelled' }), true); assert.equal(await status(s, r.id), 'cancelled')
  })
  it('a job that was not saved is not there', async s => {
    await s.records.projects.insert({ id: 'undone', name: 'u', repos: [], paused: false, createdAt: 1, config: s.defaultConfig() })
    await assert.rejects(s.atomic(async () => { await s.workers[0].enqueue(await s.records.runs.insert('undone', 'index', 'manual', {})); throw new Error('no') }), /no/)
    for (const w of s.workers) assert.equal(await w.claim(), null)
  })
  it('work on a schedule goes on after a failure, once each time', async s => {
    let rounds = 0; const said = console.error; console.error = () => {}
    try { for (const w of s.workers) w.schedule('contract', { first: 5, every: 60 }, async () => { if (workspace() === s.workspace) rounds++; throw new Error('this round fails') }); await new Promise(r => setTimeout(r, 215)) } finally { console.error = said }
    assert.ok(rounds >= 2 && rounds <= 5, `${rounds} rounds with ${s.workers.length} workers`)
  })
  it('a worker that is gone loses its job, and one other does it', async (s, add) => {
    if (!s.crash) return
    const r = await add(), old = (await s.workers[0].claim())!
    for (const w of s.workers.slice(1)) assert.equal(await w.claim(), null, 'not before the time is up')
    await s.crash(0)
    const now = (await Promise.all(s.workers.slice(1).flatMap(w => [w.claim(), w.claim()]))).filter(Boolean)
    assert.deepEqual(now.map(c => c!.run.id), [r.id])
    assert.equal(await s.workers[0].heartbeat(old), false); assert.equal(old.signal.aborted, true)
    assert.equal(await s.workers[0].finish(old, { output: 'late' }), false); assert.notEqual((await s.records.runs.get(r.id))!.output, 'late')
    const w = (await Promise.all(s.workers.slice(1).map(async w => await w.heartbeat(now[0]!) ? w : null))).find(Boolean)!
    assert.equal(await w.finish(now[0]!, { output: 'second' }), true); assert.equal((await s.records.runs.get(r.id))!.output, 'second')
  })
  test(`${name}: a worker that closes stops what it does and takes nothing more`, async () => {
    const s = await (setup ??= open())
    await inWorkspace(s.workspace, async () => {
      await s.records.projects.insert({ id: 'last', name: 'l', repos: [], paused: false, createdAt: 1, config: s.defaultConfig() })
      for (const kind of ['index', 'intake'] as const) await s.atomic(async () => s.workers[0].enqueue(await s.records.runs.insert('last', kind, 'manual', {})))
      const c = (await s.workers[0].claim())!
      for (const w of s.workers) await w.close()
      assert.equal(c.signal.aborted, true); for (const w of s.workers) assert.equal(await w.claim(), null)
    })
  })
}
