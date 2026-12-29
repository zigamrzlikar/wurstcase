import { fakeCli, tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { after, test } from 'node:test'

// Stands in for OpenAI. It notes what it was asked, and answers with the first picture it got, or as `turn` says.
const KEY = 'sk-test-0123456789abcdefghij', calls: any[] = []
let turn: ((n: number) => [number, object, Record<string, string>?] | null) = () => null
const server = createServer((req, res) => {
  let s = ''; req.on('data', d => { s += d }).on('end', () => {
    const say = (code: number, o: object, head = {}) => res.writeHead(code, { 'content-type': 'application/json', ...head }).end(JSON.stringify(o))
    if (req.headers.authorization !== `Bearer ${KEY}`) return say(401, { error: { message: `Incorrect API key provided: ${req.headers.authorization}` } })
    if (req.method === 'GET') return say(200, { id: 'x' })
    const b = JSON.parse(s); calls.push(b)
    const other = turn(calls.length); if (other) return say(...other)
    say(200, { data: [{ b64_json: b.images[0].image_url.split(',')[1] }], usage: { input_tokens_details: { text_tokens: 1000, image_tokens: 1000 }, output_tokens: 1000 } })
  })
})
await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
process.env.FACTORY_OPENAI_API = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
process.env.CODEX_HOME = join(tmp, 'codex home')

// Stands in for Codex. It leaves its picture where the real one does.
const codex = join(tmp, 'fake codex.cjs'), codexSaw = join(tmp, 'codex.json')
writeFileSync(codex, `const fs=require('fs'),path=require('path'),a=process.argv.slice(2);if(a[0]==='login'){console.log('Logged in using ChatGPT');process.exit()}
let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const i=a.indexOf('-i'),say=o=>console.log(JSON.stringify(o));fs.writeFileSync(${JSON.stringify(codexSaw)},JSON.stringify({args:a,prompt:s}))
say({type:'thread.started',thread_id:'t-1'})
if(s.includes('USED UP')){say({type:'turn.failed',error:{message:"You've hit your usage limit"}});process.exit(1)}
const d=path.join(process.env.CODEX_HOME,'generated_images','t-1');fs.mkdirSync(d,{recursive:true});fs.copyFileSync(a[i+1],path.join(d,'c.png'));say({type:'turn.completed'})})`)

const html = '<body><a href="2.html">Next</a></body>'
fakeCli('CLAUDE', `let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const d=t=>({title:t,idea:'Better',html:${JSON.stringify(html)}})
console.log(JSON.stringify({type:'result',structured_output:s.startsWith('Design two')?{designs:[d('A'),d('B')]}:{designs:[d('C')]},total_cost_usd:0.01}))})`)
const { ballots, defaultConfig, directions, findings, projects, runs, settings } = await import('../server/db.ts')
const { askPictures, ballotDir, nowOf, startVote } = await import('../server/vote.ts')
const review = await import('../server/direction.ts')
const until = async <T,>(what: () => T): Promise<Exclude<Awaited<T>, false | null | undefined>> => { for (let i = 0; i < 400; i++) { const v = await what(); if (v) return v as never; await new Promise(r => setTimeout(r, 25)) } throw new Error('It never happened') }
const make = (id: string) => projects.insert({ id, name: 'P', repos: [{ name: 'shop-web', path: join(tmp, 'projects/shop-web') }], paused: false, createdAt: 1, config: { ...defaultConfig(), workflow: null } } as never)
const { accountOf } = await import('../server/agents/index.ts')
const { clean, dropKey, hang, painting, render, sizeFor, sizeOf, stills, storeKey } = await import('../server/render.ts')
after(() => server.close())

const page = '<!doctype html><body style="margin:0"><h1>Bread</h1><a href="2.html" style="position:absolute;left:0;top:400px;width:640px;height:80px">Buy  it</a><script>document.body.innerHTML="ran"</script><img src="https://evil.example/x.png"></body>'
const go = (more: object = {}, pages = [{ html: page, about: 'A shop' }]) => { const log: string[] = []; return render(pages, { device: 'desktop', signal: new AbortController().signal, log: (_, t) => log.push(t), ...more }).then(r => ({ ...r, log })) }

test('the size fits the page and what the model can make', () => {
  for (const [w, h] of [[1280, 800], [390, 844], [390, 1131], [1280, 3712], [1280, 2400]]) {
    const [a, b] = sizeFor(w, h)
    assert.ok(a % 16 === 0 && b % 16 === 0 && a * b >= 655_360 && a * b <= 8_294_400 && Math.max(a, b) <= 3840 && Math.max(a, b) / Math.min(a, b) <= 3, `${w}x${h} became ${a}x${b}`)
    assert.ok(Math.abs(a / b - w / h) / (w / h) < .03)
  }
})
test('a still runs nothing, loads nothing, and knows where its links are', async () => {
  const [s] = await stills([page], 'desktop')
  assert.deepEqual([s.width, s.height, s.spots], [1280, 800, [{ to: 2, says: 'Buy it', x: 0, y: .5, w: .5, h: .1 }]])
  const [long] = await stills(['<body style="margin:0"><div style="height:9000px">x</div></body>'], 'mobile', true)
  assert.equal(long.height, 1131)
})
test('without a key or Codex the drawing stays, and it says why', async () => {
  const r = await go()
  assert.deepEqual([r.made, r.cost, (await painting()).by], [[null], 0, null]); assert.match(r.why!, /OpenAI key/)
})
test('a wrong key is refused and never repeated', async () => {
  await assert.rejects(storeKey('hello'), /sk-/)
  await assert.rejects(storeKey('sk-wrong-0123456789abcdef'), e => !/sk-wrong/.test((e as Error).message) && /does not accept/.test((e as Error).message))
  assert.equal((await painting()).key, false)
  assert.equal(clean('Incorrect API key provided: sk-abc***xyz. Look'), 'Incorrect API key provided: your key Look')
})
test('Codex makes them on your plan when there is no key', async () => {
  process.env.FACTORY_CODEX = codex; await accountOf('codex', true)
  assert.equal((await painting()).by, 'codex')
  const r = await go(), saw = JSON.parse(readFileSync(codexSaw, 'utf8'))
  assert.deepEqual([r.why, r.cost, r.made[0]?.type], [null, 0, 'png'])
  assert.ok(saw.args.includes('features.image_generation=true') && !existsSync(join(process.env.CODEX_HOME!, 'generated_images/t-1')))
  const out = await go({}, [1, 2, 3, 4, 5].map(() => ({ html: page, about: 'USED UP' })))
  assert.match(out.why!, /usage limit/); assert.ok(out.made.every(x => !x))
})
test('with a key OpenAI makes them, and the key stays out of what is said', async () => {
  await storeKey(` ${KEY} `)
  const p = await painting(); assert.equal(p.by, 'openai'); assert.ok(!JSON.stringify(p).includes(KEY))
  const r = await go(), b = calls.at(-1)
  assert.deepEqual([b.size, b.quality, b.store, b.images.length], ['1920x1200', 'medium', false, 1], 'only the drawing is sent')
  assert.match(b.prompt, /colours of the drawing are final/)
  assert.ok(Math.abs(r.cost - .043) < 1e-9 && !JSON.stringify(r.log).includes(KEY))
  const dir = join(tmp, 'hung'); mkdirSync(dir)
  assert.deepEqual((await hang('ballots/77', 4, r.made[0]))!.file, '4-real.png'); assert.ok(existsSync(join(process.env.FACTORY_DATA!, 'ballots/77/4-real.png')))
})
test('a change to a screen is painted into its real screenshot', async () => {
  const jpeg = (w: number, h: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, ...Array(12).fill(0)])
  const shot = join(tmp, '15.jpg'), now = (more: object = {}) => ({ html: page, about: 'A shop', now: { shot, changes: ['The button turns plain'], sketch: false, ...more } })
  writeFileSync(shot, jpeg(1360, 860)); assert.deepEqual(sizeOf(readFileSync(shot)), [1360, 860]); assert.equal(sizeOf(Buffer.from('not one')), null)
  await go({}, [now()]); let b = calls.at(-1)
  assert.deepEqual([b.images.length, b.images[0].image_url.slice(0, 15), b.size], [1, 'data:image/jpeg', sizeFor(1360, 860).join('x')], 'the drawing stays out when only the look changes')
  assert.match(b.prompt, /real screenshot of a web product[^]*- The button turns plain/)
  await go({}, [now({ sketch: true })]); b = calls.at(-1)
  assert.deepEqual(b.images.map((x: any) => x.image_url.slice(5, 14)), ['image/jpe', 'image/png']); assert.match(b.prompt, /rough sketch/)
  // Without a usable screenshot the drawing is painted.
  writeFileSync(join(tmp, 'long.jpg'), jpeg(390, 4000))
  for (const x of [now({ shot: join(tmp, 'gone.jpg') }), now({ changes: [] }), now({ shot: join(tmp, 'long.jpg') })]) { await go({}, [x]); assert.match(calls.at(-1).prompt, /rough drawing/) }
})
test('a busy OpenAI is asked again, an empty account is not', async () => {
  const from = calls.length
  turn = n => n === from + 1 ? [429, { error: { message: 'slow down' } }, { 'retry-after': '1' }] : null
  assert.ok((await go()).made[0]); assert.equal(calls.length, from + 2)
  turn = () => [429, { error: { code: 'insufficient_quota', message: `No money on ${KEY}` } }]
  const r = await go(); turn = () => null
  assert.equal(calls.length, from + 3); assert.match(r.why!, /No money on your key/)
})
test('one refused picture does not take the others away', async () => {
  const from = calls.length; turn = n => n === from + 2 ? [400, { error: { message: 'Not allowed' } }] : null
  const r = await go({}, [1, 2, 3, 4, 5].map(() => ({ html: page, about: 'x' }))); turn = () => null
  assert.equal(r.made.filter(Boolean).length, 4); assert.match(r.why!, /Not allowed/)
})
test('switched off, nothing is sent', async () => {
  const from = calls.length; await settings.set({ pictures: { on: false, detail: 'medium' } })
  assert.equal((await go()).made[0], null); assert.equal(calls.length, from)
  await settings.set({ pictures: { on: true, detail: 'medium' } }); await dropKey(); assert.equal((await painting()).by, 'codex')
})

