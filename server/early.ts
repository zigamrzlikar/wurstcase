/** How far a product has come, and what that changes. Used by the server and the page. */
import type { Project } from './types.ts'

export type Phase = 'auto' | 'early' | 'grown'
export type CoreState = 'working' | 'partial' | 'missing'
/** One thing the product must be able to do before its idea is real. */
export interface CoreFeature { name: string; why: string; state: CoreState; evidence: string }

/** From this share of working core features on, a product is judged like any other. */
export const CORE_READY = 70
export const PHASES: [Phase, string][] = [['auto', 'Let it decide'], ['early', 'Early'], ['grown', 'Close to launch']]
const share = (list: { state: string }[] | undefined) => list?.length ? { done: list.filter(f => f.state === 'working').length, of: list.length } : null

/** How many core features work. An analysis from before they were listed only knows features in general. */
export const coreOf = (analysis: any) => share(analysis?.core)
export const coreShare = (analysis: any): number | null => { const s = coreOf(analysis) ?? share(analysis?.features); return s && Math.round(s.done / s.of * 100) }
/** What you say wins. Otherwise a prototype stays early until most of its core works. */
export function isEarly(analysis: any, phase: Phase = 'auto'): boolean {
  if (phase !== 'auto') return phase === 'early'
  return ['idea', 'prototype'].includes(analysis?.stage) && (coreShare(analysis) ?? 0) < CORE_READY
}

/** What a job has to know about an early product, so it does not report the obvious or polish what will change. */
export function earlyNote(p: Project, analysis: any): string {
  if (!analysis || !isEarly(analysis, p.config.phase)) return ''
  const open = ((analysis.core ?? []) as CoreFeature[]).filter(f => f.state !== 'working')
  return `This is an early version, and the founder knows that its core is unfinished.${open.length ? ` Not built, or only partly:\n${open.map(f => `- ${f.name} (${f.state === 'partial' ? 'partly built' : 'missing'})`).join('\n')}\nAnother step plans these, so do not report that one of them is missing or unfinished.` : ''}
Report only what gets in the way of the core, tells people something untrue, or puts their data at risk. Something it offers that is not built yet is not untrue but planned. Leave out polish, small wording, growth, search visibility, tests, hosting and launch chores: they come later. Fewer findings are better here.`
}
