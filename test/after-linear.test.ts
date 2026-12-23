import { tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Choices, Project, RunKind, Step, Workflow } from '../server/types.ts'

/** Stands in for Claude: draws designs, picks the last finding, and notes what it was asked and how. */
const fake = join(tmp, 'claude'), asked = join(tmp, 'asked.txt')
writeFileSync(fake, `#!${process.execPath}
const fs=require('fs');let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{fs.appendFileSync(${JSON.stringify(asked)},process.argv.slice(2).join(' ')+'\\n'+s+'\\n=====\\n')
if(s.includes('PLEASE FAIL')){console.log(JSON.stringify({type:'result',errors:['It broke']}));return}
const n=()=>Math.random().toString(36).slice(2,7), ids=[...s.matchAll(/- id (\\d+)/g)].map(m=>+m[1])
const design=()=>({title:'Idea '+n(),idea:'Better',html:'<!doctype html><p>'+n()+'</p>'})
const out=s.startsWith('Choose up to')?{ids:[ids.at(-1),99999],why:'Because'}:s.startsWith('Design two')?{designs:[design(),design()]}:s.startsWith('Design one')?{designs:[design()]}:{headline:'Fine',report:'# Fine',findings:[]}
console.log(JSON.stringify({type:'result',structured_output:out,total_cost_usd:0.01}))})`)
chmodSync(fake, 0o755)
process.env.FACTORY_CLAUDE = fake

const { ballots, defaultConfig, findings, flows, projects, runs, settings } = await import('../server/db.ts')
const { startFlow, cancelFlow } = await import('../server/flows.ts')
const { cast, endRound, handIn, startVote, stopVote, takeNow, winner, wish, retryVote } = await import('../server/vote.ts')
const { cleanSet, sitesIn } = await import('../server/fields.ts')
const { eligible, fill, handedOn } = await import('../server/work.ts')
const { repoOf, sessionUrl } = await import('../server/cloud.ts')
const notify = await import('../server/notify.ts')
const w = await import('../server/workflow.ts')

let n = 0
const make = (workflow: Workflow | null = null): Project => { const p = { id: `q${++n}`, name: 'P', repos: [{ name: 'shop-web', path: join(tmp, 'projects/shop-web') }], paused: false, createdAt: 1, config: { ...defaultConfig(), workflow } }; projects.insert(p); return p }
const job = (kind: RunKind, set?: Choices, more: Partial<Step> = {}): Step => ({ id: kind, type: 'job', kind, title: kind, ...(set && { set }), ...more })
const ask = (id: string): Step => ({ id, type: 'ask', title: id, note: id, looks: 'web' })
const find = (p: Project, title: string, kind: string, severity: 'high' | 'medium' | 'low' = 'high', status = 'accepted') => { const [id] = findings.add(p.id, 0, [{ source: 's', kind, title, detail: 'd', evidence: 'e', suggestion: 's', severity, effort: 'S' }]); findings.setStatus(id, status); return id }
const until = async <T,>(what: () => T | false | null | undefined): Promise<T> => { for (let i = 0; i < 400; i++) { const v = what(); if (v) return v; await new Promise(r => setTimeout(r, 25)) } throw new Error('It never happened') }
const open = (id: number) => until(() => { const b = ballots.get(id)!; return b.status === 'open' && b })
const ids = (l: Workflow['links']) => l.map(x => `${x.from}>${x.to}`)

test('what follows Linear waits for everything before it, and cannot lead back', async () => {
  const flow = w.check({ steps: [ask('a'), ask('b'), ask('c'), ask('d')], links: [{ from: 'start', to: 'a' }, { from: 'start', to: 'b' }, { from: 'linear', to: 'c' }, { from: 'c', to: 'd' }] })
  assert.deepEqual([...w.sides(flow).behind], ['c', 'd'])
  assert.equal(w.connect(flow, { from: 'd', to: 'a' }), flow)
  assert.ok(w.after(flow, 'a').has('d') && !w.after(flow, 'c').has('a'))
  const state = Object.fromEntries(flow.steps.map(s => [s.id, w.waiting()]))
  assert.deepEqual(w.advance(flow, state).start, ['a', 'b'])
  assert.deepEqual(w.advance(flow, { ...state, a: { ...state.a, status: 'done' }, b: { ...state.b, status: 'running' } }).start, [])
  assert.deepEqual(w.advance(flow, { ...state, a: { ...state.a, status: 'done' }, b: { ...state.b, status: 'skipped' } }).start, ['c'])
  const p = make(flow), f = startFlow(p.id, 'manual')
  await until(() => flows.get(f.id)!.status === 'done')
  const order = runs.forProject(p.id).filter(r => r.kind === 'ask').map(r => r.params.step).reverse()
  assert.deepEqual(order.slice(2), ['c', 'd'])
})

