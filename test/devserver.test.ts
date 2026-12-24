import { tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
const { startDev, workingCopy } = await import('../server/devserver.ts')

const repo = join(tmp, 'projects/app')
mkdirSync(join(repo, '.git'), { recursive: true })
writeFileSync(join(repo, 'dev.js'), "require('fs').writeFileSync('AGENTS.md','x'); require('http').createServer((q,r)=>r.end('ok')).listen(process.env.PORT,'127.0.0.1',()=>console.log('ready on http://127.0.0.1:'+process.env.PORT))")

async function assertStopped(url: string) {
  for (let i = 0; i < 50; i++) {
    try { await fetch(url, { headers: { connection: 'close' } }) } catch { return }
    await sleep(100)
  }
  assert.fail('Dev server was still answering after five seconds')
}

test('a dev server that writes files leaves the project folder as it was, and is stopped', { timeout: 20_000 }, async t => {
  const copy = await workingCopy(repo, 1)
  const dev = await startDev('node dev.js', copy.path, new AbortController().signal)
  t.after(dev.stop)
  assert.equal(await (await fetch(dev.url)).text(), 'ok')
  assert.ok(existsSync(join(copy.path, 'AGENTS.md')))
  assert.deepEqual(readdirSync(repo).sort(), ['.git', 'dev.js'])
  dev.stop()
  await assertStopped(dev.url)
  copy.remove()
  assert.equal(existsSync(copy.path), false)
})

test('a command that fails says so with its output', { timeout: 20_000 }, async () => {
  await assert.rejects(startDev(`node -e "console.error('broken setup'); process.exitCode = 3"`, repo, new AbortController().signal), /code 3.*broken setup/s)
})

test('an already cancelled visit does not start a command', async () => {
  await assert.rejects(startDev('node --version', repo, AbortSignal.abort()), /Cancelled/)
})

test('cancelling a running npm command also stops its server', { timeout: 30_000 }, async t => {
  const dir = join(tmp, 'projects/dev server')
  mkdirSync(dir)
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { dev: 'node ../app/dev.js' } }))
  const ac = new AbortController()
  const dev = await startDev('npm run dev', dir, ac.signal)
  t.after(dev.stop)
  assert.equal(await (await fetch(dev.url)).text(), 'ok')
  ac.abort()
  await assertStopped(dev.url)
})

test('a dev server with its own certificate counts as started', { timeout: 20_000 }, async () => {
  const dir = join(tmp, 'projects/secure'); mkdirSync(dir, { recursive: true })
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-subj', '/CN=app.test', '-days', '1', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem')], { stdio: 'ignore' })
  writeFileSync(join(dir, 'dev.js'), "const f=require('fs');require('https').createServer({key:f.readFileSync('k.pem'),cert:f.readFileSync('c.pem')},(q,r)=>r.end('ok')).listen(process.env.PORT,'127.0.0.1',()=>console.log('ready on https://127.0.0.1:'+process.env.PORT))")
  const dev = await startDev('node dev.js', dir, new AbortController().signal)
  assert.match(dev.url, /^https:/)
  dev.stop()
})
