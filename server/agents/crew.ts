/** Who does a job, with which model and how much effort. No imports from the server, because the page uses it too. */
import type { AgentId, Choices, Settings } from '../types.ts'

export interface Crew { agent: AgentId; /** Empty: the usual one of that agent. */ model: string; /** Empty: the usual for that model. */ effort: string }
/** A model as somebody can choose it. */
export interface Model { id: string; label: string; hint: string; efforts: string[]; usual: string | null; /** What the agent takes when you choose none. */ first?: boolean }

export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max', 'ultra']
export const EFFORT_NAMES: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max', ultra: 'Ultra' }
const CLAUDE_EFFORTS = EFFORTS.slice(0, 5)
/** Claude Code has no list to ask for. It keeps these names pointed at its newest models. */
export const CLAUDE_MODELS: Model[] = [
  { id: 'haiku', label: 'Haiku', hint: 'Fast, for small jobs', efforts: CLAUDE_EFFORTS, usual: null },
  { id: 'sonnet', label: 'Sonnet', hint: 'The usual one', efforts: CLAUDE_EFFORTS, usual: null },
  { id: 'opus', label: 'Opus', hint: 'For hard problems', efforts: CLAUDE_EFFORTS, usual: null },
  { id: 'fable', label: 'Fable', hint: 'Uses the most of your plan', efforts: CLAUDE_EFFORTS, usual: null },
]
export const USUAL_CLAUDE = 'sonnet'
/** Before models could be chosen, these three stood for how thorough any agent should be. Saved settings still hold them. */
const THOROUGH: Record<string, string> = { haiku: 'low', sonnet: 'medium', opus: 'high' }
const ofClaude = (model: string) => /^(claude-|haiku|sonnet|opus|fable|best|default)/.test(model)

/** A name that can be handed to a program as it is. */
export const isModel = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9][\w.:[\]-]{0,59}$/i.test(v)
/** Your choice on top of what holds otherwise. A model never goes to an agent that does not have it. */
export function crew(base: Crew, over: { agent?: unknown; model?: unknown; effort?: unknown } = {}): Crew {
  const agent = over.agent === 'claude' || over.agent === 'codex' ? over.agent : base.agent, same = agent === base.agent
  const pick = (model: string, effort: string): Crew => {
    if (model && ofClaude(model) !== (agent === 'claude')) { if (agent === 'codex') effort ||= THOROUGH[model] ?? ''; model = '' }
    return { agent, model, effort }
  }
  const mine = pick(isModel(over.model) ? over.model : '', EFFORTS.includes(String(over.effort)) ? String(over.effort) : ''), rest = same ? pick(base.model, base.effort) : { model: '', effort: '' }
  const effort = mine.effort || rest.effort
  return agent === 'claude' ? { agent, model: mine.model || rest.model || USUAL_CLAUDE, effort: effort === 'ultra' ? 'max' : effort } : { agent, model: mine.model || rest.model, effort }
}
/** Who does a job: the choice for this step, else the one for building, else the one for everything. */
export const crewFor = (s: Pick<Settings, 'agent' | 'model' | 'effort' | 'build'>, building: boolean, set?: Choices): Crew => { const all = crew(s); return crew(building ? crew(all, s.build) : all, set) }
/** The hardest a model can think, at most as hard as you asked. */
export function within(effort: string, model: Model | undefined): string {
  if (!effort || !model?.efforts.length || model.efforts.includes(effort)) return effort
  return EFFORTS.slice(0, EFFORTS.indexOf(effort)).findLast(e => model.efforts.includes(e)) ?? ''
}
export const AGENT_NAMES: Record<AgentId, string> = { claude: 'Claude Code', codex: 'Codex' }
/** "Opus, high", as short as it can be said. */
export const crewText = (c: Pick<Crew, 'model' | 'effort'>, models: Model[] = CLAUDE_MODELS) => [c.model ? models.find(m => m.id === c.model)?.label ?? c.model : 'Usual model', c.effort && (EFFORT_NAMES[c.effort] ?? c.effort).toLowerCase()].filter(Boolean).join(', ')
