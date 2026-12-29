import './setup.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Choices, Hold, Project, RunKind, Step, Workflow } from '../server/types.ts'
import { mapEach } from '../server/each.ts'

const { defaultConfig, findings, flows, projects, runs } = await import('../server/db.ts')
const { answer, cancelFlow, endOf, startFlow, wakeFlows } = await import('../server/flows.ts')
const { eligible, handedOn } = await import('../server/work.ts')
const { takeIn } = await import('../server/intake.ts')
const { cameFrom, isTaken } = await import('../server/backlog.ts')
const w = await import('../server/workflow.ts')

let n = 0
const make = async (workflow: Workflow | null = null, more: object = {}): Promise<Project> => { const p = { id: `w${++n}`, name: 'P', repos: [], paused: false, createdAt: 1, config: { ...defaultConfig(), workflow, ...more } }; await projects.insert(p); return p }
const job = (kind: RunKind, set?: Choices): Step => ({ id: kind, type: 'job', kind, title: kind, ...(set && { set }) })
const wait = (hold: Hold, set?: Choices): Step => ({ id: 'wait', type: 'wait', hold, title: 'Wait', ...(set && { set }) })
const line = (...steps: Step[]): Workflow => w.check({ steps, links: steps.map((s, i) => ({ from: steps[i - 1]?.id ?? w.LINEAR, to: s.id })) })
const until = async <T,>(what: () => T): Promise<Exclude<Awaited<T>, false | null | undefined>> => { for (let i = 0; i < 400; i++) { const v = await what(); if (v) return v as never; await new Promise(r => setTimeout(r, 25)) } throw new Error('It never happened') }
const find = async (p: Project, title: string, status = 'accepted') => { const [id] = await findings.add(p.id, 0, [{ source: 's', kind: 'bug', title, detail: 'd', evidence: 'e', suggestion: 's', severity: 'high', effort: 'S' }]); await findings.setStatus(id, status); return id }
const ask = async (p: Project, type: string, key: string, title: string) => (await takeIn(p.id, 0, { feed: type, type, name: type }, [{ key, title, text: 'x', kind: 'bug', severity: 'high', url: null, state: null }]))[0].id
/** Ends with a decision of yours, so a test sees what would come next without starting an agent. */
const end: Step = { id: 'end', type: 'decide', title: 'End', by: 'me', answers: ['A', 'B'] }

test('an approval shows what was picked, and only what you let through goes on', async () => {
  const p = await make(line(job('pick', { from: 'open' }), wait('approve'), end)), a = await find(p, 'First thing', 'new'), b = await find(p, 'Second matter', 'new'), out = await ask(p, 'github', 'x#1', 'Somebody wants another button')
  const f = await startFlow(p.id, 'manual'), at = await until(async () => { const x = (await flows.get(f.id))!; return x.state.wait.status === 'asking' && x })
  assert.deepEqual([...at.state.wait.offer!].sort(), [a, b, out].sort())
  await assert.rejects(async () => answer(f.id, 'wait', 'maybe'))
  await answer(f.id, 'wait', 'yes', [a, out, 99999])
  const now = (await flows.get(f.id))!
  assert.equal(now.state.end.status, 'asking')
  assert.deepEqual([...now.state.wait.let!].sort(), [a, out].sort())
  assert.deepEqual((await handedOn({ ...now, workflow: { ...now.workflow, links: [...now.workflow.links, { from: 'wait', to: 'fix' }] } }, job('fix'))).map(x => x.id).sort(), [a, out].sort())
  assert.deepEqual(await mapEach([a, b, out], async x => (await findings.get(x))!.status), ['accepted', 'new', 'accepted'], 'your yes counts for what you let through and for nothing else')
  await assert.rejects(async () => answer(f.id, 'wait', 'yes'), /no longer/)
  await cancelFlow(f.id)
})

test('not now ends that way and leaves everything in the backlog', async () => {
  const p = await make(line(job('pick', { from: 'open' }), wait('approve'), end)), a = await find(p, 'First thing', 'new'), f = await startFlow(p.id, 'manual')
  await until(async () => (await flows.get(f.id))!.state.wait.status === 'asking')
  await answer(f.id, 'wait', 'no')
  const now = (await flows.get(f.id))!
  assert.deepEqual([now.status, now.state.wait.status, now.state.end.status, (await findings.get(a))!.status], ['done', 'skipped', 'skipped', 'new'])
})

test('with nothing picked there is nothing to approve, and before a pick it is a plain yes', async () => {
  const p = await make(line(job('pick'), wait('approve'), end)), f = await startFlow(p.id, 'manual')
  assert.equal((await until(async () => { const s = (await flows.get(f.id))!.state; return s.end.status === 'asking' && s })).wait.why, 'There was nothing to approve')
  const q = await make(line(wait('approve'), end)), g = await startFlow(q.id, 'manual')
  assert.deepEqual([g.state.wait.status, g.state.wait.offer], ['asking', undefined])
  await answer(g.id, 'wait', 'yes')
  assert.equal((await flows.get(g.id))!.state.end.status, 'asking')
})

