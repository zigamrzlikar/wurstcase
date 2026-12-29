import { AsyncLocalStorage } from 'node:async_hooks'
import { execFile } from 'node:child_process'
import { executable } from '../config.ts'
import type { Crew, Model } from './crew.ts'
import type { Account, AgentId, Choices, RunKind, Thread, Usage } from '../types.ts'

export interface AgentJob {
  prompt: string
  system: string
  /** The only folder the agent can read. */
  cwd: string
  addDirs?: string[]
  /** What it may do. Nothing here lets it change anything, except Edit and Write, which only fixes get, inside their own clones. */
  tools: ('Edit' | 'Write' | 'Read' | 'Grep' | 'Glob' | 'WebSearch' | 'WebFetch')[]
  mcp?: { name: string; command: string; args: string[]; env?: Record<string, string>; /** It works with a sign-in, so the conversation is not kept anywhere. */ secret?: boolean }
  schema: object
  signal: AbortSignal
  onEvent: (type: string, text: string) => void
}
export interface Agent {
  id: AgentId; label: string
  /** Where the program is, or null when it is not installed. */
  find: () => string | null
  /** Who pays, as the program itself reports it. */
  account: (bin: string) => Promise<Account>
  run: (bin: string, job: AgentJob, opts: { crew: Crew; maxCost: number; /** Keep the conversation, so you can open it, and say under which name. */ keep?: { name: string; opened: (id: string) => void } }) => Promise<{ output: any; cost: number }>
  /** For an agent that only tells its limits when asked. */
  usage?: (bin: string) => Promise<Usage | null>
  models: (bin: string) => Promise<Model[]>
  install: string; signIn: string
}

export class AgentError extends Error {
  cost: number
  constructor(message: string, cost: number) { super(message); this.cost = cost }
}

/** What the founder asked of one step in particular, and its settings. They reach every agent that step starts. */
export const wishes = new AsyncLocalStorage<{ note?: string; set?: Choices; kind?: RunKind; run?: number; name?: string; /** Called for every agent that starts, and again once its conversation has a number. */ thread?: (t: Thread) => void }>()

/** Environment files, keys and credentials. No agent may open these. */
export const SECRET_FILES = ['.env', '.env.*', '*.pem', '*.key', '*.p8', '*.p12', 'credentials*.json', 'service-account*.json']

/** Runs a short command and gives back what it said, whether or not it went well. */
export const say = (bin: string, args: string[]) => new Promise<{ ok: boolean; out: string }>(resolve => {
  execFile(...executable(bin, args), { windowsHide: true, timeout: 15_000, encoding: 'utf8' }, (e, out, err) => resolve({ ok: !e, out: `${out}\n${err}` })).stdin?.end()
})
