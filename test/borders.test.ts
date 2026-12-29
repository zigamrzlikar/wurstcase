import { tmp } from './setup.ts'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { builtinModules } from 'node:module'
import { dirname, join, relative, resolve } from 'node:path'
import { after, test } from 'node:test'
import { agentsContract } from '../server/contracts/agents.ts'
import { jobsContract } from '../server/contracts/jobs.ts'
import { SAMPLE, workshopContract } from '../server/contracts/workshop.ts'

const { programs } = await import('../server/agents/index.ts'), { here, useJobs } = await import('../server/jobs.ts'), { enqueue } = await import('../server/queue.ts')
const { useVault, vault } = await import('../server/vault.ts'), signin = await import('../server/signin.ts')
const { atomic, defaultConfig, projects, runs, settings, ...rest } = await import('../server/db.ts')
const { answers, BEAT, rightFor, routes } = await import('../server/index.ts'), { may, onlyYou, OWNER, usePeople } = await import('../server/people.ts')
const { addFeed } = await import('../server/intake.ts'), { tidyClones } = await import('../server/github.ts'), { DATA_DIR } = await import('../server/config.ts')
const { folders } = await import('../server/workshop.ts'), { offline } = await import('../server/system.ts')
const { inWorkspace, setOnThisComputer, workspace } = await import('../server/scope.ts')

const root = resolve(import.meta.dirname, '..')
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : /\.tsx?$/.test(e.name) ? [join(d, e.name)] : [])

// Who works
const PROGRAM = {
  claude: `let p = ''; process.stdin.on('data', d => p += d).on('end', () => { const b = MODE, say = o => console.log(JSON.stringify(o))
    if (b === 'waits') return setInterval(() => {}, 1000)
    say({ type: 'assistant', message: { content: [{ type: 'text', text: 'Working on it' }] } })
    say(b === 'fails' ? { type: 'result', subtype: 'error', errors: ['It broke'], total_cost_usd: .25 } : { type: 'result', structured_output: { text: p }, total_cost_usd: .25 }) })`,
  codex: `let p = ''; if (process.argv[2] !== 'exec') process.exit(0); process.stdin.on('data', d => p += d).on('end', () => { const b = MODE, say = o => console.log(JSON.stringify(o)), msg = text => say({ type: 'item.completed', item: { type: 'agent_message', text } })
    if (b === 'waits') return setInterval(() => {}, 1000)
    msg('Working on it'); if (b === 'fails') return say({ type: 'turn.failed', error: { message: 'It broke' } })
    msg(JSON.stringify({ text: p })) })`,
}
for (const agent of ['claude', 'codex'] as const) agentsContract(`${agent} on this computer`, async (b, t) => {
  const file = join(tmp, `${agent} ${b}.cjs`), name = `FACTORY_${agent.toUpperCase()}`, old = process.env[name]
  writeFileSync(file, PROGRAM[agent].replace('MODE', JSON.stringify(b))); process.env[name] = file
  t.after(() => { if (old === undefined) delete process.env[name]; else process.env[name] = old })
  return { agents: programs, crew: { agent, model: '', effort: '' }, cwd: tmp, free: agent === 'codex' }
})

// Who does the jobs
jobsContract('One process', async () => ({ records: { atomic, projects, runs, settings, ...rest } as never, defaultConfig, atomic, workers: [here()], workspace: 'local' }))

