/** What cannot go on without you, apart from single findings: questions in a workflow, votes, directions and steps that failed. */
import type { Overview, State } from './api.ts'
import { asksOf, noteOf, toneOf } from './steps.ts'
import type { Step } from './api.ts'

export type Kind = 'answer' | 'direction' | 'vote' | 'failed'
export interface Need { key: string; kind: Kind; title: string; why: string; to: string; since: number | null; step?: Step; stuck?: boolean }
const WAITS = ['open', 'stuck', 'held']

export function needsOf(p: Overview): Need[] {
  const at = (s: Step) => p.flow?.state[s.id]?.at ?? null, review = p.course.review
  return [
    ...asksOf(p).map((s): Need => ({ key: `a${p.id}${s.id}`, kind: 'answer', title: s.title, why: noteOf(p, s), to: `/p/${p.id}/${s.id}`, since: at(s), step: s })),
    ...(review && WAITS.includes(review.status) ? [{ key: `d${review.id}`, kind: 'direction' as const, title: review.headline ?? 'The direction review cannot go on by itself', why: review.status === 'open' ? 'Pick a way, or keep the product as it is' : review.status === 'held' ? 'It asks before it goes past the weekly limit' : 'A part of it failed', to: `/direction/${review.id}`, since: review.at, stuck: review.status !== 'open' }] : []),
    ...p.votes.filter(v => v.status !== 'making').map((v): Need => ({ key: `v${v.id}`, kind: 'vote', title: v.title, why: v.status === 'stuck' ? 'The next design was not drawn' : v.voted.length ? `${v.voted.length} voted so far` : 'Designs to compare', to: `/vote/${v.id}`, since: v.at, stuck: v.status === 'stuck' })),
    ...p.workflow.steps.filter(s => toneOf(p, s) === 'failed').map((s): Need => ({ key: `f${p.id}${s.id}`, kind: 'failed', title: s.title, why: noteOf(p, s), to: `/p/${p.id}/${s.id}`, since: at(s) })),
  ]
}
/** Everything that waits for you, in every project. The same number everywhere. */
export const howMany = (s: State) => s.projects.reduce((n, p) => n + needsOf(p).length + p.build.review + p.build.plan + p.build.asked + p.stuck + p.pulls, 0) + Number(!!s.linearError)
