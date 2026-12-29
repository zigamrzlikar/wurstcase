import { fakeCli, tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import type { Finding, Project } from '../server/types.ts'

/** Stands in for the agent: every start takes the next turn, writes its files and gives its answer. */
const turns = join(tmp, 'turns.json'), asked = join(tmp, 'asked-fix.json')
fakeCli('CLAUDE', `
const fs=require('fs'),path=require('path');let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{
const all=JSON.parse(fs.readFileSync(${JSON.stringify(turns)},'utf8')),t=all.shift();fs.writeFileSync(${JSON.stringify(turns)},JSON.stringify(all))
const a=JSON.parse(fs.readFileSync(${JSON.stringify(asked)},'utf8'));a.push(s);fs.writeFileSync(${JSON.stringify(asked)},JSON.stringify(a))
for(const [f,x] of Object.entries(t.files||{})){fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,x)}
console.log(JSON.stringify({type:'result',subtype:'success',total_cost_usd:1,structured_output:t.output}))})`)

const { defaultConfig, findings, projects, runs } = await import('../server/db.ts')
const { failedAsTest, isTestFile, testCommand } = await import('../server/failing.ts')
const { fix } = await import('../server/fix.ts')
const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()

const remote = join(tmp, 'sum.git'), mine = join(tmp, 'sum'), calls = join(tmp, 'gh-fix.log')
git(tmp, 'init', '-q', '--bare', '-b', 'main', remote); git(tmp, 'clone', '-q', remote, mine)
for (const [k, v] of [['user.name', 'Me'], ['user.email', 'me@example.com']]) git(mine, 'config', k, v)
git(mine, 'checkout', '-q', '-b', 'main')
writeFileSync(join(mine, 'package.json'), JSON.stringify({ type: 'module', scripts: { test: 'node --test' } }))
writeFileSync(join(mine, 'sum.js'), 'export const sum = (a, b) => a - b\n')
git(mine, 'add', '-A'); git(mine, 'commit', '-qm', 'one'); git(mine, 'push', '-q', 'origin', 'main')
git(mine, 'remote', 'set-url', 'origin', 'git@github.com:me/sum.git')
git(tmp, 'config', '--file', join(tmp, 'gitconfig-fix'), `url.${pathToFileURL(remote).href}.insteadOf`, 'git@github.com:me/sum.git'); process.env.GIT_ALLOW_PROTOCOL = 'file'; process.env.GIT_CONFIG_GLOBAL = join(tmp, 'gitconfig-fix')
fakeCli('GH', `
require('fs').appendFileSync(${JSON.stringify(calls)},JSON.stringify(process.argv.slice(2))+'\\n');console.log(process.argv[3]==='list'?'[]':'https://github.com/me/sum/pull/7')`)

const p: Project = { id: 'sum', name: 'Sum', repos: [{ name: 'sum', path: mine }], paused: false, createdAt: 1, config: defaultConfig() }
await projects.insert(p)
const shows = (n: number) => `import { test } from 'node:test'\nimport assert from 'node:assert/strict'\nimport { sum } from './sum.js'\ntest('adds', () => assert.equal(sum(2, 2), ${n}))\n`
const wrote = (text: string, file = 'adds.test.js') => ({ files: { [`sum/${file}`]: text }, output: { result: 'written', repository: 'sum', file, title: 'Test that it adds', why: 'It adds 2 and 2 and gets 0.' } })
const changed = (code: string, more = {}) => ({ files: { 'sum/sum.js': `export const sum = (a, b) => ${code}\n`, ...more }, output: { result: 'changed', title: 'Add instead of subtract', summary: 'It adds now.', where: 'sum.js:1', risk: '' } })
async function go(kind: Finding['kind'], ...steps: object[]) {
  writeFileSync(turns, JSON.stringify(steps)); writeFileSync(asked, '[]'); writeFileSync(calls, '')
  const run = await runs.insert(p.id, 'fix', 'manual', {}), [id] = await findings.add(p.id, run.id, [{ source: 'x', kind, title: `Sums are wrong ${run.id}`, detail: `d${run.id}`, evidence: 'e', suggestion: 's', severity: 'low', effort: 'S' }])
  run.params.findingId = id
  const error = await fix({ project: p, run, signal: new AbortController().signal, log: () => {} } as never).then(() => null, e => e as Error)
  const made = readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l) as string[]).find(a => a[1] === 'create')
  return { id, error, fix: (await findings.get(id))!.fix!, body: made?.[made.indexOf('--body') + 1], prompts: JSON.parse(readFileSync(asked, 'utf8')) as string[], left: JSON.parse(readFileSync(turns, 'utf8')).length }
}

