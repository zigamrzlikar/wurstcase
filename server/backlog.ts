/** One ranked list of everything that could be built: how each item is scored, and which ones are the same. Used by the server and the page. */
import { firstBecause, level, reachOf, harmOf } from './evidence.ts'
import type { Finding } from './types.ts'

/** One of the three things an item is judged by, with the reason in words. */
export interface Part { points: number; most: number; says: string }
export interface Worth { score: number; impact: Part; evidence: Part; effort: Part }

const HARMS = { danger: 'Puts somebody or their data in danger', money: 'Costs somebody money', blocked: 'Stops people', misled: 'Misleads people', slowed: 'Slows people down', cosmetic: 'Only looks' }
const REACHES = { most: 'most people meet it', some: 'some people meet it', few: 'few people meet it', staff: 'only the team meets it' }
const JUDGED = { high: 'Judged important', medium: 'Judged worth doing', low: 'Judged small' }
/** What each level of proof counts for. */
const PROOF = { people: 30, fault: 24, core: 15, chore: 12, unchecked: 8, guess: 4, dropped: 0 }
const SAID = { people: 'Proven, and real people complain about it', fault: 'Proven', core: 'Part of the core', chore: 'Housekeeping', unchecked: 'Not checked yet', guess: 'A guess', dropped: 'Did not hold up' }
const SIZES = { S: [20, 'Small job'], M: [10, 'Medium job'], L: [0, 'Large job'] } as const

const outside = (o: Finding['origin']) => !!o && o.type !== 'hand'
/** How many people asked for it, in every place it came from. A request without a number is one person. */
export const askers = (f: Finding) => [f.origin, ...(f.also ?? []).map(a => a.origin)].reduce((n, o) => n + (outside(o) ? Math.max(1, o!.people ?? 1) : 0), 0)
/** Nobody has judged the size of a request until an agent planned it. */
export const isSized = (f: Finding) => !f.origin || !!f.work?.plan

/** Up to 50 points for impact, 30 for evidence and 20 for how little work it is. */
export function worth(f: Finding): Worth {
  const l = level(f), n = askers(f), known = !!f.proof?.harm
  // Harm counts up to 5, and how many people meet it up to 2.
  const weight = f.core && !known ? 6 : harmOf(f) + (f.proof?.reach ? reachOf(f) : 1)
  // What serves the direction you chose moves up by as much as one step of harm.
  const serves = f.course === 'serves'
  const impact: Part = { points: Math.min(50, Math.round(Math.min(7, weight) / 7 * 50) + (serves ? 8 : 0)), most: 50, says: (f.core && !known ? 'The idea does not work without it' : known ? [HARMS[f.proof!.harm!], f.proof!.reach && REACHES[f.proof!.reach]].filter(Boolean).join(', ') : JUDGED[f.severity]) + (serves ? ', and it serves your direction' : '') }
  const asked = n >= 5 ? 24 : n >= 2 ? 18 : n ? 12 : 0, held = PROOF[l]
  const evidence: Part = { points: Math.min(30, Math.max(asked, held) + (asked && held >= 24 ? 6 : 0)), most: 30, says: [n && l === 'unchecked' ? '' : SAID[l], n && `${n} ${n === 1 ? 'person' : 'people'} asked for it`].filter(Boolean).join(', ') }
  const [points, says] = SIZES[f.effort], effort: Part = isSized(f) ? { points, most: 20, says } : { points: 10, most: 20, says: 'Size not known yet' }
  return { score: impact.points + evidence.points + effort.points, impact, evidence, effort }
}
/** The core, what the product already offers and the direction you chose come first, then the best thing to do next. */
export function ranked<T extends Finding>(list: T[]): T[] {
  const w = new Map(list.map(f => [f.id, worth(f)]))
  return [...list].sort((a, b) => { const x = w.get(a.id)!, y = w.get(b.id)!; return Number(!!firstBecause(b)) - Number(!!firstBecause(a)) || y.score - x.score || y.impact.points - x.impact.points || a.id - b.id })
}

/** Where something came from: 'discover' for what the factory found, else the tool or 'hand'. What is in Linear counts for Linear too. */
export const cameFrom = (f: Pick<Finding, 'origin' | 'also' | 'linearIdentifier'>) => [...new Set([...[f, ...(f.also ?? [])].map(x => x.origin ? x.origin.feed ?? x.origin.type : 'discover'), ...(f.linearIdentifier ? ['linear'] : [])])]
/** Whether the building steps may take it. One source that counts is enough. */
export const isTaken = (f: Pick<Finding, 'origin' | 'also' | 'linearIdentifier'>, skips: string[]) => !skips.length || cameFrom(f).some(k => !skips.includes(k))

