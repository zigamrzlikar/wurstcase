import { execFile } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { DATA_DIR } from './config.ts'
import { git } from './discover.ts'
import { gitEnv } from './system.ts'
import { workshop } from './workshop.ts'
import type { Project, Repo } from './types.ts'

const exec = promisify(execFile)
const MAIN = ['main', 'master', 'develop']

/** The folder jobs read: your own folder, or the factory's private clone of what is on GitHub. */
export const readFrom = (p: Project, r: Repo) => p.config.source === 'remote' && git(r.path, 'remote', 'get-url', 'origin') ? join(DATA_DIR, 'clones', p.id, r.name) : r.path
export const sources = (p: Project): Repo[] => p.repos.map(r => ({ name: r.name, path: workshop().where(p, r) }))

/** The main line of work: whichever of main, master and develop has the newest commit. */
export function newestBranch(dir: string): string | null {
  const refs = git(dir, 'for-each-ref', '--sort=-committerdate', '--format=%(refname:short)', ...MAIN.map(b => `refs/remotes/origin/${b}`))
  return refs.split('\n')[0] || git(dir, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD') || null
}

/** Brings the clones up to date. Your own checkout, branches and uncommitted work are never touched. */
export async function refresh(p: Project, signal?: AbortSignal): Promise<void> {
  for (const r of p.repos) {
    const dir = readFrom(p, r)
    if (dir === r.path) continue
    const opts = { signal, timeout: 180_000, env: gitEnv() }
    if (!existsSync(join(dir, '.git'))) {
      mkdirSync(join(dir, '..'), { recursive: true })
      await exec('git', ['clone', '--quiet', '--no-checkout', '--reference-if-able', r.path, '--dissociate', git(r.path, 'remote', 'get-url', 'origin'), dir], opts)
    } else await exec('git', ['fetch', '--quiet', '--prune', 'origin'], { ...opts, cwd: dir })
    const branch = newestBranch(dir)
    if (!branch) throw new Error(`${r.name} has no main, master or develop branch on GitHub`)
    await exec('git', ['checkout', '--quiet', '--force', '-B', branch.replace('origin/', ''), branch], { ...opts, cwd: dir })
  }
}

export const heads = (p: Project) => sources(p).map(r => git(r.path, 'rev-parse', '--short', 'HEAD')).join()
