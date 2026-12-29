import { fakeCli, tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { appendFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Finding, Origin, Plan, Project, Proof, RunKind, Step } from '../server/types.ts'
import { mapEach } from '../server/each.ts'

/** Stands in for Claude: plans a change the size its title says, and answers nothing else. */
const asked = join(tmp, 'planned.txt'); appendFileSync(asked, '')
fakeCli('CLAUDE', `
let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{if(s.startsWith('Plan this change'))require('fs').appendFileSync(${JSON.stringify(asked)},s+'\\n=====\\n')
const plans=s.startsWith('Plan this change');s=s.split('- Read the code')[0];const size=s.includes('LARGE')?'L':s.includes('MEDIUM')?'M':'S'
console.log(JSON.stringify(plans?{type:'result',structured_output:{approach:'Move the button.',steps:['Move it'],accept:['It is on top'],files:['a.ts'],size,touches:s.includes('MONEY')?['money']:[],question:''},total_cost_usd:0.01}:{type:'result',errors:['Not in tests']}))})`)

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
const make = async (steps?: Step[]): Promise<Project> => { const p: Project = { id: `b${++n}`, name: 'P', repos: [{ name: 'shop-web', path: join(tmp, 'projects/shop-web') }], paused: false, createdAt: 1, config: { ...defaultConfig(), workflow: steps ? { steps, links: steps.map((s, i) => ({ from: i ? steps[i - 1].id : 'start', to: s.id })) } : null } }; await projects.insert(p); return p }
const find = async (p: Project, title: string, more: object = {}) => (await findings.add(p.id, 0, [{ source: 's', kind: 'bug', title, detail: 'd', evidence: 'e', suggestion: 's', severity: 'medium', effort: 'S', ...more }]))[0]
const from = (key: string, people?: number): Origin => ({ feed: 'github', type: 'github', name: 'GitHub', key, url: `https://github.com/${key.replace('#', '/issues/')}`, state: 'open', at: 1, ...(people && { people }) })
const request = async (p: Project, title: string, key: string, people?: number) => (await findings.take(p.id, 0, { source: 'GitHub', kind: 'bug', title, detail: 'their words', evidence: key, suggestion: '', severity: 'medium', effort: 'M' } as never, from(key, people))).id
const proof = (more: Partial<Proof> = {}): Proof => ({ verdict: 'confirmed', steps: 'x', saw: 'y', code: '', duplicateOf: null, runId: 1, at: 1, ...more })
const get = async (id: number) => (await findings.get(id))!
const until = async <T,>(what: () => T): Promise<Exclude<Awaited<T>, false | null | undefined>> => { for (let i = 0; i < 400; i++) { const v = await what(); if (v) return v as never; await new Promise(r => setTimeout(r, 25)) } throw new Error('It never happened') }
const ended = (id: number) => until(async () => ['done', 'failed'].includes((await runs.get(id))!.status) && (await runs.get(id))!)
const plan = (more: Partial<Plan> = {}): Plan => ({ approach: 'a', steps: ['s'], accept: ['planned check'], files: [], size: 'M', touches: [], question: '', ok: null, why: 'w', runId: 1, at: 1, ...more })

test('harm, proof and small jobs move an item up, and the score says why', async () => {
  const p = await make(), low = await find(p, 'Old footer colour', { severity: 'low', effort: 'L' }), top = await find(p, 'Checkout loses the order'), mid = await find(p, 'Slow start page')
  await findings.setProof(top, proof({ harm: 'money', reach: 'most' }))
  assert.deepEqual(ranked(await findings.forProject(p.id)).map(f => f.id), [top, mid, low])
  const w = worth(await get(top))
  assert.equal(w.score, w.impact.points + w.evidence.points + w.effort.points)
  assert.equal(w.impact.points, 50)
  assert.match(w.impact.says, /money.*most people/i)
  for (const f of await findings.forProject(p.id)) for (const x of [worth(f).impact, worth(f).evidence, worth(f).effort]) assert.ok(x.points >= 0 && x.points <= x.most && x.says)
})
test('more people asking counts as evidence, and an unplanned request has no size yet', async () => {
  const p = await make(), one = await get(await request(p, 'Export to a file', 'a/b#1')), many = await get(await request(p, 'Import from a file', 'a/b#2', 9))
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
test('the same title becomes one item, which counts both, and can be taken apart for good', async () => {
  const p = await make(), own = await find(p, 'Export button does not work'), asks = await request(p, "The export buttons don't work", 'me/shop#3')
  assert.equal(await mergeSame(p.id), 1)
  assert.deepEqual((await findings.forProject(p.id)).map(f => f.id), [own])
  assert.equal((await get(own)).seen, 2); assert.deepEqual((await get(own)).also.map(a => a.id), [asks])
  assert.equal((await get(own)).status, 'new'); assert.equal((await findings.now(asks))!.id, own)
  assert.equal(closes(await get(own), 'me/shop'), 'Closes me/shop#3')
  assert.equal(await request(p, "The export buttons don't work", 'me/shop#3'), asks)
  assert.ok(!learned(await get(own)).includes('their words'))
  await findings.part(asks, own)
  assert.equal((await get(own)).seen, 1); assert.equal((await findings.forProject(p.id)).length, 2)
  assert.equal(await mergeSame(p.id), 0); assert.deepEqual(lookAlike(await findings.forProject(p.id)), [])
})
test('merging never turns a request from outside into a yes, and never loses begun work', async () => {
  const p = await make(), a = await request(p, 'Dark mode', 'a/b#7'), b = await find(p, 'A dark theme')
  assert.equal(stays(await get(a), await get(b)).id, b)
  assert.equal((await mergeAll([a, b])).id, b); assert.ok(!await waitsForYou(await get(b)))
  const c = await find(p, 'Night colours'); await findings.setStatus(c, 'accepted')
  const d = await request(p, 'Colours for the night', 'a/b#8')
  assert.match((await findings.merge(c, d))!, /Keep the other/)
  const x = await make(), y = await find(x, 'Dark mode too')
  await assert.rejects(async () => mergeAll([b, y]), /same project/); await assert.rejects(async () => mergeAll([b]), /at least two/)
  await findings.setFix(c, { result: 'opened', prs: [], checks: [], summary: '', title: '', runId: 1, at: 1 } as never)
  assert.equal(stays(await get(c), await get(b)).id, c)
  assert.match((await findings.merge(c, b))!, /begun/)
})
test('a check that finds a duplicate merges it, and later reports count for the one that stays', async () => {
  const p = await make(), a = await find(p, 'Login fails on phones'), b = await find(p, 'Cannot sign in on mobile')
  await findings.setProof(b, proof({ verdict: 'duplicate', duplicateOf: a }))
  assert.equal((await get(b)).into, a)
  await find(p, 'Cannot sign in on mobile')
  assert.equal((await get(a)).seen, 3); assert.equal((await findings.forProject(p.id)).length, 1)
  await findings.part(b, a); assert.equal((await get(b)).proof, null); assert.ok(inBacklog(await get(b)))
})
test('likely pairs are offered once each, and only within a project', async () => {
  const p = await make(), q = await make(), a = await find(p, 'Broken export button on phone'), b = await find(p, 'Export button broken'); await find(q, 'Export button broken now')
  assert.deepEqual(lookAlike([...await findings.forProject(p.id), ...await findings.forProject(q.id)]).map(x => [...x].sort()), [[a, b].sort()])
})

test('the limit in Settings decides which plans wait', async () => {
  const s = { size: 'S' as const, touches: [], question: '' }
  assert.equal((await settings.get()).plans, 'M')
  assert.equal(holdsFor(s, 'M'), null); assert.ok(holdsFor(s, 'S')); assert.ok(holdsFor({ ...s, size: 'M' }, 'M')); assert.equal(holdsFor({ ...s, size: 'M' }, 'L'), null)
  assert.ok(holdsFor({ ...s, touches: ['money'] }, 'L')); assert.ok(holdsFor({ ...s, question: 'Which?' }, 'L'))
  assert.equal(holdsFor({ size: 'L', touches: ['data'], question: 'Which?' }, 'never'), null)
})
test('a small plan is built at once, a larger one after your yes', async () => {
  const p = await make(), small = await find(p, 'Tiny thing'), big = await find(p, 'LARGE thing')
  const r = await ended((await build(await get(small), 'manual', { set: { model: 'opus' } })).id)
  assert.equal(r.kind, 'propose'); assert.equal((await get(small)).work!.plan!.ok, 'size')
  const next = await until(async () => (await runs.forProject(p.id)).find(x => x.kind === 'fix'))
  assert.equal(next.params.findingId, small); assert.deepEqual(next.params.set, { model: 'opus' }); await ended(next.id)
  await ended((await build(await get(big), 'manual', { set: { model: 'opus' } })).id)
  assert.ok(planWaits(await get(big))); assert.equal((await get(big)).effort, 'L'); await findings.setStatus(big, 'accepted')
  assert.equal(stageOf(await get(big), false, false), 'plan')
  assert.ok(!(await eligible(p.id, 'fix', {})).some(f => f.id === big))
  await assert.rejects(async () => build(await get(big), 'manual'), /waits for your yes/)
  assert.equal((await runs.forProject(p.id)).filter(x => x.kind === 'fix').length, 1)
  const go = await approve(await get(big)); assert.equal(go.kind, 'fix'); assert.deepEqual(go.params.set, { model: 'opus' })
  assert.match(learned(await get(big)), /said yes[\s\S]*Move the button[\s\S]*It is on top/); await assert.rejects(async () => approve(await get(big)), /no plan/); await ended(go.id)
})
test('payments wait whatever the size, and an earlier plan is handed on when you change it', async () => {
  const p = await make(), id = await find(p, 'MONEY thing')
  await ended((await build(await get(id), 'manual')).id); assert.match((await get(id)).work!.plan!.why, /payments/)
  await save(id, { plan: plan({ approach: 'The old way' }) })
  const { enqueue } = await import('../server/queue.ts')
  await ended((await enqueue(p.id, 'propose', 'manual', { findingId: id, note: 'Make it smaller' })).id)
  const said = readFileSync(asked, 'utf8').split('=====').at(-2)!
  assert.match(said, /The old way/); assert.match(said, /Make it smaller/)
})
test('no plan is needed when plans are off or a change is already open', async () => {
  const p = await make(), id = await find(p, 'Anything'), f = await get(id)
  assert.ok(needsPlan(f, 'never')); assert.ok(!needsPlan(f, 'off'))
  assert.ok(!needsPlan({ ...f, fix: { prs: [{ state: 'open' }] } } as unknown as Finding, 'S'))
  await save(id, { spec: { behaviour: 'b', why: '', accept: ['spec check'], where: '', question: '', runId: 1, at: 1 } })
  assert.deepEqual(acceptOf(await get(id)), ['spec check']); await save(id, { plan: plan() }); assert.deepEqual(acceptOf(await get(id)), ['planned check'])
})
test('a workflow says which plans wait, and builds the rest in the same step', async () => {
  const step = { id: 'fix', type: 'job', kind: 'fix' as RunKind, title: 'Implement', carryOn: true } as Step, p = await make([step]), small = await find(p, 'Tiny one'), big = await find(p, 'MEDIUM one')
  for (const id of [small, big]) await findings.setStatus(id, 'accepted')
  const flow = await startFlow(p.id, 'manual')
  const over = await until(async () => { const f = (await flows.get(flow.id))!; return f.status !== 'active' && f }), st = over.state.fix
  assert.match(st.why ?? '', /1 plan waits for your yes/)
  assert.deepEqual((await mapEach(st.runs, async id => (await runs.get(id))!.kind)).sort(), ['fix', 'propose', 'propose'])
  assert.ok(planWaits(await get(big))); assert.equal((await runs.forProject(p.id)).filter(r => r.kind === 'fix').length, 1)
})