test('a decision behind Linear may go back to the start', () => {
  const flow = w.check({ steps: [ask('a'), { id: 'good', type: 'decide', title: 'Good?', by: 'me', answers: ['Yes', 'No'] }], links: [{ from: 'start', to: 'a' }, { from: 'linear', to: 'good' }] })
  const back = w.check(w.connect(flow, { from: 'good', to: 'a', answer: 'No' }))
  assert.equal(back.links.find(l => l.to === 'a' && l.from === 'good')!.back, true)
  assert.deepEqual([...w.sides(back).behind], ['good'])
})

test('the follow-up is added behind Linear in order, and taking a step out keeps the rest connected', () => {
  const s = w.suggest({ surface: 'web', early: false, evidence: true, tiers: [] }).workflow, { workflow } = w.followUp(s)
  assert.deepEqual(ids(w.check(workflow).links.filter(l => !l.back)).slice(-5), ['linear>pick', 'pick>vote', 'vote>fix', 'fix>retest', 'retest>notify'])
  assert.ok(ids(w.removeStep(workflow, 'pick').links).includes('linear>vote'))
  assert.equal(w.lastStep(workflow), w.lastStep(s), 'new steps still go before Linear unless asked')
})

test('a step nobody leads to is kept and does not run', async () => {
  const p = make(w.check({ steps: [ask('a'), ask('alone')], links: [{ from: 'start', to: 'a' }] })), f = startFlow(p.id, 'manual')
  const end = await until(() => { const x = flows.get(f.id)!; return x.status !== 'active' && x })
  assert.deepEqual([end.status, end.state.alone.status], ['done', 'skipped'])
})

test('settings keep only what a step has, in range, and only what differs', () => {
  const ux = { type: 'job', kind: 'ux' } as const
  assert.deepEqual(cleanSet(ux, { sources: ['Mobbin', 'Nope'], sites: 'linear.app, http://localhost:3000\njavascript:alert(1) 10.0.0.1', most: 999, model: '--danger', agent: 'nobody', effort: 'endless', keepDays: 30, evil: 1 }), { sources: ['Mobbin'], sites: 'https://linear.app', most: 20 })
  assert.equal(cleanSet(ux, { sources: ['X', 'Web', 'Dribbble', 'Mobbin'] }), undefined)
  assert.deepEqual(sitesIn('stripe.com/pricing foo'), ['https://stripe.com/pricing'])
  assert.equal(w.check({ steps: [{ ...job('index'), set: { model: 'opus' } }], links: [{ from: 'start', to: 'index' }] }).steps[0].set, undefined)
})

test('places are kept only for nodes that exist', () => {
  const flow = w.check({ steps: [ask('a')], links: [{ from: 'start', to: 'a' }] })
  assert.deepEqual(w.checkPlaces({ a: { x: 1.4, y: 1e9 }, gone: { x: 1, y: 1 }, linear: { x: 5, y: 'no' } }, flow), { a: { x: 1, y: 20000 } })
  assert.equal(w.checkPlaces(null, flow), null)
})

test('picking follows its settings, and leaves out what is done, dropped or already tried', async () => {
  const p = make(), bug = find(p, 'Bug', 'bug', 'medium'), ui = find(p, 'Look', 'ui', 'high'), low = find(p, 'Small', 'ux', 'low'), fresh = find(p, 'New', 'bug', 'high', 'new')
  find(p, 'Gone', 'bug', 'high', 'dismissed')
  const tried = find(p, 'Tried', 'bug'); findings.setFix(tried, { result: 'too_big', branch: '', prs: [], title: '', summary: '', where: '', checks: [], retest: null, error: null, runId: 1, at: 1 })
  assert.deepEqual(eligible(p.id, 'pick').map(f => f.id), [ui, bug, low])
  assert.deepEqual(eligible(p.id, 'pick', { least: 'medium', kinds: ['bug'] }).map(f => f.id), [bug])
  assert.ok(eligible(p.id, 'pick', { from: 'open' }).some(f => f.id === fresh))
  assert.deepEqual(eligible(p.id, 'pick', { from: 'linear' }), [])
  findings.setLinear(bug, { id: 'x', identifier: 'A-1', state: 'Todo' })
  assert.deepEqual(eligible(p.id, 'pick', { from: 'linear', state: 'todo' }).map(f => f.id), [bug])
  const flow = make(w.check({ steps: [job('pick', { by: 'claude', most: 2 }), job('notify', { message: '{project}\n{picked}\n{pulls}\nSee {link}' })], links: [{ from: 'linear', to: 'pick' }, { from: 'pick', to: 'notify' }] }))
  find(flow, 'One', 'bug', 'high'); const two = find(flow, 'Two', 'bug', 'low')
  const f = startFlow(flow.id, 'manual'), end = await until(() => { const x = flows.get(f.id)!; return x.status !== 'active' && x })
  assert.equal(end.status, 'done')
  assert.deepEqual(runs.latest(flow.id, 'pick')!.output.ids, [two], 'an id Claude made up is left out')
  assert.equal(notify.sent.at(-1)!.text, `P\nPicked:\n- Two\nSee ${notify.linkTo(`p/${flow.id}`)}`)
  assert.equal(fill('{pulls}\nHello', flow.id, null), 'Hello')
})

