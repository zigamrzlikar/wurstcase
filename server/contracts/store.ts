/** What every database under the records has to do. Give it a fresh one and it says whether that holds. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inWorkspace } from '../scope.ts'
import { bus, defaultConfig, recordsOn, type NewFinding } from '../store/records.ts'
import { afterwards, type Sql } from '../store/sql.ts'
import type { Ballot, Direction, Flow, Project, Proof } from '../types.ts'
import type { Piece } from '../pieces-types.ts'

const project = (id: string, more: Partial<Project> = {}): Project => ({ id, name: id, repos: [{ name: id, path: `/${id}` }], paused: false, createdAt: 1_790_000_000_000, config: defaultConfig(), ...more })
const found = (title: string, more: Partial<NewFinding> = {}): NewFinding => ({ source: 's', kind: 'bug', title, detail: 'd', evidence: 'e', suggestion: 'x', severity: 'low', effort: 'S', ...more })
const proof = (more: Partial<Proof> = {}) => ({ verdict: 'confirmed', steps: '', saw: '', code: '', duplicateOf: null, runId: 1, at: 5, ...more }) as Proof
const flow = (projectId: string) => ({ projectId, workflow: { steps: [], links: [] }, suggested: true, state: {}, trigger: 'manual' }) as Pick<Flow, 'projectId' | 'workflow' | 'suggested' | 'state' | 'trigger'>
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

export function storeContract(name: string, open: () => Promise<Sql> | Sql, workspace = 'one') {
  let sql: Sql, n = 0
  const store = async () => { sql ??= await open(); return { sql, ...recordsOn(sql) } }
  /** Every test gets a project of its own. */
  const it = (what: string, fn: (s: Awaited<ReturnType<typeof store>>, p: string) => Promise<unknown>) => test(`${name}: ${what}`, () => inWorkspace(workspace, async () => { const s = await store(), id = `p${++n}`; await s.projects.insert(project(id)); await fn(s, id) }))

  it('a project comes back as it was, changes, and takes everything along when it goes', async ({ projects, runs, findings, flows, pains, ballots, directions }, p) => {
    assert.deepEqual(await projects.get(p), project(p))
    assert.equal(await projects.get('nobody'), null)
    assert.equal(await projects.update('nobody', { name: 'x' }), null)
    const now = await projects.update(p, { name: 'New', paused: true, config: { url: 'https://x' } })
    assert.deepEqual([now!.name, now!.paused, now!.config.url, now!.config.phase], ['New', true, 'https://x', 'auto'])
    const r = await runs.insert(p, 'index', 'manual'); await runs.log(r.id, 'step', 'hello')
    const [f] = await findings.add(p, r.id, [found('One')]), w = await flows.insert(flow(p))
    const b = await ballots.insert({ projectId: p, findingId: f, status: 'making' } as Ballot), d = await directions.insert({ projectId: p, status: 'open' } as Direction)
    await pains.add(p, [{ id: 'slow', title: 't', situation: 's', quotes: ['a', 'b', 'c', 'd', 'e'].map(item => ({ item, text: 'q' })) } as never])
    assert.equal((await pains.forProject(p)).length, 1)
    await projects.remove(p)
    assert.deepEqual([await projects.get(p), await runs.get(r.id), await findings.get(f), await flows.get(w.id), await ballots.get(b.id), await directions.get(d.id)], [null, null, null, null, null, null])
    assert.deepEqual([await runs.events(r.id), await pains.forProject(p)], [[], []])
  })
  it('a name made of digits stays a name', async ({ projects }) => { await projects.insert(project('2024')); assert.equal((await projects.get('2024'))!.id, '2024') })
  it('a job is taken once, keeps its notes in order and can be found by what it is about', async ({ runs }, p) => {
    const r = await runs.insert(p, 'persona', 'manual', { personaId: 'mia', findingId: 7, step: 'go' })
    assert.deepEqual([r.status, r.params.personaId, r.output, r.threads, typeof r.id, typeof r.createdAt], ['queued', 'mia', null, [], 'number', 'number'])
    const taken = await Promise.all([1, 2, 3, 4].map(() => runs.start(r.id)))
    assert.equal(taken.filter(Boolean).length, 1)
    for (const t of ['a', 'b', 'c']) await runs.log(r.id, 'step', t)
    assert.deepEqual((await runs.events(r.id)).map(e => e.text), ['a', 'b', 'c'])
    assert.equal(await runs.lastEvent(r.id), 'c')
    assert.ok((await runs.active()).some(x => x.id === r.id))
    await runs.finish(r.id, 'done', { output: { yes: 'ž "quoted" \\ ?' }, cost: 0.25 })
    const done = (await runs.get(r.id))!
    assert.deepEqual([done.status, done.output, done.cost, await runs.start(r.id)], ['done', { yes: 'ž "quoted" \\ ?' }, 0.25, false])
    assert.equal((await runs.latest(p, 'persona', { personaId: 'mia', status: 'done', step: 'go' }))?.id, r.id)
    assert.equal(await runs.latest(p, 'persona', { personaId: 'tom' }), null)
    assert.equal(await runs.latest(p, 'persona', { before: r.id }), null)
    assert.deepEqual((await runs.forFinding(7)).filter(x => x.projectId === p).map(x => x.id), [r.id])
    assert.deepEqual((await runs.forProject(p)).map(x => x.id), [r.id])
  })
  it('two notes about who works on a job are both kept', async ({ runs }, p) => {
    const r = await runs.insert(p, 'fix', 'manual'), t = (at: number, id: string | null) => ({ at, id, agent: 'claude', model: '', effort: '', cwd: '/' }) as const
    await Promise.all([runs.setThread(r.id, t(1, null)), runs.setThread(r.id, t(2, 'b'))])
    await runs.setThread(r.id, t(1, 'a'))
    assert.deepEqual((await runs.get(r.id))!.threads.map(x => x.id).sort(), ['a', 'b'])
  })
  it('what was cut off says so', async ({ runs }, p) => {
    const a = await runs.insert(p, 'plan', 'manual'), b = await runs.insert(p, 'index', 'manual'); await runs.start(a.id)
    await runs.failInterrupted()
    assert.deepEqual([(await runs.get(a.id))!.status, (await runs.get(b.id))!.status], ['failed', 'queued'])
  })
  it('a finding that is reported again only counts up', async ({ findings }, p) => {
    const [a] = await findings.add(p, 1, [found('The button is dead!')]); await findings.setStatus(a, 'dismissed')
    assert.deepEqual(await findings.add(p, 2, [found('the button is dead', { core: true })]), [])
    const f = (await findings.get(a))!
    assert.deepEqual([f.seen, f.status, f.core, f.runId], [2, 'dismissed', true, 1])
    assert.equal((await findings.perRun())[1] >= 1, true)
  })
  it('findings merge, come apart, and carry what was merged into them', async ({ findings }, p) => {
    const [a, b, c] = await findings.add(p, 1, [found('One'), found('Two'), found('Three')])
    assert.equal(await findings.merge(b, a), null); assert.equal(await findings.merge(c, b), null)
    const all = await findings.forProject(p)
    assert.deepEqual([all.map(f => f.id), all[0].seen, all[0].also.map(x => x.id)], [[a], 3, [b, c]])
    assert.equal((await findings.now(b))!.id, a)
    await findings.part(b, a)
    assert.deepEqual([(await findings.get(a))!.seen, (await findings.get(b))!.into, (await findings.get(b))!.apart], [2, null, [a]])
    await findings.setProof(b, proof({ verdict: 'duplicate', duplicateOf: a })); assert.equal((await findings.get(b))!.into, a)
    await findings.part(b, a); assert.equal((await findings.get(b))!.proof, null)
  })
  it('a team and a milestone you chose stay until you give them back, and go along when two become one', async ({ projects, findings }, p) => {
    const [a, b] = await findings.add(p, 1, [found('One'), found('Two')]), at = async (id: number) => { const f = (await findings.get(id))!; return [f.team, f.milestone] }
    assert.deepEqual(await at(a), [null, null])
    await findings.place([a, b], { team: 'design' }); await findings.place([b], { milestone: 'polish' })
    assert.deepEqual([await at(a), await at(b)], [['design', null], ['design', 'polish']])
    await findings.add(p, 2, [found('One')]); assert.deepEqual(await at(a), ['design', null], 'also when it is reported again')
    await findings.place([a], { team: null }); assert.deepEqual(await at(a), [null, null])
    assert.equal(await findings.merge(b, a), null); assert.deepEqual(await at(a), ['design', 'polish'])
    await projects.update(p, { config: { pace: 20, targets: { must: '2027-02-01' } } }); const c = (await projects.get(p))!.config
    assert.deepEqual([c.pace, c.targets], [20, { must: '2027-02-01' }])
  })
  it('a request from outside is known by the key of its tool', async ({ findings }, p) => {
    const from = (key: string, people: number) => ({ feed: null, type: 'github', name: 'GitHub', key, url: null, state: null, at: 1, people }) as const
    const a = await findings.take(p, 1, found('Dark mode'), from('#1', 1)), b = await findings.take(p, 1, found('Dark mode'), from('#1', 9)), c = await findings.take(p, 1, found('Dark mode'), from('#2', 1))
    assert.deepEqual([a.fresh, b, c.fresh], [true, { id: a.id, fresh: false }, true])
    assert.equal((await findings.get(a.id))!.origin!.people, 9)
  })
  it('what you decided on is not set aside', async ({ findings }, p) => {
    const [a, b, c] = await findings.add(p, 1, [found('One'), found('Two'), found('Three', { core: true })]); await findings.setStatus(b, 'accepted')
    assert.equal(await findings.setAside(p, [a, b, c]), 1); assert.equal((await findings.get(a))!.later, true)
    await findings.bringForward(a); assert.equal(await findings.setAside(p, [a]), 0)
    assert.deepEqual(await findings.setCourse(p, [b], [a]), { serves: 1, off: 0 })
    assert.equal((await findings.get(b))!.course, 'serves'); await findings.endCourse(p); assert.equal((await findings.get(b))!.course, null)
    assert.equal(await findings.turn(b, { title: 'x', detail: '', suggestion: '', severity: 'low', effort: 'S' }), false)
    assert.equal(await findings.turn(a, { title: 'Build it', detail: '', suggestion: '', severity: 'low', effort: 'S' }), true)
    assert.deepEqual([(await findings.get(a))!.kind, (await findings.get(a))!.promised], ['feature', true])
    await findings.setCore(a, { severity: 'high', effort: 'L', suggestion: 'y' }, true); await findings.bringAllBack(p)
    assert.deepEqual([(await findings.get(a))!.severity, (await findings.get(a))!.effort], ['high', 'L'])
  })
  it('what marketing keeps is changed in one go, and goes with its project', async ({ projects, desks, pieces }, p) => {
    assert.deepEqual([(await desks.get(p)).notes, await pieces.forProject(p)], [[], []])
    await Promise.all(Array.from({ length: 8 }, (_, i) => desks.change(p, async d => { const n = d.last; await new Promise(r => setTimeout(r, 1)); d.last = n + 1; d.notes.push({ id: i, text: `${i}`, at: i }) })))
    const d = await desks.get(p); assert.deepEqual([d.last, d.notes.length], [8, 8], 'nobody wrote over somebody else')
    await assert.rejects(desks.change(p, d => { d.last = 99; throw new Error('no') }), /no/); assert.equal((await desks.get(p)).last, 8)
    const a = await pieces.insert({ projectId: p, status: 'open', title: 'One' } as Piece), b = await pieces.insert({ projectId: p, status: 'open', title: 'Two' } as Piece); await pieces.save({ ...a, title: 'Three' })
    assert.deepEqual((await pieces.forProject(p)).map(x => [x.id, x.title]), [[b.id, 'Two'], [a.id, 'Three']])
    await projects.remove(p); assert.deepEqual([await pieces.get(a.id), (await desks.get(p)).last], [null, 0])
  })
  it('workflows, votes and reviews come back as they were saved', async ({ flows, ballots, directions }, p) => {
    const f = await flows.insert(flow(p)); assert.equal((await flows.active(p))!.id, f.id)
    await flows.save({ ...f, status: 'done', state: { a: { status: 'done', runs: [1], round: 1 } } })
    assert.deepEqual([await flows.active(p), (await flows.latest(p))!.state.a.runs, typeof (await flows.get(f.id))!.finishedAt], [null, [1], 'number'])
    const b = await ballots.insert({ projectId: p, findingId: 9_999, status: 'making', flow: f.id, step: 'v', candidates: [] } as unknown as Ballot)
    assert.equal((await ballots.forFinding(9_999))!.id, b.id); assert.equal((await ballots.ofStep(f.id, 'v')).length, 1)
    await ballots.save({ ...b, status: 'stopped' }); assert.equal(await ballots.forFinding(9_999), null)
    const d = await directions.insert({ projectId: p, status: 'open', people: ['a'] } as unknown as Direction); await directions.save({ ...d, status: 'stopped' })
    assert.deepEqual([(await directions.latest(p))!.status, (await directions.latest(p))!.people], ['stopped', ['a']])
  })
  it('settings keep what was not changed, also when two change at once', async ({ settings }) => {
    await Promise.all([settings.set({ concurrency: 4 }), settings.set({ model: 'opus' }), settings.set({ knowledge: '/k' })])
    const s = await settings.get(); assert.deepEqual([s.concurrency, s.model, s.knowledge, s.schedulerOn], [4, 'opus', '/k', false])
    await settings.setUsage({ fiveHour: .5, sevenDay: null, sevenDayResetsAt: null, at: 3 }, 'codex')
    assert.deepEqual([(await settings.usage('codex')).fiveHour, (await settings.usage('claude')).at], [.5, 0])
  })
  it('nobody gets between a read and its save', async ({ sql, projects, findings }, p) => {
    const add = () => sql.atomic(async () => { const n = Number((await projects.get(p))!.config.idea || 0); await sleep(3); await projects.update(p, { config: { idea: String(n + 1) } }) })
    await Promise.all(Array.from({ length: 12 }, add))
    assert.equal((await projects.get(p))!.config.idea, '12')
    // A single change from outside waits as well.
    const order: string[] = [], [f] = await findings.add(p, 1, [found('Waits')])
    await Promise.all([sql.atomic(async () => { await projects.get(p); order.push('in'); await sleep(20); order.push('out') }), sleep(5).then(() => findings.setStatus(f, 'accepted')).then(() => order.push('other'))])
    assert.deepEqual(order, ['in', 'out', 'other'])
  })
  it('a unit of work that fails leaves nothing behind and tells nobody', async ({ sql, projects, findings }, p) => {
    const told: string[] = [], hear = (e: { what: string }) => told.push(e.what); let started = 0
    bus.on('change', hear)
    try {
      await assert.rejects(sql.atomic(async () => { await projects.update(p, { name: 'Gone' }); await findings.add(p, 1, [found('Never')]); afterwards(() => started++); throw new Error('no') }), /no/)
      assert.deepEqual([(await projects.get(p))!.name, (await findings.forProject(p)).length, told, started], [p, 0, [], 0])
      await sql.atomic(async () => { await projects.update(p, { name: 'Kept' }); afterwards(() => started++); assert.deepEqual([told, started], [[], 0], 'not before it is saved') })
      assert.deepEqual([(await projects.get(p))!.name, told, started], ['Kept', ['project'], 1])
      assert.equal(await sql.atomic(async () => sql.atomic(async () => 5)), 5, 'one inside another is part of it')
    } finally { bus.off('change', hear) }
  })
  it('what a unit of work starts for later is not part of it', async ({ sql, projects }, p) => {
    let later: Promise<unknown> = Promise.resolve()
    await sql.atomic(async () => { await projects.update(p, { name: 'First' }); afterwards(() => { later = sql.atomic(async () => { await sleep(2); await projects.update(p, { name: `${(await projects.get(p))!.name} second` }) }) }) })
    await later; assert.equal((await projects.get(p))!.name, 'First second')
  })
  it('odd characters and long texts survive', async ({ findings }, p) => {
    const text = `${'x'.repeat(200_000)} '; DROP TABLE findings; -- ? $1 čšž 🌭`, [f] = await findings.add(p, 1, [found('Odd', { detail: text })])
    assert.equal((await findings.get(f))!.detail, text)
    await findings.setWork(f, { tries: [], spec: null, review: null, compare: null, plan: null, note: 'a\u0000b' } as never)
    assert.equal(((await findings.get(f))!.work as any).note.replace('\u0000', ''), 'ab')
  })
  test(`${name}: closes`, async () => { await (await store()).sql.close() })
}
