import { fakeCli, tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Pull } from '../server/github.ts'

fakeCli('GH', `const a=process.argv.slice(2);if(process.env.GH_DOWN){console.error('error connecting to api.github.com');process.exit(1)}
if(a[0]!=='pr'||a[1]!=='list')process.exit(9)
console.log(JSON.stringify(a[a.indexOf('--state')+1]==='open'?[{number:3,title:'By hand',body:'',url:'u3',headRefName:'x',isDraft:false,createdAt:'2026-01-01T00:00:00Z'}]:[]))`)
const { defaultConfig, findings, projects } = await import('../server/db.ts')
const pulls = await import('../server/pulls.ts'), { nextOf } = await import('../server/next.ts')
const { changesOf, namedIn, readsAs } = pulls

const dir = join(tmp, 'projects/shop-web'); execFileSync('git', ['init', '-q', dir]); execFileSync('git', ['-C', dir, 'remote', 'add', 'origin', 'git@github.com:me/shop-web.git'])
const project = { id: 'g', name: 'P', repos: [{ name: 'shop-web', path: dir }], paused: false, createdAt: 1, config: defaultConfig() }; await projects.insert(project)
const add = async (title: string) => (await findings.get((await findings.add('g', 0, [{ source: 's', kind: 'bug', title, detail: 'd', evidence: 'e', suggestion: 's', severity: 'medium', effort: 'S' }]))[0]))!
const pull = (more: Partial<Pull>): Pull => ({ github: 'me/web', number: 1, title: 'T', body: '', url: 'u1', branch: 'a', draft: false, state: 'open', at: 5, ...more })
const sets = (body: string) => { const r = readsAs(body); return [[...r.named], [...r.fixes]] }

test('only plain words count as fixing a finding', () => {
  assert.deepEqual(sets('Fixes Wurstcase finding #434: after the hero'), [[434], [434]])
  assert.deepEqual(sets('Intro.\n- Closes findings 1, 2 and 3'), [[1, 2, 3], [1, 2, 3]])
  assert.deepEqual(sets('This is step 1 of the approved plan for findings 689 and 686.'), [[689, 686], []])
  assert.deepEqual(sets('## Account deletion (findings 634 and 635)'), [[634, 635], []])
  assert.deepEqual(sets('It neither closes finding 7 nor touches it. Fixes #169 from the review'), [[7], []])
})

test('one branch in several repositories is one change, and a known one is not listed twice', async () => {
  const f = await add('Lost basket'), list = [pull({ body: `Fixes finding ${f.id}` }), pull({ github: 'me/api', number: 9, url: 'u9', at: 2, draft: true }), pull({ url: 'mine', branch: 'b' }), pull({ url: 'old', branch: 'c', state: 'merged' }), pull({ url: 'd', branch: 'd', draft: true })]
  const got = changesOf('g', list, [f], new Set(['mine']))
  assert.deepEqual(got.map(c => [c.prs.map(p => p.number), c.draft, c.since, c.fixes.map(x => x.title)]), [[[1, 9], false, 2, ['Lost basket']], [[1], true, 5, []]])
})

test('a fixed finding leaves the order, a named one stays and says where', async () => {
  const kept = async (title: string) => ({ ...await add(title), status: 'accepted' as const, core: true }), a = await kept('Fixed'), b = await kept('Named')
  const named = namedIn([pull({ state: 'merged', body: `Fixes finding ${a.id}. Next: finding ${b.id} and finding 99999` })], [a, b])
  const next = nextOf([a, b], new Set(), named)
  assert.deepEqual(next.product.map(x => [x.id, x.named.map(n => n.state)]), [[b.id, ['merged']]])
  assert.equal(named.has(99999), false)
})

test('pull requests are read from GitHub, and what was known stays when GitHub does not answer', async () => {
  await pulls.lookAtPulls(); assert.equal(pulls.pullsError(), null); assert.deepEqual(pulls.changesIn(project, []).map(c => c.title), ['By hand'])
  process.env.GH_DOWN = '1'; await pulls.lookAtPulls()
  assert.match(pulls.pullsError()!, /me\/shop-web: .*error connecting/); assert.equal(pulls.changesIn(project, []).length, 1)
})
