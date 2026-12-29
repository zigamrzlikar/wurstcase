import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fakeCli, tmp } from './setup.ts'

const said = join(tmp, 'competitors-prompt.txt'), schema = join(tmp, 'competitors-schema.json')
const rival = (name: string, url: string, foundBy: string) => ({ name, url, summary: 's', audience: 'a', pricing: 'Free', strengths: [], weaknesses: [], sources: [url], why: `Why ${name}`, foundBy })
const answer = { market: 'm', competitors: [rival('Alpha', 'https://alpha.example', 'order tools for shops'), rival('Beta (US)', 'https://beta.example/us', 'a search nobody made'), rival('Gamma', 'https://gamma.example', 'none')],
  leftOut: [{ name: 'Delta', url: 'https://delta.example', why: 'Closed down', foundBy: 'Order tools for shops' }, { name: 'alpha', url: 'https://alpha.example', why: 'Listed twice', foundBy: 'none' }],
  tableStakes: [{ feature: 'Export', have: 'no', rivals: ['Alpha', 'Beta'] }], gaps: [], advantage: 'x', findings: [] }
fakeCli('CLAUDE', `
const args = process.argv.slice(2)
if (args[0] === 'auth') { console.log(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', subscriptionType: 'max' })); process.exit() }
let text = ''; process.stdin.on('data', d => text += d).on('end', () => {
  require('fs').writeFileSync(${JSON.stringify(said)}, text); require('fs').writeFileSync(${JSON.stringify(schema)}, args[args.indexOf('--json-schema') + 1])
  const use = (name, input) => console.log(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } }))
  use('WebSearch', { query: 'order tools for shops' }); use('WebSearch', { query: 'order tools for shops' }); use('WebFetch', { url: 'https://alpha.example/pricing' })
  console.log(JSON.stringify({ type: 'result', total_cost_usd: 0, structured_output: ${JSON.stringify(answer)} }))
})`)

const { choose, kept, readRival, sameRival, sayOf, trailOf } = await import('../server/rivals.ts')
const { defaultConfig, projects, runs } = await import('../server/db.ts')
const { STAGES, latest } = await import('../server/stages.ts')

