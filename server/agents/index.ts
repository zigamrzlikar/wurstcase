/**
 * The one door to the agent that does the work. The factory starts a command line agent you installed and signed in to yourself.
 * It never sees, stores or passes on a sign-in, and it has no sign-in of its own.
 */
import { claude } from './claude.ts'
import { codex, codexPicture } from './codex.ts'
import { crewFor, within, type Crew, type Model } from './crew.ts'
import { projects, settings } from '../db.ts'
import { OWN } from '../workflow.ts'
import { AgentError, wishes, type Agent, type AgentJob } from './shared.ts'
import { onThisComputer } from '../scope.ts'
import type { Account, AgentId, RunKind, Thread } from '../types.ts'

export { AgentError, wishes, type AgentJob } from './shared.ts'

export { codexPicture }

export const AGENTS: Record<AgentId, Agent> = { claude, codex }

const seen = new Map<AgentId, { at: number; account: Account }>()
export async function accountOf(id: AgentId, fresh = false): Promise<Account> {
  const old = seen.get(id), bin = AGENTS[id].find()
  if (!bin) return { state: 'missing', billing: null, plan: null }
  if (!fresh && old && Date.now() - old.at < 300_000) return old.account
  const account = await AGENTS[id].account(bin)
  seen.set(id, { at: Date.now(), account })
  return account
}
/** A sentence about why the agent cannot start, or null. An API key is billed for every use, so that needs your yes. */
export function refusal(a: Agent, account: Account, apiBilling: boolean): string | null {
  if (account.state === 'missing') return `${a.label} is not installed. ${a.install}`
  if (account.state === 'signed-out') return `${a.label} is not signed in. ${a.signIn}`
  if (account.billing === 'api' && !apiBilling) return `${a.label} would bill an API account for every job, not your subscription. Sign in with your subscription and remove the API key from the environment, or allow API billing in Settings.`
  return null
}

/** Stops with a sentence you can act on when an agent cannot work, and gives back its program otherwise. */
export async function ready(a: Agent): Promise<string> {
  if (!onThisComputer()) throw new AgentError(`${a.label} works only with Wurstcase on your own computer`, 0)
  if (process.env.FACTORY_QUIET !== '1') {
    // A refusal is looked at again, because you may just have signed in.
    const { apiBilling } = await settings.get(), why = refusal(a, await accountOf(a.id), apiBilling) && refusal(a, await accountOf(a.id, true), apiBilling)
    if (why) throw new AgentError(why, 0)
  }
  const bin = a.find()
  if (!bin) throw new AgentError(`${a.label} is not installed. ${a.install}`, 0)
  return bin
}

const lists = new Map<AgentId, { at: number; models: Model[] }>()
/** The models an agent offers. Empty when it cannot say. */
export async function modelsOf(id: AgentId): Promise<Model[]> {
  const old = lists.get(id), bin = AGENTS[id].find()
  if (old && Date.now() - old.at < 3_600_000) return old.models
  const models = bin ? await AGENTS[id].models(bin).catch(() => []) : []
  if (models.length) lists.set(id, { at: Date.now(), models })
  return models
}

/** Who does the job that is running now. */
export const crewNow = async (): Promise<Crew> => { const { kind, set } = wishes.getStore() ?? {}; return crewFor(await settings.get(), !!kind && OWN.has(kind), set) }

/** One piece of work for one agent, with everything that was chosen for it. */
export interface Task extends AgentJob {
  crew: Crew
  /** Where it stops, in dollars. */
  maxCost: number
  /** The step of the workflow it belongs to. */
  kind?: RunKind
  /** The job it is done for. One job can start several agents. */
  run?: number
  /** What its conversation is called, where one is kept. */
  name?: string
  /** Called when the agent starts, and again once its conversation has a number. */
  opened?: (t: Thread) => void
}
/** Whoever does the work of a step: programs on this computer, or models over an API. */
export interface Agents {
  /** Gives back what the schema asks for and what it cost. Throws an AgentError with the cost so far when it fails, reaches the limit or is cancelled. */
  run: (task: Task) => Promise<{ output: any; cost: number }>
  /** The ones that work by themselves, so that a limit on one of them holds the automatic jobs. */
  inUse: () => Promise<AgentId[]>
  /** Asks for limits that nobody reports by themselves. */
  look: () => Promise<void>
}

/** Claude Code and Codex, as you installed them. */
export const programs: Agents = {
  async run(task) {
    const { opened, name, maxCost, crew: who, kind: _, run: __, ...job } = task, a = AGENTS[who.agent], bin = await ready(a)
    // Not every model can think that hard, and one that cannot refuses the whole job.
    if (a.id === 'codex' && who.effort && process.env.FACTORY_QUIET !== '1') { const all = await modelsOf('codex'); who.effort = within(who.effort, all.find(m => who.model ? m.id === who.model : m.first)) }
    if (job.signal.aborted) throw new AgentError('Cancelled', 0)
    const at = Date.now(), tell = (id: string | null) => opened?.({ id, ...who, cwd: job.cwd, at }), secret = !!job.mcp?.secret
    tell(null)
    try { return await a.run(bin, job, { crew: who, maxCost, ...(opened && !secret && { keep: { name: name ?? 'Factory', opened: tell } }) }) }
    finally { if (a.usage) void a.usage(bin).then(async u => { if (u) await settings.setUsage(u, a.id) }).catch(() => {}) }
  },
  async inUse() {
    const s = await settings.get(), own = (await projects.all()).flatMap(p => p.config.workflow?.steps ?? []).filter(x => x.set?.agent).map(x => crewFor(s, OWN.has(x.kind!), x.set).agent)
    return [...new Set([crewFor(s, false).agent, crewFor(s, true).agent, ...own])]
  },
  async look() {
    for (const id of await programs.inUse()) {
      const a = AGENTS[id], bin = a.find(), u = bin && a.usage ? await a.usage(bin).catch(() => null) : null
      if (u) await settings.setUsage(u, id)
    }
  },
}
let working = programs
export const useAgents = (a: Agents) => { working = a }
export const inUse = () => working.inUse()
export const lookAtUsage = () => working.look()

/** Gives a job to whoever works here, with what you asked of the step and the rules every agent has to keep. */
export async function runAgent<T>(job: AgentJob): Promise<{ output: T; cost: number }> {
  const s = await settings.get(), { note, set, name, thread, kind, run } = wishes.getStore() ?? {}
  // An agent that knows the code and can search must not carry one into the other.
  if (job.tools.includes('Read') && job.tools.includes('WebSearch')) job = { ...job, system: `${job.system}\nThis product is private. Never put its name, code, addresses or internal details in a web search. Search by category or by technique.` }
  if (note) job = { ...job, prompt: `${job.prompt}\n\nThe founder asked for this in particular. Follow it where it fits the task and the rules above:\n${note}` }
  return working.run({ ...job, crew: await crewNow(), maxCost: Number(set?.maxCost) || s.maxCostPerRun, kind, run, name, opened: thread })
}
