/** What cannot go on without you, apart from single findings: questions in a workflow, votes, directions and steps that failed. */
import type { Waiting } from '../../server/marketing-rules.ts'
import type { Overview, State } from './api.ts'
import type { IconName } from './Icon.tsx'
import { asksOf, noteOf, toneOf } from './steps.ts'
import type { Step } from './api.ts'

export type Kind = 'answer' | 'direction' | 'vote' | 'marketing' | 'failed'
export interface Need { key: string; kind: Kind; title: string; why: string; to: string; since: number | null; step?: Step; stuck?: boolean; /** What the button to it says. */ act?: string }
const WAITS = ['open', 'stuck', 'held']
/** How one thing that marketing waits for reads, and where you answer it. The same words on the first page and on the marketing page. */
export function waitOf(id: string, w: Waiting): { icon: IconName; title: string; why: string; to: string; act: string } {
  const n = w.n, one = n === 1
  return w.what === 'pieces' ? { icon: 'edit', title: `${n} ${one ? 'piece waits' : 'pieces wait'} for your answer`, why: 'Approve, ask for a change or drop', to: `/marketing/${id}/pieces`, act: 'Read' }
    : w.what === 'ideas' ? { icon: 'note', title: `${n} ${one ? 'idea' : 'ideas'} to choose from`, why: 'Only the ones you pick are written', to: `/tree/${id}/ideas`, act: 'Choose' }
    : w.what === 'proposals' ? { icon: 'ask', title: `${n} ${one ? 'proposal needs' : 'proposals need'} a yes or no`, why: w.first ?? '', to: `/marketing/${id}/plan`, act: 'Answer' }
    : w.what === 'note' ? { icon: 'edit', title: 'A note from you is needed', why: 'A picked idea is about your own experience', to: `/tree/${id}/material`, act: 'Write' }
    : { icon: 'ask', title: 'Your own step has a question', why: w.first ?? '', to: `/tree/${id}/m-own`, act: 'Answer' }
}

export function needsOf(p: Overview): Need[] {
  const at = (s: Step) => p.flow?.state[s.id]?.at ?? null, review = p.course.review
  return [
    ...asksOf(p).map((s): Need => ({ key: `a${p.id}${s.id}`, kind: 'answer', title: s.title, why: noteOf(p, s), to: `/p/${p.id}/${s.id}`, since: at(s), step: s })),
    ...(review && WAITS.includes(review.status) ? [{ key: `d${review.id}`, kind: 'direction' as const, title: review.headline ?? 'The direction review cannot go on by itself', why: review.status === 'open' ? 'Pick a way, or keep the product as it is' : review.status === 'held' ? 'It asks before it goes past the weekly limit' : 'A part of it failed', to: `/direction/${review.id}`, since: review.at, stuck: review.status !== 'open' }] : []),
    ...p.votes.filter(v => v.status !== 'making').map((v): Need => ({ key: `v${v.id}`, kind: 'vote', title: v.title, why: v.status === 'stuck' ? 'The next design was not drawn' : v.voted.length ? `${v.voted.length} voted so far` : 'Designs to compare', to: `/vote/${v.id}`, since: v.at, stuck: v.status === 'stuck' })),
    ...p.marketing.map((w): Need => { const x = waitOf(p.id, w); return { key: `m${p.id}${w.what}`, kind: 'marketing', title: x.title, why: x.why, to: x.to, since: null, act: x.act } }),
    ...p.workflow.steps.filter(s => toneOf(p, s) === 'failed').map((s): Need => ({ key: `f${p.id}${s.id}`, kind: 'failed', title: s.title, why: noteOf(p, s), to: `/p/${p.id}/${s.id}`, since: at(s) })),
  ]
}
/** Everything that waits for you, in every project. The same number everywhere. */
export const howMany = (s: State) => s.projects.reduce((n, p) => n + needsOf(p).length + p.build.review + p.build.plan + p.build.asked + p.stuck + p.pulls, 0) + Number(!!s.linearError)
