import { fakeCli, tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Claim, Direction, Finding, Project, Proof, Source, Trial, View } from '../server/types.ts'
import { everyEach, mapEach } from '../server/each.ts'

/** Stands in for Claude and answers each part of a review by how its prompt begins. */
const broken = join(tmp, 'broken')
fakeCli('CLAUDE', `
let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const fs=require('fs'),say=o=>console.log(JSON.stringify({type:'result',structured_output:o,total_cost_usd:0.01})),clue=r=>({ref:r,says:'It says so'})
const refs=[...s.matchAll(/^([FQ]\\d+)/gm)].map(m=>m[1]),ids=[...s.matchAll(/^- id (\\d+)/gm)].map(m=>+m[1])
if(fs.existsSync(${JSON.stringify(broken)}))return console.log(JSON.stringify({type:'result',is_error:true,errors:['It broke']}))
if(s.startsWith('Question the product'))return say({claims:['who','problem','why'].map(about=>({about,claim:'c',basis:'b',for:[clue('MADE-UP')],against:[...refs.map(clue),clue('U1')],holds:'no'})),call:'redesign',headline:'The right problem, solved the hard way',why:'w',cause:'c',sure:'high',wouldChange:['x'],missing:[]})
if(s.startsWith('A review of') && s.includes('Propose two or three'))return say({task:'Order bread',ways:['One','Two'].map(t=>({title:t,idea:'i',who:'w',keep:['a'],change:['b'],remove:['c'],risk:'r',size:'M',refs:[refs[0],'NOPE']}))})
if(s.startsWith('Draw the main task'))return say({screens:[1,2,3].map(n=>({name:'S'+n,html:'<html><body><script>alert(1)</script><a onclick="x()" href="'+(n%3+1)+'.html">Next</a><a href="https://evil.example">Out</a></body></html>'}))})
if(s.includes('versions of a product'))return say({versions:['A','B'].map(version=>({version,outcome:'achieved',actions:3,stuck:'',says:'ok'})),prefers:'A',why:'y'})
if(s.includes('Argue against it'))return say({points:[{title:'p',text:'t',refs:[]},{title:'q',text:'t',refs:[]}],weakest:'w',result:'shaken',says:'s',test:{question:'q',who:'w',people:5,days:3,show:'s',ask:['a','b'],goOn:'g',stop:'s'}})
if(s.includes('chose this direction'))return say({steps:[{title:'First step',detail:'d',done:'x',effort:'S'},{title:'Second step',detail:'d',done:'x',effort:'M'}],serves:ids.slice(0,1),off:ids.slice(1)})
console.log(JSON.stringify({type:'result',is_error:true,errors:['Not in tests: '+s.slice(0,60)]}))})`)

const { defaultConfig, directions, findings, projects, runs, settings } = await import('../server/db.ts')
const { hintFor, nextPart, onlyScreens, settleView, standings } = await import('../server/course.ts')
const { choose, dropCourse, goOn, plainQuotes, reachable, resumeDirections, sayStep, screensDir, serveScreens, skipPart, sourcesFor, startReview, stopReview } = await import('../server/direction.ts')
const { ranked, standing, worth } = await import('../server/backlog.ts')
const { eligible } = await import('../server/work.ts')

let n = 0
const who = (id: string) => ({ id, name: id, role: 'Buyer', context: '', goal: 'Buy bread', device: 'mobile', patience: 'low', tier: null, off: false }) as any
const make = async (): Promise<Project> => { const p: Project = { id: `d${++n}`, name: 'P', repos: [{ name: 'shop-web', path: join(tmp, 'projects/shop-web') }], paused: false, createdAt: 1, config: { ...defaultConfig(), personas: [who('a'), who('b')], workflow: { steps: [], links: [] } } }; await projects.insert(p); return (await projects.get(p.id))! }
const proof = (more: Partial<Proof> = {}): Proof => ({ verdict: 'confirmed', steps: 'x', saw: 'y', code: '', duplicateOf: null, runId: 1, at: 1, harm: 'blocked', reach: 'most', ...more }) as Proof
const add = async (p: Project, title: string, pr?: Partial<Proof>, more: object = {}) => { const [id] = await findings.add(p.id, 0, [{ source: 's', kind: 'bug', title, detail: 'd', evidence: 'e', suggestion: 's', severity: 'medium', effort: 'S', ...more } as never]); if (pr) await findings.setProof(id, proof(pr)); return id }
const get = async (id: number) => (await findings.get(id))!
const analysed = async (p: Project, kind = 'analyse', out: object = { oneLiner: 'Bread', audience: ['All'], features: [], strengths: [], idea: {}, stage: 'beta', stageWhy: '' }) => { const r = await runs.insert(p.id, kind as never, 'manual', {}); await runs.finish(r.id, 'done', { output: out, cost: 0 } as never); return r }
const until = async <T,>(what: () => T): Promise<Exclude<Awaited<T>, false | null | undefined>> => { for (let i = 0; i < 600; i++) { const v = await what(); if (v) return v as never; await new Promise(r => setTimeout(r, 25)) } throw new Error('It never happened') }
const src = (ref: string, kind: Source['kind']): Source => ({ ref, kind, label: ref, href: '#/' })
const claim = (holds: Claim['holds'], y: string[], no: string[]): Claim => ({ about: 'who', claim: 'c', basis: '', holds, for: y.map(ref => ({ ref, says: '' })), against: no.map(ref => ({ ref, says: '' })) })
const view = (call: View['call'], claims: Claim[], sure: View['sure'] = 'high') => ({ claims, call, sure, headline: '', why: '', cause: '', wouldChange: [], missing: [] })

