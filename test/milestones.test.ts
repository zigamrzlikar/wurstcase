import './setup.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inPlan, milestoneOf, thisWeek, timeline, usualMilestone } from '../server/milestones.ts'
import { teamOf, TEAMS, teamWhy } from '../server/teams.ts'
import { TREE } from '../server/topics.ts'
import type { Finding, Proof } from '../server/types.ts'

let n = 0
const f = (more: Partial<Finding> = {}) => ({ id: ++n, projectId: 'shop', kind: 'bug', title: `Thing ${n}`, detail: '', severity: 'medium', effort: 'S', status: 'new', core: false, promised: false, later: false, course: null, proof: null, pain: null, fix: null, origin: null, work: null, also: [], apart: [], into: null, linearDone: false, linearIdentifier: null, seen: 1, ...more }) as Finding
const proof = (more: Partial<Proof>) => ({ verdict: 'confirmed', steps: '', saw: '', code: '', duplicateOf: null, runId: 1, at: 1, ...more }) as Proof
const NOW = new Date('2027-01-04T10:00:00').getTime(), WEEK = 7 * 86_400_000

test('the area says which team takes a finding on, and your own choice wins', () => {
  assert.equal(teamOf(f({ title: 'Login fails after a password reset' })).id, 'engineering')
  assert.equal(teamOf(f({ title: 'Checkout shows the wrong invoice' })).id, 'engineering')
  assert.equal(teamOf(f({ title: 'The layout is clipped on a phone' })).id, 'design')
  assert.equal(teamOf(f({ title: 'Qwertz' })).id, 'product')
  const mine = f({ title: 'Login fails after a password reset', team: 'design' })
  assert.deepEqual([teamOf(mine).id, teamWhy(mine)], ['design', 'You chose this team'])
})
test('every topic of the tree has a team', () => { for (const a of TREE) for (const t of a.topics) assert.ok(TEAMS.includes(teamOf({ title: t.name, detail: '', kind: 'bug' })), t.id) })

test('what the product still has to become comes first, then what stops people, then the rest', () => {
  const at = (more: Partial<Finding>) => usualMilestone(f(more)).id
  assert.deepEqual([at({ core: true }), at({ promised: true }), at({ course: 'serves' }), at({ proof: proof({ harm: 'danger' }) })], ['must', 'must', 'must', 'must'])
  assert.deepEqual([at({ severity: 'high' }), at({ proof: proof({ harm: 'blocked' }) }), at({ severity: 'low', proof: proof({ harm: 'money' }) })], ['solid', 'solid', 'solid'])
  assert.deepEqual([at({}), at({ kind: 'launch', severity: 'high' })], ['ready', 'ready'])
  assert.deepEqual([at({ severity: 'low' }), at({ proof: proof({ verdict: 'chore' }), severity: 'high' })], ['polish', 'polish'])
})
test('what is set aside or unproven is not planned, unless you kept it or somebody asked', () => {
  const guess = proof({ verdict: 'opinion' })
  assert.deepEqual([{ later: true, core: true }, { proof: guess }, { proof: proof({ verdict: 'not_there' }) }].map(x => usualMilestone(f(x)).id), ['aside', 'aside', 'aside'])
  assert.equal(usualMilestone(f({ proof: guess, status: 'accepted' })).id, 'ready')
  assert.equal(milestoneOf(f({ later: true, milestone: 'must' })).id, 'must')
})

test('one milestone begins where the one before it ends, by size and pace', () => {
  const list = [f({ core: true, effort: 'L' }), f({ core: true, effort: 'M' }), f({ severity: 'high', effort: 'M' }), f({ severity: 'low', status: 'dismissed' })]
  const [must, solid, ready, polish] = timeline(list, { pace: 4, targets: {} }, NOW)
  assert.deepEqual([must.from, must.to], [NOW, NOW + 1.5 * WEEK])
  assert.deepEqual([solid.from, solid.to], [must.to, NOW + 2 * WEEK])
  assert.deepEqual([ready.to, polish.open], [null, 0])
})
test('what is done counts as progress and takes no more time', () => {
  const [must] = timeline([f({ core: true, linearDone: true }), f({ core: true })], { pace: 1, targets: {} }, NOW)
  assert.deepEqual([must.open, must.done, must.to], [1, 1, NOW + WEEK])
})
test('a date you set is on time or late, and a project on hold has no dates', () => {
  const list = [f({ core: true, effort: 'M' })], late = (day: string) => timeline(list, { pace: 2, targets: { must: day } }, NOW)[0].late
  assert.deepEqual([late('2027-01-11'), late('2027-01-08'), timeline(list, { pace: 2, targets: {} }, NOW)[0].late], [0, 3, null])
  const held = timeline(list, { pace: 0, targets: { must: '2027-01-08' } }, NOW)[0]
  assert.deepEqual([held.from, held.to, held.late, held.open], [null, null, null, 1]); assert.deepEqual(thisWeek(list, 0), [])
})
test('a week holds what fits, starting with what is under way', () => {
  const small = f({ severity: 'low' }), core = f({ core: true, effort: 'M' }), high = f({ severity: 'high', effort: 'M' }), going = f({ severity: 'low', working: { runId: 1, kind: 'fix', status: 'running' } }), aside = f({ later: true })
  assert.deepEqual(inPlan([small, high, core, going, aside]).map(x => x.id), [going, core, high, small, aside].map(x => x.id))
  assert.deepEqual(thisWeek([small, high, core, going, aside], 5).map(x => x.id), [going, core, high].map(x => x.id))
  assert.deepEqual(thisWeek([f({ core: true, effort: 'L' })], 1).length, 1)
  assert.deepEqual(thisWeek([aside], 10), [])
})