test('a vote shows pictures, and one from before can get them later', async () => {
  await make('v'); await settings.set({ pictures: { on: false, detail: 'medium' } })
  const [id] = await findings.add('v', 0, [{ source: 's', kind: 'ui', title: 'Ugly', detail: 'd', evidence: 'e', suggestion: 's', severity: 'low', effort: 'S' } as never])
  const b = await startVote((await findings.get(id))!), open = await until(async () => { const x = (await ballots.get(b.id))!; return x.status === 'open' && x })
  assert.ok(open.candidates.every(c => !c.picture) && /off in Settings/.test(open.plain!))
  await settings.set({ pictures: { on: true, detail: 'medium' } }); await storeKey(KEY)
  await askPictures(b.id)
  const done = await until(async () => { const x = (await ballots.get(b.id))!; return x.candidates.every(c => c.picture) && x })
  assert.deepEqual([done.status, done.plain, done.candidates.map(c => c.picture!.file)], ['open', null, ['1-real.png', '2-real.png']])
  assert.ok(existsSync(join(ballotDir(b.id), '1-real.png')) && existsSync(join(ballotDir(b.id), '1.html')), 'the drawing stays for whoever builds it')
  await assert.rejects(async () => askPictures(b.id), /has its picture/)
  await until(async () => !(await runs.active()).length)
})
test('a design keeps the real screen it changes, and only one that exists', async () => {
  const f = (await findings.all()).find(x => x.projectId === 'v')!, shots = join(process.env.FACTORY_DATA!, 'shots', String(f.runId)); mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, '2.jpg'), 'x')
  const d = { kind: 'parts', from: '2.jpg', changes: ['A tray', ' '] }
  assert.deepEqual(nowOf(f, d), { shot: '2.jpg', changes: ['A tray'], sketch: true })
  assert.equal(nowOf(f, { ...d, kind: 'look' })!.sketch, false)
  for (const x of [{ kind: 'redesign' }, { from: '9.jpg' }, { from: '../2.jpg' }, { from: '' }, { changes: [' '] }]) assert.equal(nowOf(f, { ...d, ...x }), undefined)
})
test('a failed job for pictures leaves the vote as it was', async () => {
  const b = (await ballots.all())[0]; for (const c of b.candidates) delete c.picture; await ballots.save(b)
  turn = () => [400, { error: { message: 'Not allowed' } }]; await askPictures(b.id)
  const now = await until(async () => !(await runs.active()).length && (await ballots.get(b.id))!); turn = () => null
  assert.deepEqual([now.status, now.error], ['open', null]); assert.match(now.plain!, /Not allowed/)
})
test('screens of a direction get pictures that can be clicked', async () => {
  await make('d'); const way = { id: 1, title: 'One', idea: 'i', who: 'w', keep: [], change: [], remove: [], risk: '', size: 'M', refs: [], screens: [1, 2].map(n => ({ file: `${n}.html`, name: `S${n}` })) }
  const d = await directions.insert({ projectId: 'd', status: 'open', people: [], device: 'mobile', anyway: false, sources: [], unproven: 0, view: null, task: '', ways: [way], trials: [], favourite: null, doubt: null, chosen: null, dropped: false, steps: null, moved: null, error: null, createdAt: 1, finishedAt: null } as never) as any
  const dir = join(review.screensDir(d.id), '1'); mkdirSync(dir, { recursive: true }); for (const n of [1, 2]) writeFileSync(join(dir, `${n}.html`), html)
  await review.askPictures(d.id)
  const now = await until(async () => { const x = (await directions.get(d.id))!; return x.ways[0].screens.every(s => s.picture) && x })
  assert.deepEqual([now.status, now.ways[0].screens[0].picture!.spots[0].to], ['open', 2])
  assert.ok(existsSync(join(dir, '2-real.png')))
})