test('a bug gets a test that fails first, in a commit of its own, and the fix cannot bend it', async () => {
  const r = await go('bug', wrote(shows(4)), changed('a + b', { 'sum/adds.test.js': shows(0) }))
  assert.equal(r.error, null); assert.equal(r.fix.test?.result, 'shown')
  assert.match(r.prompts[1], /sum\/adds\.test\.js/)
  assert.match(r.body!, /`adds\.test\.js` in sum fails without this change and passes with it/)
  assert.deepEqual(git(remote, 'log', '--format=%s', `main..${r.fix.branch}`).split('\n'), ['Add instead of subtract', 'Test that it adds'])
  assert.equal(git(remote, 'show', `${r.fix.branch}:adds.test.js`), shows(4).trim())
})

test('a test that passes on the old code, or cannot start, is not kept, and the result says so', async () => {
  const r = await go('bug', wrote(shows(0)), wrote(`import './later.js'\n${shows(4)}`), changed('a + b'))
  assert.equal(r.error, null); assert.equal(r.left, 0)
  assert.match(r.prompts[1], /passes on the code as it is/)
  assert.deepEqual([r.fix.test?.result, r.fix.prs[0].files], ['none', ['sum.js']])
  assert.match(r.body!, /No test shows this problem\. The agent wrote a test, but it could not run here/)
})

test('an agent that changes the code instead of writing a test is undone', async () => {
  const r = await go('bug', { ...wrote(shows(4)), files: { 'sum/adds.test.js': shows(4), 'sum/sum.js': 'x' } }, { output: { result: 'cannot', repository: '', file: '', title: '', why: 'Only a browser shows it.' } }, changed('a + b'))
  assert.equal(r.fix.test?.why, 'Only a browser shows it.'); assert.deepEqual(r.fix.prs[0].files, ['sum.js'])
})

test('a fix that leaves the test failing goes back once, and is not opened if it still fails', async () => {
  const good = await go('bug', wrote(shows(4)), changed('a * 3'), changed('a + b'))
  assert.equal(good.error, null); assert.match(good.prompts[2], /It still fails with your change/)
  const bad = await go('bug', wrote(shows(4)), changed('a * 3'), changed('a * 5'))
  assert.match(bad.error!.message, /adds\.test\.js, still fails/); assert.equal(bad.body, undefined)
  const bent = await go('bug', wrote(shows(4)), changed('a * 3'), changed('a - b + 0', { 'sum/adds.test.js': shows(0) }))
  assert.match(bent.error!.message, /no longer shows the problem/); assert.equal(bent.body, undefined)
})

test('no change means the test does not stay behind either', async () => {
  const r = await go('bug', wrote(shows(4)), { output: { result: 'too_big', title: '', summary: 'Needs you', where: '', risk: '' } })
  assert.equal(r.fix.result, 'too_big'); assert.equal(r.body, undefined)
  assert.ok(!existsSync(join(tmp, 'data/fixes', String(r.id), 'sum/adds.test.js')))
})

test('how something looks, and new things, are not asked for a failing test', async () => {
  const r = await go('ui', changed('a + b'))
  assert.equal(r.prompts.length, 1); assert.match(r.fix.test!.why, /how it looks/)
})

test('how one test file is run, and what counts as a test that failed', () => {
  const d = join(tmp, 'runners'), say = (script: string) => { writeFileSync(join(d, 'package.json'), JSON.stringify({ scripts: { test: script } })); return testCommand(d, 'a.test.ts') }; mkdirSync(d)
  assert.equal(testCommand(tmp, 'a.test.ts'), null)
  assert.equal(say('jest'), 'npm run test -- --runTestsByPath "a.test.ts"')
  assert.equal(say('vitest run'), 'npm run test -- "a.test.ts"')
  assert.equal(say('NODE_ENV=test node --test --experimental-strip-types src/*.test.ts src/b.test.ts'), 'NODE_ENV=test node --test --experimental-strip-types "a.test.ts"')
  assert.equal(say('playwright test'), null); assert.equal(say('jest && rm -rf x'), null)
  for (const f of ['src/a.test.tsx', 'src/__tests__/a.js', 'app/[id]/page.spec.ts']) assert.ok(isTestFile(f), f)
  for (const f of ['src/a.ts', "a'b.test.ts", '../a.test.ts', '$(x).test.ts', '']) assert.ok(!isTestFile(f), f)
  assert.ok(failedAsTest('Tests:       1 failed, 2 passed, 3 total') && failedAsTest(' Tests  1 failed (1)') && failedAsTest('# fail 1'))
  assert.ok(!failedAsTest('Test suite failed to run\nTests: 0 total') && !failedAsTest("# fail 1\nCannot find module './x'") && !failedAsTest('Tests: 3 passed'))
})
