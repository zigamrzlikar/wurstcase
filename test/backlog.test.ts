import { tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { appendFileSync, chmodSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Finding, Origin, Plan, Project, Proof, RunKind, Step } from '../server/types.ts'

/** Stands in for Claude: plans a change the size its title says, and answers nothing else. */
const fake = join(tmp, 'planner'), asked = join(tmp, 'planned.txt'); appendFileSync(asked, '')
writeFileSync(fake, `#!${process.execPath}
let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{if(s.startsWith('Plan this change'))require('fs').appendFileSync(${JSON.stringify(asked)},s+'\\n=====\\n')
const plans=s.startsWith('Plan this change');s=s.split('- Read the code')[0];const size=s.includes('LARGE')?'L':s.includes('MEDIUM')?'M':'S'
console.log(JSON.stringify(plans?{type:'result',structured_output:{approach:'Move the button.',steps:['Move it'],accept:['It is on top'],files:['a.ts'],size,touches:s.includes('MONEY')?['money']:[],question:''},total_cost_usd:0.01}:{type:'result',errors:['Not in tests']}))})`)
chmodSync(fake, 0o755); process.env.FACTORY_CLAUDE = fake

const { defaultConfig, findings, flows, projects, runs, settings } = await import('../server/db.ts')
const { alike, inBacklog, isSame, lookAlike, ranked, stays, wordsOf, worth } = await import('../server/backlog.ts')
const { mergeAll, mergeSame } = await import('../server/merge.ts')
const { acceptOf, holdsFor, needsPlan, planWaits } = await import('../server/plan.ts')
const { approve, build } = await import('../server/propose.ts')
const { save } = await import('../server/items.ts')
const { startFlow } = await import('../server/flows.ts')
const { closes } = await import('../server/fix.ts')
const { stageOf } = await import('../server/stage.ts')
const { eligible, waitsForYou } = await import('../server/work.ts')
const { learned } = await import('../server/told.ts')

let n = 0
const make = (steps?: Step[]): Project => { const p: Project = { id: `b${++n}`, name: 'P', repos: [{ name: 'shop-web', path: join(tmp, 'projects/shop-web') }], paused: false, createdAt: 1, config: { ...defaultConfig(), workflow: steps ? { steps, links: steps.map((s, i) => ({ from: i ? steps[i - 1].id : 'start', to: s.id })) } : null } }; projects.insert(p); return p }
const find = (p: Project, title: string, more: object = {}) => findings.add(p.id, 0, [{ source: 's', kind: 'bug', title, detail: 'd', evidence: 'e', suggestion: 's', severity: 'medium', effort: 'S', ...more }])[0]
const from = (key: string, people?: number): Origin => ({ feed: 'github', type: 'github', name: 'GitHub', key, url: `https://github.com/${key.replace('#', '/issues/')}`, state: 'open', at: 1, ...(people && { people }) })
const request = (p: Project, title: string, key: string, people?: number) => findings.take(p.id, 0, { source: 'GitHub', kind: 'bug', title, detail: 'their words', evidence: key, suggestion: '', severity: 'medium', effort: 'M' } as never, from(key, people)).id
const proof = (more: Partial<Proof> = {}): Proof => ({ verdict: 'confirmed', steps: 'x', saw: 'y', code: '', duplicateOf: null, runId: 1, at: 1, ...more })
const get = (id: number) => findings.get(id)!
const until = async <T,>(what: () => T | false | null | undefined): Promise<T> => { for (let i = 0; i < 400; i++) { const v = what(); if (v) return v; await new Promise(r => setTimeout(r, 25)) } throw new Error('It never happened') }
const ended = (id: number) => until(() => ['done', 'failed'].includes(runs.get(id)!.status) && runs.get(id)!)
const plan = (more: Partial<Plan> = {}): Plan => ({ approach: 'a', steps: ['s'], accept: ['planned check'], files: [], size: 'M', touches: [], question: '', ok: null, why: 'w', runId: 1, at: 1, ...more })

test('harm, proof and small jobs move an item up, and the score says why', () => {
  const p = make(), low = find(p, 'Old footer colour', { severity: 'low', effort: 'L' }), top = find(p, 'Checkout loses the order'), mid = find(p, 'Slow start page')
  findings.setProof(top, proof({ harm: 'money', reach: 'most' }))
  assert.deepEqual(ranked(findings.forProject(p.id)).map(f => f.id), [top, mid, low])
  const w = worth(get(top))
  assert.equal(w.score, w.impact.points + w.evidence.points + w.effort.points)
  assert.equal(w.impact.points, 50)
  assert.match(w.impact.says, /money.*most people/i)
  for (const f of findings.forProject(p.id)) for (const x of [worth(f).impact, worth(f).evidence, worth(f).effort]) assert.ok(x.points >= 0 && x.points <= x.most && x.says)
})
test('more people asking counts as evidence, and an unplanned request has no size yet', () => {
  const p = make(), one = get(request(p, 'Export to a file', 'a/b#1')), many = get(request(p, 'Import from a file', 'a/b#2', 9))
  assert.ok(worth(many).evidence.points > worth(one).evidence.points)
  assert.match(worth(one).effort.says, /not known/)
  assert.match(worth(many).evidence.says, /9 people/)
})
test('titles are the same only when every word that matters is', () => {
  assert.ok(isSame('The export button does not work', "Export buttons doesn't work"))
  assert.ok(!isSame('Export works', 'Export does not work'))
  assert.ok(!isSame('Search', 'search'))
  assert.ok(!isSame('Error 404 on login', 'Error 500 on login'))
  assert.ok(alike(wordsOf('Export button broken on phone'), wordsOf('Broken export button')) > 0.6)
})
test('the same title becomes one item, which counts both, and can be taken apart for good', () => {
  const p = make(), own = find(p, 'Export button does not work'), asks = request(p, "The export buttons don't work", 'me/shop#3')
  assert.equal(mergeSame(p.id), 1)
  assert.deepEqual(findings.forProject(p.id).map(f => f.id), [own])
  assert.equal(get(own).seen, 2); assert.deepEqual(get(own).also.map(a => a.id), [asks])
  assert.equal(get(own).status, 'new'); assert.equal(findings.now(asks)!.id, own)
  assert.equal(closes(get(own), 'me/shop'), 'Closes me/shop#3')
  assert.equal(request(p, "The export buttons don't work", 'me/shop#3'), asks)
  assert.ok(!learned(get(own)).includes('their words'))
  findings.part(asks, own)
  assert.equal(get(own).seen, 1); assert.equal(findings.forProject(p.id).length, 2)
  assert.equal(mergeSame(p.id), 0); assert.deepEqual(lookAlike(findings.forProject(p.id)), [])
})
test('merging never turns a request from outside into a yes, and never loses begun work', () => {
  const p = make(), a = request(p, 'Dark mode', 'a/b#7'), b = find(p, 'A dark theme')
  assert.equal(stays(get(a), get(b)).id, b)
  assert.equal(mergeAll([a, b]).id, b); assert.ok(!waitsForYou(get(b)))
  const c = find(p, 'Night colours'); findings.setStatus(c, 'accepted')
  const d = request(p, 'Colours for the night', 'a/b#8')
  assert.match(findings.merge(c, d)!, /Keep the other/)
  const x = make(), y = find(x, 'Dark mode too')
  assert.throws(() => mergeAll([b, y]), /same project/); assert.throws(() => mergeAll([b]), /at least two/)
  findings.setFix(c, { result: 'opened', prs: [], checks: [], summary: '', title: '', runId: 1, at: 1 } as never)
  assert.equal(stays(get(c), get(b)).id, c)
  assert.match(findings.merge(c, b)!, /begun/)
})
test('a check that finds a duplicate merges it, and later reports count for the one that stays', () => {
  const p = make(), a = find(p, 'Login fails on phones'), b = find(p, 'Cannot sign in on mobile')
  findings.setProof(b, proof({ verdict: 'duplicate', duplicateOf: a }))
  assert.equal(get(b).into, a)
  find(p, 'Cannot sign in on mobile')
  assert.equal(get(a).seen, 3); assert.equal(findings.forProject(p.id).length, 1)
  findings.part(b, a); assert.equal(get(b).proof, null); assert.ok(inBacklog(get(b)))
})
test('likely pairs are offered once each, and only within a project', () => {
  const p = make(), q = make(), a = find(p, 'Broken export button on phone'), b = find(p, 'Export button broken'); find(q, 'Export button broken now')
  assert.deepEqual(lookAlike([...findings.forProject(p.id), ...findings.forProject(q.id)]).map(x => [...x].sort()), [[a, b].sort()])
})

test('the limit in Settings decides which plans wait', () => {
  const s = { size: 'S' as const, touches: [], question: '' }
  assert.equal(settings.get().plans, 'M')
  assert.equal(holdsFor(s, 'M'), null); assert.ok(holdsFor(s, 'S')); assert.ok(holdsFor({ ...s, size: 'M' }, 'M')); assert.equal(holdsFor({ ...s, size: 'M' }, 'L'), null)
  assert.ok(holdsFor({ ...s, touches: ['money'] }, 'L')); assert.ok(holdsFor({ ...s, question: 'Which?' }, 'L'))
  assert.equal(holdsFor({ size: 'L', touches: ['data'], question: 'Which?' }, 'never'), null)
})
test('a small plan is built at once, a larger one after your yes', async () => {
  const p = make(), small = find(p, 'Tiny thing'), big = find(p, 'LARGE thing')
  const r = await ended(build(get(small), 'manual', { set: { model: 'opus' } }).id)
  assert.equal(r.kind, 'propose'); assert.equal(get(small).work!.plan!.ok, 'size')
  const next = await until(() => runs.forProject(p.id).find(x => x.kind === 'fix'))
  assert.equal(next.params.findingId, small); assert.deepEqual(next.params.set, { model: 'opus' }); await ended(next.id)
  await ended(build(get(big), 'manual', { set: { model: 'opus' } }).id)
  assert.ok(planWaits(get(big))); assert.equal(get(big).effort, 'L'); findings.setStatus(big, 'accepted')
  assert.equal(stageOf(get(big), false, false), 'plan')
  assert.ok(!eligible(p.id, 'fix', {}).some(f => f.id === big))
  assert.throws(() => build(get(big), 'manual'), /waits for your yes/)
  assert.equal(runs.forProject(p.id).filter(x => x.kind === 'fix').length, 1)
  const go = approve(get(big)); assert.equal(go.kind, 'fix'); assert.deepEqual(go.params.set, { model: 'opus' })
  assert.match(learned(get(big)), /said yes[\s\S]*Move the button[\s\S]*It is on top/); assert.throws(() => approve(get(big)), /no plan/); await ended(go.id)
})
test('payments wait whatever the size, and an earlier plan is handed on when you change it', async () => {
  const p = make(), id = find(p, 'MONEY thing')
  await ended(build(get(id), 'manual').id); assert.match(get(id).work!.plan!.why, /payments/)
  save(id, { plan: plan({ approach: 'The old way' }) })
  const { enqueue } = await import('../server/queue.ts')
  await ended(enqueue(p.id, 'propose', 'manual', { findingId: id, note: 'Make it smaller' }).id)
  const said = readFileSync(asked, 'utf8').split('=====').at(-2)!
  assert.match(said, /The old way/); assert.match(said, /Make it smaller/)
})
test('no plan is needed when plans are off or a change is already open', () => {
  const p = make(), id = find(p, 'Anything'), f = get(id)
  assert.ok(needsPlan(f, 'never')); assert.ok(!needsPlan(f, 'off'))
  assert.ok(!needsPlan({ ...f, fix: { prs: [{ state: 'open' }] } } as unknown as Finding, 'S'))
  save(id, { spec: { behaviour: 'b', why: '', accept: ['spec check'], where: '', question: '', runId: 1, at: 1 } })
  assert.deepEqual(acceptOf(get(id)), ['spec check']); save(id, { plan: plan() }); assert.deepEqual(acceptOf(get(id)), ['planned check'])
})
test('a workflow says which plans wait, and builds the rest in the same step', async () => {
  const step = { id: 'fix', type: 'job', kind: 'fix' as RunKind, title: 'Implement', carryOn: true } as Step, p = make([step]), small = find(p, 'Tiny one'), big = find(p, 'MEDIUM one')
  for (const id of [small, big]) findings.setStatus(id, 'accepted')
  const flow = startFlow(p.id, 'manual')
  const over = await until(() => { const f = flows.get(flow.id)!; return f.status !== 'active' && f }), st = over.state.fix
  assert.match(st.why ?? '', /1 plan waits for your yes/)
  assert.deepEqual(st.runs.map(id => runs.get(id)!.kind).sort(), ['fix', 'propose', 'propose'])
  assert.ok(planWaits(get(big))); assert.equal(runs.forProject(p.id).filter(r => r.kind === 'fix').length, 1)
})
