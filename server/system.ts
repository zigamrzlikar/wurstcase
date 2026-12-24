/** Platform operations: copying quickly, cutting off the network, and showing a notification. */
import { execFile } from 'node:child_process'
import { cp } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { promisify } from 'node:util'
import { DATA_DIR, ROOT, locate } from './config.ts'
import { windowsNotification } from './windows-desktop.ts'

const exec = promisify(execFile)
export const MAC = process.platform === 'darwin'

/** Git without questions. For GitHub over https it can also use the sign-in of gh, after whatever you set up yourself. */
export function gitEnv(): NodeJS.ProcessEnv {
  const gh = locate('gh')?.replaceAll('\\', '/'), n = Number(process.env.GIT_CONFIG_COUNT) || 0
  return { ...process.env, GIT_TERMINAL_PROMPT: '0', ...(gh && { GIT_CONFIG_COUNT: String(n + 1), [`GIT_CONFIG_KEY_${n}`]: 'credential.https://github.com.helper', [`GIT_CONFIG_VALUE_${n}`]: `!'${gh.replaceAll("'", "'\\''")}' auth git-credential` }) }
}

/** Copies without using disk space where the file system can share it. Takes seconds, node_modules included. */
export async function copy(from: string[], to: string) {
  if (process.platform === 'win32') {
    for (const source of from) await cp(source, join(to, basename(source)), { recursive: true, verbatimSymlinks: true })
  } else if (from.length) await exec('cp', [...(MAC ? ['-cRP'] : ['-RP', '--reflink=auto']), ...from, to])
}

export function isolatedEnv(): NodeJS.ProcessEnv {
  const env = process.env
  if (process.platform !== 'win32') return { PATH: env.PATH, HOME: env.HOME, TMPDIR: env.TMPDIR }
  // The PowerShell host needs its system and profile paths to load the Windows APIs.
  const keys = ['PATH', 'SystemRoot', 'ComSpec', 'PATHEXT', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'ProgramData', 'ProgramFiles', 'windir', 'SystemDrive', 'USERDOMAIN', 'USERNAME', 'COMPUTERNAME', 'PROCESSOR_ARCHITECTURE', 'PSModulePath']
  return Object.fromEntries(keys.map(k => [k, env[k]]))
}

/** macOS refuses every connection that leaves this computer, whatever the program tries. */
export const ONLY_HERE = '(version 1)(allow default)(deny network-outbound)(allow network-outbound (remote ip "localhost:*"))(allow network-outbound (remote unix-socket))'

/**
 * How to start a shell command that cannot reach anything outside this computer.
 * `served` is for a program this computer has to reach itself, as needed for a retest.
 */
export function offline(command: string, served = false): [program: string, args: string[]] {
  if (MAC) return ['/usr/bin/sandbox-exec', ['-p', ONLY_HERE, '/bin/sh', '-c', command]]
  if (process.platform === 'win32') return [process.execPath, [join(ROOT, 'scripts/windows-sandbox.mjs'), served ? 'serve' : 'check', command, join(DATA_DIR, 'work')]]
  if (served) throw new Error('Private copies of a product need macOS or Windows for now')
  const bwrap = locate('bwrap')
  if (!bwrap) throw new Error('Checks run without network, and that needs bubblewrap. Install the package "bubblewrap" and run this again.')
  return [bwrap, ['--dev-bind', '/', '/', '--unshare-net', '--die-with-parent', '/bin/sh', '-c', command]]
}

/** The words are arguments, never part of a script. */
export async function notification(title: string, text: string) {
  if (process.platform === 'win32') return windowsNotification(title, text)
  const [program, args] = MAC ? ['/usr/bin/osascript', ['-e', 'on run a', '-e', 'display notification (item 2 of a) with title (item 1 of a)', '-e', 'end run', title.slice(0, 100), text.slice(0, 400)]] as const : [locate('notify-send') ?? 'notify-send', ['--', title.slice(0, 100), text.slice(0, 400)]] as const
  await exec(program, [...args], { timeout: 10_000 }).catch(() => { throw new Error('This computer did not show the notification') })
}
