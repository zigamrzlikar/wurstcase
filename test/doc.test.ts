import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readDoc } from '../web/src/doc.ts'

test('a plan becomes facts, phases and tasks', () => {
  const d = readDoc('# Plan\n\n**Goal:** Ship it.\n\n**First users:** One team.\n\n## 1. Phase 1: Private\n\nWhy this.\n\n- **Add login** (high, M). Email only. Done when: It asks.\n- **Fix `x`** (low, S). Small.')
  assert.deepEqual(d.intro, [{ type: 'facts', rows: [['Goal', 'Ship it.'], ['First users', 'One team.']] }])
  assert.deepEqual([d.chapters[0].kicker, d.chapters[0].title], ['Phase 1', 'Private'])
  assert.deepEqual(d.chapters[0].blocks, [{ type: 'text', text: 'Why this.' }, { type: 'items', ordered: false, items: [{ title: 'Add login', weight: 'high', size: 'M', text: 'Email only.', done: 'It asks.' }, { title: 'Fix `x`', weight: 'low', size: 'S', text: 'Small.' }] }])
})
test('code, nested lists, tables and bold words in a sentence stay as written', () => {
  const code = '```sh\n# not a title\n\n## nor this\n```', nested = '- **A**: one\n  - two', bold = '**shop-web** is the product you see.', table = '| a |\n|---|\n| b |'
  const d = readDoc([code, nested, bold, table, '**Expect it to fail on a clone.** Then fix it.'].join('\n\n'))
  assert.equal(d.chapters.length, 0); assert.equal(d.intro.length, 1); assert.equal(d.intro[0].type, 'text')
  for (const x of [code, nested, bold, table]) assert.ok((d.intro[0] as { text: string }).text.includes(x))
})
