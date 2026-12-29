/** How far a finding can be trusted, and which few to show first. Used by the server and the page. */
import type { Finding, Persona, Verdict } from './types.ts'

export type Level = 'people' | 'fault' | 'guess' | 'chore' | 'dropped' | 'unchecked' | 'core'
export const LEVEL: Record<Level, string> = { people: 'Real people complain about this', fault: 'Proven fault', guess: 'Guess', chore: 'Housekeeping', dropped: 'Did not hold up', unchecked: 'Not checked yet', core: 'Part of the core' }
export const VERDICTS: Record<Verdict, string> = {
  confirmed: 'Repeated and true', opinion: 'A matter of opinion', chore: 'Housekeeping, not something a user meets',
  not_there: 'Not true when checked', duplicate: 'Same as another finding', unclear: 'Could not be settled',
}
/** One loud reviewer is an anecdote. */
export const ENOUGH_PEOPLE = 2

export function level(f: Pick<Finding, 'proof' | 'pain' | 'kind'> & Partial<Pick<Finding, 'core'>>): Level {
  if (f.kind === 'launch') return 'chore'
  if (!f.proof) return f.core ? 'core' : 'unchecked'
  if (f.proof.verdict === 'confirmed') return (f.pain?.people ?? 0) >= ENOUGH_PEOPLE ? 'people' : 'fault'
  return ({ opinion: 'guess', unclear: 'guess', chore: 'chore', not_there: 'dropped', duplicate: 'dropped' } as const)[f.proof.verdict]
}
export const isProven = (f: Finding) => ['people', 'fault'].includes(level(f))

/** Harm first, then how many meet it. That real people complain about it settles close calls; it does not lift a small thing over a costly one. */
const HARM = { danger: 5, money: 5, blocked: 4, misled: 3, slowed: 2, cosmetic: 1 }, REACH = { most: 2, some: 1, few: 0, staff: 0 }, SEVERITY = { high: 4, medium: 2, low: 1 }
export const harmOf = (f: Finding) => f.proof?.harm ? HARM[f.proof.harm] : SEVERITY[f.severity]
export const reachOf = (f: Finding) => f.proof?.reach ? REACH[f.proof.reach] : 0
/** Why something is built before everything else, or null. A proven danger to people is the only fault that stands beside what the product still has to become. */
export function firstBecause(f: Finding): string | null {
  if (f.promised) return 'The product already offers it, so it is built first'
  if (f.core) return 'The idea does not work without it, so it is built first'
  if (f.course === 'serves') return 'It serves the direction you chose, so it is built first'
  return f.proof?.verdict === 'confirmed' && f.proof.harm === 'danger' ? 'It puts somebody or their data in danger, so it is fixed first' : null
}
const score = (f: Finding) => harmOf(f) + reachOf(f) + (level(f) === 'people' ? 1 : 0)
export const byWorth = (a: Finding, b: Finding) => Number(isProven(b)) - Number(isProven(a)) || Number(!!firstBecause(b)) - Number(!!firstBecause(a)) || score(b) - score(a) || harmOf(b) - harmOf(a) || SEVERITY[b.severity] - SEVERITY[a.severity] || (b.pain?.people ?? 0) - (a.pain?.people ?? 0) || a.id - b.id
export const topFive = (all: Finding[]) => all.filter(f => f.status === 'new' && !f.later && isProven(f)).sort(byWorth).slice(0, 5)

/** People built from real complaints replace the invented ones, which stay available by hand. */
export const activePersonas = (all: Persona[]) => all.some(p => p.pains?.length) ? all.filter(p => p.pains?.length) : all

/** Quote marks, dashes and spacing differ between a page and a copy of it. The words may not. */
const plain = (s: string) => s.normalize('NFKC').replace(/[‘’‛`´]/g, "'").replace(/[“”„«»]/g, '"').replace(/[‐-―]/g, '-').replace(/\s+/g, ' ').trim().toLowerCase()
export const isQuoteFrom = (quote: string, source: string) => plain(quote).length >= 12 && plain(source).includes(plain(quote))
