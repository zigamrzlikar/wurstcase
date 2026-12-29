/** Connection tokens use the macOS Keychain, Windows DPAPI or the Linux keyring. Tests keep them in memory. */
import { execFile } from 'node:child_process'
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { DATA_DIR, locate } from './config.ts'
import { MAC } from './system.ts'
import { windowsSecret } from './windows-desktop.ts'

const exec = promisify(execFile)
export const QUIET = process.env.FACTORY_QUIET === '1'
const kept = new Map<string, string>()

const WINDOWS = process.platform === 'win32'
const tool = MAC || WINDOWS || QUIET || !process.env.DBUS_SESSION_BUS_ADDRESS ? null : locate('secret-tool'), FILE = join(DATA_DIR, 'secrets.json')
/** Where tokens and keys are kept, for the workspace in scope. No agent ever gets one. */
export interface Vault {
  secret: (service: string) => Promise<string | null>
  keep: (service: string, value: string) => Promise<void>
  drop: (service: string) => Promise<void>
  /** Named in the page, so you know where a token ends up. */
  place: string
}

const PLACE = MAC ? 'your Mac\'s Keychain' : WINDOWS ? `${FILE}, encrypted for your Windows account` : tool ? 'your keyring' : `${FILE}, which only you can read`
const all = (): Record<string, string> => existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {}
const write = (v: Record<string, string>) => { writeFileSync(FILE, JSON.stringify(v), { mode: 0o600 }); chmodSync(FILE, 0o600) }

async function find(service: string): Promise<string | null> {
  if (QUIET) return kept.get(service) ?? null
  if (WINDOWS) return windowsSecret(FILE, service)
  if (!MAC && !tool) return all()[service] ?? null
  return exec(MAC ? 'security' : tool!, MAC ? ['find-generic-password', '-s', service, '-w'] : ['lookup', 'service', service]).then(r => r.stdout.trim() || null, () => null)
}
async function put(service: string, value: string) {
  if (QUIET) { kept.set(service, value); return }
  if (WINDOWS) { await windowsSecret(FILE, service, value); return }
  if (!MAC && !tool) return write({ ...all(), [service]: value })
  // Given on stdin, so it never shows up in the process list.
  const p = MAC ? exec('security', ['-i']) : exec(tool!, ['store', '--label', service, 'service', service])
  p.child.stdin!.end(MAC ? `add-generic-password -U -a factory -s ${service} -w "${value}"\n` : value)
  await p
}
async function remove(service: string) {
  if (QUIET) { kept.delete(service); return }
  if (WINDOWS) { await windowsSecret(FILE, service, null); return }
  if (!MAC && !tool) { const v = all(); delete v[service]; return write(v) }
  await exec(MAC ? 'security' : tool!, MAC ? ['delete-generic-password', '-s', service] : ['clear', 'service', service]).catch(() => {})
}

export const keychain: Vault = { secret: find, keep: put, drop: remove, place: PLACE }
let used = keychain
export const useVault = (v: Vault) => { used = v }
export const vault = () => used
export const secret = (service: string) => used.secret(service)
export const keep = async (service: string, value: string) => {
  if (!/^[\x21-\x7e]{1,4000}$/.test(value) || /["\\]/.test(value)) throw new Error('This has characters that cannot be stored')
  await used.keep(service, value)
}
export const drop = (service: string) => used.drop(service)
