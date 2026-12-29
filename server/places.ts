/** The folders you chose: where projects are, and where documents go besides the factory itself. */
import { existsSync, readdirSync, statSync } from 'node:fs'
import { delimiter, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { HOME } from './config.ts'
import { settings } from './db.ts'

export const folders = async (): Promise<string[]> => process.env.FACTORY_PROJECTS?.split(delimiter).filter(Boolean) ?? (await settings.get()).folders
/** Empty when documents only stay in the factory. */
export const knowledgeDir = async () => process.env.FACTORY_KNOWLEDGE ?? (await settings.get()).knowledge
export const keptOut = async (name: string) => (await settings.get()).keepOut.some(k => name.toLowerCase().startsWith(k.toLowerCase()))

/** Turns what you typed into a folder that exists, or says why not. */
export function folder(raw: unknown): string {
  const said = String(raw ?? '').trim(), expanded = said.replace(/^~(?=[\\/]|$)/, () => HOME)
  if (!isAbsolute(expanded)) throw new Error('Give the whole path, such as ~/code')
  const path = resolve(expanded)
  if (!existsSync(path) || !statSync(path).isDirectory()) throw new Error(`There is no folder ${said}`)
  if (!relative(HOME, path) || dirname(path) === path) throw new Error('Choose the folder your projects are in, not everything')
  return path
}

const USUAL = ['Projects', 'projects', 'code', 'Code', 'dev', 'Developer', 'src', 'repos', 'git', 'work', 'workspace', 'Sites', 'www', 'Documents/projects', 'Documents/Projects', 'Documents/GitHub', 'Documents/code', 'Documents/dev']
const list = (path: string) => { try { return readdirSync(path, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('.')).map(d => d.name) } catch { return [] } }
/** Folders where people usually keep projects. Only names are looked at, and only in these places. */
export function usualFolders(home = HOME): string[] {
  const real = new Map(list(home).map(n => [n, 1])), docs = new Set(USUAL.some(u => u.startsWith('Documents/')) && real.has('Documents') ? list(join(home, 'Documents')) : [])
  // Compared with the names on disk, because a Mac takes "code" and "Code" for the same folder.
  return USUAL.filter(u => u.startsWith('Documents/') ? docs.has(u.slice(10)) : real.has(u)).map(u => join(home, u))
}
