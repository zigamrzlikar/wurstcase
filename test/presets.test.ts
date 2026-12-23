import './setup.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Step, Workflow } from '../server/types.ts'

const { isLevel, levelsOf, presetOf, PRESETS, withLevel, withPreset } = await import('../server/presets.ts')
const { cleanSet, fieldsOf, FIELDS } = await import('../server/fields.ts')
const w = await import('../server/workflow.ts')
const suits = [{ surface: 'web', early: false, evidence: true, tiers: [] }, { surface: 'cli', early: true, evidence: false, tiers: [] }, { surface: null, early: true, evidence: true, tiers: [] }]
const get = (id: string) => PRESETS.find(p => p.id === id)!

test('every preset is a workflow that can be saved and run, in every combination', () => {
  for (const s of suits) for (const d of PRESETS.filter(p => p.half === 'discover')) for (const b of PRESETS.filter(p => p.half === 'build')) {
    const now = withPreset(withPreset(w.suggest(s).workflow, d, s), b, s), saved = w.check(JSON.parse(JSON.stringify(now))), name = `${d.id} and ${b.id}`
    assert.deepEqual(saved, now, `${name}: nothing is lost when it is saved`)
    assert.ok(!saved.steps.some(x => w.isLoose(saved, x.id)), `${name}: every step is reached`)
    assert.deepEqual([presetOf(saved, 'discover', s), presetOf(saved, 'build', s)], [d.id, b.id], name)
    // Every step comes to an end when each one before it does.
    const state = Object.fromEntries(saved.steps.map(x => [x.id, w.waiting()]))
    for (let i = 0; i < 60; i++) { const { start, skip } = w.advance(saved, state); if (!start.length && !skip.length) break; for (const id of skip) state[id].status = 'skipped'; for (const id of start) { const x = saved.steps.find(y => y.id === id)!; Object.assign(state[id], { status: 'done', ...(x.type === 'decide' && (x.by === 'type' ? { sorted: Object.fromEntries(x.groups!.map(g => [g.answer, [1]])) } : { answer: w.answersOf(x)[0] })) }) } }
    assert.ok(saved.steps.every(x => state[x.id].status !== 'waiting'), `${name}: nothing waits for ever`)
  }
})

test('a preset replaces its own half only, and leaves your own steps alone', () => {
  const s = suits[0], start = withPreset(w.suggest(s).workflow, get('line'), s)
  const mine: Workflow = { steps: [...start.steps.map(x => x.kind === 'fix' ? { ...x, note: 'Add a test' } : x), { id: 'aside', type: 'ask', title: 'Not connected', looks: 'code' }], links: start.links }
  const now = withPreset(mine, get('look'), s)
  assert.deepEqual(now.steps.filter(x => w.sides(now).front.has(x.id)).map(x => x.kind), ['index', 'analyse', 'persona'])
  assert.equal(now.steps.find(x => x.kind === 'fix')!.note, 'Add a test')
  assert.ok(now.steps.some(x => x.id === 'aside'))
  assert.equal(presetOf(now, 'build', s), null, 'a changed half is your own')
  assert.equal(withPreset(now, get('hand'), s).links.some(l => l.from === w.LINEAR), false)
})

test('building by itself always starts with a pick, and the fullest one asks you first', () => {
  for (const p of PRESETS.filter(x => x.half === 'build' && x.level)) assert.equal(p.make(suits[0]).steps[0].kind, 'pick', p.id)
  const { steps, links } = get('full').make(suits[0]), ask = steps.findIndex(x => x.hold === 'approve')
  assert.ok(ask > 0 && ask < steps.findIndex(x => x.kind === 'fix'))
  assert.ok(links.some(l => l.from === steps[ask].id && !l.answer))
})

test('presets of a step hold only settings it has, and exactly one is marked', () => {
  for (const kind of [...Object.keys(w.JOBS), 'ask', 'decide']) {
    const s = (kind === 'ask' ? { type: 'ask' } : kind === 'decide' ? { type: 'decide', by: 'claude' } : { type: 'job', kind }) as Step, all = levelsOf(s)
    for (const l of all) {
      assert.deepEqual(cleanSet(s, l.set) ?? {}, l.set, `${kind}: ${l.label}`)
      const now = { ...s, set: cleanSet(s, withLevel({ ...s, set: { agent: 'codex', effort: 'max' } }, l)) }
      if (all.some(x => 'effort' in x.set)) assert.deepEqual(all.filter(x => isLevel(now, x)).map(x => x.label), [l.label], kind)
      if (fieldsOf(s).some(f => f.key === 'agent')) assert.equal(now.set?.agent, 'codex', 'who does it stays')
    }
  }
})

test('numbers to pick from are within the limits and include the usual', () => {
  for (const [kind, all] of Object.entries(FIELDS)) for (const f of all.filter(x => x.type === 'number')) {
    assert.ok(f.picks!.some(p => p[0] === f.usual), `${kind}.${f.key}`)
    assert.ok(f.picks!.every(p => p[0] >= f.min! && p[0] <= f.max!), `${kind}.${f.key}`)
  }
})
