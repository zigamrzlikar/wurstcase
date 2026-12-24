import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { test } from 'node:test'

test('the demo shows made-up projects and starts no agent', async () => {
  // Ask for a free port, because a real server may be using any fixed one.
  const probe = createServer().listen(0, '127.0.0.1'); await once(probe, 'listening')
  const port = String((probe.address() as any).port); probe.close(); await once(probe, 'close')
  const at = `http://localhost:${port}`, p = spawn(process.execPath, [join(import.meta.dirname, '../scripts/demo.ts')], { env: { ...process.env, FACTORY_PORT: port } })
  try {
    await Promise.race([once(p.stdout, 'data'), once(p, 'exit').then(() => { throw new Error('The demo did not start') })])
    const read = async () => (await fetch(`${at}/api/state`)).json() as Promise<any>, before = await read()
    assert.deepEqual(before.projects.map((x: any) => x.id).sort(), ['crumbline', 'loopstitch', 'mossbook'])
    await fetch(`${at}/api/projects/loopstitch/flow`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    await new Promise(r => setTimeout(r, 300))
    const running = (s: any) => s.active.filter((r: any) => r.status === 'running').length, after = await read()
    assert.equal(running(after), running(before)); assert.ok(after.active.length > before.active.length)
  } finally { if (p.exitCode === null && p.signalCode === null) { p.kill(); await once(p, 'exit') } }
})
