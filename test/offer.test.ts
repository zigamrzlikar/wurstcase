import { fakeCli, tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Project, ProjectConfig, Proof, RunKind } from '../server/types.ts'

/** Stands in for Claude: answers what this file last told it to, and keeps what it was asked. */
const says = join(tmp, 'says.json'), asked = join(tmp, 'asked.txt')
fakeCli('CLAUDE', `
const fs=require('fs');let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{fs.appendFileSync(${JSON.stringify(asked)},s)
console.log(JSON.stringify({type:'result',structured_output:JSON.parse(fs.readFileSync(${JSON.stringify(says)},'utf8')),total_cost_usd:0.01}))})`)

const { defaultConfig, findings, projects, runs } = await import('../server/db.ts')
const { ranked } = await import('../server/backlog.ts')
const { topFive } = await import('../server/evidence.ts')
const { buildIt, offer } = await import('../server/offer.ts')
const { enqueue } = await import('../server/queue.ts')
const { eligible } = await import('../server/work.ts')

let n = 0
const make = async (config: Partial<ProjectConfig> = {}): Promise<Project> => { const p = { id: `o${++n}`, name: 'O', repos: [{ name: 'shop-web', path: join(tmp, 'projects/shop-web') }], paused: false, createdAt: 1, config: { ...defaultConfig(), ...config } }; await projects.insert(p); return p }
const find = async (p: Project, title: string, more = {}) => (await findings.add(p.id, 1, [{ source: 'Visual design', kind: 'ui', title, detail: 'd', evidence: 'e', suggestion: 's', severity: 'medium', effort: 'S', ...more }]))[0]
const proof = (more: Partial<Proof> = {}): Proof => ({ verdict: 'confirmed', steps: 'x', saw: 'y', code: '', duplicateOf: null, runId: 1, at: 1, ...more })
const get = async (id: number) => (await findings.get(id))!
const feature = (title: string, more = {}) => ({ title, lets: 'Somebody can.', why: 'Needed.', state: 'missing', basis: 'offered', evidence: 'pricing page', smallest: 'Small.', done: ['It works'], first: true, effort: 'L', against: [], ...more })
const job = async (p: Project, kind: RunKind, answer: object) => {
  writeFileSync(says, JSON.stringify(answer)); writeFileSync(asked, '')
  const r = await enqueue(p.id, kind, 'manual')
  for (let i = 0; i < 400 && ['queued', 'running'].includes((await runs.get(r.id))!.status); i++) await new Promise(x => setTimeout(x, 25))
  assert.equal((await runs.get(r.id))!.error, null)
  return { run: (await runs.get(r.id))!, prompt: readFileSync(asked, 'utf8') }
}
const live = async (p: Project) => { const r = await runs.insert(p.id, 'analyse', 'manual'); await runs.finish(r.id, 'done', { output: { oneLiner: 'A chat app', surface: 'web', stage: 'live', stageWhy: 'w', idea: { promise: 'Chat', basis: 'README' }, core: [{ name: 'Chat', why: 'w', state: 'working', evidence: 'e' }], features: [], audience: [] } }) }

test('core features, what is offered and the chosen direction come before better scored findings', async () => {
  const p = await make(), plain = await find(p, 'Checkout loses the order', { kind: 'bug', severity: 'high' }), core = await find(p, 'Build the import', { core: true, severity: 'low', effort: 'L' }), offered = await find(p, 'Build voice messages', { promised: true, severity: 'low', effort: 'L' }), way = await find(p, 'One list for all', { severity: 'low', effort: 'L' }), danger = await find(p, 'Anybody can read the chats', { kind: 'bug', severity: 'low', effort: 'L' })
  await findings.setProof(plain, proof({ harm: 'money', reach: 'most' })); await findings.setProof(danger, proof({ harm: 'danger', reach: 'some' })); await findings.setProof(offered, proof()); await findings.setProof(way, proof()); await findings.serve(way)
  const order = ranked(await findings.forProject(p.id)).map(f => f.id)
  assert.equal(order.at(-1), plain, 'a fault that costs money waits for what has to be built')
  assert.deepEqual(new Set(order.slice(0, 4)), new Set([core, offered, way, danger]))
  assert.equal(topFive(await findings.forProject(p.id)).at(-1)!.id, plain)
})

test('what is built first may be large, unless only small jobs are wanted', async () => {
  const p = await make(), big = await find(p, 'Build voice messages', { promised: true, effort: 'L' }), other = await find(p, 'Redo the footer', { effort: 'L' })
  for (const id of [big, other]) await findings.setStatus(id, 'accepted')
  assert.deepEqual((await eligible(p.id, 'pick')).map(f => f.id), [big])
  assert.deepEqual((await eligible(p.id, 'pick', { largest: 'S' })).map(f => f.id), [])
})

test('findings that ask to take an offer away become one that builds it', async () => {
  const p = await make(); await live(p)
  const cut = await find(p, 'Cut Coming soon rows from the plans'), hide = await find(p, 'Hide voice messages'), kept = await find(p, 'Remove the waitlist')
  await findings.setProof(cut, proof({ harm: 'misled' })); await findings.setStatus(kept, 'accepted')
  const { run, prompt } = await job(p, 'core', { summary: 's', complete: [], wait: [], later: [], features: [feature('Build voice messages', { against: [cut, hide, kept, 99999] }), feature('Build group chats')] })
  assert.match(prompt, /never suggest taking it out of the offer/)
  assert.deepEqual([(await get(cut)).title, (await get(cut)).core, (await get(cut)).promised, (await get(cut)).kind, (await get(cut)).effort], ['Build voice messages', true, true, 'feature', 'L'])
  assert.equal((await get(cut)).proof!.was, 'Cut Coming soon rows from the plans', 'what it was called stays readable')
  assert.equal((await get(hide)).into, cut)
  assert.deepEqual([(await get(kept)).title, (await get(kept)).status, (await get(kept)).into], ['Remove the waitlist', 'accepted', null], 'what you kept stays as it is')
  assert.equal(run.output.turned, 2)
  const group = (await findings.forProject(p.id)).find(f => f.title === 'Build group chats')!
  assert.deepEqual([group.core, group.promised], [true, true])
})

test('an existing finding that builds it takes in the ones against it', async () => {
  const p = await make(); await live(p)
  const builds = await find(p, 'Add voice messages'), cut = await find(p, 'Remove voice messages from the plans')
  await job(p, 'core', { summary: 's', complete: [], wait: [], later: [], features: [feature('Voice', { sameAs: builds, against: [cut] })] })
  assert.deepEqual([(await get(builds)).title, (await get(builds)).core, (await get(builds)).promised, (await get(cut)).into], ['Add voice messages', true, true, builds])
})

test('what is offered is never set aside, and the rule leaves room for your own choices', async () => {
  const p = await make(), a = await find(p, 'Build voice messages', { promised: true })
  assert.equal(await findings.setAside(p.id, [a]), 0)
  assert.match(offer(p), /The finding is to build it/)
  assert.doesNotMatch(offer(p), /decided to take these out/)
  const chose = await make({ direction: { id: 1, way: 1, title: 't', idea: 'i', who: 'w', change: [], remove: ['Voice messages'], at: 1 } as never })
  assert.match(offer(chose), /decided to take these out.*Voice messages/)
  assert.match(buildIt(await get(a)), /also where the text above asks to remove/)
  await findings.setStatus(a, 'accepted'); assert.doesNotMatch(buildIt(await get(a)), /asks to remove/)
})
