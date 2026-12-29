/** Opens the conversation of a finished job in the agent's own program, so you can read all of it and go on from there. */
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { AGENTS } from './agents/index.ts'
import { DATA_DIR } from './config.ts'
import { projects } from './db.ts'
import type { Run, Thread } from './types.ts'
import { mapEach } from './each.ts'

const SAFE = /^[\w-]{8,64}$/
const quoted = (s: string) => `'${s.replaceAll("'", `'\\''`)}'`
/** Where it goes on: the folder it worked in, or the project's own once that is gone. */
const folderOf = async (r: Run, t: Thread) => existsSync(t.cwd) ? t.cwd : (await projects.get(r.projectId))?.repos[0]?.path ?? DATA_DIR
export const resume = (t: Pick<Thread, 'agent' | 'id'>) => t.agent === 'claude' ? `claude --resume ${t.id}` : `codex resume ${t.id}`

export type Place = 'app' | 'terminal'
export interface Shown extends Thread { /** What to type in a terminal. Null when it was not saved. */ command: string | null; places: Place[] }
/** Use PowerShell on Windows, where even a path in single quotes may contain a wildcard. */
const command = async (r: Run, t: Thread) => {
  if (!t.id || !SAFE.test(t.id)) return null
  const dir = await folderOf(r, t)
  return process.platform === 'win32'
    ? `Set-Location -LiteralPath '${dir.replace(/['\u2018-\u201b]/g, "$&$&")}' -ErrorAction Stop; ${resume(t)}`
    : `cd ${quoted(dir)} && ${resume(t)}`
}
export const shown = (r: Run): Promise<Shown[]> => mapEach(r.threads, async t => ({ ...t, command: await command(r, t), places: process.platform === 'darwin' && t.id ? ['app', 'terminal'] : [] }))

const start = (program: string, args: string[], cwd: string) => new Promise<void>((done, fail) => { execFile(program, args, { cwd, timeout: 20_000 }, (e, out, err) => e ? fail(new Error(`${out}${err}`.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').trim().split('\n').at(-1)?.slice(0, 200) || e.message)) : done()).stdin?.end() })

export async function openThread(r: Run, at: number, place: Place) {
  const t = r.threads[at]
  if (!t) throw new Error('This job has no such conversation')
  // Two programs writing to one conversation would mix it up.
  if (r.status === 'running' || r.status === 'queued') throw new Error('It can be opened once the job has ended. Until then its steps are shown here.')
  if (!t.id) throw new Error('This conversation was not saved, because it holds a test sign-in or ended before it began')
  if (!SAFE.test(t.id)) throw new Error('This conversation has a name the factory does not trust')
  if (process.platform !== 'darwin') throw new Error('The factory can only open programs on a Mac. Copy the command instead.')
  const cwd = await folderOf(r, t), bin = AGENTS[t.agent].find()
  if (!bin) throw new Error(`${AGENTS[t.agent].label} is not installed`)
  if (place === 'terminal') {
    const dir = join(DATA_DIR, 'open'), file = join(dir, `run-${r.id}-${at}.command`)
    mkdirSync(dir, { recursive: true })
    writeFileSync(file, `#!/bin/sh\ncd ${quoted(cwd)} && exec ${quoted(bin)} ${t.agent === 'claude' ? '--resume' : 'resume'} ${t.id}\n`, { mode: 0o700 })
    return start('/usr/bin/open', [file], cwd)
  }
  // Claude Code only hands a conversation to its app from a terminal, so it gets one.
  if (t.agent === 'claude') return start('/usr/bin/script', ['-q', '/dev/null', bin, '--desktop', '--resume', t.id], cwd)
  return start('/usr/bin/open', [`codex://threads/${t.id}`], cwd)
}
