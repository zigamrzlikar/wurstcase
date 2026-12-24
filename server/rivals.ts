/** Which similar products you want compared, and how a run found the ones it lists. No side effects, because the page uses it too. */
import { sitesIn } from './fields.ts'
import type { RivalChoice } from './types.ts'

export interface Named { name: string; url?: string }
/** More than this cannot be compared well in one run. */
export const MOST_KEPT = 12

const AROUND = /^(?:usual )?workaround:\s*/i
/** A name without its marks, such as "(US)" or capital letters. */
const nameKey = (name: string) => { const plain = name.replace(AROUND, ''), bare = plain.replace(/\([^)]*\)/g, ''), key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); return key(bare) || key(plain) }
const at = (url = '') => { try { const u = new URL(url); return { host: u.hostname.replace(/^www\./, '').toLowerCase(), path: u.pathname.replace(/\/+$/, '') } } catch { return null } }
/** The same product. One company can have several, so an address alone settles it only when an address is all you gave. */
export function sameRival(a: Named, b: Named): boolean {
  const x = nameKey(a.name), y = nameKey(b.name), p = at(a.url), q = at(b.url)
  if (x && x === y) return true
  if (!p || !q || p.host !== q.host) return false
  if ([[a, p], [b, q]].some(([n, w]) => (n as Named).name.toLowerCase() === (w as typeof p).host && !(w as typeof p).path)) return true
  return p.path === q.path && !!x && !!y && (x.startsWith(y) || y.startsWith(x))
}
export const sayOf = (all: RivalChoice[], r: Named) => all.find(c => sameRival(c, r))?.say ?? null

const clean = (s: unknown, most: number) => String(s ?? '').replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, most)
/** What you typed or pressed, as one product. An address alone becomes its own name. */
export function readRival(raw: any): Required<Named> | null {
  const typed = clean(raw?.name, 80), given = clean(raw?.url, 300), address = !given && /^(https?:\/\/)?[^\s,]+\.[a-z]{2,}(\/\S*)?$/i.test(typed) ? sitesIn(typed)[0] : undefined
  if (address) return { name: at(address)!.host + at(address)!.path, url: address }
  return nameKey(typed) ? { name: typed, url: given && !/[\s,]/.test(given) ? sitesIn(given)[0] ?? '' : '' } : null
}
/** One product has one choice. Null takes it back. */
export const choose = (all: RivalChoice[], r: Required<Named>, say: RivalChoice['say'] | null, now = Date.now()): RivalChoice[] =>
  [...all.filter(c => !sameRival(c, r)), ...(say ? [{ ...r, say, at: now }] : [])].slice(-80)

/** Everything a run has to compare: what you kept or added, and the names in the set-up of the step. A rejection wins. */
export function kept(all: RivalChoice[], include = ''): Named[] {
  const out: Named[] = all.filter(c => c.say === 'in').map(({ name, url }) => ({ name, url }))
  for (const x of include.split(',').map(s => readRival({ name: s })).filter(x => !!x)) if (sayOf(all, x) !== 'out' && !out.some(o => sameRival(o, x))) out.push(x)
  return out
}

/** Takes the products you rejected out of a report, so no later step builds on them. */
export function without(o: any, all: RivalChoice[]): any {
  const gone = (o?.competitors ?? []).filter((c: Named) => sayOf(all, c) === 'out')
  if (!gone.length) return o
  return { ...o, competitors: o.competitors.filter((c: Named) => !gone.includes(c)), tableStakes: o.tableStakes.map((t: any) => t.rivals ? { ...t, rivals: t.rivals.filter((n: string) => !gone.some((g: Named) => sameRival(g, { name: n }))) } : t) }
}

const same = (a: string, b: string) => { const k = (s: string) => clean(s, 200).toLowerCase().replace(/["“”]/g, ''); return k(a) === k(b) }
/** Holds what an agent reported to your choices and to what it really searched for. */
export function settle(o: any, all: RivalChoice[], include: string, searches: string[]): any {
  const must = kept(all, include), by = (r: Named) => must.some(m => sameRival(m, r)) ? 'you' : 'agent'
  // A search it never made explains nothing.
  const traced = <T extends { foundBy?: string }>({ foundBy, ...r }: T) => { const q = searches.find(s => same(s, foundBy ?? '')); return q ? { ...r, foundBy: q } : r }
  const held = without(o, all), refused = o.competitors.filter((c: Named) => !held.competitors.includes(c))
  const left = [...refused.map((c: any) => ({ name: c.name, url: c.url, why: '', foundBy: c.foundBy })), ...(o.leftOut ?? [])].filter((r, i, l) => l.findIndex(x => sameRival(x, r)) === i && !held.competitors.some((c: Named) => sameRival(c, r)))
  return {
    ...held, competitors: held.competitors.map((c: any) => ({ ...traced(c), by: by(c) })),
    leftOut: left.map(r => ({ ...traced(r), by: sayOf(all, r) === 'out' ? 'you' : 'agent' })),
    missing: must.filter(m => !held.competitors.some((c: Named) => sameRival(c, m))).map(m => m.name),
  }
}

/** The searches and pages in a run's own log. It is written while the agent works, not by the agent. */
export function looked(events: { type: string; text: string }[]) {
  const of = (tool: string) => [...new Set(events.filter(e => e.type === 'step' && e.text.startsWith(`${tool} `)).map(e => e.text.slice(tool.length + 1).trim()).filter(Boolean))]
  return { searches: of('WebSearch'), pages: of('WebFetch').filter(u => /^https?:\/\//.test(u)) }
}

export interface Weighed { name: string; url: string; why?: string; foundBy?: string; by?: 'you' | 'agent' }
export interface Trail {
  start: { category: string; oneLiner: string; audience: string[]; features: string[] } | null
  searches: string[]; pages: string[]; compared: Weighed[]
  /** Null for a run from before this was written down. */
  leftOut: Weighed[] | null; missing: string[]
}
/** How a run came to its list. What an older run did not write down stays empty. */
export const trailOf = (o: any, events: { type: string; text: string }[]): Trail => ({ start: o?.start ?? null, ...looked(events), compared: o?.competitors ?? [], leftOut: o?.leftOut ?? null, missing: o?.missing ?? [] })
