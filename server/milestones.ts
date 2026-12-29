/** What a project reaches one after the other, which findings belong to it, and when it is likely done. Nothing here has to be filled in. Used by the server and the page. */
import { ranked } from './backlog.ts'
import { firstBecause, level } from './evidence.ts'
import type { Finding, ProjectConfig } from './types.ts'

export type MilestoneId = 'must' | 'solid' | 'ready' | 'polish' | 'aside'
export interface Milestone { id: MilestoneId; name: string; what: string }
/** In the order they are reached. */
export const MILESTONES: Milestone[] = [
  { id: 'must', name: 'Must haves', what: 'Core features, promises, your direction, and dangers to people' },
  { id: 'solid', name: 'Safe and reliable', what: 'Important faults that stop people or cost them money' },
  { id: 'ready', name: 'Ready to grow', what: 'Launch tasks and what is worth doing before more people come' },
  { id: 'polish', name: 'Polished', what: 'Small things and housekeeping' },
]
/** No milestone: it has no date and takes no time. */
export const ASIDE: Milestone = { id: 'aside', name: 'Not planned', what: 'Set aside, or nobody could prove it' }
const ALL = [...MILESTONES, ASIDE], by = new Map(ALL.map(m => [m.id, m]))
export const isMilestone = (v: unknown): v is MilestoneId => ALL.some(m => m.id === v)

export const isDone = (f: Pick<Finding, 'linearDone' | 'fix'>) => f.linearDone || !!f.fix?.prs.some(p => p.state === 'merged')
const underWay = (f: Finding) => !!f.working || !!f.fix?.prs.some(p => p.state === 'open') || f.fix?.cloud?.state === 'working'

/** Where the factory puts it, and why. The first rule that fits wins. */
export function usualMilestone(f: Finding): { id: MilestoneId; why: string } {
  if (f.later) return { id: 'aside', why: f.course === 'off' ? 'It does not fit the direction you chose' : 'Set aside until the core works' }
  const first = firstBecause(f), l = level(f), harm = f.proof?.harm
  if (first) return { id: 'must', why: first }
  if (l === 'dropped') return { id: 'aside', why: 'It did not hold up when it was checked' }
  // Your yes, or somebody who asked for it, counts for more than a proof that is missing.
  if (l === 'guess' && f.status === 'new' && !f.origin && !f.linearIdentifier) return { id: 'aside', why: 'Nobody could prove it' }
  if (f.kind === 'launch') return { id: 'ready', why: 'A task for the launch' }
  if (l === 'chore') return { id: 'polish', why: 'Housekeeping, nobody who uses it meets it' }
  if (harm === 'danger' || harm === 'money' || harm === 'blocked') return { id: 'solid', why: { danger: 'It puts somebody or their data in danger', money: 'It costs somebody money', blocked: 'It stops people' }[harm] }
  if (f.severity === 'high') return { id: 'solid', why: 'It was judged important' }
  if (f.severity === 'low' || harm === 'cosmetic') return { id: 'polish', why: 'A small thing' }
  return { id: 'ready', why: 'Worth doing before more people come' }
}
export const milestoneOf = (f: Finding): Milestone => by.get(f.milestone ?? usualMilestone(f).id) ?? ASIDE
export const milestoneWhy = (f: Finding) => f.milestone ? 'You chose this milestone' : usualMilestone(f).why

/** How much work something is, counted in small jobs. */
export const POINTS = { S: 1, M: 2, L: 4 } as const
/** Small jobs a week. 0 puts a project on hold. */
export const PACES = [0, 5, 10, 20, 40]
const DAY = 86_400_000
/** The day somebody picked, at its end on this clock, so the day itself still counts. */
const endOf = (day: string) => new Date(`${day}T23:59:59`).getTime()
export interface Reach { id: MilestoneId; name: string; what: string; /** Without those that are done. */ open: number; done: number; /** When work on it begins and ends at this pace. Null: nothing is left, or the project is on hold. */ from: number | null; to: number | null; /** The day you want it by. */ target: string | null; /** Days it is likely late. Null without a date to compare with. */ late: number | null }

/** One milestone begins when the one before it is reached. */
export function timeline(list: Finding[], { pace, targets }: Pick<ProjectConfig, 'pace' | 'targets'>, now: number): Reach[] {
  let at = now
  return MILESTONES.map(m => {
    const mine = list.filter(f => f.status !== 'dismissed' && milestoneOf(f).id === m.id), open = mine.filter(f => !isDone(f)), work = open.reduce((n, f) => n + POINTS[f.effort], 0), target = targets[m.id] ?? null
    const moves = pace > 0 && work > 0, from = moves ? at : null
    if (moves) at += work / pace * 7 * DAY
    const to = moves ? at : null
    return { ...m, open: open.length, done: mine.length - open.length, from, to, target, late: target && to ? Math.max(0, Math.ceil((to - endOf(target)) / DAY)) : null }
  })
}

/** Open work in the order it is done: what is under way, then one milestone after the other, the best first. */
export function inPlan<T extends Finding>(list: T[]): T[] {
  const n = (f: T) => underWay(f) ? -1 : ALL.indexOf(milestoneOf(f))
  return ranked(list).map(f => ({ f, n: n(f) })).sort((a, b) => a.n - b.n).map(x => x.f)
}
/** What fits into a week at this pace. The first one always does, however large. */
export function thisWeek<T extends Finding>(list: T[], pace: number): T[] {
  if (!pace) return []
  const out: T[] = []; let left = pace
  for (const f of inPlan(list.filter(f => f.status !== 'dismissed' && !isDone(f) && milestoneOf(f) !== ASIDE))) { if (out.length && POINTS[f.effort] > left) break; out.push(f); left -= POINTS[f.effort] }
  return out
}
