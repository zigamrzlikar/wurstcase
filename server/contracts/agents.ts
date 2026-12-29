/** What whoever does the work of a step has to keep to. `open` gives one that behaves as asked, without a real model behind it. */
import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import type { Agents, Task } from '../agents/index.ts'

/** answers: says something on the way and gives back { text: <the prompt it got> } for 0.25 dollars. waits: never ends by itself. fails: ends without a result after 0.25 dollars. */
export type Behaviour = 'answers' | 'waits' | 'fails'
export function agentsContract(name: string, open: (b: Behaviour, t: TestContext) => Promise<{ agents: Agents; crew: Task['crew']; cwd: string; /** It pays with a plan and does not know what one job costs. */ free?: boolean }>) {
  const schema = { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string' } } }
  const it = (what: string, b: Behaviour, fn: (run: (more?: Partial<Task>) => ReturnType<Agents['run']>, seen: string[], agents: Agents, cost: number) => Promise<unknown>) => test(`${name}: ${what}`, { timeout: 20_000 }, async t => {
    const { agents, crew, cwd, free } = await open(b, t), seen: string[] = []
    await fn(more => agents.run({ prompt: 'a "quoted" question\nčšž $HOME', system: 'You answer.', cwd, tools: ['Read'], schema, signal: new AbortController().signal, onEvent: (type, text) => seen.push(`${type}: ${text}`), crew, maxCost: 1, kind: 'ask', ...more }), seen, agents, free ? 0 : .25)
  })
  it('gives back what the schema asks for, what it cost, and says what it does', 'answers', async (run, seen, _, cost) => {
    const r = await run(); assert.deepEqual([r.output, r.cost], [{ text: 'a "quoted" question\nčšž $HOME' }, cost]); assert.ok(seen.some(x => x.startsWith('note: ')), 'nobody heard anything')
  })
  it('does several at once without mixing them up', 'answers', async run => { const all = await Promise.all(['1', '2', '3'].map(prompt => run({ prompt }))); assert.deepEqual(all.map(r => r.output.text), ['1', '2', '3']) })
  it('a failure is an error with a reason and the cost so far', 'fails', async (run, _, __, cost) => { const e = await run().then(() => null, e => e); assert.ok(e?.message); assert.equal(e.cost, cost) })
  it('stops when it is cancelled', 'waits', async run => {
    const ac = new AbortController(), going = run({ signal: ac.signal }); setTimeout(() => ac.abort(), 150)
    const e = await going.then(() => null, e => e); assert.equal(e?.message, 'Cancelled'); assert.equal(typeof e.cost, 'number')
  })
  it('does not begin when it was cancelled before', 'waits', async (run, seen) => { const e = await run({ signal: AbortSignal.abort() }).then(() => null, e => e); assert.equal(e?.message, 'Cancelled'); assert.equal(e.cost, 0); assert.deepEqual(seen, []) })
  it('names who it works with', 'answers', async (_, __, agents) => { assert.ok(Array.isArray(await agents.inUse())); await agents.look() })
}
