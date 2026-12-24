import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { windowsSecret } from '../server/windows-desktop.ts'

function scratch(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'Wurstcase desktop '))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('the login service uses the selected folder and port without installing a task', t => {
  const dir = scratch(t), output = join(dir, 'service'), data = join(dir, 'my projects')
  const preview = (...args: string[]) => {
    execFileSync(process.execPath, [join(import.meta.dirname, '../scripts/autostart.mjs'), ...args], {
      env: { ...process.env, HOME: dir, UNIT_OUT: output, FACTORY_DATA: data, FACTORY_PORT: '4512' },
    })
    return readFileSync(output, 'utf8')
  }
  const plan = preview()
  if (process.platform === 'win32') {
    const { script, args } = JSON.parse(plan)
    assert.ok(args.endsWith(`serve "${data}" 4512`))
    assert.match(script, /-AtLogOn -User/)
    assert.match(script, /-LogonType Interactive -RunLevel Limited/)
    const off = JSON.parse(preview('off')).script
    assert.match(off, /Unregister-ScheduledTask/)
    assert.doesNotMatch(off, /Start-ScheduledTask/)
  } else {
    assert.ok(plan.includes(data))
    assert.ok(plan.includes('4512'))
  }
})

test('a damaged Windows vault is neither disclosed nor overwritten', async t => {
  const file = join(scratch(t), 'secrets.json'), broken = '{invalid-test-key'
  writeFileSync(file, broken)
  await assert.rejects(windowsSecret(file, 'a', 'test-value'), e =>
    e instanceof Error && !e.message.includes('invalid-test-key') && !e.message.includes('test-value'))
  assert.equal(readFileSync(file, 'utf8'), broken)
})

if (process.platform === 'win32') test('DPAPI migrates old tokens and keeps concurrent edits across reads', async t => {
  const dir = scratch(t), file = join(dir, 'secrets.json')
  writeFileSync(file, JSON.stringify({ first: 'legacy-test-key', second: 'another-test-key' }))
  assert.equal(await windowsSecret(file, 'first'), 'legacy-test-key')
  assert.match(readFileSync(file, 'utf8'), /^dpapi:v1:/)
  assert.doesNotMatch(readFileSync(file, 'utf8'), /legacy-test-key/)
  await Promise.all([windowsSecret(file, 'first', null), windowsSecret(file, 'third', 'other-test-key')])
  assert.equal(await windowsSecret(file, 'first'), null)
  assert.equal(await windowsSecret(file, 'second'), 'another-test-key')
  assert.equal(await windowsSecret(file, 'third'), 'other-test-key')
  assert.deepEqual(readdirSync(dir), ['secrets.json'])
  const broken = 'dpapi:v1:YWJjZA=='
  writeFileSync(file, broken)
  await assert.rejects(windowsSecret(file, 'third', 'replacement'))
  assert.equal(readFileSync(file, 'utf8'), broken)
})
