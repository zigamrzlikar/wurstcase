/**
 * Add-ons are files of your own in the "addons" folder next to the factory's data. They are for what belongs to you and not to the factory:
 * a private copy of your product that personas can sign in to, or a tool that requests come from. See docs/add-ons.md.
 */
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DATA_DIR } from './config.ts'
import { startDev } from './devserver.ts'
import { offline } from './system.ts'
import * as copies from './testbeds/copy.ts'
import * as standins from './testbeds/standin.ts'
import type { Testbed } from './testbeds/index.ts'
import type { Feed, Item } from './types.ts'

export type Ask = { filter: string; product: string; most: number }
/** What a source can use to read: a request that never follows redirects, and the factory's words for kinds and weight. */
export interface Reader { get: (url: string, init: RequestInit) => Promise<any>; text: (v: unknown, max: number) => string; kindOf: (...names: unknown[]) => string }
export interface Source {
  type: string; label: string
  /** The filter when you give none. */
  usual?: string
  /** For the form: an example address, what the address is, what the token is called and where to get it. */
  at: string; url: string; key: string; hint: string
  /** Used when you give an address without a path. */
  path?: string
  read: (feed: Feed & { token: string }, ask: Ask, reader: Reader) => Promise<Item[]>
}
export interface Addon { testbed?: Testbed; source?: Source }
export const kit = { DATA_DIR, startDev, offline, ...copies, ...standins }
export type Kit = typeof kit

const DIR = join(DATA_DIR, 'addons')
export const addons: Addon[] = []
export const broken: string[] = []
for (const file of existsSync(DIR) ? readdirSync(DIR).filter(f => /\.(ts|js|mjs)$/.test(f)).sort() : []) {
  try { addons.push(await (await import(pathToFileURL(join(DIR, file)).href)).default(kit)) }
  catch (e) { broken.push(`${file}: ${(e as Error).message}`); console.error(`Add-on ${file} was left out: ${(e as Error).message}`) }
}
