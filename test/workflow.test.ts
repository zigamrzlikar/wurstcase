import { fakeCli, tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Project, Step, Workflow } from '../server/types.ts'
import { mapEach } from '../server/each.ts'

/** Stands in for Claude: answers every job at once, and notes what it was asked. */
const asked = join(tmp, 'asked.txt')
fakeCli('CLAUDE', `
const fs=require('fs');let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{fs.appendFileSync(${JSON.stringify(asked)},s+'\\n=====\\n')
if(s.includes('PLEASE FAIL')){console.log(JSON.stringify({type:'result',errors:['It broke']}));return}
const out=s.startsWith('Decide for')?{answer:'Polish',reason:'Because'}:{headline:'Fine',report:'# Fine',findings:s.includes('REPORT ONE')?[{kind:'bug',title:'Fix '+Date.now()+Math.random(),detail:'d',evidence:'e',suggestion:'s',severity:'high',effort:'S'}]:[]}
console.log(JSON.stringify({type:'result',structured_output:out,total_cost_usd:0.01}))})`)

const { defaultConfig, findings, flows, projects, runs } = await import('../server/db.ts')
const { answer, cancelFlow, retryFlow, runStep, startFlow } = await import('../server/flows.ts')
const w = await import('../server/workflow.ts')

let n = 0
const make = async (workflow: Workflow | null): Promise<Project> => { const p = { id: `p${++n}`, name: 'P', repos: [{ name: 'shop-web', path: join(tmp, 'projects/shop-web') }], paused: false, createdAt: 1, config: { ...defaultConfig(), workflow } }; await projects.insert(p); return p }
const ask = (id: string, more: Partial<Step> = {}): Step => ({ id, type: 'ask', title: id, note: id, looks: 'web', ...more })
const yesNo = (id: string, value: number, more: Partial<Step> = {}): Step => ({ id, type: 'decide', title: id, by: 'rule', rule: { fact: 'newFindings', op: 'atLeast', value }, ...more })
const end = async (id: number) => { for (let i = 0; i < 400; i++) { const f = (await flows.get(id))!; if (f.status !== 'active' || Object.values(f.state).some(s => s.status === 'asking')) return f; await new Promise(r => setTimeout(r, 25)) } throw new Error('It never ended') }
const count = async (p: Project, step: string) => (await runs.forProject(p.id)).filter(r => r.params.step === step).length

test('every suggested workflow is valid and fits the project', () => {
  const tier = (id: string) => ({ id, label: id })
  for (const surface of ['web', 'cli', null]) for (const early of [true, false]) for (const evidence of [true, false]) for (const tiers of [[], ['a', 'b', 'c'].map(tier)]) {
    const s = w.suggest({ surface, early, evidence, tiers })
    assert.deepEqual(w.check(s.workflow), { steps: s.workflow.steps, links: w.tidy(s.workflow).links })
    assert.equal(w.tidy(s.workflow).links.length, s.workflow.links.length)
    assert.equal(s.workflow.steps.some(x => x.id === 'plans'), tiers.length > 0 && !early)
    assert.ok(s.workflow.steps.some(x => x.kind === 'core'), 'what a grown product offers and has not built is looked for too')
    assert.equal(s.workflow.links.some(l => l.from === 'core' && l.to === 'plan'), true)
    assert.equal(s.workflow.steps.some(x => x.kind === 'verify'), evidence)
    assert.deepEqual(['ux', 'visual'].map(k => s.workflow.steps.some(x => x.kind === k)), [surface !== 'cli' && !early, surface !== 'cli' && !early])
  }
})

test('a decision follows one branch, repeated steps repeat, and wishes reach Claude', async () => {
  const p = await make(w.check({ steps: [ask('one', { note: 'REPORT ONE' }), yesNo('any', 1), ask('good', { times: 3 }), ask('bad'), ask('both')], links: [{ from: 'start', to: 'one' }, { from: 'one', to: 'any' }, { from: 'any', to: 'good', answer: 'Yes' }, { from: 'any', to: 'bad', answer: 'No' }, { from: 'good', to: 'both' }, { from: 'bad', to: 'both' }] }))
  const f = await end((await startFlow(p.id, 'manual')).id)
  assert.equal(f.status, 'done')
  assert.equal(f.state.any.answer, 'Yes')
  assert.equal(f.state.bad.status, 'skipped')
  assert.deepEqual(await mapEach(['one', 'good', 'bad', 'both'], async s => count(p, s)), [1, 3, 0, 1])
  assert.equal((await findings.forProject(p.id))[0].source, 'one')
})

test('a decision that leads back repeats that part, but only as often as allowed', async () => {
  const p = await make(w.check({ steps: [ask('try', { note: 'REPORT ONE' }), yesNo('enough', 9, { max: 2 }), ask('after')], links: [{ from: 'start', to: 'try' }, { from: 'try', to: 'enough' }, { from: 'enough', to: 'after', answer: 'Yes' }, { from: 'enough', to: 'try', answer: 'No' }] }))
  assert.equal(p.config.workflow!.links.find(l => l.answer === 'No')!.back, true)
  const f = await end((await startFlow(p.id, 'manual')).id)
  assert.equal(await count(p, 'try'), 3)
  assert.equal(f.status, 'done')
  assert.equal(f.state.after.status, 'skipped')
  assert.match(f.state.enough.why!, /already went back 2 times/)
})

