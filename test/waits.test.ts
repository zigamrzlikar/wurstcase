import './setup.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Choices, Hold, Project, RunKind, Step, Workflow } from '../server/types.ts'

const { defaultConfig, findings, flows, projects, runs } = await import('../server/db.ts')
const { answer, cancelFlow, endOf, startFlow, wakeFlows } = await import('../server/flows.ts')
const { eligible, handedOn } = await import('../server/work.ts')
const { takeIn } = await import('../server/intake.ts')
const { cameFrom, isTaken } = await import('../server/backlog.ts')
const w = await import('../server/workflow.ts')

let n = 0
const make = (workflow: Workflow | null = null, more: object = {}): Project => { const p = { id: `w${++n}`, name: 'P', repos: [], paused: false, createdAt: 1, config: { ...defaultConfig(), workflow, ...more } }; projects.insert(p); return p }
const job = (kind: RunKind, set?: Choices): Step => ({ id: kind, type: 'job', kind, title: kind, ...(set && { set }) })
const wait = (hold: Hold, set?: Choices): Step => ({ id: 'wait', type: 'wait', hold, title: 'Wait', ...(set && { set }) })
const line = (...steps: Step[]): Workflow => w.check({ steps, links: steps.map((s, i) => ({ from: steps[i - 1]?.id ?? w.LINEAR, to: s.id })) })
const until = async <T,>(what: () => T | false | null | undefined): Promise<T> => { for (let i = 0; i < 400; i++) { const v = what(); if (v) return v; await new Promise(r => setTimeout(r, 25)) } throw new Error('It never happened') }
const find = (p: Project, title: string, status = 'accepted') => { const [id] = findings.add(p.id, 0, [{ source: 's', kind: 'bug', title, detail: 'd', evidence: 'e', suggestion: 's', severity: 'high', effort: 'S' }]); findings.setStatus(id, status); return id }
const ask = (p: Project, type: string, key: string, title: string) => takeIn(p.id, 0, { feed: type, type, name: type }, [{ key, title, text: 'x', kind: 'bug', severity: 'high', url: null, state: null }])[0].id
/** Ends with a decision of yours, so a test sees what would come next without starting an agent. */
const end: Step = { id: 'end', type: 'decide', title: 'End', by: 'me', answers: ['A', 'B'] }

test('an approval shows what was picked, and only what you let through goes on', async () => {
  const p = make(line(job('pick', { from: 'open' }), wait('approve'), end)), a = find(p, 'First thing', 'new'), b = find(p, 'Second matter', 'new'), out = ask(p, 'github', 'x#1', 'Somebody wants another button')
  const f = startFlow(p.id, 'manual'), at = await until(() => { const x = flows.get(f.id)!; return x.state.wait.status === 'asking' && x })
  assert.deepEqual([...at.state.wait.offer!].sort(), [a, b, out].sort())
  assert.throws(() => answer(f.id, 'wait', 'maybe'))
  answer(f.id, 'wait', 'yes', [a, out, 99999])
  const now = flows.get(f.id)!
  assert.equal(now.state.end.status, 'asking')
  assert.deepEqual([...now.state.wait.let!].sort(), [a, out].sort())
  assert.deepEqual(handedOn({ ...now, workflow: { ...now.workflow, links: [...now.workflow.links, { from: 'wait', to: 'fix' }] } }, job('fix')).map(x => x.id).sort(), [a, out].sort())
  assert.deepEqual([a, b, out].map(x => findings.get(x)!.status), ['accepted', 'new', 'accepted'], 'your yes counts for what you let through and for nothing else')
  assert.throws(() => answer(f.id, 'wait', 'yes'), /no longer/)
  cancelFlow(f.id)
})

