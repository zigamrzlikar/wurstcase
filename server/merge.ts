/** Makes one item of several reports of the same thing: by itself when the titles say the same, by hand otherwise. */
import { ballots, findings, runs } from './db.ts'
import { inBacklog, isSame, keptApart, stays } from './backlog.ts'
import { ITEMS } from './workflow.ts'
import type { Finding } from './types.ts'

/** Why one cannot disappear into another now. */
function stuck(f: Finding): string | null {
  if (f.fix) return `Work on “${f.title}” has begun`
  if (runs.active().some(r => ITEMS.has(r.kind) && r.params.findingId === f.id)) return `An agent is at work on “${f.title}”`
  const b = ballots.forFinding(f.id)
  return b && b.status !== 'stopped' ? `There is a vote about “${f.title}”` : null
}
/** Merges these into the one that is furthest along, and gives it back. */
export function mergeAll(ids: number[]): Finding {
  const all = [...new Set(ids)].map(id => findings.get(id)).filter((f): f is Finding => !!f && !f.into)
  if (all.length < 2) throw new Error('Choose at least two that are still open')
  if (all.some(f => f.projectId !== all[0].projectId)) throw new Error('Only findings of the same project can be merged')
  const keep = all.reduce(stays), rest = all.filter(f => f !== keep), why = rest.map(stuck).find(Boolean)
  if (why) throw new Error(why)
  for (const f of rest) { const no = findings.merge(f.id, keep.id); if (no) throw new Error(no) }
  return findings.get(keep.id)!
}
/** Merges what has the same title, unless you took the two apart before. Returns how many went into another one. */
export function mergeSame(projectId: string): number {
  let n = 0
  const open = findings.forProject(projectId).filter(inBacklog).reverse()
  for (const f of open) {
    const a = findings.get(f.id)!
    if (a.into) continue
    const b = open.map(x => findings.get(x.id)!).find(x => x.id < a.id && !x.into && isSame(x.title, a.title) && !keptApart(x, a))
    if (!b) continue
    const keep = stays(a, b), other = keep === a ? b : a
    // One that has its own issue in Linear is yours to merge.
    if (!other.linearId && !stuck(other) && !findings.merge(other.id, keep.id)) n++
  }
  return n
}
