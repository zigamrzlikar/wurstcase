import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import pg from 'pg'
import { postgresBin, startPostgres, type TestPostgres } from '../server/contracts/postgres.ts'
import { storeContract } from '../server/contracts/store.ts'
import { inWorkspace } from '../server/scope.ts'
import { postgres, postgresTables, SCOPED } from '../server/store/postgres.ts'
import { bus, defaultConfig, recordsOn } from '../server/store/records.ts'
import { sqlite } from '../server/store/sqlite.ts'

storeContract('SQLite', () => sqlite(':memory:'), 'local')

const bin = postgresBin()
describe('Postgres', { skip: bin ? false : 'Postgres is not installed here. Set FACTORY_TEST_POSTGRES_BIN to the folder of its programs.' }, () => {
  let server: TestPostgres, owner: pg.Pool, app: pg.Pool
  before(async () => {
    server = await startPostgres(bin!)
    owner = new pg.Pool(server.as('owner'))
    await owner.query('CREATE ROLE app LOGIN')
    await owner.query(postgresTables('app')); await owner.query(postgresTables('app'))
    app = new pg.Pool({ ...server.as('app'), max: 8 })
  })
  after(async () => { await app.end(); await owner.end(); await server.stop() })
  storeContract('Postgres', () => postgres(new pg.Pool({ ...server.as('app'), max: 8 })))

  test('two workspaces with the same names never meet', async () => {
    const sql = postgres(app), r = recordsOn(sql), told: (string | null)[] = [], hear = (_: unknown, w: string | null) => told.push(w)
    const p = { id: 'shop', name: 'Shop', repos: [], paused: false, createdAt: 1, config: defaultConfig() }
    bus.on('change', hear)
    const ids = await Promise.all(['red', 'blue'].map(w => inWorkspace(w, async () => {
      await r.projects.insert({ ...p, name: w }); await r.settings.set({ knowledge: w })
      const run = await r.runs.insert('shop', 'index', 'manual'), [f] = await r.findings.add('shop', run.id, [{ source: 's', kind: 'bug', title: 'Same', detail: w, evidence: '', suggestion: '', severity: 'low', effort: 'S' }])
      return { run: run.id, f }
    })))
    bus.off('change', hear)
    assert.deepEqual([...new Set(told)].sort(), ['blue', 'red'])
    await inWorkspace('red', async () => {
      assert.deepEqual([(await r.projects.all()).map(x => x.name), (await r.findings.all()).map(x => x.detail), (await r.settings.get()).knowledge], [['red'], ['red'], 'red'])
      const theirs = ids[1]
      assert.deepEqual([await r.runs.get(theirs.run), await r.findings.get(theirs.f), await r.runs.start(theirs.run), await r.findings.merge(theirs.f, ids[0].f)], [null, null, false, 'These two are not both open any more'])
      await r.findings.setStatus(theirs.f, 'dismissed'); await r.runs.finish(theirs.run, 'failed', {}); await r.projects.remove('shop')
    })
    await inWorkspace('blue', async () => assert.deepEqual([(await r.findings.get(ids[1].f))!.status, (await r.runs.get(ids[1].run))!.status, (await r.projects.all()).length], ['new', 'queued', 1]))
  })
  test('without a workspace, or across two, nothing is read or changed', async () => {
    const sql = postgres(app)
    await assert.rejects(sql.all('SELECT * FROM projects'), /No workspace/)
    await assert.rejects(async () => sql.atomic(async () => 1), /No workspace/)
    await assert.rejects(inWorkspace('red', () => sql.atomic(() => inWorkspace('blue', () => sql.all('SELECT * FROM projects')))), /two workspaces/)
  })
  test('the database refuses by itself, whatever is asked with the role of the factory', async () => {
    await inWorkspace('blue', async () => { await recordsOn(postgres(app)).runs.insert('shop', 'plan', 'manual') })
    const c = await app.connect()
    try {
      const { rows: [me] } = await c.query("SELECT rolsuper, rolbypassrls, (SELECT count(*)::int FROM pg_class c JOIN pg_roles r ON r.oid = c.relowner WHERE r.rolname = 'app') AS owns FROM pg_roles WHERE rolname = current_user")
      assert.deepEqual(me, { rolsuper: false, rolbypassrls: false, owns: 0 })
      const { rows } = await c.query("SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace")
      assert.deepEqual(rows.filter(x => !x.relrowsecurity || !x.relforcerowsecurity), []); assert.equal(rows.length, SCOPED.length)
      for (const t of SCOPED) assert.equal((await c.query(`SELECT * FROM ${t}`)).rowCount, 0, `${t} without a workspace`)
      await assert.rejects(c.query("INSERT INTO settings (key, value) VALUES ('x', '1')"), /null value|check constraint|row-level security/)
      await c.query("BEGIN; SELECT set_config('app.workspace', 'red', true)")
      assert.equal((await c.query("SELECT * FROM projects WHERE workspace = 'blue'")).rowCount, 0)
      assert.equal((await c.query("UPDATE projects SET name = 'taken' WHERE workspace = 'blue' OR true")).rowCount, 0)
      assert.equal((await c.query('DELETE FROM runs')).rowCount, 0)
      await assert.rejects(c.query("INSERT INTO settings (workspace, key, value) VALUES ('blue', 'x', '1')"), /row-level security/)
      await c.query('ROLLBACK')
      for (const q of ['ALTER TABLE projects DISABLE ROW LEVEL SECURITY', 'DROP POLICY own_workspace ON projects', 'TRUNCATE projects', 'SET ROLE owner']) await assert.rejects(c.query(q), /must be owner|permission denied/)
    } finally { c.release() }
    assert.equal((await owner.query("SELECT set_config('app.workspace', 'blue', false)")).rowCount, 1)
  })
  test('a connection that comes back remembers no workspace', async () => {
    const one = new pg.Pool({ ...server.as('app'), max: 1 }), r = recordsOn(postgres(one))
    try {
      await inWorkspace('blue', () => r.projects.all()); await assert.rejects(inWorkspace('blue', () => postgres(one).all('SELECT nothing FROM nowhere')))
      assert.equal((await one.query('SELECT * FROM projects')).rowCount, 0)
    } finally { await one.end() }
  })
})