test('only what is proven, kept or asked for has a place in the order', async () => {
  const p = await make(), sure = await add(p, 'Proven one', {}), raw = await add(p, 'Nobody checked this'), taste = await add(p, 'Matter of taste', { verdict: 'opinion' }), kept = await add(p, 'You kept this')
  await findings.setStatus(kept, 'accepted')
  assert.deepEqual(await mapEach([sure, raw, taste, kept], async i => standing(await get(i))), ['ranked', 'check', 'unproven', 'ranked'])
})
test('a step takes what is proven before what is not, also when that weighs more', async () => {
  const p = await make(), loud = await add(p, 'Everything is lost', undefined, { severity: 'high' }), small = await add(p, 'Small but proven', { harm: 'cosmetic', reach: 'few' })
  assert.deepEqual((await eligible(p.id, 'pick', { from: 'open' })).map((f: Finding) => f.id), [small, loud])
})

test('a review can only point at what is known, and a verdict needs several kinds of evidence', () => {
  const all = [src('F1', 'finding'), src('F2', 'finding'), src('F3', 'finding'), src('V1', 'visit'), src('Q1', 'request')]
  const made = settleView(view('redesign', [claim('no', [], ['F1', 'NOPE']), claim('yes', ['NOPE'], [])]), all)
  assert.deepEqual([made.call, made.claims[0].against.length, made.claims[1].holds], ['unknown', 1, 'unknown'])
  assert.match(made.corrected, /Redesign it/)
  assert.equal(settleView(view('redesign', [claim('no', [], ['F1', 'F2', 'F3'])]), all).call, 'unknown', 'one kind is not enough')
  assert.equal(settleView(view('unknown', []), all).corrected, '', 'saying that it does not know needs no correction')
  const good = settleView(view('redesign', [claim('no', [], ['F1', 'F2', 'V1'])]), all)
  assert.deepEqual([good.call, good.sure], ['redesign', 'medium'], 'without real users it is not quite sure')
  assert.equal(settleView(view('redesign', [claim('no', [], ['F1', 'Q1', 'V1'])]), all).sure, 'high')
  assert.equal(settleView(view('keep', [claim('yes', ['F1'], [])]), all).call, 'unknown')
})

const base = (more: Partial<Direction> = {}): Direction => ({ id: 1, projectId: 'x', status: 'working', people: ['a', 'b'], device: 'mobile', anyway: false, sources: [], unproven: 0, view: null, task: '', ways: [], trials: [], favourite: null, doubt: null, chosen: null, dropped: false, steps: null, moved: null, error: null, createdAt: 1, finishedAt: null, ...more })
const way = (id: number, screens = 1) => ({ id, title: `W${id}`, idea: '', who: '', keep: [], change: [], remove: [], risk: '', size: 'M' as const, refs: [], screens: Array.from({ length: screens }, () => ({ file: '1.html', name: '' })) })
const trial = (personaId: string, on: Trial['on'], results: [number, any][], prefers: number | null = null): Trial => ({ personaId, who: personaId, on, prefers, why: '', runId: 1, results: results.map(([w, outcome]) => ({ way: w, outcome, actions: 1, stuck: '', says: '' })) })
const seen = (call: View['call']): View => ({ ...view(call, []), corrected: '' })

