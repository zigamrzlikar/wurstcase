import { tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Project, Run } from '../server/types.ts'

let api = { fail: false, creates: 0, issues: new Map<string, any>(), auth: '' }
const mock = createServer(async (req, res) => {
  let s = ''; for await (const c of req) s += c
  const { query, variables: v } = JSON.parse(s)
  api.auth = req.headers.authorization ?? ''
  const issue = (id: string) => ({ id, identifier: 'KAL-1', url: 'https://linear.app/x', state: { name: 'Todo', type: 'unstarted' }, ...api.issues.get(id) })
  let data: any
  if (query.includes('issueCreate')) {
    api.creates++; api.issues.set(v.input.id, { title: v.input.title })
    if (api.fail) { api.fail = false; res.destroy(); return }
    data = { issueCreate: { success: true, issue: issue(v.input.id) } }
  } else data = { issues: { nodes: v.ids.filter((i: string) => api.issues.has(i)).map(issue) } }
  res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ data }))
}).listen(0)
process.env.FACTORY_LINEAR_API = `http://127.0.0.1:${(mock.address() as any).port}`
process.env.FACTORY_LINEAR_KEY = 'lin_api_test'

const { findings, projects, runs, settings, defaultConfig } = await import('../server/db.ts')
const { bundleFor } = await import('../server/discover.ts')
const { addLogEntry, replaceBlock, writePage } = await import('../server/knowledge.ts')
const { pushFinding, syncStates } = await import('../server/linear.ts')
const { holdReason, isDue } = await import('../server/queue.ts'), { next } = await import('../server/jobs.ts')
const { agentArgs } = await import('../server/agents/claude.ts')
const { isLocal } = await import('../server/index.ts')
test.after(() => { mock.close(); mock.closeAllConnections() })

const project: Project = { id: 'shop', name: 'Shop', repos: [{ name: 'shop-web', path: join(tmp, 'projects/shop-web') }], paused: false, createdAt: 1, config: { ...defaultConfig(), bundle: 'shop', linearTeamId: 'team' } }
await projects.insert(project)
const item = (title: string) => ({ source: 'Ana', kind: 'ux', title, detail: 'd', evidence: 'e', suggestion: 's', severity: 'high' as const, effort: 'S' as const })
const run = (id: number, projectId: string) => ({ id, projectId }) as Run

test('one job per project at a time, within the limit', () => {
  assert.equal(next([run(2, 'a'), run(3, 'b')], [run(1, 'a')], 2)?.id, 3)
  assert.equal(next([run(3, 'b')], [run(1, 'a')], 1), null)
  assert.equal(next([run(2, 'a')], [run(1, 'a')], 4), null)
})

test('scheduled jobs wait when the weekly allowance is used up, and resume after it resets', () => {
  const u = { fiveHour: 0, sevenDay: 0.8, sevenDayResetsAt: 100, at: 0 }
  assert.match(holdReason(u, 0.7, 50_000)!, /80%/)
  assert.equal(holdReason(u, 0.7, 200_000), null)
  assert.equal(holdReason({ ...u, sevenDay: 0.5 }, 0.7, 50_000), null)
})

test('a job is due after its interval, never when off or not yet run', () => {
  const day = 86_400_000, last = { createdAt: 0 } as Run
  assert.equal(isDue(last, 7, 7 * day), true)
  assert.equal(isDue(last, 7, 6 * day), false)
  assert.equal(isDue(last, 0, 99 * day), false)
  assert.equal(isDue(null, 7, 99 * day), false)
})

test('a repeated finding counts up and a dismissed one stays dismissed', async () => {
  const r = await runs.insert('shop', 'persona', 'manual')
  const [id] = await findings.add('shop', r.id, [item('Fix the checkout button')])
  await findings.setStatus(id, 'dismissed')
  assert.deepEqual(await findings.add('shop', r.id, [item('Fix the  checkout button!')]), [])
  assert.equal((await findings.get(id))!.seen, 2)
  assert.equal((await findings.get(id))!.status, 'dismissed')
})

test('Linear: a retry after a lost reply does not create a second issue, and states come back', async () => {
  const [id] = await findings.add('shop', 1, [item('Add search')])
  api.fail = true
  await assert.rejects(pushFinding(id))
  const f = await pushFinding(id)
  assert.equal(f.linearIdentifier, 'KAL-1')
  assert.equal(api.creates, 1)
  assert.equal(api.auth, 'lin_api_test')
  api.issues.set(f.linearId!, { state: { name: 'Done', type: 'completed' } })
  await syncStates()
  assert.equal((await findings.get(id))!.linearDone, true)
})

test('knowledge: factory pages are added, pages by people stay as they were', async () => {
  const o = { type: 'Overview', title: 'Shop: overview', description: 'd', tag: 'overview', model: 'sonnet', repos: [], body: '# Shop' }
  await writePage(project, 'factory-overview.md', o); await writePage(project, 'factory-overview.md', o)
  const read = (f: string) => readFileSync(join(tmp, 'knowledge/shop', f), 'utf8')
  assert.equal(read('project.md'), 'Written by a person\n')
  assert.match(read('factory-overview.md'), /status: draft/)
  assert.equal(read('index.md').match(/factory-overview\.md/g)!.length, 1)
  assert.match(read('index.md'), /\[Project\]\(project\.md\)/)
  assert.ok(read('log.md').indexOf('Wurstcase') < read('log.md').indexOf('2026-01-02'))
})

test('knowledge: what you keep out is never matched to a folder of notes', async () => {
  assert.equal(await bundleFor('shop-web'), 'shop')
  await settings.set({ keepOut: ['shop'] })
  assert.equal(await bundleFor('shop-web'), null)
  await settings.set({ keepOut: [] })
})

test('log entries of one day share a heading', () => {
  const a = addLogEntry('# L\n\n## 2026-01-01\n- old\n', 'L', '2026-01-02', '- one')
  const b = addLogEntry(a, 'L', '2026-01-02', '- two')
  assert.equal(b.match(/## 2026-01-02/g)!.length, 1)
  assert.ok(b.indexOf('- two') < b.indexOf('- old'))
  assert.equal(replaceBlock(replaceBlock('a', 'x'), 'y').includes('x'), false)
})

test('agents get no shell and no write tools', () => {
  const a = agentArgs({ system: '', tools: ['Read'], schema: {} }, { model: 'sonnet', maxCost: 1 })
  assert.ok(a.includes('--restricted') && a.includes('--strict-mcp-config'))
  assert.equal(a[a.indexOf('--tools') + 1], 'Read')
  assert.match(a[a.indexOf('--settings') + 1], /\.env/)
})

test('the server answers only its own page on this computer', () => {
  const req = (method: string, headers: object) => isLocal({ method, headers } as any, 4400)
  assert.equal(req('GET', { host: 'localhost:4400' }), true)
  assert.equal(req('GET', { host: 'evil.example:4400' }), false)
  assert.equal(req('POST', { host: 'localhost:4400', origin: 'https://evil.example', 'content-type': 'application/json' }), false)
  assert.equal(req('POST', { host: 'localhost:4400', 'content-type': 'text/plain' }), false)
})
