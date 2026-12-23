import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arrange, layout } from '../web/src/layout.ts'

const box = (id: string) => ({ id, w: 136, h: 116, at: 57 }), boxes = ['a', 'b', 'c'].map(box), lines = [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }]
const over = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.abs(p.x - q.x) < 136 && Math.abs(p.y - q.y) < 116

test('steps stay where they were put, and a new one goes next to the step it follows', () => {
  const r = arrange(boxes, lines, { a: { x: 0, y: 0 }, b: { x: 400, y: 300 } })
  assert.deepEqual([r.boxes.a, r.boxes.b], [{ x: 0, y: 0 }, { x: 400, y: 300 }])
  assert.ok(r.boxes.c.x > 536); assert.equal(r.boxes.c.y, 300)
  // A step nothing leads to is still shown, and covers nothing.
  const loose = arrange([...boxes, box('d')], lines, { a: { x: 0, y: 0 }, b: { x: 400, y: 300 } })
  assert.ok(['a', 'b', 'c'].every(k => !over(loose.boxes[k], loose.boxes.d)))
})

test('two new steps behind the same one do not cover each other', () => {
  const r = arrange(boxes, [{ from: 'a', to: 'b' }, { from: 'a', to: 'c' }], { a: { x: 0, y: 0 } })
  assert.ok(!over(r.boxes.b, r.boxes.c))
})

test('a line goes around a card that is in the way', () => {
  const at = { a: { x: 0, y: 0 }, b: { x: 300, y: 0 }, c: { x: 600, y: 0 } }
  const ys = (path: string) => [...path.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(m => +m[2])
  assert.ok(ys(arrange(boxes, [{ from: 'a', to: 'c' }], at).lines[0].path).some(y => y < 0 || y > 116))
  assert.deepEqual(new Set(ys(arrange(boxes, [{ from: 'a', to: 'b' }], at).lines[0].path)), new Set([57]))
})

test('the arranged layout gives every step a place that can be kept', () => {
  const auto = layout(boxes, lines), kept = arrange(boxes, lines, auto.boxes)
  assert.deepEqual(kept.boxes, auto.boxes)
})

test('a source stands right before what it leads to, also next to nodes you placed', () => {
  const src = { ...box('s'), late: true }, all = [box('a'), box('b'), box('c'), src], l = [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 's', to: 'c' }]
  const auto = layout(all, l).boxes
  assert.equal(auto.s.x, auto.b.x)
  const { s, ...mine } = auto, kept = arrange(all, l, mine).boxes
  assert.ok(kept.s.x < kept.c.x && kept.s.x > kept.a.x)
  assert.deepEqual([kept.a, kept.b, kept.c], [auto.a, auto.b, auto.c])
})
