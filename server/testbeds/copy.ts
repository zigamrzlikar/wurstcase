import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { basename, join } from 'node:path'
import { promisify } from 'node:util'
import { DATA_DIR } from '../config.ts'
import { copy } from '../system.ts'
import type { Project } from '../types.ts'

export const run = promisify(execFile)
/** A copy of the code without its history, local settings or data. Packages come from `packages` when given. */
export async function cleanCopy(code: string, runId: number, packages = code, leaveOut: string[] = [], under = '') {
  const path = join(DATA_DIR, 'work', String(runId), under, basename(code))
  mkdirSync(path, { recursive: true })
  const skip = new Set(['.git', '.next', '.DS_Store', 'node_modules', ...leaveOut])
  const entries = readdirSync(code).filter(e => !skip.has(e) && !/^\.env/.test(e)).map(e => join(code, e))
  await copy([...entries, ...(existsSync(join(packages, 'node_modules')) ? [join(packages, 'node_modules')] : [])], path)
  return path
}
/** Code from GitHub has no installed packages, so those come from your own checkout of the repository. */
export const installed = (p: Pick<Project, 'repos'>, repo: string, code: string) => existsSync(join(code, 'node_modules')) ? code : p.repos.find(r => r.name === repo)?.path ?? code
export const removeCopies = (runId: number) => { setTimeout(() => rmSync(join(DATA_DIR, 'work', String(runId)), { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }), 5000) }

/** Made up for one visit, kept in memory, gone with the copy. example.com is reserved and can never receive mail. */
export const account = (name: string) => ({ email: `${name.toLowerCase().normalize('NFKD').replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '') || 'person'}@example.com`, password: `Try-${randomBytes(9).toString('hex')}` })
