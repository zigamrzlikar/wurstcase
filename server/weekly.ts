/**
 * Marketing that comes round again: two fixed days a week, and what has to be done again on each of them.
 * Everything here is worked out from the runs and the answers there are, so a restart or a sleeping computer only makes it late.
 * No side effects, because the page shows the same plan.
 */
import { stepOf, type MarketingKind } from './marketing.ts'
import { DAY } from './marketing-rules.ts'
import type { Again, Days, When } from './types.ts'

export type Round = keyof Days
export const ROUND_NAMES: Record<Round, string> = { first: 'Look round', second: 'Write' }
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const USUAL_DAYS: Days = { first: { day: 1, hour: 9 }, second: { day: 4, hour: 9 } }

const EVERY: MarketingKind[] = ['m-results', 'm-promote', 'm-signals', 'm-teardown', 'm-words', 'm-viewers', 'm-platforms', 'm-watch', 'm-answers', 'm-moments', 'm-strategy', 'm-ideas'], WRITE: MarketingKind[] = ['m-drafts', 'm-reading', 'm-doubt']
/** What is done again depends on where a project stands. */
export const SHAPES: Record<Again['shape'], { label: string; hint: string; first: MarketingKind[]; second: MarketingKind[]; /** What has to happen before more is worth doing. */ gate?: string }> = {
  live: { label: 'Live product', hint: 'Everything: looking round on one day, writing on the other', first: EVERY, second: WRITE },
  brand: { label: 'Brand with its own plan', hint: 'Results, platforms and teardowns. Nothing is written', first: ['m-results', 'm-platforms', 'm-signals', 'm-teardown'], second: [] },
  soon: { label: 'Not public yet', hint: 'Real words, viewers and platforms, then it waits for the launch', first: ['m-words', 'm-viewers', 'm-platforms'], second: [], gate: 'Waits until the product is public. Then choose "Live product".' },
  blind: { label: 'Live, but not measured', hint: 'Real words and viewers, then it stops until there are numbers', first: ['m-words', 'm-viewers'], second: [], gate: 'Stops here until sign-ups can be counted. Pieces nobody can measure teach nothing.' },
  fresh: { label: 'New project', hint: 'Brief, competitors, real words, viewers, platforms, teardowns and a strategy', first: ['m-brief', 'm-watch', 'm-words', 'm-viewers', 'm-platforms', 'm-signals', 'm-teardown', 'm-strategy'], second: [], gate: 'Once you said yes to a strategy, choose "Live product".' },
  none: { label: 'No product yet', hint: 'Market research only', first: ['m-market'], second: [], gate: 'Ends in a verdict. Start a project once an idea gets your yes.' },
}
export const STATUSES: Record<Again['status'], [label: string, hint: string]> = { active: ['Active', 'Runs on its days'], queued: ['Queued', 'Waits for its turn. Nothing runs by itself'], parked: ['Parked', 'Put aside. What is there stays'], excluded: ['Left out', 'Never part of marketing'] }

const at = (now: number, plus: number, hour: number) => { const d = new Date(now); d.setDate(d.getDate() + plus); d.setHours(hour, 0, 0, 0); return d.getTime() }
/** The last and the next time a round begins, by the clock of this computer. */
export const lastStart = (w: When, now: number) => { const back = (new Date(now).getDay() - w.day + 7) % 7, t = at(now, -back, w.hour); return t <= now ? t : at(now, -back - 7, w.hour) }
export const nextStart = (w: When, now: number) => { const on = (w.day - new Date(now).getDay() + 7) % 7, t = at(now, on, w.hour); return t > now ? t : at(now, on + 7, w.hour) }

/** What is known about a project when the plan is made. */
export interface Known {
  runs: Partial<Record<MarketingKind, { at: number; status: string; gist: string | null; /** When it last finished well. */ done: number | null }>>
  analysed: boolean; rivals: boolean; viewers: boolean; signals: boolean; picked: number; own: number; unread: number; undoubted: number; numbers: boolean; earner: boolean; noted: boolean
  /** Why there is no market to research now. */ settled?: string | null
}
export type RowState = 'due' | 'running' | 'done' | 'failed' | 'inside' | 'nothing' | 'later'
export interface Row { kind: MarketingKind; round: Round; label: string; every: number; last: number | null; state: RowState; result: string | null; why: string | null; next: number | null }

