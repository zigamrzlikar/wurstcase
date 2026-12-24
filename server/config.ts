import { existsSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, dirname, join, resolve } from 'node:path'

export const HOME = homedir()
export const ROOT = resolve(import.meta.dirname, '..')
/** The server runs from source in a checkout and from compiled files in the published package. */
export const EXT = import.meta.filename.endsWith('.ts') ? 'ts' : 'js'
export const PORT = Number(process.env.FACTORY_PORT ?? 4400)
/** Everything the factory keeps. A checkout that already has a data folder goes on using it. */
export const DATA_DIR = process.env.FACTORY_DATA ?? (existsSync(join(ROOT, 'data/factory.db')) ? join(ROOT, 'data') : join(HOME, '.wurstcase'))
export const LINEAR_API = process.env.FACTORY_LINEAR_API ?? 'https://api.linear.app/graphql'
/** The app that people sign in to Linear with. It is a name and not a secret. Empty until one is registered; then everybody makes their own. */
export const LINEAR_CLIENT = process.env.FACTORY_LINEAR_CLIENT ?? ''

/** Finds a program the way a terminal would, and in the places installers use when the factory was started without your PATH. */
export function locate(name: string): string | null {
  const windows = process.platform === 'win32'
  const extra = windows ? [join(process.env.APPDATA || join(HOME, 'AppData/Roaming'), 'npm')] : ['/opt/homebrew/bin', '/usr/local/bin']
  const dirs = [...(process.env.PATH ?? '').split(delimiter), join(HOME, '.local/bin'), ...extra, join(HOME, '.npm-global/bin'), join(HOME, '.bun/bin'), dirname(process.execPath)]
  for (const dir of dirs.filter(Boolean)) {
    const base = resolve(windows ? dir.replace(/^"|"$/g, '') : dir, name)
    const file = windows ? base + '.exe' : base
    try { if (statSync(file, { throwIfNoEntry: false })?.isFile()) return file }
    catch { continue } // An inaccessible PATH entry must not break setup.
    if (windows) {
      const target = npmTarget(base + '.cmd')
      if (target) return target
    }
  }
  return null
}

/** Read the entry point from an npm shim. Never put prompts, paths or issue text through cmd.exe. */
function npmTarget(shim: string): string | null {
  if (!existsSync(shim)) return null
  try {
    const match = /"%(?:dp0%|~dp0)[\\/]*([^"%\r\n]+\.(?:[cm]?js|exe))"\s+%\*/i.exec(readFileSync(shim, 'utf8'))
    if (!match) return null
    const target = resolve(dirname(shim), match[1].replaceAll('\\', '/'))
    return statSync(target, { throwIfNoEntry: false })?.isFile() ? target : null
  } catch { return null }
}

export const githubCli = () => process.env.FACTORY_GH ?? locate('gh')

/** Native tools and Node entry points both receive an argument array, without shell expansion. */
export function executable(bin: string, args: string[]): [string, string[]] {
  if (/\.cmd$/i.test(bin)) {
    const target = npmTarget(bin)
    if (!target) throw new Error(`Cannot find an npm entry point for ${bin}. Use the executable or JavaScript file directly.`)
    bin = target
  }
  return /\.[cm]?js$/i.test(bin) ? [process.execPath, [bin, ...args]] : [bin, args]
}

/** One of the small tool servers that are handed to an agent. */
export const program = (name: string) => join(import.meta.dirname, `${name}.${EXT}`)
