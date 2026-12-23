/**
 * The one door to the agent that does the work. The factory starts a command line agent you installed and signed in to yourself.
 * It never sees, stores or passes on a sign-in, and it has no sign-in of its own.
 */
import { claude } from './claude.ts'
import { codex } from './codex.ts'
import { crewFor, within, type Crew, type Model } from './crew.ts'
import { projects, settings } from '../db.ts'
import { OWN } from '../workflow.ts'
import { AgentError, wishes, type Agent, type AgentJob } from './shared.ts'
import type { Account, AgentId } from '../types.ts'

export { AgentError, wishes, type AgentJob } from './shared.ts'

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
  if (process.env.FACTORY_QUIET !== '1') {
    // A refusal is looked at again, because you may just have signed in.
    const { apiBilling } = settings.get(), why = refusal(a, await accountOf(a.id), apiBilling) && refusal(a, await accountOf(a.id, true), apiBilling)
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
export const crewNow = (): Crew => { const { kind, set } = wishes.getStore() ?? {}; return crewFor(settings.get(), !!kind && OWN.has(kind), set) }

export async function runAgent<T>(job: AgentJob): Promise<{ output: T; cost: number }> {
  const s = settings.get(), { note, set, name, thread } = wishes.getStore() ?? {}, who = crewNow(), a = AGENTS[who.agent]
  // An agent that knows the code and can search must not carry one into the other.
  if (job.tools.includes('Read') && job.tools.includes('WebSearch')) job = { ...job, system: `${job.system}\nThis product is private. Never put its name, code, addresses or internal details in a web search. Search by category or by technique.` }
  if (note) job = { ...job, prompt: `${job.prompt}\n\nThe founder asked for this in particular. Follow it where it fits the task and the rules above:\n${note}` }
  const bin = await ready(a)
  // Not every model can think that hard, and one that cannot refuses the whole job.
  if (a.id === 'codex' && who.effort && process.env.FACTORY_QUIET !== '1') { const all = await modelsOf('codex'); who.effort = within(who.effort, all.find(m => who.model ? m.id === who.model : m.first)) }
  if (job.signal.aborted) throw new AgentError('Cancelled', 0)
  const at = Date.now(), tell = (id: string | null) => thread?.({ id, ...who, cwd: job.cwd, at }), secret = !!job.mcp?.secret
  tell(null)
  try { return await a.run(bin, job, { crew: who, maxCost: Number(set?.maxCost) || s.maxCostPerRun, ...(thread && !secret && { keep: { name: name ?? 'Factory', opened: tell } }) }) }
  finally { if (a.usage) void a.usage(bin).then(u => { if (u) settings.setUsage(u, a.id) }, () => {}) }
}

/** The agents that work by themselves here: the usual ones, and any a step of a workflow asks for. */
export function inUse(): AgentId[] {
  const s = settings.get(), own = projects.all().flatMap(p => p.config.workflow?.steps ?? []).filter(x => x.set?.agent).map(x => crewFor(s, OWN.has(x.kind!), x.set).agent)
  return [...new Set([crewFor(s, false).agent, crewFor(s, true).agent, ...own])]
}
/** Looks at the limits of agents that do not report them by themselves. */
export async function lookAtUsage() {
  for (const id of inUse()) {
    const a = AGENTS[id], bin = a.find(), u = bin && a.usage ? await a.usage(bin).catch(() => null) : null
    if (u) settings.setUsage(u, id)
  }
}
