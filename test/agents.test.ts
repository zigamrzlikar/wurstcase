import { tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import { test } from 'node:test'

const { claudeAccount } = await import('../server/agents/claude.ts')
const { codexAccount, codexArgs, codexUsage, loose, strict } = await import('../server/agents/codex.ts')
const { AGENTS, refusal } = await import('../server/agents/index.ts')
const { addons, broken } = await import('../server/addons.ts')
const { settings } = await import('../server/db.ts')
const { findRepos } = await import('../server/discover.ts')
const { folder } = await import('../server/places.ts')
const { setupPatch } = await import('../server/setup.ts')

const configOf = (args: string[]) => Object.fromEntries(args.flatMap((a, i) => a === '-c' ? [[args[i + 1].split('=')[0], args[i + 1].slice(args[i + 1].indexOf('=') + 1)]] : []))

test('a new factory runs nothing by itself and asks before it bills an API account', async () => {
  const s = await settings.get()
  assert.deepEqual([s.schedulerOn, s.apiBilling, s.ready, s.agent], [false, false, false, 'claude'])
  const api = { state: 'ready', billing: 'api', plan: null } as const
  assert.match(refusal(AGENTS.claude, api, false)!, /API account/)
  assert.equal(refusal(AGENTS.claude, api, true), null)
  assert.equal(refusal(AGENTS.codex, { state: 'ready', billing: 'subscription', plan: 'ChatGPT' }, false), null)
  assert.match(refusal(AGENTS.codex, { state: 'signed-out', billing: null, plan: null }, false)!, /codex login/)
})

test('what each agent says about its sign-in is read the same way', () => {
  const says = (o: object) => claudeAccount(JSON.stringify(o))
  assert.equal(says({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', subscriptionType: 'pro' }).billing, 'subscription')
  assert.equal(says({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', apiKeySource: 'ANTHROPIC_API_KEY' }).billing, 'api')
  assert.equal(says({ loggedIn: true, authMethod: 'third_party', apiProvider: 'bedrock' }).billing, 'api')
  assert.equal(says({ loggedIn: false }).state, 'signed-out')
  assert.equal(codexAccount('Logged in using ChatGPT', {}).billing, 'subscription')
  assert.equal(codexAccount('Logged in using an API key - sk-***', {}).billing, 'api')
  assert.equal(codexAccount('Logged in using ChatGPT', { CODEX_API_KEY: 'x' }).billing, 'api')
  assert.equal(codexAccount('Not logged in', {}).state, 'signed-out')
})

test('Codex may write only when the job may, and never gets the network or secrets', () => {
  const job = { system: 'Say "hi"\nthen stop', cwd: '/p', tools: ['Read', 'Grep'] }
  const read = configOf(codexArgs(job as any, { effort: 'low', schemaFile: '/s' })), write = configOf(codexArgs({ ...job, tools: ['Read', 'Edit'] } as any, { effort: 'low', schemaFile: '/s' })), web = configOf(codexArgs({ ...job, tools: ['WebSearch'] } as any, { effort: 'low', schemaFile: '/s' }))
  assert.match(read['permissions.factory.filesystem'], /"\."="read"/)
  assert.match(write['permissions.factory.filesystem'], /"\."="write","\.git"="read"/)
  for (const c of [read, write, web]) { assert.equal(c['permissions.factory.network.enabled'], 'false'); assert.match(c['permissions.factory.filesystem'], /"\*\*\/\.env[^"]*"="deny"/); assert.equal(c.approval_policy, '"never"') }
  assert.deepEqual([read.web_search, web.web_search, web['features.shell_tool'], read['features.shell_tool']], ['"disabled"', '"live"', 'false', 'true'])
  assert.equal(read.developer_instructions, '"Say \\"hi\\"\\nthen stop"')
})

test('an answer form with optional fields survives the trip to Codex and back', () => {
  const s = { type: 'object', required: ['a'], properties: { a: { type: 'string' }, b: { type: 'number' }, c: { type: 'array', items: { type: 'object', required: [], properties: { d: { type: 'string' } } } } } }
  const t = strict(s)
  assert.deepEqual([t.required, t.additionalProperties, t.properties.b.anyOf[1]], [['a', 'b', 'c'], false, { type: 'null' }])
  assert.deepEqual(loose({ a: 'x', b: null, c: [{ d: null }] }, s), { a: 'x', c: [{}] })
})

test('limits are sorted by how long they last', () => {
  const u = codexUsage({ rateLimits: { primary: { usedPercent: 50, windowDurationMins: 10080, resetsAt: 5 }, secondary: null } }, 1)
  assert.deepEqual(u, { fiveHour: null, sevenDay: 0.5, sevenDayResetsAt: 5, at: 1 })
  assert.equal(codexUsage({}), null)
})

test('the set-up takes only folders that exist and agents it knows', async () => {
  const s = await settings.get(), at = join(tmp, 'projects')
  assert.deepEqual(setupPatch({ folders: [at, at], agent: 'nobody', apiBilling: 'yes' }, s), { folders: [folder(at)] })
  assert.throws(() => setupPatch({ folders: [join(tmp, 'nowhere')] }, s))
  assert.deepEqual(setupPatch({ agent: 'codex', keepOut: [' work ', ''], ready: true }, s), { agent: 'codex', model: '', effort: '', build: { agent: '', model: '', effort: '' }, keepOut: ['work'], ready: true })
})

test('repositories are found in several folders, once each', async () => {
  mkdirSync(join(tmp, 'code/one/.git'), { recursive: true }); mkdirSync(join(tmp, 'code/group/two/.git'), { recursive: true })
  const names = (await findRepos([join(tmp, 'code'), join(tmp, 'code/one')])).map(r => basename(r.path)).sort()
  assert.deepEqual(names, ['one', 'two'])
})

test('an add-on that breaks is named and the rest still load', () => {
  assert.equal(addons.length, 1)
  assert.match(broken[0], /^torn\.ts: no such thing/)
})
