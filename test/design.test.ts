import './setup.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const { agreed, needsMet, visualScore } = await import('../server/design.ts')
const scores = (...n: number[]) => n.map(score => ({ score }))

test('the design score runs from 0 to 100, and is empty without scores', () => {
  assert.equal(visualScore({ scores: scores(1, 1) }), 0)
  assert.equal(visualScore({ scores: scores(3, 3) }), 50)
  assert.equal(visualScore({ scores: scores(5, 5) }), 100)
  assert.equal(visualScore({ verdict: null }), null)
})

test('a partly met need counts half, and one nobody could see does not count', () => {
  const needs = (...r: string[]) => ({ needs: r.map(result => ({ result })) })
  assert.equal(needsMet(needs('met', 'partly', 'missing', 'missing')), 38)
  assert.equal(needsMet(needs('met', 'could not tell')), 100)
  assert.equal(needsMet(needs('could not tell')), null)
  assert.equal(needsMet(null), null)
})

test('the verdict on the look cannot be kinder than its scores', () => {
  assert.equal(agreed({ verdict: 'solid', scores: scores(2, 3, 2, 2, 2, 3, 3) }), 'weak')
  assert.equal(agreed({ verdict: 'solid', scores: scores(3, 3, 3, 4, 2, 3, 3) }), 'solid')
  assert.equal(agreed({ verdict: 'generic', scores: scores(2, 2, 2) }), 'generic')
})