test('two designs at a time until the limit, and the winner is ready to be built', async () => {
  const p = make(), id = find(p, 'Ugly page', 'ui'), b = startVote(findings.get(id)!, { set: { designs: 3 } })
  assert.equal(startVote(findings.get(id)!).id, b.id, 'one vote for one finding')
  let now = await open(b.id)
  assert.deepEqual(now.rounds[0].pair, [1, 2])
  assert.ok(existsSync(join(tmp, 'data/ballots', String(b.id), '2.html')))
  assert.throws(() => cast(b.id, 'me', 7, ''), /not in this round/)
  cast(b.id, 'me', 2, 'calmer')
  now = await open(b.id)
  assert.deepEqual([now.champion, now.rounds[1].pair], [2, [2, 3]])
  assert.match((await import('node:fs')).readFileSync(asked, 'utf8'), /calmer/)
  const end = cast(b.id, 'me', 3, '')
  assert.deepEqual([end.status, end.champion], ['decided', 3])
  assert.equal(winner(id)!.candidate.id, 3)
  assert.throws(() => cast(b.id, 'me', 3, ''), /over/)
})

test('neither, own proposals, wishes and an early choice', async () => {
  const p = make(), b = startVote(findings.get(find(p, 'Hard to read', 'ux'))!, { set: { designs: 2 } })
  await open(b.id)
  cast(b.id, 'me', 'neither', 'bigger text')
  let now = await open(b.id)
  assert.deepEqual([now.candidates.length, now.rounds[1].pair], [4, [3, 4]])
  assert.throws(() => handIn(b.id, 'me', { picture: 'data:image/png;base64,AAAA' }), /PNG, JPEG or WebP/)
  assert.throws(() => handIn(b.id, 'me', {}), /Describe/)
  handIn(b.id, 'me', { idea: 'One big button', picture: Buffer.from('89504e470d0a1a0a00', 'hex').toString('base64') })
  now = cast(b.id, 'me', 4, '')
  assert.deepEqual([now.status, now.rounds.at(-1)!.pair, now.candidates[4].file], ['open', [4, 5], '5.png'])
  wish(b.id, 'me', 'With a picture')
  cast(b.id, 'me', 5, '')
  now = await open(b.id)
  assert.deepEqual(now.rounds.at(-1)!.pair, [5, 6])
  assert.equal(takeNow(b.id, 5).champion, 5)
})

test('several people: the round waits for all, or is ended by hand, and a tie keeps the one before', async () => {
  settings.set({ voters: [{ id: 'me', name: 'Me' }, { id: 'ana', name: 'Ana' }] })
  try {
    const b = startVote(findings.get(find(make(), 'Busy page', 'ui'))!, { set: { designs: 2 } })
    await open(b.id)
    assert.throws(() => cast(b.id, 'stranger', 1, ''), /who is voting/)
    assert.throws(() => endRound(b.id), /Nobody/)
    cast(b.id, 'me', 2, ''); assert.equal(ballots.get(b.id)!.status, 'open')
    assert.equal(cast(b.id, 'ana', 1, '').champion, 1)
    const c = startVote(findings.get(find(make(), 'Busy page two', 'ui'))!, { set: { designs: 2 } })
    await open(c.id); cast(c.id, 'me', 2, '')
    assert.equal(endRound(c.id).champion, 2)
  } finally { settings.set({ voters: [{ id: 'me', name: 'Me' }] }) }
})

