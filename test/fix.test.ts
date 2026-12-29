import { fakeCli, tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import type { Finding, Fix, Project } from '../server/types.ts'

const { defaultConfig, findings, projects, runs } = await import('../server/db.ts')
const { githubName, checkout, changedFiles, commit, publish, withChange, withRetest } = await import('../server/github.ts')
const { checksOf, judgeRetest, newErrors, offLimits, pullBody, whoFound } = await import('../server/fix.ts')
const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()

test('GitHub names, also behind an SSH alias, and nothing else', () => {
  for (const r of ['git@github-me:me/shop.git', 'https://github.com/me/shop', 'https://github.com/me/shop.git', 'ssh://git@github.com/me/shop.git']) assert.equal(githubName(r), 'me/shop', r)
  for (const r of ['git@bitbucket.org:me/shop.git', 'https://evil.com/github.com/me/shop', '']) assert.equal(githubName(r), null, r)
})

test('a fix may not touch packages, secrets or what runs elsewhere', () => {
  const bad = ['.github/workflows/ci.yml', 'web/.env.local', 'package.json', 'api/requirements.txt', 'cert.pem', '.claude/settings.json']
  assert.deepEqual(offLimits([...bad, 'src/environment.ts', 'src/package.tsx', 'docs/github.md']), bad)
})

test('checks come from the project, and an empty test script is not one', () => {
  const d = join(tmp, 'checks'); mkdirSync(d)
  assert.deepEqual(checksOf(d), [])
  writeFileSync(join(d, 'package.json'), JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1', build: 'vite build' } })); writeFileSync(join(d, 'tsconfig.json'), '{}')
  assert.deepEqual(checksOf(d), ['npx --no-install tsc --noEmit', 'npm run build'])
})

test('"fixed" needs steps and a picture that exists', () => {
  const shots = join(tmp, 'shots'); mkdirSync(shots); writeFileSync(join(shots, '2.jpg'), '')
  const o = { verdict: 'fixed', steps: 'Opened /', saw: 'It fits', screenshot: '2.jpg', broke: [] }
  assert.equal(judgeRetest(o, shots).verdict, 'fixed')
  assert.equal(judgeRetest({ ...o, screenshot: '9.jpg' }, shots).verdict, 'could_not_tell')
  assert.equal(judgeRetest({ ...o, screenshot: '../2.jpg' }, shots).shot, null)
  assert.equal(judgeRetest({ ...o, steps: ' ' }, shots).verdict, 'could_not_tell')
  assert.equal(judgeRetest({ ...o, verdict: 'still_there', screenshot: '' }, shots).verdict, 'still_there')
})

test('in a project with old type errors, only the new ones count', () => {
  const old = "a.ts(3,1): error TS2322: Bad type\nb.ts(1,1): error TS7016: No types"
  assert.deepEqual(newErrors(old, old.replace('3,1', '9,4')), [])
  assert.deepEqual(newErrors(old, `${old}\na.ts(8,1): error TS2322: Bad type`), ['a.ts(8,1): error TS2322: Bad type'])
})

test('the retest replaces only its own part of the pull request', () => {
  const f = { detail: 'Cut off', source: 'Jonas', evidence: '/' } as Finding
  const body = `${pullBody(f, { summary: 'Fits now', risk: '' }, [{ repo: 'web', command: '', result: 'none' }])}\nMy own note`
  const next = withRetest(withRetest(body, 'Fixed'), 'Still there')
  assert.ok(next.includes('Still there') && next.includes('My own note') && !next.includes('Fixed') && !next.includes('Not done yet'))
  const improved = withRetest(withChange(next, 'Now solid'), 'Fixed')
  assert.ok(improved.includes('Fits now') && improved.indexOf('Now solid') < improved.indexOf('Fixed') && !improved.includes('Still there'))
  assert.ok(withRetest('Rewritten by hand', 'Fixed').startsWith('Rewritten by hand'))
})

const project = (id: string, path: string): Project => ({ id, name: id, repos: [{ name: 'shop-app', path }], paused: false, createdAt: 1, config: { ...defaultConfig(), personas: [{ id: 'ana', name: 'Ana', role: 'r', goal: '', context: '', device: 'desktop', patience: 'low' }] } })
const item = { source: 'x', kind: 'ux', title: 'Menu is cut off', detail: 'd', evidence: 'e', suggestion: 's', severity: 'low' as const, effort: 'S' as const }

test('the persona who met the problem comes back, on the same account', async () => {
  const p = project('who', tmp); await projects.insert(p)
  const run = await runs.insert('who', 'persona', 'manual', { personaId: 'jonas' }), jonas = { ...p.config.personas[0], id: 'jonas', name: 'Jonas' }
  await runs.finish(run.id, 'done', { output: { persona: jonas, account: 'Pro' } })
  const [a] = await findings.add('who', run.id, [item]), [b] = await findings.add('who', 999, [{ ...item, title: 'From the code' }])
  assert.deepEqual([await whoFound(p, (await findings.get(a))!)].map(w => [w!.who.name, w!.tier, w!.same]), [['Jonas', 'pro', true]])
  assert.deepEqual([await whoFound(p, (await findings.get(b))!)].map(w => [w!.who.name, w!.same]), [['Ana', false]])
})

test('a fix is made in its own clone, pushed to its own branch, and picks up what you pushed', async () => {
  const remote = join(tmp, 'remote.git'), mine = join(tmp, 'mine'), calls = join(tmp, 'gh.log')
  git(tmp, 'init', '-q', '--bare', '-b', 'main', remote); git(tmp, 'clone', '-q', remote, mine)
  for (const [k, v] of [['user.name', 'Me'], ['user.email', 'me@example.com']]) git(mine, 'config', k, v)
  git(mine, 'checkout', '-q', '-b', 'main'); writeFileSync(join(mine, 'a.txt'), 'old'); git(mine, 'add', '-A'); git(mine, 'commit', '-qm', 'one'); git(mine, 'push', '-q', 'origin', 'main')
  // The address looks like GitHub and leads to the folder above.
  git(mine, 'remote', 'set-url', 'origin', 'git@github.com:me/shop.git')
  const config = join(tmp, 'gitconfig')
  git(tmp, 'config', '--file', config, `url.${pathToFileURL(remote).href}.insteadOf`, 'git@github.com:me/shop.git')
  fakeCli('GH', `
    const args = process.argv.slice(2)
    require('node:fs').appendFileSync(${JSON.stringify(calls)}, args.join(' ') + '\\n')
    if (args[1] === 'list') console.log('[]')
    else if (args[1] === 'create') console.log('https://github.com/me/shop/pull/7')
    else process.exit(1)
  `)
  const p = project('shop', mine), signal = new AbortController().signal
  writeFileSync(join(mine, 'a.txt'), 'my unsaved work')
  process.env.GIT_CONFIG_GLOBAL = config
  process.env.GIT_ALLOW_PROTOCOL = 'file'
  try {
    const [c] = await checkout(p, 5, [], signal)
    assert.equal(readFileSync(join(c.dir, 'a.txt'), 'utf8'), 'old')
    writeFileSync(join(c.dir, 'a.txt'), 'new'); writeFileSync(join(c.dir, 'b c.txt'), 'x')
    assert.deepEqual(changedFiles(c.dir), ['a.txt', 'b c.txt'])
    await commit(c.dir, 'Fix it', false)
    const made = await publish(c, 'factory/5-fix', 'Fix it', 'body', signal)
    assert.equal(made.number, 7)
    assert.match(readFileSync(calls, 'utf8'), /pr create -R me\/shop --draft --head factory\/5-fix --base main/)
    assert.equal(git(remote, 'show', 'main:a.txt'), 'old')
    assert.equal(git(remote, 'log', '-1', '--format=%an', 'factory/5-fix'), 'Me')
    assert.equal(readFileSync(join(mine, 'a.txt'), 'utf8'), 'my unsaved work')
    const pr = { ...made, repo: 'shop-app', github: c.github, branch: 'factory/5-fix', base: 'main', commit: '', files: [] }
    git(mine, 'fetch', '-q', 'origin'); git(mine, 'checkout', '-qf', 'factory/5-fix'); writeFileSync(join(mine, 'mine.txt'), '1'); git(mine, 'add', '-A'); git(mine, 'commit', '-qm', 'mine'); git(mine, 'push', '-q', 'origin', 'factory/5-fix')
    const [again] = await checkout(p, 5, [pr], signal)
    assert.ok(existsSync(join(again.dir, 'mine.txt')))
    assert.equal(again.base, 'main')
  } finally { delete process.env.GIT_ALLOW_PROTOCOL; delete process.env.GIT_CONFIG_GLOBAL }
})

test('the fix is stored next to the proof, not over it', async () => {
  await projects.insert(project('store', tmp)); const [id] = await findings.add('store', 1, [item])
  await findings.setFix(id, { result: 'opened', prs: [], branch: 'b' } as unknown as Fix)
  assert.equal((await findings.get(id))!.fix!.branch, 'b'); assert.equal((await findings.get(id))!.proof, null)
})