/** Why a step has nothing to do now, or null. */
function idle(kind: MarketingKind, k: Known): string | null {
  const done = (x: MarketingKind) => k.runs[x]?.done ?? 0
  switch (kind) {
    case 'm-results': return k.numbers ? null : 'No posted piece has numbers yet'
    case 'm-promote': return k.earner ? null : 'No piece earned variations'
    case 'm-teardown': return k.signals ? null : 'There are no signals to take apart'
    case 'm-watch': return k.rivals ? null : 'No competitors are known yet'
    case 'm-words': case 'm-brief': case 'm-answers': case 'm-moments': return k.analysed ? null : 'The analysis of the project comes first'
    case 'm-viewers': return !done('m-words') ? 'Real words come first' : done('m-viewers') > done('m-words') ? 'Nothing new was heard since' : null
    case 'm-strategy': return !k.viewers ? 'Viewers come first' : Math.max(done('m-platforms'), done('m-viewers'), done('m-watch'), done('m-results')) > done('m-strategy') ? null : 'Nothing it rests on has changed'
    case 'm-ideas': return k.viewers ? null : 'Viewers come first'
    case 'm-drafts': return k.picked ? k.own >= k.picked && !k.noted ? 'The picked ideas wait for a note from you' : null : 'You picked no idea, so nothing is written'
    case 'm-reading': return k.unread ? null : 'No piece waits to be read'
    case 'm-market': return k.settled ?? null
    case 'm-doubt': return k.undoubted ? null : 'No finding waits for a second look'
  }
  return null
}
/** Steps that follow from others have no rhythm of their own. */
const FOLLOWS = new Set<MarketingKind>(['m-viewers', 'm-strategy', 'm-promote', 'm-reading', 'm-doubt', 'm-drafts', 'm-market'])
/** Every step that comes round again, with its last time, its result and its true next time. */
export function plan(again: Again, days: Days, k: Known, now: number): Row[] {
  const s = SHAPES[again.shape], rounds: Round[] = ['first', 'second']
  return rounds.flatMap(round => {
    const start = startOf(again, days, round, now), next = again.status === 'active' ? nextStart(days[round], now) : null
    return s[round].map((kind): Row => {
      const every = FOLLOWS.has(kind) ? 0 : stepOf(kind)!.every ?? 7, r = k.runs[kind], done = r?.done ?? null, why = idle(kind, k), tried = start !== null && !!r && r.at >= start
      // A day of slack, because a round never begins to the minute.
      const inside = every > 0 && done !== null && (start ?? now) - done < (every - 1) * DAY
      const state: RowState = r && ['queued', 'running'].includes(r.status) ? 'running' : tried ? r!.status === 'done' ? 'done' : 'failed' : start === null ? 'later' : inside ? 'inside' : why ? 'nothing' : 'due'
      // The first of its days on which its rhythm is over.
      let on = next; while (on !== null && every > 0 && done !== null && on - done < (every - 1) * DAY) on = nextStart(days[round], on)
      return { kind, round, label: stepOf(kind)!.label, every, last: r?.at ?? null, state, result: r?.gist ?? null, why: state === 'inside' ? `Done less than ${every} days ago` : state === 'nothing' || state === 'later' ? why : null, next: on }
    })
  })
}
/** When the round that is going on began, or null when none is. A day from before you turned it on does not count, and neither does one that is long over. */
export function startOf(again: Again, days: Days, round: Round, now: number): number | null {
  const asked = again.asked?.round === round ? again.asked.at : 0, own = again.status === 'active' ? lastStart(days[round], now) : 0, t = Math.max(asked, own >= again.since ? own : 0)
  return t && now - t < 2 * DAY ? t : null
}
/** The next step to start. The steps of a round go one after another, because each builds on the one before. */
export const dueNow = (rows: Row[]) => rows.some(r => r.state === 'running') ? null : rows.find(r => r.state === 'due') ?? null
