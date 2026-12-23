import { tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Persona, Project, Run, Step } from '../server/types.ts'

/** Stands in for Claude. Everybody wants to bring in two friends; the prompt says who is asked. */
const fake = join(tmp, 'claude-guests'), asked = join(tmp, 'asked-guests.txt')
writeFileSync(fake, `#!${process.execPath}
const fs=require('fs'),http=require('http');let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{
const url=/"FACTORY_URL":"([^"]+)"/.exec(process.argv.join(' ').replace(/\\\\"/g,'"'))?.[1]
fs.appendFileSync(${JSON.stringify(asked)},JSON.stringify({s})+'\\n')
const friend=n=>({reason:'refer',name:n,role:'Friend',context:'c',goal:'Try it',device:'mobile',patience:'low',how:'link',link:'https://shop.example.com/register?ref=ABC',way:'Settings, Referrals',said:'Have a look'})
const out={outcome:s.includes('sent you here')&&s.includes('PLEASE FAIL')?undefined:'achieved',story:'s',wouldReturn:true,wouldPay:'w',liked:[],steps:[],complaints:[],findings:[],broughtIn:[friend('Ana'),friend('Bo')],arrival:{result:'worked',saw:'A greeting'}}
if(s.includes('sent you here')&&s.includes('PLEASE FAIL'))return console.log(JSON.stringify({type:'result',errors:['It broke']}))
console.log(JSON.stringify({type:'result',structured_output:out,total_cost_usd:0.01}))})`)
chmodSync(fake, 0o755)
process.env.FACTORY_CLAUDE = fake

const { admit, cameWith, pathOf, realAddresses, REASONS } = await import('../server/guests.ts')
const { cleanSet } = await import('../server/fields.ts')
const { defaultConfig, flows, projects, runs, settings } = await import('../server/db.ts')
const { cancel, enqueue, next, startPersonas } = await import('../server/queue.ts')
const { startFlow } = await import('../server/flows.ts')
const w = await import('../server/workflow.ts')

const repo = join(tmp, 'projects/guest-app'); mkdirSync(join(repo, '.git'), { recursive: true })
writeFileSync(join(repo, 'dev.js'), "require('http').createServer((q,r)=>r.end('ok')).listen(process.env.PORT,'127.0.0.1',()=>console.log('ready on http://127.0.0.1:'+process.env.PORT))")
const person = (id: string, more: Partial<Persona> = {}): Persona => ({ id, name: id, role: 'Buyer', context: 'c', goal: 'g', device: 'desktop', patience: 'low', ...more })
let n = 0
function make(personas: Persona[], set?: Step['set']): Project {
  const p = { id: `g${++n}`, name: 'P', repos: [{ name: 'guest-app', path: repo }], paused: false, createdAt: 1, config: { ...defaultConfig(), personas, devCommand: 'node dev.js', devRepo: repo, workflow: w.check({ steps: [{ id: 'people', type: 'job', kind: 'persona', title: 'People', ...(set && { set }) }], links: [{ from: 'start', to: 'people' }] }) } }
  projects.insert(p)
  const a = runs.insert(p.id, 'analyse', 'manual', {}); runs.finish(a.id, 'done', { output: { oneLiner: 'A shop', surface: 'web', features: [], risks: [] } })
  return p
}
const visits = (p: Project) => runs.forProject(p.id).filter(r => r.kind === 'persona').sort((a, b) => a.id - b.id)
const until = async (ok: () => boolean) => { for (let i = 0; i < 800; i++) { if (ok()) return; await new Promise(r => setTimeout(r, 25)) } throw new Error('It never ended') }
const over = (r: Run) => !['queued', 'running'].includes(r.status)
const prompts = () => readFileSync(asked, 'utf8').trim().split('\n').map(l => JSON.parse(l).s as string)
const urlOf = (r: Run) => runs.get(r.id)!.output.url as string

const host = { run: 7, name: 'Maja' }, want = { reason: 'refer', name: 'Ana', role: 'Friend', context: 'c', goal: 'Try it', device: 'mobile', patience: 'low', how: 'link', link: 'https://real.shop.com/join?ref=A#x', way: 'w', said: 's' }
const let1 = (asked: unknown, o: object = {}) => admit(asked, { host, people: [person('eva', { name: 'Eva' })], reasons: Object.keys(REASONS), most: 2, home: 'http://localhost:5000', ...o })

test('a link always leads to the test copy, wherever it points', () => {
  assert.equal(pathOf('https://real.shop.com/join?ref=A#x', 'http://localhost:5000'), '/join?ref=A#x')
  assert.equal(pathOf('/join', 'http://localhost:5000'), '/join')
  assert.equal(pathOf('mailto:a@b.com', 'http://localhost:5000'), null)
  assert.equal(pathOf('', 'http://localhost:5000'), null)
})

test('only what fits comes in, and never more than allowed', () => {
  assert.deepEqual(let1([want, want, want]).map(g => g.who.id), ['guest-7-1', 'guest-7-2'])
  assert.equal(let1([want], { most: 0 }).length, 0)
  assert.equal(let1([want], { reasons: ['team'] }).length, 0)
  assert.equal(let1([{ ...want, reason: 'toString' }, null, 'x', { ...want, goal: '' }]).length, 0)
  assert.equal(let1('nonsense').length, 0)
  assert.equal(let1([{ ...want, sameAs: 'eva' }])[0].who.name, 'Eva')
  assert.equal(let1([{ ...want, link: '' }])[0].how, 'none')
  assert.equal(let1([{ ...want, how: 'email', email: 'Ana@Example.com' }])[0].email, 'ana@example.com')
  assert.equal(let1([{ ...want, how: 'email', email: 'ana@gmail.com' }])[0].email, undefined)
})