test('a review goes from part to part, and stops where nothing is wrong', () => {
  assert.deepEqual(nextPart(base()), { do: 'judge' })
  assert.equal(nextPart(base({ view: seen('keep') })), null); assert.equal(nextPart(base({ view: seen('unknown') })), null)
  assert.deepEqual(nextPart(base({ view: seen('keep'), anyway: true })), { do: 'ways' })
  const v = seen('redesign'); assert.deepEqual(nextPart(base({ view: v, ways: [way(1), way(2, 0)] })), { do: 'draw', way: 2 })
  assert.deepEqual(nextPart(base({ view: v, ways: [way(1)], trials: [trial('a', 'today', [])] })), { do: 'try', who: 'b', on: 'today' })
  const tried = base({ view: v, ways: [way(1)], trials: (['a', 'b'] as const).flatMap(x => [trial(x, 'today', []), trial(x, 'drawn', [])]) })
  assert.deepEqual(nextPart(tried), { do: 'argue' }); assert.deepEqual(nextPart({ ...tried, chosen: 1 }), { do: 'split' }); assert.equal(nextPart({ ...tried, chosen: 0 }), null)
})
test('today’s product can win, wins a tie, and what nobody could try does not count', () => {
  const d = { ways: [way(1), way(2)], trials: [trial('a', 'today', [[0, 'achieved']]), trial('a', 'drawn', [[1, 'achieved'], [2, 'could not test']], null)] }
  assert.deepEqual(standings(d).map(x => x.way), [0, 1])
  assert.equal(standings({ ...d, trials: [d.trials[0], { ...d.trials[1], prefers: 1 }] })[0].way, 1)
})
test('a review is suggested when proven findings share a problem, and not again for a month', async () => {
  const p = await make(), list = await mapEach([1, 2, 3, 4], async i => ({ ...await get(await add(p, `Unclear limit ${i}`, {})), pain: { id: 'limits', title: 'Limits are unclear.', people: 5 } }) as unknown as Finding), now = 100 * 86_400_000
  assert.match(hintFor(list, [], 0, now)!, /4 proven findings.*Limits are unclear\.$/)
  assert.equal(hintFor([{ ...list[0], fix: { prs: [{ state: 'merged' }] } } as never, ...list.slice(1)], [], 0, now), null, 'a merged fix no longer counts')
  assert.equal(hintFor(list.slice(1), [], 0, now), null); assert.equal(hintFor(list, [], now - 86_400_000, now), null)
  assert.match(hintFor([], ['gave up', 'gave up', 'gave up', 'partly'], 0, now)!, /3 of 4/); assert.equal(hintFor([], ['gave up', 'gave up', 'partly', 'could not test'], 0, now), null)
})
test('a drawn page keeps its own links and loses everything that runs or loads', () => {
  const { html, links } = onlyScreens('<body><script src=x>1</script><meta http-equiv="refresh" content="0;url=//e"><a target=_top href="2.html">a</a><a href=\'https://e.example\' onclick="x()">b</a><a href="9.html">c</a><iframe src=//e></iframe><p>onclick = fine</p>', 3)
  assert.deepEqual(links, [2]); assert.match(html, /<a href="2\.html">a<\/a><a>b<\/a><a>c<\/a><p>onclick = fine/); assert.doesNotMatch(html, /script|refresh|iframe|e\.example/)
  assert.equal(reachable([[2], [1], []]).size, 2)
})

