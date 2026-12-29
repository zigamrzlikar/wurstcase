import { tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Finding, Persona, Proof, Verdict } from '../server/types.ts'
import { mapEach } from '../server/each.ts'

const { findings, pains, projects, defaultConfig } = await import('../server/db.ts')
const { activePersonas, isQuoteFrom, level, topFive } = await import('../server/evidence.ts')
const { checkQuotes, judge } = await import('../server/stages.ts')
const { isPublic, reviewsOf, toText } = await import('../server/complaints-mcp.ts')

await projects.insert({ id: 'pal', name: 'Pal', repos: [{ name: 'pal', path: join(tmp, 'projects/shop-web') }], paused: false, createdAt: 1, config: { ...defaultConfig(), evidence: true } })
const item = (title: string, more = {}) => ({ source: 'Ana', kind: 'ux', title, detail: 'd', evidence: 'e', suggestion: 's', severity: 'medium' as const, effort: 'S' as const, ...more })
const proof = (verdict: Verdict, more = {}): Proof => ({ verdict, steps: 'did', saw: 'saw', code: '', duplicateOf: null, runId: 1, at: 1, ...more })
const quote = (n: number) => ({ text: `They charged me again ${n}`, from: 'App Store review', url: 'https://apps.apple.com/', date: '2026-12-01', item: `r${n}` })
const pain = (id: string, ...n: number[]) => ({ id, title: 'Charged after cancelling', who: '', situation: '', workaround: '', test: '', quotes: n.map(quote) })

test('a quote counts only when its words are in the source', () => {
  const page = 'Great app.\nBut they  charged me “twice” — and support didn’t answer.'
  assert.equal(isQuoteFrom('they charged me "twice" - and support didn\'t answer', page), true)
  assert.equal(isQuoteFrom('they charged me three times', page), false)
  assert.equal(isQuoteFrom('they', page), false)
  const items = new Map([['r1', { id: 'r1', from: 'App Store review', url: 'u', date: '', text: page }]])
  const { kept, refused } = checkQuotes([{ ...pain('Billing Twice'), quotes: [{ item: '[r1]', text: 'they charged me “twice”' }, { item: 'r1', text: 'they stole my money' }, { item: 'r9', text: 'they charged me “twice”' }] }], items)
  assert.equal(refused, 2)
  assert.deepEqual(kept[0].quotes.map(q => q.item), ['r1'])
})

test('a complaint needs two people, and one person counts once', async () => {
  assert.equal((await pains.add('pal', [pain('lonely', 1), pain('echo', 1, 1, 1)])).length, 0)
  assert.equal((await pains.add('pal', [pain('billing', 1, 2)]))[0].people, 2)
  assert.equal((await pains.add('pal', [pain('billing', 2, 3)]))[0].people, 3)
})

test('only what was proven is ranked, by harm first, and real complaints settle close calls', async () => {
  const [a, b, c, d, e] = await findings.add('pal', 1, [item('Fault', { severity: 'high' }), item('Complaint', { pain: 'billing' }), item('Taste', { severity: 'high' }), item('Wrong', { severity: 'high' }), item('Nobody checked', { severity: 'high' })])
  await findings.setProof(a, proof('confirmed')); await findings.setProof(b, proof('confirmed'))
  await findings.setProof(c, proof('opinion')); await findings.setProof(d, proof('not_there'))
  await findings.setWeight(a, { harm: 'money', reach: 'some' }, null); await findings.setWeight(b, { harm: 'slowed', reach: 'most' }, 'billing')
  assert.deepEqual(topFive(await findings.forProject('pal')).map(f => f.id), [a, b])
  await findings.setWeight(a, { harm: 'misled', reach: 'some' }, null)
  assert.deepEqual(topFive(await findings.forProject('pal')).map(f => f.id), [b, a])
  assert.deepEqual(await mapEach([a, b, c, d, e], async id => level((await findings.get(id))!)), ['fault', 'people', 'guess', 'dropped', 'unchecked'])
  assert.deepEqual((await findings.unchecked('pal')).map(f => f.id), [e])
})

test('a corrected title is still recognised, and a duplicate adds to the one it repeats', async () => {
  const [a, b] = await findings.add('pal', 1, [item('Fix the export'), item('Repair exporting')])
  await findings.setProof(a, proof('confirmed'), { title: 'Say that the export was saved', suggestion: 'Show a notice' })
  assert.equal((await findings.get(a))!.suggestion, 'Show a notice')
  assert.deepEqual(await findings.add('pal', 2, [item('Say that the export was saved'), item('Fix the export')]), [])
  await findings.setProof(b, proof('duplicate', { duplicateOf: a }))
  assert.equal((await findings.get(a))!.seen, 4)
})

test('a check without steps or a real file does not confirm anything', () => {
  const folder = join(tmp, 'clone/web'); mkdirSync(join(folder, 'src'), { recursive: true }); writeFileSync(join(folder, 'src/a.ts'), '')
  const known = (id: number) => id === 2, look = (v: object) => judge(v, 1, [folder], known)
  assert.equal(look({ verdict: 'confirmed', steps: '', code: 'src/made-up.ts:3' }).verdict, 'unclear')
  assert.equal(look({ verdict: 'confirmed', steps: '', code: 'src/a.ts:3' }).verdict, 'confirmed')
  assert.equal(look({ verdict: 'confirmed', steps: '', code: 'web/src/a.ts:3' }).code, 'web/src/a.ts:3')
  assert.equal(look({ verdict: 'confirmed', steps: 'Pressed it', code: '../../secret' }).code, '')
  assert.equal(look({ verdict: 'duplicate', duplicateOf: 1 }).verdict, 'unclear')
  assert.equal(look({ verdict: 'duplicate', duplicateOf: 2 }).duplicateOf, 2)
  assert.equal(judge(undefined, 1, [folder], known).verdict, 'unclear')
})

test('people built from complaints replace the invented ones', () => {
  const ana = { id: 'ana' } as Persona, real = { id: 'real', pains: ['billing'] } as Persona
  assert.deepEqual(activePersonas([ana]), [ana])
  assert.deepEqual(activePersonas([ana, real]), [real])
})

test('sources: reviews without names, plain text from pages, and nothing on this network', () => {
  const entry = { id: { label: '7' }, author: { name: { label: 'Secret Name' } }, updated: { label: '2026-12-20T04:05:14-07:00' }, 'im:rating': { label: '1' }, title: { label: 'Bad' }, content: { label: 'It forgot me' } }
  for (const e of [entry, [entry]]) { const [r] = reviewsOf({ feed: { entry: e } }, '1', 'us'); assert.equal(r.text, 'Bad\nIt forgot me'); assert.equal(r.date, '2026-12-20'); assert.ok(!JSON.stringify(r).includes('Secret Name')) }
  assert.deepEqual(reviewsOf({ feed: {} }, '1', 'us'), [])
  assert.equal(toText('<p>It&#39;s <b>gone</b></p><script>x</script><p>Bye &amp; thanks</p>'), "It's gone\nBye & thanks")
  for (const ip of ['127.0.0.1', '192.168.1.4', '10.1.1.1', '169.254.169.254', '::1', '::ffff:127.0.0.1', 'fd00::1']) assert.equal(isPublic(ip), false, ip)
  for (const ip of ['8.8.8.8', '2606:4700::1111']) assert.equal(isPublic(ip), true, ip)
})
