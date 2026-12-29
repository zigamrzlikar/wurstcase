/** What the first page shows: work that waits for you, and what to do after that. The order is the backlog's own. Used by the server and the page. */
import { inBacklog, ranked, standing, worth } from './backlog.ts'
import { stageOf, type Stage } from './stage.ts'
import type { Change, Named } from './pulls.ts'
import type { Finding, PullRequest } from './types.ts'

export type At = Extract<Stage, 'review' | 'plan' | 'asked'> | 'stuck'
/** A finding that cannot go on without you. */
export interface Todo { id: number; projectId: string; title: string; at: At; why: string; since: number; prs: Pick<PullRequest, 'number' | 'url' | 'github'>[] }
/** Something worth doing next. */
export interface Idea { id: number; projectId: string; title: string; kind: string; core: boolean; promised: boolean; kept: boolean; why: string; size: string; /** Pull requests that name it without saying that they fix it. */ named: Named[] }
export interface Next { todo: Todo[]; /** Open on GitHub and not opened by Wurstcase. */ changes: Change[]; /** Why GitHub could not be read. */ pullsError: string | null; /** What the product still has to become. */ product: Idea[]; /** Everything else, faults first of all. */ rest: Idea[]; /** How many wait in the backlog in all. */ of: { product: number; rest: number }; /** Findings nobody has checked, so they have no place in the order. */ unchecked: Record<string, number> }

const NO_CHANGE = { opened: '', not_there: 'The code on GitHub does not have this problem', too_big: 'Too big, or needs a decision from you', unclear: 'No cause was found', cloud: 'No pull request came back from the cloud' }
/** Why something you wanted built is not being built, or null. A pull request that you closed is your own decision. */
export function stuckBecause(f: Finding, at: Stage | null, planFailed?: string | null): string | null {
  if (at !== 'ready') return null
  return f.fix?.error || (f.fix ? NO_CHANGE[f.fix.result] : planFailed) || null
}
/** What a finding waits for you with, or null. */
export function todoOf(f: Finding, busy: boolean, asks: boolean, planFailed?: string | null): Todo | null {
  const at = stageOf(f, busy, asks), stuck = stuckBecause(f, at, planFailed), base = { id: f.id, projectId: f.projectId, title: f.title, prs: [] }
  if (stuck) return { ...base, at: 'stuck', why: stuck, since: f.fix?.at ?? f.createdAt }
  if (at === 'plan') return { ...base, at, why: f.work!.plan!.why, since: f.work!.plan!.at }
  if (at === 'asked') return { ...base, at, why: `From ${f.origin?.name ?? 'another tool'} ${f.origin?.key ?? ''}`.trim(), since: f.createdAt }
  if (at !== 'review') return null
  const { checks, retest, at: since } = f.fix!, says = [checks.some(c => c.result === 'failed') && 'Checks failed', retest && { fixed: 'Tried, works', still_there: 'Tried, still there', could_not_tell: 'Tried, could not tell' }[retest.verdict]].filter(Boolean).join(', ')
  return { ...base, at, why: says || 'Draft pull request', since, prs: f.fix!.prs.filter(p => p.state === 'open').map(({ number, url, github }) => ({ number, url, github })) }
}
const isProduct = (f: Finding) => f.promised || f.core || f.course === 'serves'
const idea = (f: Finding, named: Named[] = []): Idea => { const w = worth(f); return { id: f.id, projectId: f.projectId, title: f.title, kind: f.kind, core: f.core, promised: f.promised, kept: f.status === 'accepted', why: w.impact.says, size: w.effort.says, named } }
/** What to do next. What the product has to become stands apart from its faults, because it comes first. `taken`: what already waits for you or is under way. What a pull request says it fixes is left out too. */
export function nextOf(all: Finding[], taken: Set<number>, named: Map<number, Named[]> = new Map(), most = 6): Pick<Next, 'product' | 'rest' | 'of' | 'unchecked'> {
  const open = all.filter(f => inBacklog(f) && !taken.has(f.id) && !named.get(f.id)?.some(n => n.fixes)), show = (f: Finding) => idea(f, named.get(f.id)), order = ranked(open.filter(f => standing(f) === 'ranked')), product = order.filter(isProduct), rest = order.filter(f => !isProduct(f)), unchecked: Record<string, number> = {}
  for (const f of open) if (standing(f) === 'check') unchecked[f.projectId] = (unchecked[f.projectId] ?? 0) + 1
  return { product: product.slice(0, most).map(show), rest: rest.slice(0, most).map(show), of: { product: product.length, rest: rest.length }, unchecked }
}
