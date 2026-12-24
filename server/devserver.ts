import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import * as http from 'node:http'
import * as https from 'node:https'
import { createServer } from 'node:net'
import { basename, join } from 'node:path'
import { DATA_DIR } from './config.ts'
import { copy, isolatedEnv, offline } from './system.ts'

export const freePort = () => new Promise<number>((resolve, reject) => {
  const s = createServer()
  s.on('error', reject)
  s.listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => resolve(port)) })
})

/**
 * Dev servers write into their project (Next.js even adds files for agents), so personas get a copy.
 */
export async function workingCopy(repo: string, runId: number, code = repo): Promise<{ path: string; remove: () => void }> {
  const path = join(DATA_DIR, 'work', String(runId), basename(repo))
  const remove = () => rmSync(join(DATA_DIR, 'work', String(runId)), { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
  remove(); mkdirSync(path, { recursive: true })
  const list = (dir: string, keep: (e: string) => boolean) => readdirSync(dir).filter(e => !['.git', '.next', '.DS_Store'].includes(e) && keep(e)).map(e => join(dir, e))
  // Code from GitHub has no installed packages or local settings, so those still come from your folder.
  const entries = code === repo ? list(repo, () => true) : [...list(code, () => true), ...list(repo, e => e === 'node_modules' || /^\.env/.test(e))]
  try { await copy(entries, path) } catch (e) { remove(); throw e }
  return { path, remove }
}

/** Only ever asked about this computer, where a self-made certificate is normal. */
const answers = (url: string, signal: AbortSignal) => new Promise<boolean>(resolve => {
  const req = url.startsWith('https:') ? https.get(url, { rejectUnauthorized: false, signal }) : http.get(url, { signal })
  req.setTimeout(30_000, () => req.destroy())
  req.on('response', r => { r.resume(); resolve(true) }).on('error', () => resolve(false)).on('close', () => resolve(false))
})

const strip = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, '')

const windows = process.platform === 'win32'

/** npm and the command shell may both sit between us and the listening server. */
function stopTree(child: ChildProcess) {
  const pid = child.pid
  if (!pid) return
  if (windows) {
    if (child.exitCode !== null || child.signalCode !== null) return
    const taskkill = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe')
    execFile(taskkill, ['/PID', String(pid), '/T', '/F'], { windowsHide: true, timeout: 5000 }, error => {
      if (error && child.exitCode === null && child.signalCode === null) child.kill()
    })
    return
  }
  const kill = (s: NodeJS.Signals) => { try { process.kill(-pid, s) } catch {} }
  kill('SIGTERM')
  setTimeout(() => kill('SIGKILL'), 4000).unref()
}

/** Starts a project's own dev server and returns the address it prints. stop() ends only what was started here. */
export async function startDev(command: string, cwd: string, signal: AbortSignal, opts: { env?: Record<string, string>; offline?: boolean; timeoutMs?: number } = {}): Promise<{ url: string; stop: () => void }> {
  const port = await freePort(), { timeoutMs = 90_000 } = opts
  if (signal.aborted) throw new Error('Cancelled')
  const [program, args]: [string, string[]] = opts.offline ? offline(command, true) : [command, []]
  // An offline start gets a clean environment, so no key from this computer can reach it.
  const base = opts.offline ? isolatedEnv() : process.env
  const child = spawn(program, args, {
    cwd, shell: !opts.offline, detached: !windows, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...base, ...opts.env, PORT: String(port), BROWSER: 'none', NO_COLOR: '1', FORCE_COLOR: '0' },
  })
  let stopped = false
  const stop = () => {
    if (stopped) return
    stopped = true
    signal.removeEventListener('abort', stop)
    stopTree(child)
  }
  signal.addEventListener('abort', stop, { once: true })
  let out = ''
  try {
    const url = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`"${command}" did not print an address within ${timeoutMs / 1000} s. Last output: ${out.slice(-400)}`)), timeoutMs)
      const cancel = () => done(() => reject(new Error('Cancelled')))
      const done = (fn: () => void) => { clearTimeout(timer); signal.removeEventListener('abort', cancel); fn() }
      const read = (d: Buffer) => {
        out = (out + strip(d.toString())).slice(-4000)
        const m = /https?:\/\/(localhost|127\.0\.0\.1|\[::1\]):\d+/.exec(out)
        if (m) done(() => resolve(m[0]))
      }
      child.stdout.on('data', read); child.stderr.on('data', read)
      child.on('error', e => done(() => reject(e)))
      child.on('close', code => done(() => reject(new Error(`"${command}" stopped with code ${code}. Last output: ${out.slice(-400)}`))))
      signal.addEventListener('abort', cancel, { once: true })
    })
    for (let i = 0; i < 60 && !signal.aborted; i++) {
      if (await answers(url, signal) && !signal.aborted) return { url, stop }
      await new Promise(r => setTimeout(r, 1000))
    }
    if (signal.aborted) throw new Error('Cancelled')
    throw new Error(`${url} never answered`)
  } catch (e) { stop(); throw e }
}