test('a drawing that fails leaves the vote stuck, and it can be tried again or stopped', async () => {
  const f = find(make(), 'PLEASE FAIL', 'ui'), b = startVote(findings.get(f)!)
  const now = await until(() => { const x = ballots.get(b.id)!; return x.status === 'stuck' && x })
  assert.equal(now.error, 'It broke')
  assert.equal(retryVote(b.id).status, 'making')
  assert.equal(stopVote(b.id).status, 'stopped')
  assert.equal(ballots.forFinding(f), null)
})

test('a workflow waits for its votes, and only chosen designs are handed on', async () => {
  const p = make(w.check({ steps: [job('pick', { most: 5 }), job('vote', { designs: 2 }), ask('then')], links: [{ from: 'linear', to: 'pick' }, { from: 'pick', to: 'vote' }, { from: 'vote', to: 'then' }] }))
  const a = find(p, 'Look A', 'ui'), z = find(p, 'Look Z', 'ux'), bug = find(p, 'A bug', 'bug')
  const f = startFlow(p.id, 'manual'), votes = await until(() => { const v = ballots.ofStep(f.id, 'vote'); return v.length === 2 && v.every(b => b.status === 'open') && v })
  assert.equal(flows.get(f.id)!.state.vote.status, 'asking')
  const mine = (id: number) => votes.find(b => b.findingId === id)!.id
  cast(mine(a), 'me', 1, ''); assert.equal(flows.get(f.id)!.state.vote.status, 'asking')
  stopVote(mine(z))
  const end = await until(() => { const x = flows.get(f.id)!; return x.status === 'done' && x })
  assert.match(end.state.vote.why!, /1 design chosen/)
  const build = { ...end, workflow: { steps: [...end.workflow.steps, job('fix')], links: [...end.workflow.links, { from: 'vote', to: 'fix' }] } }
  assert.deepEqual(handedOn(build, job('fix')).map(x => x.id).sort(), [a, bug].sort())
  assert.equal(runs.forProject(p.id).filter(r => r.kind === 'fix').length, 0, 'the vote itself builds nothing inside a workflow')
})

test('stopping the workflow stops its votes', async () => {
  const p = make(w.check({ steps: [job('vote')], links: [{ from: 'linear', to: 'vote' }] })), id = find(p, 'Look', 'ui'), f = startFlow(p.id, 'manual')
  await until(() => ballots.forFinding(id)?.status === 'open')
  cancelFlow(f.id)
  assert.equal(ballots.forFinding(id), null)
})

test('messages go only to addresses of the right kind, and say what went wrong', async () => {
  assert.throws(() => notify.checkAddress('slack', 'https://evil.example/hooks.slack.com/services/x'), /hooks.slack.com/)
  assert.throws(() => notify.checkAddress('webhook', 'http://example.com/x'), /https/)
  let got = '', answer = 200
  const server = createServer((q, r) => { got = ''; q.on('data', d => got += d).on('end', () => { r.statusCode = answer; r.end() }) })
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
  try {
    const c = await notify.addConnection({ name: 'Mine', type: 'webhook', url: `http://127.0.0.1:${(server.address() as any).port}/hook` })
    await notify.send(c.id, 'T', 'Hello'); assert.equal(JSON.parse(got).text, 'Hello')
    answer = 500; await assert.rejects(notify.send(c.id, 'T', 'x'), /Mine did not take the message \(it answered 500\)/)
    assert.ok(!JSON.stringify(settings.get()).includes('/hook'), 'the address is not in the database')
    await notify.removeConnection(c.id); await assert.rejects(notify.send(c.id, 'T', 'x'), /removed/)
  } finally { server.close() }
})

test('a cloud session is recognised in what the command says, and the repository by the files named', () => {
  assert.equal(sessionUrl('Created: https://claude.ai/code/session_01ABCdef99 ok'), 'https://claude.ai/code/session_01ABCdef99')
  assert.equal(sessionUrl('id session_01ABCdef99'), 'https://claude.ai/code/session_01ABCdef99')
  assert.equal(sessionUrl('Please run /login'), null)
  const dir = (n: string) => { mkdirSync(join(tmp, n, 'src'), { recursive: true }); return { repo: { name: n, path: `/x/${n}` }, dir: join(tmp, n), github: `o/${n}`, base: 'main' } }
  const web = dir('web'), api = dir('api'); writeFileSync(join(api.dir, 'src/pay.ts'), '')
  const f = (evidence: string) => ({ evidence, detail: '', proof: null }) as any
  assert.equal(repoOf(f('src/pay.ts:12'), [web, api], '/x/web').repo.name, 'api')
  assert.equal(repoOf(f('Home page, 1.jpg'), [api, web], '/x/web').repo.name, 'web')
})
