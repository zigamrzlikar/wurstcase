import assert from 'node:assert/strict'
import { test } from 'node:test'
import { steady } from '../web/src/steady.ts'

test('moving one node leaves every other one as it was, and all of them keep their size', () => {
  const p = {}, sizes = new Map([['a', { width: 10, height: 5 }], ['b', { width: 20, height: 5 }]]), last = new Map()
  const make = (x: number) => [{ id: 'a', position: { x, y: 0 }, data: { p } }, { id: 'b', position: { x: 50, y: 0 }, data: { p } }]
  const one = steady(make(0), last, sizes), two = steady(make(7), last, sizes)
  assert.notEqual(two[0], one[0]); assert.equal(two[1], one[1])
  assert.deepEqual(two.map((n: any) => n.measured.width), [10, 20])
  const three = steady(make(7).map(n => ({ ...n, data: { p: {} } })), last, sizes)
  assert.notEqual(three[1], two[1], 'news about the project is shown')
  assert.equal((three[1] as any).measured.width, 20)
})
