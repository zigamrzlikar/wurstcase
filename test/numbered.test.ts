import assert from 'node:assert/strict'
import test from 'node:test'
import { numbered } from '../web/src/numbered.ts'

test('numbered steps become separate, on one line or on several', () => {
  assert.deepEqual(numbered('1. Opened /signup. 2. Saw a notice.\n3. Went back.'), ['Opened /signup.', 'Saw a notice.', 'Went back.'])
})
test('numbers inside a step do not split it', () => {
  assert.deepEqual(numbered('1. Entered 000000 and waited 3. seconds. 2. Paid $4. Then left.'), ['Entered 000000 and waited 3. seconds.', 'Paid $4. Then left.'])
})
test('text without steps stays whole', () => {
  assert.deepEqual(numbered('Opened the page in 2. tries'), [])
  assert.deepEqual(numbered(''), [])
})
