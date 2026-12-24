import { fakeCli, tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { after, test } from 'node:test'

const asked: Record<string, string>[] = [], used: string[] = []
let life = 86_399, refuse = false, n = 0
const linear = createServer(async (q, r) => {
  let s = ''; for await (const c of q) s += c
  r.setHeader('content-type', 'application/json')
  if (q.url!.startsWith('/oauth/')) {
    asked.push({ path: q.url!, ...Object.fromEntries(new URLSearchParams(s)) })
    if (refuse) { r.statusCode = 400; return r.end('{"error":"invalid_grant"}') }
    n++; return r.end(JSON.stringify({ access_token: `access${n}`, refresh_token: `refresh${n}`, expires_in: life }))
  }
  used.push(q.headers.authorization ?? ''); r.end('{"data":{"team":{"states":{"nodes":[]}}}}')
}).listen(0)
process.env.FACTORY_LINEAR_API = `http://127.0.0.1:${(linear.address() as any).port}/graphql`
after(() => linear.close())

// A gh that shows its code, and signs in once a file says you entered it.
const entered = join(tmp, 'entered'), signed = join(tmp, 'signed')
fakeCli('GH', `
const { existsSync, writeFileSync } = require('node:fs')
const signed = ${JSON.stringify(signed)}, entered = ${JSON.stringify(entered)}
switch (process.argv[3]) {
  case 'token': process.exit(existsSync(signed) ? 0 : 1)
  case 'status': console.log('  ✓ Logged in to github.com account ana (keyring)'); break
  case 'login':
    console.error('! First copy your one-time code: AB12-CD34')
    const timer = setInterval(() => {
      if (existsSync(entered)) { clearInterval(timer); writeFileSync(signed, '') }
    }, 50)
    break
  default: process.exit(1)
}`)

const { openStates, getKey } = await import('../server/linear.ts')
const s = await import('../server/signin.ts')
const until = async (ok: () => Promise<boolean>) => { for (let i = 0; i < 200; i++) { if (await ok()) return; await new Promise(r => setTimeout(r, 25)) } assert.fail('took too long') }
const begin = () => new URL(s.startLinear('client-id-of-mine').url).searchParams
const back = (state: string, more: Record<string, string> = { code: 'c' }) => s.finishLinear(new URLSearchParams({ state, ...more }))

test('Linear is signed in to with PKCE and without a secret', async () => {
  assert.throws(() => s.startLinear(''), /client ID/)
  const q = begin()
  assert.deepEqual([q.get('redirect_uri'), q.get('code_challenge_method'), q.get('scope')], [s.CALLBACK, 'S256', 'read,write'])
  await back(q.get('state')!)
  const form = asked.at(-1)!
  assert.equal(createHash('sha256').update(form.code_verifier).digest('base64url'), q.get('code_challenge'))
  assert.ok(!('client_secret' in form))
  await openStates('t'); assert.equal(used.at(-1), 'Bearer access1')
  assert.ok(await s.signedIn())
  await assert.rejects(back(q.get('state')!), /no longer valid/, 'an answer counts once')
})

test('an answer nobody asked for, or a refusal, connects nothing', async () => {
  const q = begin(), before = asked.length
  await assert.rejects(back('made-up'), /no longer valid/)
  await assert.rejects(back(q.get('state')!, { error: 'access_denied' }), /did not allow/)
  assert.equal(asked.length, before)
})

test('a sign-in that runs out is renewed once, also when several jobs need it', async () => {
  life = 60; await back(begin().get('state')!); life = 86_399
  const before = asked.length
  await Promise.all([openStates('t'), openStates('t'), openStates('t')])
  assert.equal(asked.length, before + 1)
  assert.equal(asked.at(-1)!.grant_type, 'refresh_token')
  assert.deepEqual(used.slice(-3), Array(3).fill(`Bearer access${n}`))
  life = 60; await back(begin().get('state')!); refuse = true
  await assert.rejects(openStates('t'), /Sign in again in Settings/)
  refuse = false; await openStates('t')
})

test('disconnecting forgets the sign-in and ends it at Linear, and a key still works', async () => {
  await s.dropLinear()
  assert.equal(asked.at(-1)!.path, '/oauth/revoke')
  assert.equal(await getKey(), null)
  await s.storeLinear('lin_api_x'); await openStates('t')
  assert.equal(used.at(-1), 'lin_api_x'); assert.equal(await s.signedIn(), false)
})

test('GitHub shows the code of gh, can be cancelled, and is ready once it was entered', async () => {
  assert.equal((await s.github()).state, 'signed-out')
  assert.deepEqual(await s.signInGithub(), { state: 'waiting', code: 'AB12-CD34', url: 'https://github.com/login/device' })
  s.cancelGithub(); await until(async () => (await s.github()).state === 'signed-out')
  assert.match((await s.github()).error!, /not finished/)
  await s.signInGithub(); writeFileSync(entered, '')
  await until(async () => (await s.github()).state === 'ready')
  assert.ok(existsSync(signed)); assert.deepEqual(await s.github(), { state: 'ready', user: 'ana' })
})