test('a pause goes on by itself, also after a restart, and you can end it early', async () => {
  const p = await make(line(wait('for', { hours: 4 }), end)), f = await startFlow(p.id, 'manual'), at = f.state.wait.until!
  assert.equal(f.status, 'active'); assert.equal(f.state.wait.status, 'paused')
  assert.ok(Math.abs(at - Date.now() - 4 * 3_600_000) < 5000)
  await wakeFlows(at - 1000); assert.equal((await flows.get(f.id))!.state.wait.status, 'paused')
  await wakeFlows(at); assert.deepEqual([(await flows.get(f.id))!.state.wait.status, (await flows.get(f.id))!.state.end.status], ['done', 'asking'])
  const g = await startFlow((await make(line(wait('until'), end))).id, 'manual')
  await answer(g.id, 'wait', 'yes'); assert.equal((await flows.get(g.id))!.state.end.status, 'asking')
  const h = await startFlow((await make(line(wait('for'), end))).id, 'manual')
  await cancelFlow(h.id); await wakeFlows(Date.now() + 1e12); assert.equal((await flows.get(h.id))!.status, 'cancelled')
})

test('an hour of the day is the next one that fits', () => {
  const friday = new Date(2026, 0, 9, 10, 30).getTime(), at = (set: Choices) => { const d = new Date(endOf(wait('until', set), friday)); return [d.getDate(), d.getHours(), d.getMinutes()] }
  assert.deepEqual([at({ hour: 12 }), at({ hour: 9 }), at({ hour: 9, days: 'week' }), at({ hour: 9, days: 'weekend' })], [[9, 12, 0], [10, 9, 0], [12, 9, 0], [10, 9, 0]])
})

test('waiting for open changes ends once few enough are open', async () => {
  const p = await make(line(wait('changes', { open: 1 }), end)), ids = [await find(p, 'One thing here'), await find(p, 'Another matter there')]
  const put = (id: number, state: string) => findings.setFix(id, { prs: [{ url: 'https://x/1', state }], title: 't' } as never)
  for (const id of ids) await put(id, 'open')
  const f = await startFlow(p.id, 'manual'); await wakeFlows()
  assert.equal((await flows.get(f.id))!.state.wait.status, 'paused')
  await put(ids[0], 'merged'); await wakeFlows()
  assert.equal((await flows.get(f.id))!.state.end.status, 'asking')
})

test('building takes from every source unless you leave one out', async () => {
  const p = await make(), own = await find(p, 'Found by the factory'), git = await ask(p, 'github', 'x#1', 'Asked on GitHub for dark mode'), both = await ask(p, 'desk', 'd1', 'Customers want a calendar export')
  const has = async (skips: string[]) => { await projects.update(p.id, { config: { skips } }); return (await eligible(p.id, 'pick', { from: 'open' })).map(f => f.id).sort() }
  assert.deepEqual(await has([]), [own, git, both].sort())
  assert.deepEqual(await has(['github']), [own, both].sort())
  assert.deepEqual(await has(['discover', 'desk']), [git])
  assert.deepEqual(cameFrom({ origin: null, also: [], linearIdentifier: 'A-1' }), ['discover', 'linear'])
  assert.ok(isTaken({ origin: null, also: [], linearIdentifier: 'A-1' }, ['discover']) && !isTaken({ origin: null, also: [], linearIdentifier: null }, ['discover']))
})

test('waits are checked, placed before building, and sources are told apart', () => {
  const c = w.check({ steps: [{ id: 'a', type: 'wait', hold: 'nonsense' }, { id: 'b', type: 'wait', hold: 'for', set: { hours: 9999, evil: 1 }, times: 3 }], links: [{ from: 'linear', to: 'a' }, { from: 'a', to: 'b' }] })
  assert.deepEqual(c.steps, [{ id: 'a', type: 'wait', hold: 'approve', title: w.HOLDS.approve.title }, { id: 'b', type: 'wait', hold: 'for', title: 'Pause', set: { hours: 720 } }])
  const base = w.followUp({ steps: [job('index'), job('intake', { feed: 'github' })], links: [{ from: 'start', to: 'index' }, { from: 'start', to: 'intake' }] }).workflow
  const links = (x: Workflow) => x.links.map(l => `${l.from}>${l.to}`), yes = w.holdBuilding(base, { type: 'wait', hold: 'approve', title: 'Approve' }).workflow, rest = w.holdBuilding(base, { type: 'wait', hold: 'for', title: 'Rest' }).workflow
  assert.ok(links(yes).includes('pick>approve') && links(yes).includes('approve>vote') && !links(yes).includes('pick>vote'))
  assert.ok(links(rest).includes('linear>rest') && links(rest).includes('rest>pick') && !links(rest).includes('linear>pick'))
  assert.deepEqual(w.sourcesIn(base).map(s => s.id), ['intake'])
  assert.deepEqual([w.feedOf(base.steps[1], []), w.feedOf(job('intake'), []), w.feedOf(job('intake'), [{ id: 'z' }]), w.feedOf(job('intake'), [{ id: 'z' }, { id: 'y' }])], ['github', 'github', 'z', ''])
})
void runs