test('addresses of real people are told apart from made-up ones', () => {
  assert.deepEqual(realAddresses('a@example.com, b@mail.example.org c@x.test d@shop.invalid'), [])
  assert.deepEqual(realAddresses('a@example.com and ana@gmail.com; b@notexample.com'), ['ana@gmail.com', 'b@notexample.com'])
})

test('the settings of the step are kept within their limits', () => {
  const s = (raw: object) => cleanSet({ type: 'job', kind: 'persona' }, raw)
  assert.deepEqual(s({ guests: 0, each: 3, reasons: ['refer', 'nope'] }), { guests: 0, each: 3, reasons: ['refer'] })
  assert.equal((s({ guests: 99 })?.guests ?? 10) as number <= 10, true)
})

test('a guest goes before others who wait, and is counted with the visits it came with', () => {
  const r = (id: number, params: object): Run => ({ id, projectId: 'x', params }) as Run
  const g = r(2, { batch: 1, guest: { by: 9 } })
  assert.equal(next([r(1, {}), g], [], 2)?.id, 2)
  assert.equal(next([g], [r(3, {})], 2), null)
  assert.deepEqual(cameWith(r(5, { batch: 1 }), [g, r(3, { batch: 1 }), r(4, { batch: 2, guest: { by: 8 } })]).map(x => x.id), [2])
  assert.deepEqual(cameWith(r(9, {}), [g]).map(x => x.id), [2])
})

test('a persona brings somebody into the same copy, the step waits for them, and the copy is closed', { timeout: 60_000 }, async () => {
  const p = make([person('maja'), person('luka'), person('tine')])
  const f = startFlow(p.id, 'manual')
  await until(() => flows.get(f.id)!.status !== 'active')
  const all = visits(p), guests = all.filter(r => r.params.guest)
  assert.equal(flows.get(f.id)!.status, 'done')
  // One each, and two in all, although everybody asked for two.
  assert.equal(all.length, 5); assert.equal(guests.length, 2)
  assert.ok(guests.every(r => r.status === 'done' && flows.get(f.id)!.state.people.runs.includes(r.id)))
  assert.equal(urlOf(guests[0]), urlOf(runs.get(guests[0].params.guest!.by)!))
  assert.equal(guests[0].output.guests, undefined)
  const told = prompts().filter(s => s.includes('sent you here'))
  assert.equal(told.length, 2); assert.match(told[0], /\/register\?ref=ABC/); assert.doesNotMatch(told[0], /shop\.example\.com|You may bring in/)
  await new Promise(r => setTimeout(r, 600))
  for (const r of all) await assert.rejects(fetch(urlOf(r)), 'a copy still runs')
})

test('nobody comes when it is turned off, or once the weekly limit is reached', { timeout: 60_000 }, async () => {
  const off = make([person('maja')], { guests: 0 }), f = startFlow(off.id, 'manual')
  await until(() => flows.get(f.id)!.status !== 'active')
  assert.equal(visits(off).length, 1)
  const usage = settings.usage(); settings.setUsage({ ...usage, sevenDay: 0.9, sevenDayResetsAt: Date.now() / 1000 + 9e4 })
  const p = make([person('maja')]); startPersonas(p, 'manual')
  await until(() => visits(p).length > 0 && visits(p).every(over))
  settings.setUsage(usage)
  assert.equal(visits(p).length, 1); assert.equal(visits(p)[0].output.guests.length, 1)
  await new Promise(r => setTimeout(r, 600))
  await assert.rejects(fetch(urlOf(visits(p)[0])))
})

test('a guest who fails does not fail the step, and a guest without a copy says why', { timeout: 60_000 }, async () => {
  const p = make([person('maja', { goal: 'g' })]); projects.update(p.id, { config: { workflow: w.check({ steps: [{ id: 'people', type: 'job', kind: 'persona', title: 'People', note: 'PLEASE FAIL', times: 2 }], links: [{ from: 'start', to: 'people' }] }) } as any })
  const f = startFlow(p.id, 'manual')
  await until(() => flows.get(f.id)!.status !== 'active')
  assert.equal(flows.get(f.id)!.status, 'done')
  assert.deepEqual(visits(p).map(r => `${r.params.guest ? 'guest' : 'own'} ${r.status}`), ['own done', 'guest failed', 'own done', 'guest failed'])
  const late = enqueue(p.id, 'persona', 'manual', { personaId: 'guest-1-1', guest: visits(p)[1].params.guest })
  await until(() => over(runs.get(late.id)!))
  assert.match(runs.get(late.id)!.error!, /is gone\. Send maja again/)
})

test('cancelling the guest closes the copy', { timeout: 60_000 }, async () => {
  const p = make([person('maja')]); startPersonas(p, 'manual')
  await until(() => visits(p).some(r => r.params.guest))
  const g = visits(p).find(r => r.params.guest)!, url = await (async () => { await until(() => over(runs.get(g.params.guest!.by)!)); return urlOf(runs.get(g.params.guest!.by)!) })()
  cancel(g.id)
  await until(() => over(runs.get(g.id)!)); await new Promise(r => setTimeout(r, 800))
  await assert.rejects(fetch(url))
})
