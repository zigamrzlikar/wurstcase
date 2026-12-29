import { tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { dayOf, importAll, planned, sections, table, teardown } from '../scripts/import-marketing.ts'
import { decisions, defaultConfig, desks, pains, pieces, projects, runs } from '../server/db.ts'
import { nodeOf, unproven } from '../server/marketing-rules.ts'
import { returnOld } from '../server/pieces.ts'
import { planOf } from '../server/rounds.ts'

/** Everything in here is made up. */
const work = () => ({
  generated: '2026-03-20T10:00:00Z',
  platforms: [{ name: 'LinkedIn', fields: [['Shows a post to', 'People who care (own words)'], ['Rewards', 'Pictures (vendor, 10 posts)'], ['Punishes', 'Begging'], ['Trust', 'High']] }, { name: 'Google and AI answers', fields: [['Formats', 'Guides']] }],
  projects: [{
    slug: 'theirs', name: 'Loaf', positioning: 'Bread that waits for you.',
    files: { brief: '# Loaf\n\nWritten 2026-03-10.\n\n## The product\n\nOrders for bread.\n\n## Audience, as we see it\n\nBakers.\n\n## Voice and rules\n\nCalm.\n\n## Open facts\n\n- The price\n', market: 'Read 2026-03-11\n\n## Competitors\n\n| Player | What it is | Positioning line | Price | Weakness |\n| --- | --- | --- | --- | --- |\n| Crumb | An app ([site](https://crumb.example/a_(b))) | "Fresh" | Not checked | Slow |\n', inspiration: '2026-03-12 all of it', strategy: '# Plan\n\nVersion 1, 2026-03-12.\n\n## Positioning\n\nBread that waits for you.\n\n## Cadence\n\nOnce a week.\n', audience: '2026-03-14', platforms: '2026-03-14', state: '2026-03-15\n\n## Suggested decisions\n\nWritten on 2026-03-16.\n', watchlist: '2026-03-15', ideas: '2026-03-15', raw: '' },
    audience: { problems: [{ id: 'C1', title: 'It is gone by six', fields: { who: 'People after work', 'what happens': 'Empty shelf' }, people: 2, level: 'People', links: [{ label: 'Forum, 2026', url: 'https://forum.example/1' }, { label: 'Forum, 2025', url: 'https://forum.example/2' }] }], viewers: [{ id: 'V1', name: 'Ola', label: 'buys late', fields: { 'in short': 'Comes at six', 'meets us on': 'Phone', 'stops for': 'A full shelf' }, problems: ['C1'], level: 'People' }], leftOut: ['People who bake'], care: [] },
    platformPlan: [{ platform: 'LinkedIn', fit: 'Use now', state: 'use', viewers: ['V1'], make: 'Posts', pace: 'Weekly', signal: 'Orders', why: 'They read it' }, { platform: 'Google and AI answers', fit: 'Later', state: 'later', viewers: [], make: '', pace: '', signal: '', why: '' }],
    teardowns: [{ id: 'T-01', title: 'The bin', platform: 'YouTube', url: 'https://video.example/1', source: 'YouTube · Early Oven · a week old', performance: '900 views (read 2026-03-12)', body: '- Source: x\n- Performance: 900 views (read 2026-03-12)\n- Hook (from the title): the bin is full\n- Tone: dry\n- Why it works: you see it' }],
    patterns: [{ Card: 'P1 Show the waste', Mechanism: 'The loss first', 'Seen in': 'T-01', Score: 'not scored', 'Last seen': 'stale: about Dec 2025 (T-01)', 'Use for the shop': 'Film the shelf', 'Brand check': 'Passes' }],
    watchlist: { platforms: [{ name: 'YouTube', accounts: [{ account: 'Early Oven', why: 'Good', format: 'Video', median: '1,200 views', read: '2026-03-15', outlier: '' }, { account: 'Late Oven', why: 'Good', format: '', median: 'not read yet', read: '', outlier: '' }] }] },
    ideas: { seeds: [{ idea: 'A shelf at six', viewer: 'V1, V9', platform: 'LinkedIn', pattern: 'P1 (stale)', 'only this project could say': 'We keep one back', from: 'Notes' }] },
    decisions: [{ id: 'D1', title: 'Ads', suggestion: 'Spend nothing', why: 'No numbers', blocks: 'Nothing', step: 'measure', status: 'open', more: [] }],
    batches: [{ batch: '01', intro: 'Prepared 2026-03-11 and rewritten on 2026-03-14, after a reading. Nothing is published.' }],
    pieces: [{ id: 'X-1', title: 'Six o’clock', batch: '01', status: 'awaiting approval', isCampaign: false, body: 'One | loaf\n\nis yours.', fields: [['Channel and format', 'LinkedIn post'], ['Goal and measure', 'orders. Measure: clicks'], ['Built from', 'P1 show the waste (T-01)'], ['Evidence check', 'one loaf is kept']], needs: ['is it one loaf?'], notes: [], calendar: [] }, { id: 'X-C', title: 'The spring', batch: '01', status: 'awaiting approval', isCampaign: true, body: '| When |', fields: [['Goal', '10 orders'], ['Budget', 'none']], needs: [], notes: [], calendar: [{ when: 'Mon 23 Mar', what: 'Post', piece: 'X-1' }, { when: 'Fri 3 Apr', what: 'End', piece: 'none' }] }],
    readings: { pieces: { 'X-1': { rows: [{ viewer: 'V1', stops: 'yes', stays: 'partly', believes: 'yes', acts: 'no', note: 'Nice' }], fixes: [], meant: ['V1'] } }, first: [], second: ['Kept: 1'] },
    state: { decisions: ['2026-03-15: Go on.', '2026-03-10: Start.'] },
    workflow: { steps: [{ step: 'Real words', last: '14 Mar 2026' }, { step: 'Draft', last: '14 Mar 2026' }, { step: 'Teardowns', last: '12 Mar 2026' }] },
  }],
}) as any
let n = 0
const project = async () => { const id = `imp${++n}`; await projects.insert({ id, name: 'Loaf', repos: [{ name: 'shop-web', path: join(tmp, 'projects/shop-web') }], paused: false, createdAt: 1, config: defaultConfig() }); return id }
const all = async (id: string) => JSON.stringify([await desks.get(id), await pieces.forProject(id), await decisions.forProject(id), await pains.forProject(id), await runs.forProject(id, 999)])

test('days, tables and headings are read as they are written', () => {
  assert.equal(dayOf('17 Dec 2026 (T-02)'), '2026-12-17'); assert.equal(dayOf('stale: about Dec 2025'), '2025-12-01'); assert.equal(dayOf('no dated post'), null)
  assert.equal(planned('Mon 4 Jan', '2026-12-20'), '2027-01-04'); assert.equal(planned('From 23 Dec, twice', '2026-12-20'), '2026-12-23')
  assert.deepEqual(table('| A | B |\n| --- | --- |\n| 1 | 2 |'), [{ A: '1', B: '2' }]); assert.deepEqual(sections('x\n## H\n\nt\n'), [['H', 't']])
  const t: any = teardown(work().projects[0].teardowns[0])
  assert.equal(t.hook, 'the bin is full [Hook (from the title)]'); assert.equal(t.account, 'Early Oven'); assert.equal(t.read, '2026-03-12'); assert.equal(t.times, null); assert.match(t.whyChosen, /T-01 The bin[\s\S]*900 views/)
})

test('a rehearsal keeps nothing', async () => {
  const id = await project(), before = await all(id), out = await importAll(work(), [['theirs', id]], false)
  assert.equal(out[id].pieces.added, 2); assert.equal(await all(id), before)
})

test('everything comes over word for word, waits for an answer and keeps its days', async () => {
  const id = await project(), src = work(), out = await importAll(src, [['theirs', id]], true), d: any = await desks.get(id), ps = await pieces.forProject(id), x = ps.find(p => p.imported?.id === 'X-1')!, rs = await runs.forProject(id, 999)
  for (const [k, c] of Object.entries(out[id])) assert.equal(c.added, c.source, k)
  assert.equal(x.versions[0].body, src.projects[0].pieces[0].body); assert.equal(x.say, null); assert.equal(x.ready, null); assert.equal(x.posted, null); assert.equal(x.platform, 'LinkedIn'); assert.equal(x.pattern, 'P1 Show the waste')
  assert.ok(unproven(x.versions[0]), 'a claim without a source and a day holds the piece'); assert.deepEqual(x.versions[0].missing, ['is it one loaf?', 'one loaf is kept (no source with a date)'])
  assert.equal(new Date(x.versions[0].at).toISOString().slice(0, 10), '2026-03-14'); assert.equal(new Date(x.createdAt).toISOString().slice(0, 10), '2026-03-11')
  assert.deepEqual(d.proposals.map((p: any) => [p.kind, p.say, p.budget]), [['strategy', null, null], ['decision', null, null]])
  assert.deepEqual(d.campaigns[0].pieces, [{ id: x.id, day: '2026-03-23' }]); assert.equal(d.campaigns[0].to, '2026-04-03')
  assert.deepEqual(d.watch.map((w: any) => [w.median, w.url]), [[1200, 'https://video.example/1'], [null, '']]); assert.equal(d.ideas[0].viewer, 'V1'); assert.equal(d.ideas[0].say, null)
  assert.deepEqual(d.fits.map((f: any) => [f.platform, f.fit]), [['LinkedIn', 'good'], ['Google', 'some']])
  assert.ok(rs.every(r => r.status === 'done' && r.cost === 0 && (r.params as any).imported)); assert.equal((await runs.active()).length, 0)
  const words = rs.find(r => r.kind === 'm-words')!; assert.equal(new Date(words.finishedAt!).toISOString().slice(0, 10), '2026-03-14')
  assert.deepEqual([...Object.values(rs.find(r => r.kind === 'm-brief')!.output).slice(0, 2), rs.find(r => r.kind === 'm-brief')!.output.missing], ['Orders for bread.', 'Bakers.', ['The price']])
  assert.equal(rs.find(r => r.kind === 'm-watch')!.output.now[0].url, 'https://crumb.example/a_(b)')
  for (const [k, text] of Object.entries<string>(src.projects[0].files)) if (text) assert.ok(rs.some(r => r.kind === 'm-own' && r.output.text === text), k)
  assert.equal((await decisions.forProject(id)).length, 4); assert.ok((await planOf((await projects.get(id))!)).length)
  const latest = Object.fromEntries(rs.toReversed().map(r => [r.kind, r]))
  assert.equal(nodeOf('pieces', { desk: d, pieces: ps, outputs: latest, last: latest, words: await pains.forProject(id) } as any).n, '2 waiting')
})

test('a second time nothing is added, and what you changed or removed stays that way', async () => {
  const id = await project(); await importAll(work(), [['theirs', id]], true)
  await desks.change(id, d => { d.viewers[0].name = 'Mine'; d.ideas = []; d.proposals[0].say = 'no' })
  const x = (await pieces.forProject(id))[0]; await pieces.save({ ...x, status: 'dropped' })
  const before = await all(id), out = await importAll(work(), [['theirs', id]], true)
  assert.equal(await all(id), before)
  for (const [k, c] of Object.entries(out[id])) assert.deepEqual([c.added, c.there], [0, c.source], k)
})

test('what was here first is left alone', async () => {
  const id = await project()
  await desks.change(id, d => { d.viewers.push({ id: 'V1', name: 'Here', who: '', platform: '', pains: [], stops: '', leaves: '', doubts: '', acts: '' }) })
  await runs.finish((await runs.insert(id, 'm-words', 'manual')).id, 'done', { output: { complaints: [] } })
  const out = await importAll(work(), [['theirs', id]], true)
  assert.deepEqual(out[id].viewers.held, ['V1']); assert.equal((await desks.get(id)).viewers[0].name, 'Here')
  assert.deepEqual(out[id].reports.held, ['words']); assert.deepEqual((await runs.latest(id, 'm-words'))!.output, { complaints: [] })
})

test('a job in the queue or an unknown project stops the whole import', async () => {
  const id = await project(), before = await all(id)
  await assert.rejects(importAll(work(), [['theirs', id], ['theirs', 'nobody']], true), /no project "nobody"/); assert.equal(await all(id), before)
  const r = await runs.insert(id, 'm-brief', 'manual')
  await assert.rejects(importAll(work(), [['theirs', id]], true), /job is running/); await runs.finish(r.id, 'cancelled', {})
})

test('a prepared test comes over whole, still not started, and only once', async () => {
  const id = await project(), text = '# Flour test\n\nPrepared 2026-03-16.\n\n**State: prepared, not started.** Ask two mills.', src: any = work(); await importAll(src, [['theirs', id]], true)
  src.projects[0].tests = [{ id: 'flour', title: 'Flour test', waits: ['A yes for each mill'], text }]
  const out = await importAll(src, [['theirs', id]], true), d = await desks.get(id), rs = await runs.forProject(id, 999)
  assert.deepEqual([out[id]['prepared tests'].added, out[id].documents.added, out[id].pieces.added], [1, 1, 0])
  assert.equal(d.tests![0].text, text); assert.equal(new Date(d.tests![0].at).toISOString().slice(0, 10), '2026-03-16')
  const doc = (await runs.latest(id, 'm-own'))!.output; assert.match(doc.title, /none started/); assert.ok(doc.text.includes('- A yes for each mill') && doc.text.endsWith(text))
  assert.equal(rs.filter(r => r.kind === 'm-tests').length, 0); assert.ok(d.proposals.every(p => p.say === null)); assert.equal((await runs.active()).length, 0)
  assert.deepEqual(nodeOf('m-tests', { desk: d, pieces: [], outputs: {}, last: {} } as any), { state: 'yours', n: '1 prepared, not started' })
  const before = await all(id); await importAll(src, [['theirs', id]], true); assert.equal(await all(id), before)
})

test('an imported piece keeps waiting after two weeks', async () => {
  const id = await project(); await importAll(work(), [['theirs', id]], true)
  assert.ok(!(await returnOld(Date.parse('2027-06-01'))).includes(id)); assert.ok((await pieces.forProject(id)).every(p => p.status === 'open'))
})
