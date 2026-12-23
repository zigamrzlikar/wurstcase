import './setup.ts'
import assert from 'node:assert/strict'
import { createHash, createPublicKey, createVerify } from 'node:crypto'
import { get, request } from 'node:https'
import { test } from 'node:test'
import { startDev } from '../server/devserver.ts'
import { tierFor, tiersOf } from '../server/testbeds/index.ts'
import { MAC, offline } from '../server/system.ts'
import { certificate, example, identityProvider } from '../server/testbeds/standin.ts'

const call = (url: string, form?: string) => new Promise<{ status: number; headers: any; body: string }>((resolve, reject) => {
  const req = (form ? request : get)(url, { rejectUnauthorized: false, method: form ? 'POST' : 'GET' }, r => { let s = ''; r.on('data', d => s += d).on('end', () => resolve({ status: r.statusCode!, headers: r.headers, body: s })) })
  req.on('error', reject); req.end(form)
})

test('personas cover every plan before one repeats, and a chosen plan wins', () => {
  const tiers = tiersOf({ repos: [{ name: 'shop-app', path: '/x' }] })
  assert.deepEqual(tiers.map((_, i) => tierFor(tiers, undefined, i).id), ['free', 'pro', 'team'])
  assert.equal(tierFor(tiers, 'team', 0).id, 'team')
  assert.equal(tierFor(tiers, 'platinum', 1).id, 'pro')
  assert.equal(tierFor(tiersOf({ repos: [{ name: 'other', path: '/x' }] }), 'pro', 0), undefined)
})

test('a private copy cannot leave this computer and never sees keys from it', async () => {
  if (!MAC) return assert.throws(() => offline('true', true), /macOS/)
  process.env.SECRET_FROM_HOME = 'leak'
  const program = `const h=require('http');h.createServer(async(q,r)=>{let out;try{await fetch('https://example.com',{signal:AbortSignal.timeout(4000)});out='reached'}catch{out='refused'};r.end(JSON.stringify({out,secret:process.env.SECRET_FROM_HOME??null,given:process.env.GIVEN}))}).listen(process.env.PORT,'127.0.0.1',()=>console.log('http://localhost:'+process.env.PORT))`
  const dev = await startDev(`node -e "${program}"`, process.cwd(), new AbortController().signal, { offline: true, env: { GIVEN: 'yes' } })
  try { assert.deepEqual(await (await fetch(dev.url)).json(), { out: 'refused', secret: null, given: 'yes' }) } finally { dev.stop(); delete process.env.SECRET_FROM_HOME }
})

test('the sign-in stand-in returns only to the product, and each code works once with its own verifier', async () => {
  const idp = await identityProvider({ sub: 'auth0|1', email: 'a@example.com', name: 'A' }, () => 'http://localhost:1234'), at = `https://localhost:${idp.port}`
  try {
    const verifier = 'v'.repeat(50), q = (redirect: string) => `${at}/authorize?client_id=c&state=s&nonce=n&code_challenge=${createHash('sha256').update(verifier).digest('base64url')}&redirect_uri=${encodeURIComponent(redirect)}`
    assert.equal((await call(q('https://elsewhere.example/'))).status, 400)
    const back = new URL((await call(q('http://localhost:1234/dashboard'))).headers.location), code = back.searchParams.get('code')
    assert.equal(back.origin + back.searchParams.get('state'), 'http://localhost:1234s')
    const form = `grant_type=authorization_code&client_id=c&code=${code}&code_verifier=${verifier}`
    const { id_token } = JSON.parse((await call(`${at}/oauth/token`, form)).body), [h, p, sig] = id_token.split('.')
    assert.ok(createVerify('RSA-SHA256').update(`${h}.${p}`).verify(createPublicKey(certificate().cert), sig, 'base64url'))
    const claims = JSON.parse(Buffer.from(p, 'base64url').toString())
    assert.deepEqual([claims.iss, claims.aud, claims.nonce, claims.sub], [`${at}/`, 'c', 'n', 'auth0|1'])
    assert.equal((await call(`${at}/oauth/token`, form)).status, 400)
  } finally { idp.stop() }
})

test('the language model stand-in fills any answer format it is asked for', () => {
  const out = example({ type: 'object', required: ['bubbles', 'mood', 'n'], $defs: { m: { enum: ['calm', 'sad'] } }, properties: { bubbles: { type: 'array', items: { type: 'string' } }, mood: { $ref: '#/$defs/m' }, n: { anyOf: [{ type: 'integer' }, { type: 'null' }] }, extra: { type: 'string' } } })
  assert.equal(out.bubbles.length, 1)
  assert.deepEqual([out.mood, out.n, 'extra' in out], ['calm', null, false])
})