test('not now ends that way and leaves everything in the backlog', async () => {
  const p = make(line(job('pick', { from: 'open' }), wait('approve'), end)), a = find(p, 'First thing', 'new'), f = startFlow(p.id, 'manual')
  await until(() => flows.get(f.id)!.state.wait.status === 'asking')
  answer(f.id, 'wait', 'no')
  const now = flows.get(f.id)!
  assert.deepEqual([now.status, now.state.wait.status, now.state.end.status, findings.get(a)!.status], ['done', 'skipped', 'skipped', 'new'])
})

test('with nothing picked there is nothing to approve, and before a pick it is a plain yes', async () => {
  const p = make(line(job('pick'), wait('approve'), end)), f = startFlow(p.id, 'manual')
  assert.equal((await until(() => { const s = flows.get(f.id)!.state; return s.end.status === 'asking' && s })).wait.why, 'There was nothing to approve')
  const q = make(line(wait('approve'), end)), g = startFlow(q.id, 'manual')
  assert.deepEqual([g.state.wait.status, g.state.wait.offer], ['asking', undefined])
  answer(g.id, 'wait', 'yes')
  assert.equal(flows.get(g.id)!.state.end.status, 'asking')
})

test('a pause goes on by itself, also after a restart, and you can end it early', () => {
  const p = make(line(wait('for', { hours: 4 }), end)), f = startFlow(p.id, 'manual'), at = f.state.wait.until!
  assert.equal(f.status, 'active'); assert.equal(f.state.wait.status, 'paused')
  assert.ok(Math.abs(at - Date.now() - 4 * 3_600_000) < 5000)
  wakeFlows(at - 1000); assert.equal(flows.get(f.id)!.state.wait.status, 'paused')
  wakeFlows(at); assert.deepEqual([flows.get(f.id)!.state.wait.status, flows.get(f.id)!.state.end.status], ['done', 'asking'])
  const g = startFlow(make(line(wait('until'), end)).id, 'manual')
  answer(g.id, 'wait', 'yes'); assert.equal(flows.get(g.id)!.state.end.status, 'asking')
  const h = startFlow(make(line(wait('for'), end)).id, 'manual')
  cancelFlow(h.id); wakeFlows(Date.now() + 1e12); assert.equal(flows.get(h.id)!.status, 'cancelled')
})

test('an hour of the day is the next one that fits', () => {
  const friday = new Date(2026, 0, 9, 10, 30).getTime(), at = (set: Choices) => { const d = new Date(endOf(wait('until', set), friday)); return [d.getDate(), d.getHours(), d.getMinutes()] }
  assert.deepEqual([at({ hour: 12 }), at({ hour: 9 }), at({ hour: 9, days: 'week' }), at({ hour: 9, days: 'weekend' })], [[9, 12, 0], [10, 9, 0], [12, 9, 0], [10, 9, 0]])
})

test('waiting for open changes ends once few enough are open', () => {
  const p = make(line(wait('changes', { open: 1 }), end)), ids = [find(p, 'One thing here'), find(p, 'Another matter there')]
  const put = (id: number, state: string) => findings.setFix(id, { prs: [{ url: 'https://x/1', state }], title: 't' } as never)
  ids.forEach(id => put(id, 'open'))
  const f = startFlow(p.id, 'manual'); wakeFlows()
  assert.equal(flows.get(f.id)!.state.wait.status, 'paused')
  put(ids[0], 'merged'); wakeFlows()
  assert.equal(flows.get(f.id)!.state.end.status, 'asking')
})

test('building takes from every source unless you leave one out', () => {
  const p = make(), own = find(p, 'Found by the factory'), git = ask(p, 'github', 'x#1', 'Asked on GitHub for dark mode'), both = ask(p, 'desk', 'd1', 'Customers want a calendar export')
  const has = (skips: string[]) => { projects.update(p.id, { config: { skips } }); return eligible(p.id, 'pick', { from: 'open' }).map(f => f.id).sort() }
  assert.deepEqual(has([]), [own, git, both].sort())
  assert.deepEqual(has(['github']), [own, both].sort())
  assert.deepEqual(has(['discover', 'desk']), [git])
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
