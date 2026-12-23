import { spawn } from 'node:child_process'
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import * as http from 'node:http'
import * as https from 'node:https'
import { createServer } from 'node:net'
import { basename, join } from 'node:path'
import { DATA_DIR } from './config.ts'
import { copy, offline } from './system.ts'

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
const answers = (url: string) => new Promise<boolean>(resolve => {
  const req = url.startsWith('https:') ? https.get(url, { rejectUnauthorized: false }) : http.get(url)
  req.setTimeout(30_000, () => req.destroy())
  req.on('response', r => { r.resume(); resolve(true) }).on('error', () => resolve(false)).on('close', () => resolve(false))
})

const strip = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, '')

/** Starts a project's own dev server and returns the address it prints. stop() ends only what was started here. */
export async function startDev(command: string, cwd: string, signal: AbortSignal, opts: { env?: Record<string, string>; offline?: boolean; timeoutMs?: number } = {}): Promise<{ url: string; stop: () => void }> {
  const port = await freePort(), { timeoutMs = 90_000 } = opts
  const [program, args] = opts.offline ? offline(command, true) : ['/bin/sh', ['-c', command]]
  // An offline start gets a clean environment, so no key from this computer can reach it.
  const base = opts.offline ? { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR } : process.env
  const child = spawn(program as string, args as string[], { cwd, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...base, ...opts.env, PORT: String(port), BROWSER: 'none', NO_COLOR: '1', FORCE_COLOR: '0' } })
  const stop = () => {
    const kill = (s: NodeJS.Signals) => { try { process.kill(-child.pid!, s) } catch {} }
    kill('SIGTERM'); setTimeout(() => kill('SIGKILL'), 4000).unref()
  }
  let out = ''
  try {
    const url = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`"${command}" did not print an address within ${timeoutMs / 1000} s. Last output: ${out.slice(-400)}`)), timeoutMs)
      const done = (fn: () => void) => { clearTimeout(timer); fn() }
      const read = (d: Buffer) => {
        out = (out + strip(d.toString())).slice(-4000)
        const m = /https?:\/\/(localhost|127\.0\.0\.1|\[::1\]):\d+/.exec(out)
        if (m) done(() => resolve(m[0]))
      }
      child.stdout.on('data', read); child.stderr.on('data', read)
      child.on('error', e => done(() => reject(e)))
      child.on('exit', code => done(() => reject(new Error(`"${command}" stopped with code ${code}. Last output: ${out.slice(-400)}`))))
      signal.addEventListener('abort', () => done(() => reject(new Error('Cancelled'))), { once: true })
    })
    for (let i = 0; i < 60 && !signal.aborted; i++) {
      if (await answers(url)) return { url, stop }
      await new Promise(r => setTimeout(r, 1000))
    }
    throw new Error(`${url} never answered`)
  } catch (e) { stop(); throw e }
}
