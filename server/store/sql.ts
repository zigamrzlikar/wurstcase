/** The little that a database has to do for the factory. The queries stand once in records.ts, and every database runs the same ones. */
import { AsyncLocalStorage } from 'node:async_hooks'

export type Value = string | number | null
export type Row = Record<string, any>
export interface Sql {
  dialect: 'sqlite' | 'postgres'
  /** Values go where the question marks stand. Only records of the workspace that is in scope are seen or changed. */
  all: (text: string, values?: Value[]) => Promise<Row[]>
  /** How many rows it changed. */
  run: (text: string, values?: Value[]) => Promise<number>
  /** All of `fn` or nothing of it, and nobody else of the same workspace in between. One inside another is part of it. */
  atomic: <T>(fn: () => Promise<T>) => Promise<T>
  close: () => Promise<void>
}

/** What differs between the databases, and nothing else does. */
export const words = (d: Sql['dialect']) => ({
  /** A field of a column that holds JSON, as text. */
  field: (column: string, key: string) => d === 'sqlite' ? `CAST(json_extract(${column}, '$.${key}') AS TEXT)` : `(${column}::jsonb ->> '${key}')`,
  most: (a: string, b: string) => d === 'sqlite' ? `MAX(${a}, ${b})` : `GREATEST(${a}, ${b})`,
})

/** The unit of work that is open now, for drivers. What is told to wait happens once it is saved, and never if it is not. */
export interface Unit { open: boolean; after: (() => void)[]; /** Whatever the driver needs to find its way back into it. */ own?: unknown; workspace: string | null }
const units = new AsyncLocalStorage<Unit | undefined>()
export const unit = () => { const u = units.getStore(); return u?.open ? u : undefined }
/** Runs `fn` as a unit. The driver opens and ends it, and `leave` starts what waited, outside of it. */
export const inUnit = <T>(u: Unit, fn: () => Promise<T>) => units.run(u, fn)
export const leave = (u: Unit) => { u.open = false; for (const f of u.after.splice(0)) units.run(undefined, f) }
/** For what may only begin when everything is saved, such as a job or a message. At once when nothing is open. */
export function afterwards(fn: () => void) { const u = unit(); if (u) u.after.push(fn); else units.run(undefined, fn) }
/** Something that goes on by itself must not count as a part of the unit it was started from. */
export const apart = <T>(fn: () => T): T => units.run(undefined, fn)
