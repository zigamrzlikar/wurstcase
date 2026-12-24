/** The rules of a direction review: what comes next, what the evidence carries, and which way did best. Used by the server and the page. */
import { isProven } from './evidence.ts'
import type { Call, Claim, Clue, Direction, Doubt, Finding, Source, Trial, View } from './types.ts'

export const CALLS: Record<Call, string> = { keep: 'Keep going', narrow: 'Narrow the focus', redesign: 'Redesign it', change: 'Change direction', unknown: 'Not enough evidence' }
export const SURE: Record<View['sure'], string> = { high: 'Quite sure', medium: 'Fairly sure', low: 'Not very sure' }
export const ABOUT: Record<Claim['about'], string> = { who: 'Who it is for', problem: 'The problem it solves', why: 'Why somebody would choose it' }
export const HOLDS: Record<Claim['holds'], string> = { yes: 'Holds up', partly: 'Partly holds up', no: 'Does not hold up', unknown: 'Nothing to go on' }
export const RESULTS: Record<Doubt['result'], string> = { stands: 'It stands', shaken: 'It is shaken', falls: 'It falls' }
export const PEOPLE = [2, 3, 4]

/** One job of a review. A trial names its persona, and a drawing the way it draws. */
export type Part = { do: 'judge' | 'ways' | 'argue' | 'split' } | { do: 'draw'; way: number } | { do: 'try'; who: string; on: Trial['on'] }
/** What a review does next, or null when it waits for you or is over. It follows from what is there, so it can go on after any stop. */
export function nextPart(d: Direction): Part | null {
  if (!d.view) return { do: 'judge' }
  if (d.chosen !== null) return d.chosen > 0 && !d.steps ? { do: 'split' } : null
  if (['keep', 'unknown'].includes(d.view.call) && !d.anyway) return null
  if (!d.ways.length) return { do: 'ways' }
  const bare = d.ways.find(w => !w.screens.length)
  if (bare) return { do: 'draw', way: bare.id }
  // Everybody starts with today's product, so they know what they compare with.
  for (const on of ['today', 'drawn'] as const) for (const who of d.people) if (!d.trials.some(t => t.personaId === who && t.on === on)) return { do: 'try', who, on }
  return d.doubt ? null : { do: 'argue' }
}

const kinds = (clues: Clue[], by: Map<string, Source>) => new Set(clues.map(x => by.get(x.ref)!.kind))
/** Holds a review to its evidence. A clue has to be something the factory knows, a claim needs a clue, and a verdict needs several of different kinds. */
export function settleView(raw: Omit<View, 'corrected'>, sources: Source[]): View {
  const by = new Map(sources.map(s => [s.ref, s])), real = (list: Clue[]) => [...new Map(list.filter(x => by.has(x.ref)).map(x => [x.ref, x])).values()]
  const claims = raw.claims.map((c): Claim => {
    const y = real(c.for), n = real(c.against), carried = { yes: y.length > 0, no: n.length > 0, partly: y.length + n.length > 0, unknown: true }[c.holds]
    return { ...c, for: y, against: n, holds: carried ? c.holds : 'unknown' }
  })
  const yes = claims.flatMap(c => c.for), no = claims.flatMap(c => c.against), all = kinds([...yes, ...no], by)
  const enough = raw.call === 'unknown' || (raw.call === 'keep' ? kinds(yes, by).size >= 2 : new Set(no.map(x => x.ref)).size >= 3 && kinds(no, by).size >= 2), call = enough ? raw.call : 'unknown'
  // Complaints are about similar products and personas are played, so only people who use this product make a review quite sure.
  const most = all.has('request') ? 'high' : all.has('finding') || all.has('complaint') ? 'medium' : 'low', order = ['low', 'medium', 'high'] as const
  const sure = call === 'unknown' ? 'low' : order[Math.min(order.indexOf(raw.sure), order.indexOf(most))]
  return { ...raw, claims, call, sure, corrected: enough ? call !== 'unknown' && sure !== raw.sure ? 'It was more sure of itself. Nobody who uses this product has been heard yet, so the factory lowered that.' : '' : `It wanted to say “${CALLS[raw.call]}”, but too little evidence pointed that way.` }
}

const GOT = { achieved: 2, partly: 1, 'gave up': 0 }
/** How each way did, the best first. Way 0 is today's product. One that nobody could try is left out, and a tie goes to what changes least. */
export function standings(d: Pick<Direction, 'ways' | 'trials'>) {
  return [0, ...d.ways.map(w => w.id)].map(way => {
    const met = d.trials.flatMap(t => t.results).filter(r => r.way === way && r.outcome !== 'could not test'), liked = d.trials.filter(t => t.prefers === way).length
    return { way, tried: met.length, got: met.filter(r => r.outcome === 'achieved').length, liked, points: met.length ? met.reduce((n, r) => n + GOT[r.outcome as keyof typeof GOT], 0) / met.length + liked : -1 }
  }).filter(x => x.tried).sort((a, b) => b.points - a.points || a.way - b.way)
}

/** Still true of the product: not dismissed, and not solved in the meantime. */
export const stillTrue = (f: Finding) => f.status !== 'dismissed' && !f.linearDone && !f.fix?.prs.some(p => p.state === 'merged')

const DAY = 86_400_000
/** So many proven findings about the same complaint are more than separate faults. */
const SAME = 4
/** Why a review would be worth it now, or null. It costs nothing: it only counts what is known. */
export function hintFor(all: Finding[], outcomes: (string | null)[], last: number, now = Date.now()): string | null {
  if (now - last < 30 * DAY) return null
  const open = all.filter(f => stillTrue(f) && isProven(f) && f.pain), by = new Map<string, Finding[]>()
  for (const f of open) by.set(f.pain!.id, [...by.get(f.pain!.id) ?? [], f])
  const top = [...by.values()].sort((a, b) => b.length - a.length)[0]
  if (top?.length >= SAME) return `${top.length} proven findings come back to one problem: ${top[0].pain!.title.replace(/\.$/, '')}.`
  const went = outcomes.filter(o => o && o !== 'could not test'), quit = went.filter(o => o === 'gave up').length
  return quit >= 3 && quit * 2 > went.length ? `${quit} of ${went.length} personas gave up on their last visit.` : null
}

/** Makes a drawn page safe to click through: links lead only to the other screens, and nothing in it can run or load. */
export function onlyScreens(html: string, count: number): { html: string; links: number[] } {
  const links: number[] = [], own = (to: string) => { const n = /^(?:\.\/)?(\d+)\.html$/.exec(to.trim()); return n && +n[1] >= 1 && +n[1] <= count ? +n[1] : null }
  const out = html.replace(/<(script|iframe|object|embed)\b[\s\S]*?(<\/\1\s*>|$)/gi, '').replace(/<(base|meta|link)\b[^>]*>/gi, '')
    .replace(/<[a-z][^>]*>/gi, tag => tag.replace(/\s(on\w+|target|action|formaction|srcset|ping|download)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\s((?:xlink:)?href)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, (_, name, v: string) => { const to = v.replace(/^["']|["']$/g, ''), n = own(to); if (n) { links.push(n); return ` href="${n}.html"` } return to.startsWith('#') ? ` ${name}="${to.replace(/"/g, '')}"` : '' }))
  return { html: out.replace(/^(?!\s*<!doctype)/i, '<!DOCTYPE html>\n'), links: [...new Set(links)] }
}
