import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readDoc, withTables } from '../web/src/doc.ts'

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
test('a table inside written text is found, and the words around it stay as typed', () => {
  const table = '| When | What |\n| --- | --- |\n| Mon 4 Jan | Guide goes live |'
  assert.deepEqual(withTables(`Plan for February.\n\n${table}\n\nPost it by hand.`), [{ table: false, text: 'Plan for February.' }, { table: true, text: table }, { table: false, text: 'Post it by hand.' }])
  assert.deepEqual(withTables('Yes | no, pick one.\n--- or not'), [{ table: false, text: 'Yes | no, pick one.\n--- or not' }])
  assert.deepEqual(withTables(table), [{ table: true, text: table }])
})
test('the chosen projects stay chosen when you change the view', async () => {
  const { listPath } = await import('../web/src/paths.ts')
  assert.equal(listPath('tree', 'loopstitch'), '/tree/loopstitch')
  assert.equal(listPath('backlog', 'loopstitch,crumbline'), '/backlog/loopstitch,crumbline')
  assert.equal(listPath('findings'), '/findings')
})
test('the address says which project a page is about, and the same place is known for another one', async () => {
  const { chosenIn, sameFor } = await import('../web/src/paths.ts'), known = ['loopstitch', 'crumbline']
  assert.deepEqual(chosenIn('p', 'crumbline', known), ['crumbline']); assert.deepEqual(chosenIn('findings', 'loopstitch', known), ['loopstitch']); assert.deepEqual(chosenIn('build', 'loopstitch,crumbline', known), ['loopstitch', 'crumbline'])
  assert.deepEqual(chosenIn('findings', undefined, known), [], 'no project in the address means all of them'); assert.deepEqual(chosenIn('marketing', 'all', known), []); assert.deepEqual(chosenIn('projects', undefined, known), []); assert.deepEqual(chosenIn('findings', 'gone', known), [], 'a project that left is not chosen')
  assert.equal(chosenIn('', undefined, known), null, 'the inbox does not say, so the last choice holds'); assert.equal(chosenIn('settings', 'agents', known), null); assert.equal(chosenIn('direction', '4', known), null)
  assert.equal(sameFor('p', 'crumbline'), '/p/crumbline'); assert.equal(sameFor('p', ''), '/projects'); assert.equal(sameFor('map', 'crumbline'), '/p/crumbline')
  assert.equal(sameFor('tree', 'crumbline'), '/tree/crumbline'); assert.equal(sameFor('build', ''), '/build'); assert.equal(sameFor('marketing', 'crumbline', 'plan'), '/marketing/crumbline/plan'); assert.equal(sameFor('marketing', '', 'pieces'), '/marketing/all/pieces')
  assert.equal(sameFor('', 'crumbline'), null); assert.equal(sameFor('activity', 'crumbline'), null)
})
