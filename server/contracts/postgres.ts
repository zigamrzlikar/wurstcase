/** A real Postgres for tests, in a throwaway folder and without a network port. Nothing that runs already is touched. */
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

/** Where Postgres is installed, or null. FACTORY_TEST_POSTGRES_BIN names a folder of your own. */
export function postgresBin(): string | null {
  const versions = (dir: string, name: RegExp, bin: string) => existsSync(dir) ? readdirSync(dir).filter(x => name.test(x)).sort((a, b) => parseInt(b.replace(/\D+/g, '')) - parseInt(a.replace(/\D+/g, ''))).map(x => join(dir, x, bin)) : []
  return [process.env.FACTORY_TEST_POSTGRES_BIN ?? '', ...(process.env.PATH ?? '').split(delimiter), ...versions('/opt/homebrew/opt', /^postgresql@\d+$/, 'bin'), ...versions('/usr/local/opt', /^postgresql@\d+$/, 'bin'), ...versions('/usr/lib/postgresql', /^\d+$/, 'bin')].find(d => d && existsSync(join(d, 'initdb')) && existsSync(join(d, 'postgres'))) ?? null
}
export interface TestPostgres { /** Connects as one of the roles. `owner` made the tables, `app` is what a factory uses. */ as: (user: 'owner' | 'app') => { host: string; port: number; user: string; database: string }; stop: () => Promise<void> }
export async function startPostgres(bin: string): Promise<TestPostgres> {
  // A socket has to have a short path.
  const dir = mkdtempSync(join(tmpdir(), 'pg-')), env = { ...process.env, LC_ALL: 'C' }
  execFileSync(join(bin, 'initdb'), ['-D', join(dir, 'd'), '-U', 'owner', '-A', 'trust', '-E', 'UTF8', '--no-sync'], { stdio: 'ignore', env })
  const child = spawn(join(bin, 'postgres'), ['-D', join(dir, 'd'), '-k', dir, '-c', 'listen_addresses=', '-c', 'fsync=off', '-c', 'max_connections=40'], { stdio: ['ignore', 'ignore', 'pipe'], env })
  let said = ''; child.stderr.on('data', d => { said += d })
  const gone = new Promise<void>(done => child.on('exit', () => done()))
  // First it lets connections that are on their way out close by themselves. Cutting them off looks like an error in the test.
  const stop = async () => { child.kill('SIGTERM'); const cut = setTimeout(() => child.kill('SIGINT'), 2000); await gone; clearTimeout(cut); rmSync(dir, { recursive: true, force: true }) }
  process.once('exit', () => child.kill('SIGKILL'))
  for (let i = 0; !said.includes('ready to accept connections'); i++) { if (i > 400 || child.exitCode !== null) { await stop(); throw new Error(`Postgres did not start: ${said.slice(-500)}`) } await new Promise(r => setTimeout(r, 25)) }
  const as = (user: string) => ({ host: dir, port: 5432, user, database: 'postgres' })
  return { as, stop }
}
