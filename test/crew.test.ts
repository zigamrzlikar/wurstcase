import './setup.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const { crew, crewFor, isModel, within } = await import('../server/agents/crew.ts')
const { agentArgs } = await import('../server/agents/claude.ts')
const { codexArgs, codexModels } = await import('../server/agents/codex.ts')
const { settings } = await import('../server/db.ts')
const { setupPatch } = await import('../server/setup.ts')
const job = { system: '', cwd: '/p', tools: ['Read'], schema: {} } as any

test('a step wins over building, and building over everything else', () => {
  const s = { agent: 'claude', model: 'sonnet', effort: 'low', build: { agent: 'codex', model: 'gpt-x', effort: 'high' } } as const
  assert.deepEqual(crewFor(s, false), { agent: 'claude', model: 'sonnet', effort: 'low' })
  assert.deepEqual(crewFor(s, true), { agent: 'codex', model: 'gpt-x', effort: 'high' })
  assert.deepEqual(crewFor(s, true, { effort: 'medium' }), { agent: 'codex', model: 'gpt-x', effort: 'medium' })
  assert.deepEqual(crewFor(s, true, { agent: 'claude', model: 'opus' }), { agent: 'claude', model: 'opus', effort: '' })
  assert.deepEqual(crewFor({ ...s, build: { agent: '', model: '', effort: '' } }, true), crewFor(s, false))
})

test('a model never reaches an agent that does not have it, and old settings keep their meaning', () => {
  assert.deepEqual(crew({ agent: 'claude', model: 'opus', effort: '' }, { agent: 'codex' }), { agent: 'codex', model: '', effort: '' })
  assert.deepEqual(crew({ agent: 'codex', model: 'opus', effort: '' }), { agent: 'codex', model: '', effort: 'high' })
  assert.deepEqual(crew({ agent: 'codex', model: 'gpt-x', effort: 'high' }, { model: 'haiku' }), { agent: 'codex', model: 'gpt-x', effort: 'low' })
  assert.equal(crew({ agent: 'claude', model: '', effort: 'ultra' }).effort, 'max')
  assert.deepEqual([isModel('--danger'), isModel('a b'), isModel('opus[1m]'), isModel('gpt-6.1')], [false, false, true, true])
})

test('a model is not asked to think harder than it can', () => {
  const [m, ...rest] = codexModels({ data: [{ id: 'gpt-x', displayName: 'X', isDefault: true, supportedReasoningEfforts: [{ reasoningEffort: 'low' }, { reasoningEffort: 'high' }], defaultReasoningEffort: 'low' }, { id: 'old', hidden: true }] })
  assert.deepEqual([rest.length, m.first, m.efforts], [0, true, ['low', 'high']])
  assert.deepEqual([within('ultra', m), within('medium', m), within('high', m), within('max', undefined)], ['high', 'low', 'high', 'max'])
})

test('a conversation is kept only when asked, and the choice reaches both agents', () => {
  const c = agentArgs(job, { model: 'opus', effort: 'high', maxCost: 1, session: 'abc', name: 'Shop' }), plain = agentArgs(job, { model: 'opus', maxCost: 1 })
  assert.deepEqual([c[c.indexOf('--session-id') + 1], c[c.indexOf('--effort') + 1], c.includes('--no-session-persistence')], ['abc', 'high', false])
  assert.deepEqual([plain.includes('--no-session-persistence'), plain.includes('--effort')], [true, false])
  const x = codexArgs(job, { model: 'gpt-x', effort: 'high', schemaFile: '/s', keep: true }), y = codexArgs(job, { schemaFile: '/s' })
  assert.deepEqual([x[x.indexOf('-m') + 1], x.includes('--ephemeral'), x.includes('model_reasoning_effort="high"')], ['gpt-x', false, true])
  assert.deepEqual([y.includes('-m'), y.includes('--ephemeral')], [false, true])
})

test('limits are kept for each agent, and choices for building are checked', async () => {
  const u = { fiveHour: null, sevenDay: 0.5, sevenDayResetsAt: null, at: 1 }
  await settings.setUsage(u, 'codex')
  assert.deepEqual([(await settings.usage('codex')).sevenDay, (await settings.usage('claude')).sevenDay], [0.5, null])
  assert.deepEqual(setupPatch({ build: { agent: 'codex', model: 'opus', effort: 'nonsense' } }, await settings.get()).build, { agent: 'codex', model: '', effort: 'high' })
})
