import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'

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
  const dirs = [...(process.env.PATH ?? '').split(delimiter), join(HOME, '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin', join(HOME, '.npm-global/bin'), join(HOME, '.bun/bin'), resolve(process.execPath, '..')]
  return dirs.filter(Boolean).map(d => join(d, name)).find(p => existsSync(p)) ?? null
}

/** One of the small tool servers that are handed to an agent. */
export const program = (name: string) => join(import.meta.dirname, `${name}.${EXT}`)
