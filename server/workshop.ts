/** Where code is and where it runs. Agents read code from a disk; whatever a repository contains is only ever started in a room. */
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { chromium, type Browser } from 'playwright-core'
import { chromiumPath } from './chromium.ts'
import { DATA_DIR } from './config.ts'
import { startDev, workingCopy } from './devserver.ts'
import { readFrom, refresh } from './source.ts'
import { isolatedEnv, offline } from './system.ts'
import { cleanCopy, removeCopies } from './testbeds/copy.ts'
import type { Project, Repo } from './types.ts'

/** A copy of some code in which things may run. Paths are inside of it. */
export interface Room {
  read: (path: string) => Promise<string | null>
  write: (path: string, data: string | Buffer) => Promise<void>
  /** Runs one command to its end, without a network and without anything secret. It ends with `ok: false` when the command failed, and throws when it could not run. */
  run: (command: string, signal: AbortSignal) => Promise<{ ok: boolean; output: string }>
  /** Starts a program that answers at an address, until `stop` or the signal. `alone` keeps it from reaching anything outside. */
  serve: (command: string, o: { signal: AbortSignal; alone: boolean }) => Promise<{ url: string; stop: () => void }>
  close: () => Promise<void>
}
export interface RoomFor {
  /** The job it is for. */
  run: number
  /** Tells rooms of one job apart. The same name gives the same room, with the code copied into it again. */
  name?: string
  code: string
  /** Where installed packages come from, when the code has none. */
  packages?: string
  /** Also takes local settings from there, for a product that has to start the way its owner starts it. */
  settings?: boolean
}
/** What jobs leave behind: screenshots, drawn pages and pictures. Paths look like shots/12/1.jpg. */
export interface Files {
  put: (path: string, data: string | Buffer) => Promise<void>
  get: (path: string) => Promise<Buffer | null>
  list: (folder: string) => Promise<string[]>
  remove: (folder: string) => Promise<void>
  /** A folder with these files that an agent can read, or null when there are none. */
  folder: (path: string) => Promise<string | null>
}
export interface Workshop {
  /** Brings the code of a project up to date. */
  fetch: (p: Project, signal?: AbortSignal) => Promise<void>
  /** The folder a repository can be read in. Nothing in it is ever run there. */
  where: (p: Project, r: Repo) => string
  room: (o: RoomFor) => Promise<Room>
  /** A browser for pages the factory draws itself. Whoever opens it closes it. */
  browser: () => Promise<Browser>
  files: Files
}

/** The path inside a folder, or an error when it leads out of it. */
export function within(root: string, path: string): string {
  const at = resolve(root, path), way = relative(root, at)
  if (isAbsolute(path) || way.startsWith('..') || isAbsolute(way) || path.includes('\0')) throw new Error(`${path} is outside of this folder`)
  return at
}
const readOr = (path: string) => readFile(path).catch(e => { if (['ENOENT', 'EISDIR', 'ENOTDIR'].includes(e.code)) return null; throw e })

const command = (text: string, cwd: string, signal: AbortSignal) => new Promise<{ ok: boolean; output: string }>((done, fail) => {
  const child = execFile(...offline(text), {
    cwd, signal, windowsHide: true, timeout: 300_000, maxBuffer: 2e7,
    env: { ...isolatedEnv(), CI: '1', NO_COLOR: '1', NEXT_TELEMETRY_DISABLED: '1' },
  }, (e, out, err) => {
    // A sandbox that did not start also fails on the base branch. Never count that
    // as a problem the project already had, and publish an unchecked change.
    // A check that ran too long did run, so it stays a failed check.
    const broken = e && (signal.aborted || (e as NodeJS.ErrnoException).syscall?.startsWith('spawn') || (process.platform === 'win32' && e.code === 125))
    if (broken) fail(new Error(`Could not run ${text}: ${err.trim() || e.message}`))
    else done({ ok: !e, output: `${out}\n${err}${e?.killed ? '\nStopped: it took too long or printed too much.' : ''}`.trim().slice(-200_000) })
  })
  child.stdin?.end()
})

/** Folders on this computer. Commands run in a copy, and the ones that check a change cannot reach the network. */
export function folders(root = DATA_DIR): Workshop {
  const files: Files = {
    async put(path, data) { const at = within(root, path); await mkdir(dirname(at), { recursive: true }); await writeFile(at, data) },
    get: path => readOr(within(root, path)),
    list: folder => readdir(within(root, folder)).then(l => l.sort(), () => []),
    remove: folder => rm(within(root, folder), { recursive: true, force: true }),
    folder: async path => { const at = within(root, path); return existsSync(at) ? at : null },
  }
  return {
    fetch: refresh, where: readFrom, files,
    browser: () => chromium.launch({ executablePath: chromiumPath(), timeout: 20_000 }),
    async room({ run, name = '', code, packages, settings }) {
      const copy = settings ? await workingCopy(packages ?? code, run, code) : { path: await cleanCopy(code, run, packages, [], name), remove: () => removeCopies(run) }
      return {
        read: async path => (await readOr(within(copy.path, path)))?.toString() ?? null,
        async write(path, data) { const at = within(copy.path, path); await mkdir(dirname(at), { recursive: true }); await writeFile(at, data) },
        run: (text, signal) => command(text, copy.path, signal),
        serve: (text, { signal, alone }) => startDev(text, copy.path, signal, { offline: alone }),
        // A program that was just stopped may still hold a file.
        close: async () => { setTimeout(copy.remove, settings ? 5000 : 0) },
      }
    },
  }
}
let used: Workshop | null = null
export const useWorkshop = (w: Workshop) => { used = w }
export const workshop = (): Workshop => used ??= folders()
export const files: Files = { put: (p, d) => workshop().files.put(p, d), get: p => workshop().files.get(p), list: f => workshop().files.list(f), remove: f => workshop().files.remove(f), folder: p => workshop().files.folder(p) }