test('a job that breaks after it was handed in counts as failed, and the queue goes on', async () => {
  await projects.insert({ id: 'late', name: 'Late', repos: [], paused: false, createdAt: 1, config: defaultConfig() })
  const mine = here(), get = projects.get, demo = process.env.FACTORY_DEMO; delete process.env.FACTORY_DEMO
  let broke = false
  useJobs({ ...mine, async finish(c, r) { const ok = await mine.finish(c, r); if (!broke) { broke = true; projects.get = async () => { projects.get = get; throw new Error('gone for a moment') } } return ok } })
  try {
    const a = await enqueue('late', 'index', 'manual'), b = await enqueue('late', 'index', 'manual', { note: 'another' })
    for (let i = 0; (await runs.active()).some(r => r.projectId === 'late'); i++) { assert.ok(i < 80, 'the queue stood still'); await new Promise(r => setTimeout(r, 25)) }
    const [x, y] = [(await runs.get(a.id))!, (await runs.get(b.id))!]
    assert.deepEqual([x.status, x.error, y.status], ['failed', 'gone for a moment', 'done'])
  } finally { projects.get = get; useJobs(here()); if (demo) process.env.FACTORY_DEMO = demo }
})
test('what is remembered about one workspace is not there for another', async () => {
  const kept = new Map<string, string>(), place = () => `${workspace()}/`, before = vault()
  useVault({ secret: async s => kept.get(place() + s) ?? null, keep: async (s, v) => { kept.set(place() + s, v) }, drop: async s => { kept.delete(place() + s) }, place: 'a test' })
  try {
    await inWorkspace('a', () => signin.storeLinear('key-of-a')); assert.equal(await inWorkspace('b', signin.kept), null)
    await inWorkspace('b', () => signin.storeLinear('key-of-b')); await inWorkspace('b', signin.dropLinear)
    assert.deepEqual([await inWorkspace('a', signin.kept), await inWorkspace('b', signin.kept)], ['key-of-a', null])
  } finally { useVault(before) }
  // A module that remembers something keeps it with perWorkspace, or is on this list with the reason.
  const fine: Record<string, string> = { 'browser-mcp.ts': 'one process for each visit', 'references-mcp.ts': 'one process for each job', 'mac-desktop.ts': 'this computer', 'windows-desktop.ts': 'this computer', 'chromium.ts': 'a program', 'agents/index.ts': 'programs on this computer', 'github.ts': 'by folder', 'vault.ts': 'the one on this computer', 'queue.ts': 'by number of a job, which is never the same twice', 'signin.ts': 'the sign-in of a program on this computer',
    'scope.ts': 'an edition', 'people.ts': 'an edition', 'jobs.ts': 'an edition', 'workshop.ts': 'an edition', 'db.ts': 'an edition', 'testbeds/standin.ts': 'a product under test', 'store/postgres.ts': 'texts of queries', 'landing.ts': 'how a public page is opened, the same for everybody', 'pieces.ts': 'who listens to answers, the same for everybody' }
  const holds = walk(join(root, 'server')).filter(f => /^(export )?(let |const \w+(: [^=]+)? = new (Map|Set)(<[^(]*>)?\(\))/m.test(readFileSync(f, 'utf8'))).map(f => relative(join(root, 'server'), f).replaceAll('\\', '/')).filter(f => !(f in fine) && !f.startsWith('contracts/'))
  assert.deepEqual(holds, [])
})

// Where code is and runs
workshopContract('Folders on this computer', async () => {
  const code = join(mkdtempSync(join(tmp, 'code-')), 'sample')
  for (const [path, text] of Object.entries(SAMPLE)) { mkdirSync(dirname(join(code, path)), { recursive: true }); writeFileSync(join(code, path), text) }
  let skip: string | undefined
  try { offline('true') } catch (e) { skip = (e as Error).message }
  return { workshop: folders(mkdtempSync(join(tmp, 'files-'))), code, skip }
})

// Who asks
let role: 'admin' | 'member' | 'viewer' | null = 'viewer'
const web = createServer((q, r) => void answers(q, r)); await new Promise<void>(done => web.listen(0, '127.0.0.1', done))
after(() => { web.close(); usePeople(onlyYou); setOnThisComputer(true) })
const ask = (method: string, path: string, body = '{}') => new Promise<{ status: number; error?: string }>((done, fail) => {
  const q = request({ host: '127.0.0.1', port: (web.address() as AddressInfo).port, method, path, headers: { 'content-type': 'application/json', 'content-length': method === 'GET' ? 0 : Buffer.byteLength(body) } }, r => { let s = ''; r.on('data', d => { s += d }).on('end', () => done({ status: r.statusCode!, error: s.startsWith('{') ? JSON.parse(s).error : undefined })) })
  q.on('error', fail); q.end(method === 'GET' ? undefined : body)
})
/** An address that a route answers, with things that do not exist. */
const example = (re: RegExp) => re.source.replace(/^\^|\$$/g, '').replaceAll('\\/', '/').replaceAll('(\\d+)', '999').replaceAll('([\\w-]+)', 'nothing').replace(/\(([\w-]+)[^)]*\)/g, '$1')
const forTests = { refuse: () => null, who: async () => role && { id: 'x', name: 'X', role, workspace: 'local' } }

