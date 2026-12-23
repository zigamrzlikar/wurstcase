import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arrange } from '../web/src/layout.ts'
import { fieldOf, nameFor } from '../web/src/rivals.ts'

const report = { advantage: 'Plain', competitors: [{ name: 'Small', pricing: 'not found', weaknesses: [] }, { name: 'Workaround: a sheet', pricing: 'Free', weaknesses: ['By hand'] }, { name: 'Big (US)', pricing: 'Free. Pro $9.50/mo.', weaknesses: ['Slow'] }],
  tableStakes: [{ feature: 'Login', have: 'no', rivals: ['Big'] }, { feature: 'Export', have: 'partly', rivals: ['Big (US)', 'Small'] }, { feature: 'List', have: 'yes', rivals: ['Small'] }] }

test('the rival that is ahead on most comes first, and what you have is not counted against you', () => {
  const f = fieldOf([], report)
  assert.deepEqual(f.rivals.map(r => [r.name, r.i, r.ahead.length, r.price, r.workaround]), [['Big (US)', 2, 2, 'Free', false], ['Small', 0, 1, 'Price not found', false], ['A sheet', 1, 0, 'Free', true]])
  assert.deepEqual(f.lacking, [{ feature: 'Export', have: 'partly', by: 2 }, { feature: 'Login', have: 'no', by: 1 }])
  assert.deepEqual([f.yes, f.partly, f.no, f.expected, f.known], [1, 1, 1, 3, true])
})
test('older reports without who has what, and names alone, keep their order', () => {
  const f = fieldOf([], { ...report, tableStakes: report.tableStakes.map(({ rivals: _, ...t }) => t) })
  assert.equal(f.known, false); assert.deepEqual(f.rivals.map(r => r.name), ['Small', 'Big (US)', 'A sheet'])
  assert.deepEqual(fieldOf(['One', 'Two'], null).rivals.map(r => r.name), ['One', 'Two'])
  assert.deepEqual(nameFor('Chat plus notes (the usual workaround)'), { name: 'Chat plus notes', workaround: true })
})
test('a step that grew moves out of the way of the ones around it', () => {
  const at = arrange([{ id: 'a', w: 100, h: 300, at: 50, grown: true }, { id: 'b', w: 100, h: 100, at: 50 }], [], { a: { x: 0, y: 0 }, b: { x: 0, y: 150 } }).boxes
  assert.deepEqual(at.b, { x: 0, y: 150 }); assert.ok(at.a.y >= 250)
})
