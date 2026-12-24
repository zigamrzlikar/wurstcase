import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { tmp } from './setup.ts'
const { allowed, ask, build, words } = await import('../server/mac-desktop.ts')
const { linkTo } = await import('../server/notify.ts')

test('the link of a message becomes the click, and is not shown as text', () => {
  const link = linkTo('direction/12')
  assert.deepEqual(words(`Crumbline: The problem is real.\n${link}`), { body: 'Crumbline: The problem is real.', link })
  assert.deepEqual(words(`Crumbline: ${link}`), { body: 'Crumbline', link })
  assert.deepEqual(words(`- One: ${linkTo('vote/a')}\n- Two: ${linkTo('vote/b')}\n${link}`), { body: '- One\n- Two', link }, 'the last link says what the message is about')
  assert.deepEqual(words('It got here', link), { body: 'It got here', link }, 'a message without a link still opens its project')
  assert.deepEqual(words(`Vote: ${linkTo('vote/a')}`, link).link, link, 'the sender knows best')
  assert.deepEqual(words('This is a test'), { body: 'This is a test', link: linkTo('') })
  assert.deepEqual(words('See https://github.com/a/b/pull/1'), { body: 'See https://github.com/a/b/pull/1', link: linkTo('') }, 'other addresses stay readable')
})

const tools = process.platform === 'darwin' && spawnSync('/usr/bin/xcode-select', ['-p']).status === 0
test('the Mac app that shows notifications has the name and logo, and is built once', { skip: !tools }, async () => {
  const app = join(tmp, 'with space', 'Wurstcase.app'), program = await build(app)
  execFileSync('/usr/bin/codesign', ['--verify', '--strict', app])
  const plist = (key: string) => execFileSync('/usr/bin/plutil', ['-extract', key, 'raw', join(app, 'Contents/Info.plist')], { encoding: 'utf8' }).trim()
  assert.equal(plist('CFBundleName'), 'Wurstcase')
  assert.ok(existsSync(join(app, 'Contents/Resources', plist('CFBundleIconFile'))))
  const { mtimeMs } = statSync(program)
  assert.equal(await build(app), program)
  assert.equal(statSync(program).mtimeMs, mtimeMs)
})

test('tests and the demo never make macOS ask', async () => {
  assert.equal(await allowed(), null); assert.equal(await ask(), null)
})
