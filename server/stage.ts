/** Where something stands on its way from a decision to a merged change. Used by the server and the page. */
import { planWaits } from './plan.ts'
import type { Finding } from './types.ts'

export type Stage = 'asked' | 'ready' | 'plan' | 'going' | 'review' | 'merged'
export const STAGE_NAMES: Record<Stage, string> = { asked: 'Requested', ready: 'Ready to build', plan: 'Plan to approve', going: 'Being built', review: 'For you to review', merged: 'Merged' }
/** Null for what nobody decided to build, or what is done elsewhere. `asks`: somebody outside asked for it and you have not said yes. */
export function stageOf(f: Finding, busy: boolean, asks: boolean): Stage | null {
  if (f.kind === 'launch' || f.status === 'dismissed') return null
  if (busy || f.fix?.cloud?.state === 'working') return 'going'
  if (f.fix?.prs.some(p => p.state === 'open')) return 'review'
  if (f.fix?.prs.some(p => p.state === 'merged')) return 'merged'
  if (f.linearDone || f.later) return null
  if (asks) return 'asked'
  if (planWaits(f)) return 'plan'
  return f.status === 'accepted' || f.linearIdentifier ? 'ready' : null
}