test('a viewer changes nothing, whichever route they try, and nobody without a name gets anything', async () => {
  usePeople(forTests)
  const changing = routes.filter(([m]) => m !== 'GET')
  assert.ok(changing.length >= 40, `${changing.length} routes`)
  for (const who of ['viewer', null] as const) { role = who; for (const [m, re] of changing) assert.equal((await ask(m, example(re))).status, who ? 403 : 401, `${who} ${m} ${re.source}`) }
  assert.equal((await ask('GET', '/api/state')).status, 401); role = 'viewer'; assert.equal((await ask('GET', '/api/findings')).status, 200)
})
test('a member works but manages nothing', async () => {
  usePeople(forTests); role = 'member'
  const manage = routes.filter(([m, re]) => rightFor(m, re) === 'manage')
  assert.equal(manage.length, 18)
  for (const [m, re] of manage) assert.equal((await ask(m, example(re))).status, 403, `${m} ${re.source}`)
  const r = await ask('POST', '/api/findings/999', '{"status":"accepted"}'); assert.equal(r.status, 404)
  assert.deepEqual([may({ role: 'admin' }, 'manage'), may({ role: 'member' }, 'manage'), may({ role: 'viewer' }, 'work'), may({ role: 'stranger' as never }, 'read')], [true, false, false, false])
})
test('away from this computer nothing reaches its folders, programs and sign-ins', async () => {
  usePeople(forTests); role = 'admin'; setOnThisComputer(false)
  try {
    for (const [m, p] of [['GET', '/api/discover'], ['GET', '/api/setup'], ['GET', '/api/github'], ['GET', '/api/models'], ['POST', '/api/projects'], ['POST', '/api/browser'], ['POST', '/api/runs/1/open'], ['POST', '/api/notifications/settings'], ['POST', '/api/connections'], ['POST', '/api/connections/x/test'], ['POST', '/api/sources'], ['GET', '/oauth/linear']]) assert.equal((await ask(m, p)).status, 404, p)
    await assert.rejects(programs.run({ crew: { agent: 'claude', model: '', effort: '' } } as never), /your own computer/)
    // Neither the address of a tool that was connected earlier, nor clones that belong to somebody else.
    let opened = 0; const inside = createServer((_, r) => { opened++; r.end('[{"title":"from inside"}]') }); await new Promise<void>(d => inside.listen(0, '127.0.0.1', d))
    try { await assert.rejects(addFeed({ type: 'list', url: `http://127.0.0.1:${(inside.address() as AddressInfo).port}/` }), /your own computer/); assert.equal(opened, 0) } finally { inside.close() }
    const clone = join(DATA_DIR, 'fixes/987654/web'); mkdirSync(clone, { recursive: true }); await tidyClones(); assert.ok(existsSync(clone))
    setOnThisComputer(true); await tidyClones(); assert.ok(!existsSync(clone))
  } finally { setOnThisComputer(true) }
})
test('a request that makes no sense is refused as such', async () => {
  usePeople(forTests); role = 'admin'
  for (const [m, p, b] of [['GET', '/%'], ['GET', '//'], ['GET', '/api/runs/99999999999999999999'], ['POST', '/api/projects/x/run', 'null'], ['POST', '/api/projects/x/run', '7'], ['POST', '/api/projects/x/run', '{']]) assert.equal((await ask(m, p, b)).status, 400, `${m} ${p} ${b}`)
})
test('an open page hears nothing more once its person is gone', async () => {
  const every = BEAT.every; usePeople(forTests); role = 'viewer'; BEAT.every = 20
  try {
    const heard = await new Promise<string>((done, fail) => { const q = request({ host: '127.0.0.1', port: (web.address() as AddressInfo).port, path: '/api/live' }, r => { let s = ''; r.on('data', d => { s += d; if (s.includes('beat')) role = null }).on('end', () => done(s)) }); q.on('error', fail); q.setTimeout(3000, () => fail(new Error('It stayed open'))); q.end() })
    assert.match(heard, /hello[^]*beat/)
  } finally { BEAT.every = every }
})
test('here the one who asks is you, and only from the page of the factory', async () => {
  usePeople(onlyYou); assert.equal((await ask('GET', '/api/state')).status, 403); assert.equal(await onlyYou.who({} as never), OWNER); assert.ok(may(OWNER, 'manage'))
})

// What belongs where
test('the core stands alone: it imports itself and the packages it names, and nothing from an edition built on it', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')), known = new Set(Object.keys(pkg.dependencies)), wrong: string[] = []
  for (const file of [...walk(join(root, 'server')), ...walk(join(root, 'web/src'))]) for (const m of readFileSync(file, 'utf8').matchAll(/(?:^|\n)\s*(?:import|export)\s[^'"\n]*?from\s+['"]([^'"\n]+)['"]|(?:^|\n)import\s+['"]([^'"\n]+)['"]|import\(\s*['"]([^'"\n]+)['"]\s*\)/g)) {
    const to = m[1] ?? m[2] ?? m[3], from = relative(root, file)
    if (to.startsWith('.')) { const at = resolve(dirname(file), to.split('?')[0]); if (relative(root, at).startsWith('..') || !(existsSync(at) || ['.ts', '.tsx'].some(x => existsSync(at + x)))) wrong.push(`${from} → ${to}`) }
    else if (!to.startsWith('node:') && !builtinModules.includes(to) && !known.has(to.split('/').slice(0, to.startsWith('@') ? 2 : 1).join('/'))) wrong.push(`${from} → ${to}`)
  }
  assert.deepEqual(wrong, [])
  // The parts of an edition are named in one file only, and no part of the core knows which edition it is in.
  const naming = walk(join(root, 'server')).filter(f => /\buse(Store|People|Agents|Jobs|Vault|Workshop)\(/.test(readFileSync(f, 'utf8').replace(/export (const|function) use\w+/g, ''))).map(f => relative(root, f))
  assert.deepEqual(naming, [join('server', 'edition.ts')])
  // Code of a repository is started in a room. Whoever starts it another way would run it on the machine of a server.
  const starting = walk(join(root, 'server')).filter(f => /import \{[^}]*\b(startDev|offline)\b[^}]*\} from/.test(readFileSync(f, 'utf8'))).map(f => relative(join(root, 'server'), f))
  assert.deepEqual(starting.sort(), ['addons.ts', 'devserver.ts', 'workshop.ts'], 'use workshop().room()')
})