/** Whether something still waits for its turn: open, true as far as anybody knows, and nobody has begun. */
export const inBacklog = (f: Finding) => f.kind !== 'launch' && f.status !== 'dismissed' && !f.later && !f.linearDone && !['not_there', 'duplicate'].includes(f.proof?.verdict ?? '') && !f.fix?.prs.some(p => p.state !== 'closed') && f.fix?.cloud?.state !== 'working'

/** Whether it has earned a place in the order. A finding has to be proven first. Your own yes, somebody who asked for it, or a core feature the idea needs count as well.
 *  check: nobody has checked it yet. unproven: it was checked and stayed a matter of opinion or could not be settled. */
export function standing(f: Finding): 'ranked' | 'check' | 'unproven' {
  const l = level(f)
  if (f.status === 'accepted' || f.linearIdentifier || f.origin || askers(f) || f.core || f.fix || !['unchecked', 'guess'].includes(l)) return 'ranked'
  return l === 'unchecked' ? 'check' : 'unproven'
}
/** What has to be checked goes in rounds of this many, the most important first. */
export const ROUND = 10

/** Small words say little about what a title is about. "Not" is kept, because it turns the meaning around. */
const SMALL = new Set('a an the to of in on at by for from with and or is are be been was were it its this that these those my your our their we you they i when while as so if then than into onto should would could please there do does did'.split(' '))
const stem = (w: string) => w.length > 4 ? w.replace(/(?:ies)$/, 'y').replace(/(?:ing|ed|es|s)$/, '') : w.length > 3 ? w.replace(/s$/, '') : w
export const wordsOf = (title: string) => title.normalize('NFKC').toLowerCase().replace(/[‘’`´]/g, "'").replace(/\bcan'?t\b|\bcannot\b/g, 'can not').replace(/n't\b/g, ' not').split(/[^\p{L}\p{N}]+/u).filter(w => w && !SMALL.has(w)).map(stem)
/** The same words in the same order, apart from the small ones. One word alone says too little. */
export const isSame = (a: string, b: string) => { const x = wordsOf(a), y = wordsOf(b); return x.length > 1 && x.join(' ') === y.join(' ') }
/** How much two titles share, from 0 to 1. */
export function alike(a: string[], b: string[]): number {
  const x = new Set(a), y = new Set(b), both = [...x].filter(w => y.has(w)).length
  return x.size && y.size ? 2 * both / (x.size + y.size) : 0
}
const MAYBE = 0.6
export const keptApart = (a: Finding, b: Finding) => (a.apart ?? []).includes(b.id) || (b.apart ?? []).includes(a.id)

/** Which of two stays. The one that is further along keeps its place; what the factory proved itself comes before a request. */
export function stays(a: Finding, b: Finding): Finding {
  const far = (f: Finding) => [f.fix ? 1 : 0, f.status === 'accepted' ? 1 : 0, outside(f.origin) ? 0 : 1, f.proof?.verdict === 'confirmed' ? 1 : 0, f.work ? 1 : 0, -f.id], x = far(a), y = far(b), i = x.findIndex((v, k) => v !== y[k])
  return i < 0 || x[i] > y[i] ? a : b
}
/** Pairs of one project that may be about the same thing, the likeliest first. An item shows up once. */
export function lookAlike(list: Finding[]): [keep: number, other: number][] {
  const words = new Map(list.map(f => [f.id, wordsOf(f.title)])), all: { a: Finding; b: Finding; v: number }[] = [], taken = new Set<number>()
  list.forEach((a, i) => { for (const b of list.slice(i + 1)) { if (a.projectId !== b.projectId || keptApart(a, b)) continue; const v = alike(words.get(a.id)!, words.get(b.id)!); if (v >= MAYBE && new Set(words.get(a.id)).size > 1) all.push({ a, b, v }) } })
  return all.sort((x, y) => y.v - x.v).flatMap(({ a, b }) => { if (taken.has(a.id) || taken.has(b.id)) return []; taken.add(a.id); taken.add(b.id); const keep = stays(a, b); return [[keep.id, (keep === a ? b : a).id] as [number, number]] })
}
