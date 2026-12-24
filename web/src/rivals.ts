/** What the competitor research says about each rival, in the short form the first page and the canvas show. */
import { useEffect, useState } from 'react'
import { api, type Detail, type Overview, type Run } from './api.ts'

export interface Rival { /** Its place in the report, which is also its address. */ i: number; name: string; url?: string; workaround: boolean; price: string; weak: string; /** What it has that this product lacks or only half has. */ ahead: string[] }
export interface Field { rivals: Rival[]; /** The research noted which rival has what. */ known: boolean; expected: number; yes: number; partly: number; no: number; lacking: { feature: string; have: 'partly' | 'no'; by: number }[]; advantage: string }

export const same = (a: string, b: string) => { const p = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, ''); return p(a) === p(b) || p(a).startsWith(p(b)) || p(b).startsWith(p(a)) }
const AROUND = /^(?:usual )?workaround:\s*|\s*\((?:the )?(?:usual )?workaround\)$/i
/** Reports write the usual workaround into the name. Here it is a label of its own. An address keeps its small letters. */
export const nameFor = (name: string) => { const n = name.replace(AROUND, ''); return { name: /^[^\s/]+\.[a-z]{2,}(\/|$)/.test(n) ? n : n[0].toUpperCase() + n.slice(1), workaround: n !== name } }

export function fieldOf(names: string[], o: any): Field {
  const stakes: any[] = o?.tableStakes ?? [], known = stakes.some(t => t.rivals), n = (k: string) => stakes.filter(t => t.have === k).length
  const has = (t: any, name: string) => !!t.rivals?.some((r: string) => same(r, name)), lacks = stakes.filter(t => t.have !== 'yes')
  const all: any[] = o?.competitors ?? names.map(name => ({ name }))
  return {
    rivals: all.map((c, i) => ({ i, ...nameFor(c.name), url: c.url, price: !c.pricing ? '' : /^not found/i.test(c.pricing) ? 'Price not found' : c.pricing.replace(/^(?:Comparison table|From a search summary[^:]*): /, '').split(/\. (?=[A-Z0-9$€])/)[0].replace(/\.$/, ''), weak: c.weaknesses?.[0] ?? '', ahead: lacks.filter(t => has(t, c.name)).map(t => t.feature) }))
      .sort((a, b) => b.ahead.length - a.ahead.length || Number(a.workaround) - Number(b.workaround) || a.i - b.i),
    known, expected: stakes.length, yes: n('yes'), partly: n('partly'), no: n('no'), advantage: o?.advantage ?? '',
    lacking: lacks.map(t => ({ feature: t.feature, have: t.have, by: all.filter(c => has(t, c.name)).length })).sort((a, b) => b.by - a.by || Number(a.have === 'partly') - Number(b.have === 'partly')),
  }
}

const read = new Map<string, Promise<any>>()
/** A finished report never changes, so each is fetched once. Until it is here, the names are known. */
export function useField(p: Overview): Field | null {
  const r = p.stages.competitors, names = p.peek.rivals, key = r && names ? `${r.id} ${r.status === 'done'}` : null, [got, set] = useState<any>(null)
  useEffect(() => {
    if (!key || !r) return
    let on = true
    if (!read.has(key)) {
      // While it is researched again, the last finished report still counts.
      const get = r.status === 'done' ? api<Run>('GET', `/runs/${r.id}`).then(x => x.output) : api<Detail>('GET', `/projects/${p.id}`).then(d => d.outputs.competitors?.output)
      read.set(key, get); get.catch(() => read.delete(key))
    }
    read.get(key)!.then(o => { if (on) set(o) }, () => {})
    return () => { on = false }
  }, [key])
  return names && fieldOf(names, got)
}
/** How far ahead a rival is, in two words. */
export const aheadOf = (f: Field, r: Rival) => !f.known ? '' : r.ahead.length ? `Ahead on ${r.ahead.length}` : 'Not ahead'