test('from the verdict to the steps: nothing changes before you choose', async () => {
  const p = await make(), F = [await add(p, 'Cannot pay', {}), await add(p, 'Slow list', {}), await add(p, 'Old footer', { harm: 'cosmetic' }), await add(p, 'Money is lost', { harm: 'money' })], loose = await add(p, 'Only a hunch')
  await assert.rejects(async () => startReview(p), /analysis/)
  await analysed(p); await analysed(p, 'ux', { verdict: 'partly fits', headline: 'h', needs: [] })
  const { sources, unproven } = await sourcesFor(p)
  assert.ok(!sources.some(s => s.ref === `F${loose}`)); assert.equal(unproven, 1)
  const d = await startReview(p, 2), now = async () => (await directions.get(d.id))!
  assert.equal((await startReview(p)).id, d.id, 'one review at a time')
  await until(async () => { if ((await now()).status === 'stuck') { if (nextPart(await now())?.do !== 'try') throw new Error((await now()).error!); await skipPart(d.id) } return (await now()).status === 'open' })
  const open = await now()
  assert.deepEqual([open.view!.call, open.view!.sure, open.ways.length, open.trials.length, open.doubt!.result], ['redesign', 'medium', 2, 4, 'shaken'])
  assert.deepEqual(open.ways[0].refs.length, 1)
  assert.deepEqual(open.trials.filter(t => t.on === 'drawn').map(t => t.prefers), [1, 2], 'A is another direction for each persona')
  const page = readFileSync(join(screensDir(d.id), '1', '1.html'), 'utf8'); assert.doesNotMatch(page, /script|evil|onclick/)
  assert.equal((await projects.get(p.id))!.config.direction, null); assert.ok(await everyEach(F, async i => !(await get(i)).later && !(await get(i)).course))

  const before = worth(await get(F[0])).score, order = ranked(await findings.forProject(p.id)).length
  await choose(d.id, 1); await assert.rejects(async () => choose(d.id, 2))
  await until(async () => (await now()).status === 'chosen')
  assert.equal((await projects.get(p.id))!.config.direction!.title, 'One'); assert.equal((await now()).steps!.length, 2)
  const f = await mapEach(F, get), up = f.filter(x => x.course === 'serves'), off = f.filter(x => x.course === 'off')
  assert.ok(up.length + off.length > 0, 'the findings were sorted'); assert.ok(off.every(x => x.later)); assert.notEqual((await get(F[3])).course, 'off', 'lost money is never set aside')
  if ((await get(F[0])).course === 'serves') assert.ok(worth(await get(F[0])).score > before)

  assert.equal((await findings.forProject(p.id)).some(x => x.title === 'First step'), false, 'a step waits for your yes')
  const s = (await sayStep(d.id, 0, true)).steps![0]; assert.equal((await get(s.findingId!)).status, 'accepted'); await sayStep(d.id, 1, false); await assert.rejects(async () => sayStep(d.id, 0, true))
  await dropCourse(d.id)
  assert.equal((await projects.get(p.id))!.config.direction, null); assert.ok(await everyEach(F, async i => !(await get(i)).later && !(await get(i)).course)); assert.equal(ranked(await findings.forProject(p.id)).length, order + 1)
})
test('what was fixed since is named as fixed, not as evidence', async () => {
  const p = await make(); await add(p, 'Cannot pay', {}); const old = await add(p, 'No help card', {})
  await findings.setFix(old, { result: 'opened', summary: 'Shows a card.', prs: [{ state: 'merged' }] } as never)
  const { sources, text } = await sourcesFor(p)
  assert.ok(!sources.some(s => s.ref === `F${old}`)); assert.match(text, /Fixed since[^]*- No help card\. Shows a card\./)
})
test('a quote that was escaped twice reads as a quote', () => {
  assert.deepEqual(plainQuotes({ why: 'It said \\"Hi\\"', n: 1, list: ['\\"a\\"'], none: null }), { why: 'It said "Hi"', n: 1, list: ['"a"'], none: null })
})
test('at the weekly limit a review asks once, and your yes covers the rest of it', async () => {
  const p = await make(); await analysed(p); await analysed(p, 'ux', { verdict: 'partly fits', headline: 'h', needs: [] })
  for (const t of ['Cannot pay', 'Slow list', 'Old footer']) await add(p, t, {})
  const day = 86_400_000, full = { fiveHour: 0.1, sevenDay: 0.99, sevenDayResetsAt: Math.round((Date.now() + 3 * day) / 1000), at: Date.now() }, before = await settings.usage('claude')
  await settings.setUsage(full, 'claude')
  try {
    const d = await startReview(p, 2), now = async () => (await directions.get(d.id))!
    await until(async () => (await now()).status !== 'working'); assert.equal((await now()).status, 'held'); assert.match((await now()).error!, /weekly/)
    await goOn(d.id); const seen = new Set<string>()
    await until(async () => { seen.add((await now()).status); if ((await now()).status === 'stuck') await skipPart(d.id); return (await now()).status === 'open' })
    assert.ok(!seen.has('held'), 'it does not ask again')
  } finally { await settings.setUsage(before, 'claude') }
})
test('a part that fails waits for you, a restart too, and stopping ends it', async () => {
  const p = await make(); await analysed(p); writeFileSync(broken, '')
  const d = await startReview(p); await until(async () => (await directions.get(d.id))!.status === 'stuck')
  assert.match((await directions.get(d.id))!.error!, /broke/); await assert.rejects(async () => skipPart(d.id))
  await directions.save({ ...(await directions.get(d.id))!, status: 'working' }); await resumeDirections(); assert.equal((await directions.get(d.id))!.status, 'stuck')
  await goOn(d.id); await until(async () => (await directions.get(d.id))!.status === 'stuck')
  await stopReview(d.id); assert.equal((await directions.get(d.id))!.status, 'stopped'); await assert.rejects(async () => goOn(d.id)); assert.notEqual((await startReview(p)).id, d.id)
  await until(async () => (await directions.latest(p.id))!.status === 'stuck')
})
test('personas meet the drawings under letters, and nothing else of the disk', async () => {
  const id = (await directions.all()).find(x => existsSync(join(screensDir(x.id), '1', '1.html')))!.id, site = await serveScreens(id, { A: 1 })
  const ask = (path: string) => fetch(site.url + path).then(async r => [r.status, r.headers.get('content-security-policy'), await r.text()] as const)
  const [ok, rules, text] = await ask('A/1.html'); assert.equal(ok, 200); assert.match(rules!, /sandbox/); assert.match(text, /2\.html/)
  for (const bad of ['B/1.html', 'A/9.html', '1/1.html', 'A/..%2f1.html', '']) assert.equal((await ask(bad))[0], 404)
  site.stop()
})
