import assert from 'node:assert/strict'
import { test } from 'node:test'
import { OTHER, placeOf, TREE } from '../server/topics.ts'
import { aim, grow, LEAF, sizedFor, unfold, type Bough, type Rect } from '../web/src/tree.ts'

const at = (title: string, detail = '', kind = 'bug') => { const p = placeOf({ title, detail, kind }); return `${p.area.id}/${p.topic.id}` }

test('a finding goes to the branch its title talks about', () => {
  assert.equal(at('Login fails after a password reset'), 'core/login')
  assert.equal(at('Keep users signed in when the session ends'), 'core/login')
  assert.equal(at('Checkout shows the wrong invoice'), 'money/billing')
  assert.equal(at('Qwertz'), `${OTHER.id}/mixed`)
})

test('sorting the same finding twice gives the same branch, and every branch has its own name', () => {
  for (const t of ['Login button does nothing', 'Save the draft', 'Page is slow']) assert.equal(at(t), at(t))
  const ids = TREE.flatMap(a => a.topics.map(t => t.id))
  assert.equal(new Set(ids).size, ids.length)
})

const boughs = (counts: number[][]): Bough[] => counts.map((c, i) => ({ id: `a${i}`, name: `An area with a name ${i}`.padEnd(24, 'x'), twigs: c.map((n, j) => ({ id: `t${i}-${j}`, name: `Some topic ${j}`, n })) }))
const big = boughs([[36, 28, 52, 19, 32, 36], [31, 12, 9, 27], [13, 15, 8, 22], [49, 1, 38], [58, 11, 37, 17, 19, 2], [8, 35, 15, 24], [31, 28, 26], [19, 56, 4], [9, 12, 12]])
const over = (a: Rect, b: Rect) => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01
const print = { name: 12.5, area: 14, wide: 154 }, small = { name: 11, area: 12, wide: 158 }

for (const [name, view, p] of [['desktop', { w: 1392, h: 620 }, print], ['phone', { w: 370, h: 340 }, small]] as const) test(`the whole tree fits a ${name} screen and nothing covers anything`, () => {
  const t = grow(big, view, p), twigs = t.areas.flatMap(a => a.twigs)
  assert.ok(t.w * t.zoom <= view.w + 1 && t.h * t.zoom <= view.h + 1)
  assert.equal(twigs.length, big.flatMap(b => b.twigs).length)
  for (const [i, a] of twigs.entries()) for (const b of twigs.slice(i + 1)) assert.ok(!over(a, b), `${a.id} covers ${b.id}`)
  for (const a of twigs) { assert.ok(a.leaves.x >= -0.01 && a.leaves.x + a.leaves.w <= t.w + 0.01); assert.ok(a.leaves.y >= 0 && a.leaves.y + a.leaves.h <= t.h + 0.01) }
})

test('a screen that is too low gets a taller tree, not a broken one', () => {
  const t = grow(big, { w: 370, h: 150 }, small)
  assert.ok(t.w * t.zoom <= 371 && t.areas.length === big.length)
})

test('one finding and none at all also make a tree', () => {
  assert.equal(grow(boughs([[1]]), { w: 1000, h: 600 }, print).areas.length, 1)
  assert.equal(grow([], { w: 1000, h: 600 }, print).areas.length, 0)
})

test('an opened topic holds all its findings and stays next to its name', () => {
  const t = grow(big, { w: 1392, h: 620 }, print)
  t.areas.forEach((a, i) => a.twigs.forEach((x, j) => {
    const n = big.find(b => b.id === a.id)!.twigs[j].n, o = unfold(x, n, { w: 1392, h: 570 }, t.stacked, t.left[i], 0.65)
    assert.ok(o.cols * Math.floor(o.card.h / LEAF.dy) >= n)
    assert.ok(Math.abs(t.left[i] ? o.card.x + o.card.w - x.leaves.x - x.leaves.w : x.leaves.x - o.card.x) < 20)
  }))
})

test('the view centres what fits, and starts at the beginning of what does not', () => {
  const free = { x: 0, y: 0, w: 1000, h: 500 }
  assert.deepEqual(aim({ x: 0, y: 0, w: 2000, h: 1000 }, free, 0, 1), { x: 0, y: 0, zoom: 0.5 })
  assert.deepEqual(aim({ x: 100, y: 100, w: 4000, h: 200 }, free, 0.5, 1), { x: -50, y: 150, zoom: 0.5 })
})

test('names never take more room than the tree has for them, however far away it is', () => {
  const fit = 0.115
  for (const zoom of [0.01, 0.05, 0.08, 0.1149, fit]) assert.equal(sizedFor(zoom, fit), fit, `${zoom}`)
  for (let zoom = fit; zoom < 1.8; zoom *= 1.013) {
    const z = sizedFor(zoom, fit)
    assert.ok(z >= fit && z <= zoom * 1.0001 && zoom / z < 1.06, `${zoom} is sized for ${z}`)
  }
})
