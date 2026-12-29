import { tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, parse } from 'node:path'
import { test } from 'node:test'
import { folderOf, short, tail } from '../web/src/folders.ts'

const { folder } = await import('../server/places.ts')
const { findRepos } = await import('../server/discover.ts')
const { judge } = await import('../server/stages.ts')

test('setup groups Windows projects by the closest chosen folder without matching siblings', () => {
  const root = 'C:\\Users\\Ana\\My Projects', group = root + '\\team'
  assert.equal(folderOf(group + '\\web', [root]), root)
  assert.equal(folderOf('c:/users/ana/My Projects/team/web', [group, root]), group)
  assert.equal(folderOf(group, [root, group]), group)
  assert.equal(folderOf(root + '-old\\web', [root]), undefined)
  assert.equal(folderOf('\\\\server\\share\\web', ['\\\\server\\share']), '\\\\server\\share')
  assert.equal(short(root), '~\\My Projects')
  assert.equal(tail(group + '\\backend'), '…\\team\\backend')
})

test('POSIX folders preserve case and literal backslashes', () => {
  const folders = ['/home/ana/code']
  assert.equal(folderOf('/home/ana/code/web', folders), folders[0])
  assert.equal(folderOf('/home/ana/code-old', folders), undefined)
  assert.equal(folderOf('/home/ana/code\\web', folders), undefined)
  assert.equal(folderOf('/home/ana/Code/web', folders), undefined)
  assert.equal(short(folders[0]), '~/code')
})

test('the setup screen can associate a detected repository with its selected parent', async () => {
  const root = join(tmp, 'My Projects'), child = join(root, 'team', 'web')
  mkdirSync(join(child, '.git'), { recursive: true })
  const selected = [folder(root)]
  const repos = await findRepos(selected)
  assert.equal(repos.length, 1)
  assert.equal(folderOf(repos[0].path, selected), root)
  assert.throws(() => folder(parse(root).root), /not everything/)
  assert.throws(() => folder('~'), /not everything/)
})

test('proof accepts native or Git paths including spaces, but rejects directories and sibling repos', () => {
  const repo = join(tmp, 'My Projects', 'web'), sibling = repo + '-old'
  for (const dir of [repo, sibling]) {
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'my file.ts'), 'export {}')
  }
  const evaluate = (code: string) => judge({ verdict: 'confirmed', code }, 1, [repo], () => false)
  for (const code of ['web/src/my file.ts:1', join('web', 'src', 'my file.ts') + ':1', join(repo, 'src', 'my file.ts') + '#L1', '`src/my file.ts:1-2`']) {
    assert.equal(evaluate(code).code, code)
    assert.equal(evaluate(code).verdict, 'confirmed')
  }
  for (const code of ['src', '../web-old/src/my file.ts', join(sibling, 'src', 'my file.ts')]) {
    assert.equal(evaluate(code).verdict, 'unclear')
  }
})
