/** What a place where code is and runs has to do. `project` has one repository; `code` is a folder with files that `room` can start from. */
import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import type { Workshop } from '../workshop.ts'

/** The files that `code` has to hold. */
export const SAMPLE: Record<string, string> = {
  'package.json': '{ "name": "sample" }', 'src/hello.txt': 'hello', '.env': 'KEY=secret',
  'serve.js': "require('http').createServer((q, r) => r.end('ok')).listen(process.env.PORT, '127.0.0.1', () => console.log('http://127.0.0.1:' + process.env.PORT))",
  'call.js': "const s = require('net').connect(80, process.argv[2]), end = (what, code) => { console.log(what); process.exit(code) }; s.on('connect', () => end('got out', 0)).on('error', e => end(['EPERM', 'EACCES', 'ENETUNREACH', 'EHOSTUNREACH'].includes(e.code) ? 'kept in' : e.code, 3)); setTimeout(() => end('was let out, and nobody answered', 0), 3000)",
}
/** Reserved for documentation, so nobody is ever there. A closed room refuses at once; an open one waits for an answer. */
const NOWHERE = '192.0.2.1'
export interface WorkshopSetup { workshop: Workshop; code: string; /** Why commands cannot run here, if they cannot. */ skip?: string }
export function workshopContract(name: string, open: (t: TestContext) => Promise<WorkshopSetup>) {
  let run = 9_000
  const live = () => new AbortController().signal
  test(`${name}: keeps what jobs leave behind, and nothing outside of it`, async t => {
    const { workshop: { files } } = await open(t)
    assert.equal(await files.get('ballots/1/1.html'), null); assert.deepEqual(await files.list('ballots/1'), []); assert.equal(await files.folder('ballots/1'), null)
    await files.put('ballots/1/2.html', '<b>two</b>'); await files.put('ballots/1/1.html', 'one'); await files.put('ballots/1/1.html', Buffer.from('uno'))
    assert.equal(String(await files.get('ballots/1/1.html')), 'uno'); assert.deepEqual(await files.list('ballots/1'), ['1.html', '2.html']); assert.ok(await files.folder('ballots/1'))
    for (const bad of ['../secret', 'ballots/../../secret', '/etc/hosts', 'a\0b']) { await assert.rejects(async () => files.get(bad), /outside/, bad); await assert.rejects(async () => files.put(bad, 'x'), /outside/, bad) }
    await files.remove('ballots/1'); assert.deepEqual(await files.list('ballots/1'), [])
  })
  test(`${name}: a room is a copy, without local settings`, async t => {
    const { workshop, code } = await open(t), room = await workshop.room({ run: ++run, code })
    try {
      assert.equal(await room.read('src/hello.txt'), 'hello'); assert.equal(await room.read('.env'), null); assert.equal(await room.read('nothing'), null)
      await room.write('src/new/deep.txt', 'new'); await room.write('src/hello.txt', 'changed'); assert.equal(await room.read('src/new/deep.txt'), 'new')
      const other = await workshop.room({ run, name: 'other', code }); assert.equal(await other.read('src/hello.txt'), 'hello', 'one room changed another, or the code itself')
      await assert.rejects(async () => room.read('../../x'), /outside/); await assert.rejects(async () => room.write('../x', ''), /outside/)
      await other.close()
    } finally { await room.close() }
  })
  test(`${name}: a command runs in the room, says how it ended and gets no network and no keys`, { timeout: 60_000 }, async t => {
    process.env.WORKSHOP_SECRET = 'do not tell'; t.after(() => { delete process.env.WORKSHOP_SECRET })
    const { workshop, code, skip } = await open(t); if (skip) return t.skip(skip)
    const room = await workshop.room({ run: ++run, code })
    try {
      const ok = await room.run('node -p "require(\'fs\').readFileSync(\'src/hello.txt\', \'utf8\') + (process.env.WORKSHOP_SECRET || \'\') + process.env.CI"', live()); assert.deepEqual([ok.ok, ok.output], [true, 'hello1'])
      const bad = await room.run('node -e "console.error(\'broke\'); process.exit(2)"', live()); assert.deepEqual([bad.ok, bad.output], [false, 'broke'])
      const out = await room.run(`node call.js ${NOWHERE}`, live()); assert.deepEqual([out.ok, out.output], [false, 'kept in'])
      await assert.rejects(room.run('node -v', AbortSignal.abort()))
      const ac = new AbortController(), going = room.run('node -e "setInterval(() => {}, 1000)"', ac.signal); setTimeout(() => ac.abort(), 200); await assert.rejects(going)
    } finally { await room.close() }
  })
  test(`${name}: a product answers at an address until it is stopped`, { timeout: 60_000 }, async t => {
    const { workshop, code } = await open(t), room = await workshop.room({ run: ++run, code, settings: true })
    try {
      assert.equal(await room.read('.env'), 'KEY=secret')
      const s = await room.serve('node serve.js', { signal: live(), alone: false })
      assert.equal(await (await fetch(s.url, { headers: { connection: 'close' } })).text(), 'ok'); s.stop()
      for (let i = 0; ; i++) { const up = await fetch(s.url, { headers: { connection: 'close' } }).then(() => true, () => false); if (!up) break; assert.ok(i < 60, 'still answering'); await new Promise(r => setTimeout(r, 100)) }
      await assert.rejects(room.serve('node -e "process.exit(4)"', { signal: live(), alone: false }), /4/)
    } finally { await room.close() }
  })
}
