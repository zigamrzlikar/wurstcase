/** Who is asking, and what they may do. On your own computer that is always you. */
import { AsyncLocalStorage } from 'node:async_hooks'
import type { IncomingMessage } from 'node:http'
import { PORT } from './config.ts'
import { inWorkspace, LOCAL } from './scope.ts'

export type Role = 'admin' | 'member' | 'viewer'
/** read: look at everything. work: start, stop, decide and change projects. manage: connections, settings, and what cannot be brought back. */
export type Right = 'read' | 'work' | 'manage'
export interface Person { id: string; name: string; role: Role; workspace: string }
export interface People {
  /** Why this request gets no answer at all, wherever it comes from, or null. */
  refuse: (req: Pick<IncomingMessage, 'headers' | 'method'>) => string | null
  /** The person behind a request, or null when nobody is signed in. */
  who: (req: IncomingMessage) => Promise<Person | null>
}

const RIGHTS: Record<Role, Right[]> = { viewer: ['read'], member: ['read', 'work'], admin: ['read', 'work', 'manage'] }
export const may = (p: Pick<Person, 'role'>, right: Right) => RIGHTS[p.role]?.includes(right) ?? false

/** This server can start programs, so it answers only pages it served itself, on this computer. */
export function isLocal(req: Pick<IncomingMessage, 'headers' | 'method'>, port: number) {
  const hosts = [`localhost:${port}`, `127.0.0.1:${port}`]
  if (!hosts.includes(req.headers.host ?? '')) return false
  const { origin } = req.headers
  if (origin && !hosts.some(h => origin === `http://${h}`)) return false
  return req.method === 'GET' || req.headers['content-type'] === 'application/json'
}

export const OWNER: Person = { id: 'owner', name: 'You', role: 'admin', workspace: LOCAL }
export const onlyYou: People = { refuse: req => isLocal(req, PORT) ? null : 'Only the factory page on this computer can use this address', who: async () => OWNER }

let known = onlyYou
export const usePeople = (p: People) => { known = p }
export const people = () => known

const asking = new AsyncLocalStorage<Person>()
/** Everything `fn` does is done for this person, in their workspace. */
export const as = <T>(p: Person, fn: () => T): T => inWorkspace(p.workspace, () => asking.run(p, fn))
/** Who asked for what happens now, or null when it happens by itself. */
export const askedBy = (): Person | null => asking.getStore() ?? null
