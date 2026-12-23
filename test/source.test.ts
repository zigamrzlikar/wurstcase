import { tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
const { defaultConfig } = await import('../server/db.ts')
const { refresh, sources, heads } = await import('../server/source.ts')

const g = (cwd: string, date: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8', env: { ...process.env, GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date } }).trim()
test('reading from GitHub takes the newest main branch and leaves the local folder alone', async () => {
  const remote = join(tmp, 'remote'), local = join(tmp, 'projects/two')
  mkdirSync(remote); g(remote, '2026-01-01T00:00:00Z', 'init', '-qb', 'main')
  writeFileSync(join(remote, 'a'), 'old'); g(remote, '2026-01-01T00:00:00Z', 'add', '.'); g(remote, '2026-01-01T00:00:00Z', 'commit', '-qm', '1')
  g(tmp, '2026-01-01T00:00:00Z', 'clone', '-q', remote, local)
  writeFileSync(join(local, 'mine'), 'uncommitted')
  g(remote, '2026-02-01T00:00:00Z', 'checkout', '-qb', 'develop'); writeFileSync(join(remote, 'a'), 'new'); g(remote, '2026-02-01T00:00:00Z', 'commit', '-qam', '2')
  g(remote, '2026-03-01T00:00:00Z', 'checkout', '-qb', 'experiment'); writeFileSync(join(remote, 'a'), 'side'); g(remote, '2026-03-01T00:00:00Z', 'commit', '-qam', '3')
  const before = g(local, '', 'for-each-ref')
  const p = { id: 'two', name: 'Two', repos: [{ name: 'two', path: local }], paused: false, createdAt: 1, config: { ...defaultConfig(), source: 'remote' as const } }
  await refresh(p); await refresh(p)
  assert.equal(readFileSync(join(sources(p)[0].path, 'a'), 'utf8'), 'new')
  assert.equal(heads(p), g(remote, '', 'rev-parse', '--short', 'develop'))
  assert.equal(readFileSync(join(local, 'a'), 'utf8'), 'old')
  assert.ok(existsSync(join(local, 'mine')))
  assert.equal(g(local, '', 'for-each-ref'), before)
})
