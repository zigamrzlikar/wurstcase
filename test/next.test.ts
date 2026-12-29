import './setup.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Finding, Fix, Plan, Proof } from '../server/types.ts'

const { defaultConfig, findings, projects } = await import('../server/db.ts')
const { nextOf, stuckBecause, todoOf } = await import('../server/next.ts')

await projects.insert({ id: 'n', name: 'P', repos: [], paused: false, createdAt: 1, config: defaultConfig() })
const make = async (title: string, more: Partial<Finding> = {}): Promise<Finding> => {
  const id = (await findings.add('n', 0, [{ source: 's', kind: 'bug', title, detail: 'd', evidence: 'e', suggestion: 's', severity: 'medium', effort: 'S' }]))[0]
  return { ...(await findings.get(id))!, ...more }
}
const proof = (more: Partial<Proof> = {}): Proof => ({ verdict: 'confirmed', steps: 'x', saw: 'y', code: '', duplicateOf: null, runId: 1, at: 1, ...more })
const fix = (more: object = {}) => ({ result: 'opened', error: null, at: 5, prs: [], checks: [], retest: null, ...more }) as unknown as Fix
const pr = (state: string) => ({ number: 7, url: 'https://github.com/a/b/pull/7', github: 'a/b', state })

test('what the product should become stands apart from its faults, whatever they score', async () => {
  const danger = await make('Payment is taken twice', { proof: proof({ harm: 'money', reach: 'most' }) }), core = await make('Write the report', { core: true, status: 'accepted' }), small = await make('Old colour', { proof: proof() })
  const next = nextOf([small, core, danger], new Set())
  assert.deepEqual(next.product.map(x => x.id), [core.id])
  assert.deepEqual(next.rest.map(x => x.id), [danger.id, small.id])
  assert.deepEqual(next.of, { product: 1, rest: 2 })
})

test('what already waits for you or was not checked is not in the order', async () => {
  const waits = await make('Has a vote', { proof: proof() }), raw = await make('Nobody tried this'), done = await make('Not wanted', { status: 'dismissed', proof: proof() })
  const next = nextOf([waits, raw, done], new Set([waits.id]))
  assert.deepEqual([next.product, next.rest], [[], []])
  assert.deepEqual(next.unchecked, { n: 1 })
})

test('an open pull request, a plan and a request wait for you, with the reason', async () => {
  const review = todoOf(await make('Changed', { status: 'accepted', fix: fix({ prs: [pr('open'), pr('merged')], checks: [{ result: 'failed' }] }) }), false, false)!
  assert.deepEqual([review.at, review.why, review.since, review.prs.length], ['review', 'Checks failed', 5, 1])
  const plan = { approach: 'a', steps: [], accept: [], files: [], size: 'M', touches: [], question: '', ok: null, why: 'It is a bigger change', runId: 1, at: 9 } as Plan
  assert.deepEqual([todoOf(await make('Planned', { status: 'accepted', work: { plan } as Finding['work'] }), false, false)].map(t => [t?.at, t?.why]), [['plan', 'It is a bigger change']])
  assert.equal(todoOf(await make('Asked for'), false, true)?.at, 'asked')
  assert.equal(todoOf(await make('Only found'), false, false), null)
})

test('a build that failed waits for you, but not while it is tried again or after you closed its pull request', async () => {
  const failed = await make('Broke', { status: 'accepted', fix: fix({ result: 'unclear' }) })
  assert.equal(todoOf(failed, false, false)?.at, 'stuck')
  assert.equal(todoOf(failed, true, false), null)
  assert.equal(stuckBecause(await make('Closed', { status: 'accepted', fix: fix({ prs: [pr('closed')] }) }), 'ready'), null)
  assert.equal(todoOf(await make('No plan', { status: 'accepted' }), false, false, 'It took too long')?.why, 'It took too long')
})