test('Claude decides, then it waits for you, and your answer goes on', async () => {
  const p = await make(w.check({ steps: [{ id: 'need', type: 'decide', title: 'What next?', by: 'claude', answers: ['Users', 'Polish'] }, { id: 'ok', type: 'decide', title: 'Go?', by: 'me', answers: ['Go', 'Stop'] }, ask('go')], links: [{ from: 'start', to: 'need' }, { from: 'need', to: 'ok', answer: 'Polish' }, { from: 'ok', to: 'go', answer: 'Go' }] }))
  const f = await end((await startFlow(p.id, 'manual')).id)
  assert.equal(f.state.need.answer, 'Polish')
  assert.equal(f.state.ok.status, 'asking')
  await assert.rejects(async () => answer(f.id, 'ok', 'Maybe'))
  await answer(f.id, 'ok', 'Go')
  assert.equal((await end(f.id)).status, 'done')
  assert.equal(await count(p, 'go'), 1)
})

test('a failed step stops what follows it unless told to carry on, and can be picked up again', async () => {
  const links = [{ from: 'start', to: 'a' }, { from: 'a', to: 'b' }]
  const strict = await make(w.check({ steps: [ask('a', { note: 'PLEASE FAIL' }), ask('b')], links })), easy = await make(w.check({ steps: [ask('a', { note: 'PLEASE FAIL', carryOn: true }), ask('b')], links }))
  const f = await end((await startFlow(strict.id, 'manual')).id)
  assert.equal(f.status, 'failed'); assert.equal(f.state.a.why, 'It broke'); assert.equal(await count(strict, 'b'), 0)
  await retryFlow(f.id); await end(f.id)
  assert.equal(await count(strict, 'a'), 2)
  assert.equal((await end((await startFlow(easy.id, 'manual')).id)).status, 'done')
  assert.equal(await count(easy, 'b'), 1)
})

test('a start from one step leaves the steps before it alone, and a recent step is not repeated', async () => {
  const p = await make(w.check({ steps: [ask('a'), ask('b', { skipDays: 7 }), ask('c')], links: [{ from: 'start', to: 'a' }, { from: 'a', to: 'b' }, { from: 'b', to: 'c' }] }))
  assert.equal((await end((await startFlow(p.id, 'manual', 'b')).id)).status, 'done')
  assert.deepEqual(await mapEach(['a', 'b', 'c'], async s => count(p, s)), [0, 1, 1])
  const f = await end((await startFlow(p.id, 'manual')).id)
  assert.match(f.state.b.why!, /not repeated/)
  assert.deepEqual(await mapEach(['a', 'b', 'c'], async s => count(p, s)), [1, 1, 2])
})

test('one step can run alone, with its own set-up and only the people it names', async () => {
  const p = await make(w.check({ steps: [ask('a', { note: 'ALONE' }), ask('b')], links: [{ from: 'start', to: 'a' }, { from: 'a', to: 'b' }] }))
  const [r] = await runStep(p, p.config.workflow!.steps[0])
  assert.deepEqual([r.kind, r.params.step, r.params.note], ['ask', 'a', 'ALONE'])
  for (let i = 0; i < 200 && (await runs.get(r.id))!.status !== 'done'; i++) await new Promise(x => setTimeout(x, 25))
  assert.equal((await runs.get(r.id))!.status, 'done')
  assert.deepEqual([await count(p, 'a'), await count(p, 'b')], [1, 0])
})

test('stopping a workflow stops its jobs', async () => {
  const p = await make(w.check({ steps: [ask('a'), ask('b')], links: [{ from: 'start', to: 'a' }, { from: 'a', to: 'b' }] }))
  const f = await startFlow(p.id, 'manual'); await cancelFlow(f.id)
  await new Promise(r => setTimeout(r, 300))
  assert.equal((await flows.get(f.id))!.status, 'cancelled')
  assert.equal(await count(p, 'b'), 0)
})

test('a step added without a place goes to the end, not behind the newest one', () => {
  const start = w.check({ steps: [ask('a'), ask('b')], links: [{ from: 'start', to: 'a' }, { from: 'a', to: 'b' }] })
  const ins = w.insertInto(start, start.links[1], { type: 'ask', title: 'Middle' })
  assert.equal(ins.workflow.steps.at(-1)!.id, ins.id)
  assert.equal(w.lastStep(ins.workflow), 'b')
  assert.equal(w.lastStep({ steps: [], links: [] }), 'start')
})

test('steps can be put in, added, moved and taken out without breaking the way', () => {
  const start = w.check({ steps: [ask('a'), ask('b')], links: [{ from: 'start', to: 'a' }, { from: 'a', to: 'b' }] })
  const ins = w.insertInto(start, start.links[1], { type: 'decide', title: 'Good?', by: 'rule', rule: { fact: 'readiness', op: 'atLeast', value: 1 } })
  assert.deepEqual(w.check(ins.workflow).links.map(l => `${l.from}>${l.to}${l.answer ?? ''}`), ['start>a', 'a>good', 'good>bYes'])
  assert.deepEqual(w.removeStep(ins.workflow, ins.id).links, start.links)
  const renamed = w.changeStep(w.changeStep(ins.workflow, ins.id, { by: 'me', answers: ['Fine', 'Wait'] }), ins.id, { answers: ['Great', 'Wait'] })
  assert.equal(renamed.links.at(-1)!.answer, 'Great')
  const side = w.addAfter(start, 'a', { type: 'ask', title: 'Side' }, false)
  assert.equal(side.workflow.links.filter(l => l.from === 'a').length, 2)
  assert.equal(w.connect(start, { from: 'b', to: 'a' }).links.length, 2, 'only a decision may lead back')
  const loose = w.check({ steps: [ask('a'), ask('b')], links: [{ from: 'start', to: 'a' }] })
  assert.deepEqual([w.isLoose(loose, 'a'), w.isLoose(loose, 'b')], [false, true])
  assert.throws(() => w.check({ steps: [ask('a')], links: [] }), /Connect at least one/)
})