test('one product is recognised under small differences, and two products of one company stay apart', () => {
  assert.ok(sameRival({ name: 'Beta' }, { name: 'beta (US)' }))
  assert.ok(sameRival({ name: 'Alpha', url: 'https://alpha.example' }, { name: 'Alpha Orders', url: 'https://www.alpha.example/' }))
  assert.ok(sameRival({ name: 'alpha.example', url: 'https://alpha.example' }, { name: 'The Alpha Shop', url: 'https://alpha.example/en' }))
  assert.ok(!sameRival({ name: 'Big Planner', url: 'https://big.example' }, { name: 'Big Notes', url: 'https://big.example' }))
  assert.ok(!sameRival({ name: 'One', url: 'https://store.example/app/1' }, { name: 'Two', url: 'https://store.example/app/2' }))
  assert.ok(!sameRival({ name: 'Row' }, { name: 'Rowkeeper' }))
})
test('a typed name or address becomes one product, and nothing else gets in', () => {
  assert.deepEqual(readRival({ name: ' Alpha\n Orders ' }), { name: 'Alpha Orders', url: '' })
  assert.deepEqual(readRival({ name: 'www.alpha.example' }), { name: 'alpha.example', url: 'https://www.alpha.example' })
  assert.deepEqual(readRival({ name: 'Alpha', url: 'javascript:alert(1)' }), { name: 'Alpha', url: '' })
  assert.equal(readRival({ name: ' ! ' }), null); assert.equal(readRival(null), null)
})
test('a product has one choice, it can be taken back, and a rejection wins over the set-up', () => {
  const alpha = { name: 'Alpha', url: '' }, a = choose([], alpha, 'in', 1), b = choose(a, alpha, 'out', 2)
  assert.equal(sayOf(a, alpha), 'in'); assert.deepEqual(b, [{ ...alpha, say: 'out', at: 2 }]); assert.deepEqual(choose(b, alpha, null), [])
  assert.deepEqual(kept(a, 'alpha, Beta').map(x => x.name), ['Alpha', 'Beta']); assert.deepEqual(kept(b, 'Alpha, Beta').map(x => x.name), ['Beta'])
})
test('an older run shows its searches, and says that it wrote down nothing else', () => {
  const t = trailOf({ competitors: [{ name: 'Alpha' }] }, [{ type: 'step', text: 'WebSearch shops' }, { type: 'note', text: 'WebSearch in a note' }, { type: 'step', text: 'WebFetch https://alpha.example' }])
  assert.deepEqual([t.searches, t.pages, t.leftOut, t.start], [['shops'], ['https://alpha.example'], null, null])
})
test('a run keeps what you chose, leaves out what you rejected, and only cites searches it made', async () => {
  const p = { id: 'found', name: 'Secret', repos: [], paused: false, createdAt: 1, config: { ...defaultConfig(), rivals: choose(choose([], { name: 'Beta', url: '' }, 'out'), { name: 'Omega', url: 'https://omega.example' }, 'in') } }
  await projects.insert(p)
  const read = await runs.insert('found', 'analyse', 'manual', {}); await runs.finish(read.id, 'done', { output: { category: 'Shops', oneLiner: 'Sells', audience: ['Bakers'], features: [{ name: 'Order', state: 'working' }] } })
  const run = await runs.insert('found', 'competitors', 'manual', { set: { most: 1, include: 'Gamma' } })
  const { output: o } = await STAGES.competitors({ run, project: p, signal: new AbortController().signal, log: () => {} })
  const { readFileSync } = await import('node:fs'), prompt = readFileSync(said, 'utf8')
  assert.match(prompt, /Always include these: Omega \(https:\/\/omega\.example\), Gamma/); assert.match(prompt, /rejected these.*: Beta\n/); assert.doesNotMatch(prompt, /Secret/)
  assert.equal(JSON.parse(readFileSync(schema, 'utf8')).properties.competitors.maxItems, 2)
  assert.deepEqual(o.competitors.map((c: any) => [c.name, c.by, c.foundBy]), [['Alpha', 'agent', 'order tools for shops'], ['Gamma', 'you', undefined]])
  assert.deepEqual(o.leftOut.map((c: any) => [c.name, c.by, c.foundBy]), [['Beta (US)', 'you', undefined], ['Delta', 'agent', 'order tools for shops']])
  assert.deepEqual(o.tableStakes[0].rivals, ['Alpha']); assert.deepEqual(o.missing, ['Omega']); assert.equal(o.start.category, 'Shops')
  await runs.finish(run.id, 'done', { output: o })
  const now = (await projects.update('found', { config: { rivals: choose([], { name: 'Alpha', url: '' }, 'out') } }))!
  assert.deepEqual((await latest(now, 'competitors')).competitors.map((c: any) => c.name), ['Gamma'], 'later steps leave it out at once')
  assert.equal((await runs.get(run.id))!.output.competitors.length, 2, 'the report itself stays as it was')
})
test('the page can add, reject and take back, up to what one run can compare', async () => {
  const { server } = await import('../server/index.ts'), { PORT } = await import('../server/config.ts'), { request } = await import('node:http')
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r)); test.after(() => { server.close(); server.closeAllConnections() })
  await projects.insert({ id: 'asked', name: 'Asked', repos: [{ name: 'a', path: tmp }], paused: false, createdAt: 1, config: defaultConfig() })
  const post = (body: unknown) => new Promise<number>((ok, no) => { const q = request({ port: (server.address() as any).port, method: 'POST', path: '/api/projects/asked/rivals', headers: { host: `localhost:${PORT}`, 'content-type': 'application/json' } }, res => { res.resume(); ok(res.statusCode!) }); q.on('error', no).end(JSON.stringify(body)) })
  const now = async () => (await projects.get('asked'))!.config.rivals.map(r => `${r.name} ${r.say}`)
  assert.equal(await post({ name: 'Alpha', say: 'in' }), 200); assert.equal(await post({ name: 'Beta', say: 'out' }), 200); assert.deepEqual(await now(), ['Alpha in', 'Beta out'])
  assert.equal(await post({ name: 'alpha', say: null }), 200); assert.deepEqual(await now(), ['Beta out'])
  assert.equal(await post({ name: ' ', say: 'in' }), 400)
  for (let i = 0; i < 12; i++) assert.equal(await post({ name: `Shop ${i}`, say: 'in' }), 200)
  assert.equal(await post({ name: 'One more', say: 'in' }), 400); assert.equal((await now()).length, 13)
})
