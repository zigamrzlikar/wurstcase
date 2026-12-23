import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { join } from 'node:path'
import { test } from 'node:test'

test('the demo shows made-up projects and starts no agent', async () => {
  const at = 'http://localhost:4471', p = spawn(process.execPath, [join(import.meta.dirname, '../scripts/demo.ts')], { env: { ...process.env, FACTORY_PORT: '4471' } })
  try {
    await once(p.stdout, 'data')
    const read = async () => (await fetch(`${at}/api/state`)).json() as Promise<any>, before = await read()
    assert.deepEqual(before.projects.map((x: any) => x.id).sort(), ['crumbline', 'loopstitch', 'mossbook'])
    await fetch(`${at}/api/projects/loopstitch/flow`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    await new Promise(r => setTimeout(r, 300))
    const running = (s: any) => s.active.filter((r: any) => r.status === 'running').length, after = await read()
    assert.equal(running(after), running(before)); assert.ok(after.active.length > before.active.length)
  } finally { p.kill(); await once(p, 'exit') }
})
