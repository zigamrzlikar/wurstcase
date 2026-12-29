import { fakeCli, tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { after, test } from 'node:test'
import type { Finding, Fix, Project, Run } from '../server/types.ts'
import { everyEach, mapEach } from '../server/each.ts'

/** Stands in for GitHub's program: one repository with two issues, one with none, one without a sign-in. */
const calls = join(tmp, 'gh-calls')
fakeCli('GH', `
const a=process.argv.slice(2);require('fs').appendFileSync(${JSON.stringify(calls)},JSON.stringify(a)+'\\n')
const repo=a[a.indexOf('-R')+1]
if(repo==='me/none'){console.error('the repository has disabled issues');process.exit(1)}
if(repo==='me/out'){console.error('To get started, please run: gh auth login');process.exit(4)}
console.log(JSON.stringify([{number:3,title:'Export fails',body:'Since monday',labels:[{name:'bug'}],url:'https://github.com/me/shop/issues/3'},{number:2,title:'Dark mode',body:'',labels:[{name:'enhancement'}],url:'https://github.com/me/shop/issues/2'}]))`)
/** Stands in for Linear: one issue the factory sent there itself, one that somebody wrote. */
const asked: any[] = [], linear = createServer(async (req, res) => {
  let s = ''; for await (const c of req) s += c
  asked.push(JSON.parse(s)); res.setHeader('content-type', 'application/json')
  const issue = (id: string, title: string) => ({ id, identifier: id.toUpperCase(), url: `https://linear.app/x/${id}`, title, description: 'd', priority: 2, state: { name: 'Todo', type: 'unstarted' }, labels: { nodes: [{ name: 'Bug' }] } })
  res.end(JSON.stringify({ data: { issues: { nodes: [issue('t-1', 'Ours'), issue('t-2', 'Theirs')] } } }))
})
await new Promise<void>(r => linear.listen(0, '127.0.0.1', r)); after(() => linear.close())
process.env.FACTORY_LINEAR_API = `http://127.0.0.1:${(linear.address() as AddressInfo).port}`; process.env.FACTORY_LINEAR_KEY = 'k'

const { defaultConfig, findings, projects, runs } = await import('../server/db.ts')
const { intake, sourceOf } = await import('../server/intake.ts')
const { stageOf } = await import('../server/stage.ts')
const { openThread, shown } = await import('../server/threads.ts')
const { waitsForYou } = await import('../server/work.ts')

const repo = join(tmp, 'projects/on-github'); mkdirSync(repo, { recursive: true })
execFileSync('git', ['init', '-q'], { cwd: repo }); execFileSync('git', ['remote', 'add', 'origin', 'git@github.com:me/shop.git'], { cwd: repo })
const make = async (id: string, path = repo): Promise<Project> => { const p = { id, name: id, repos: [{ name: id, path }], paused: false, createdAt: 1, config: { ...defaultConfig(), linearTeamId: 'team' } }; await projects.insert(p); return p }
const bring = async (p: Project, set = {}) => { const run = await runs.insert(p.id, 'intake', 'manual', { set }); return await intake({ project: p, run, signal: new AbortController().signal, log: () => {} } as never) }

test('issues of a project on GitHub come in without any set-up, and wait for a yes', async () => {
  const p = await make('issues')
  await bring(p); await bring(p)
  const all = await findings.forProject(p.id)
  assert.deepEqual(all.map(f => [f.origin?.key, f.kind, f.status]).sort(), [['me/shop#2', 'feature', 'new'], ['me/shop#3', 'bug', 'new']])
  assert.ok(await everyEach(all, async f => waitsForYou(f)))
  await bring(p, { feed: 'github', filter: '--web', product: 'me/other' })
  const last: string[] = JSON.parse(readFileSync(calls, 'utf8').trim().split('\n').at(-1)!)
  assert.ok(last.includes('me/other') && last.includes('--search=--web') && !last.includes('--web'), 'what you type is never an option')
  await assert.rejects(bring(p, { feed: 'github', product: '-x' }), /owner\/name/)
  await assert.rejects(bring(p, { feed: 'github', product: 'me/out' }), /Sign in under Settings/)
  await assert.doesNotReject(bring(p, { feed: 'github', product: 'me/none' }))
})

test('a source you added comes before the one that is built in', async () => {
  const p = await make('which'), own = { id: 'a', type: 'jira', name: 'Tickets', url: 'u' }, off = await make('off', tmp)
  assert.equal(sourceOf(p, '', []).id, 'github')
  assert.equal(sourceOf(p, '', [own]).id, 'a')
  assert.equal(sourceOf(p, 'linear', [own]).id, 'linear')
  assert.throws(() => sourceOf(p, '', [own, { ...own, id: 'b' }]), /Choose a source/)
  assert.throws(() => sourceOf(off, '', []), /Nothing is connected/)
  assert.throws(() => sourceOf(p, 'gone', []), /was removed/)
})

test('Linear issues of others come in tied to their issue, and our own do not come back', async () => {
  const p = await make('lin'), [mine] = await findings.add(p.id, 0, [{ source: 's', kind: 'bug', title: 'Ours', detail: 'd', evidence: 'e', suggestion: 's', severity: 'low', effort: 'S' }])
  await findings.setLinear(mine, { id: 't-1', identifier: 'T-1' })
  await bring(p, { feed: 'linear' }); await bring(p, { feed: 'linear' })
  const got = (await findings.forProject(p.id)).filter(f => f.origin)
  assert.deepEqual(await mapEach(got, async f => [f.title, f.linearIdentifier, f.severity, await waitsForYou(f)]), [['Theirs', 'T-2', 'high', true]])
  assert.equal(asked.at(-1).variables.filter.team.id.eq, 'team')
  await findings.setStatus(got[0].id, 'accepted')
  assert.equal(await waitsForYou((await findings.get(got[0].id))!), false)
})

test('everything that may be built stands in one place', () => {
  const pr = (state: string) => ({ prs: [{ state }] }) as unknown as Fix
  const at = (x: Partial<Finding>, busy = false, asks = false) => stageOf({ kind: 'bug', status: 'accepted', ...x } as Finding, busy, asks)
  assert.deepEqual([at({}), at({ status: 'new' }), at({ status: 'new' }, false, true), at({ status: 'dismissed' }, true), at({}, true), at({ fix: pr('open') }), at({ fix: pr('merged'), linearDone: true }), at({ linearDone: true })],
    ['ready', null, 'asked', null, 'going', 'review', 'merged', null])
})

test('a conversation opens only after its job, and only by a name that is safe', async () => {
  const p = await make('open'), { id } = await runs.insert(p.id, 'fix', 'manual', {}), thread = { id: 'abcdef12-3456', agent: 'claude' as const, model: 'opus', effort: '', cwd: join(tmp, 'gone'), at: 1 }
  await runs.setThread(id, thread); await runs.setThread(id, { ...thread, id: null, at: 2 })
  const r = (await runs.get(id))!
  const cd = (path: string) => process.platform === 'win32' ? `Set-Location -LiteralPath '${path.replaceAll("'", "''")}' -ErrorAction Stop;` : `cd '${path}' &&`
  assert.deepEqual((await shown(r)).map(t => t.command), [`${cd(repo)} claude --resume abcdef12-3456`, null])
  assert.equal((await shown({ ...r, threads: [{ ...thread, cwd: tmp, agent: 'codex' }] }))[0].command, `${cd(tmp)} codex resume abcdef12-3456`)
  await assert.rejects(openThread(r, 0, 'terminal'), /once the job has ended/)
  await runs.finish(id, 'done', {})
  await assert.rejects(openThread((await runs.get(id))!, 1, 'app'), /not saved/)
  await assert.rejects(openThread((await runs.get(id))!, 7, 'app'), /no such/)
  const odd = { ...(await runs.get(id))!, threads: [{ ...thread, id: 'two words here' }] } as Run
  await assert.rejects(openThread(odd, 0, 'terminal'), /does not trust/)
  assert.equal((await shown(odd))[0].command, null)
})

test('a pull request closes the GitHub issue it came from, and no other', async () => {
  const { closes } = await import('../server/fix.ts'), f = (origin?: unknown) => ({ origin }) as Finding
  assert.equal(closes(f({ type: 'github', key: 'me/shop#3' }), 'me/shop'), 'Closes me/shop#3')
  assert.equal(closes(f({ type: 'github', key: 'me/shop#3' }), 'me/shop-api'), '')
  assert.equal(closes(f({ type: 'linear', key: 'me/shop#3' }), 'me/shop'), ''); assert.equal(closes(f(), 'me/shop'), '')
})

test('requests are read beside a build, but two jobs that touch the project never run together', async () => {
  const { next } = await import('../server/jobs.ts'), r = (id: number, kind: string) => ({ id, kind, projectId: 'a' }) as Run
  assert.equal(next([r(2, 'fix'), r(3, 'intake')], [r(1, 'fix')], 2)?.id, 3)
  assert.equal(next([r(2, 'fix')], [r(1, 'intake')], 2)?.id, 2)
  assert.equal(next([r(2, 'intake')], [r(1, 'intake')], 2), null)
  assert.equal(next([r(2, 'fix')], [r(1, 'persona')], 2), null)
  assert.equal(next([r(3, 'intake')], [r(1, 'fix')], 1), null)
})
