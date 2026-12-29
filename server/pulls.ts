/** Pull requests on GitHub that Wurstcase did not open itself. Only reads, and remembers them until the next look. */
import { perWorkspace } from './scope.ts'
import { bus, projects } from './db.ts'
import { githubPulls, namesOf, type Pull } from './github.ts'
import type { Finding } from './types.ts'

/** One change: the pull requests of a project that share a branch name. */
export interface Change { key: string; projectId: string; title: string; draft: boolean; since: number; prs: Pick<Pull, 'number' | 'url' | 'github'>[]; /** The findings its text says it fixes. */ fixes: { id: number; title: string }[] }
/** A pull request that names a finding. `fixes`: it says so in words that leave no doubt. */
export interface Named { number: number; url: string; state: 'open' | 'merged'; fixes: boolean }

const LIST = String.raw`#?\d+(?:(?:\s*,\s*(?:and\s+)?|\s+and\s+|\s*&\s*)#?\d+)*`
const NAMED = new RegExp(String.raw`\bfindings?\s+(${LIST})\b`, 'gi'), FIXES = new RegExp(String.raw`(?:^|[\n.;]\s*|[-*]\s+)(?:fixes|closes|resolves)\s+(?:the\s+)?(?:wurstcase\s+)?findings?\s+(${LIST})\b`, 'gi')
const numbers = (text: string, how: RegExp) => new Set([...text.matchAll(how)].flatMap(m => (m[1].match(/\d+/g) ?? []).map(Number)))
/** Which findings a pull request names, and which of them it says it fixes. A plan's first step names a finding too, so naming is not fixing. */
export const readsAs = (body: string) => ({ named: numbers(body, NAMED), fixes: numbers(body, FIXES) })

/** `own`: addresses of pull requests that belong to a finding already, so they are not listed twice. */
export function changesOf(projectId: string, pulls: Pull[], all: Finding[], own: Set<string>): Change[] {
  const groups = new Map<string, Pull[]>(), byId = new Map(all.map(f => [f.id, f]))
  for (const p of pulls) if (p.state === 'open' && !own.has(p.url)) groups.set(p.branch, [...groups.get(p.branch) ?? [], p])
  return [...groups].map(([branch, prs]) => ({
    key: `${projectId}:${branch}`, projectId, title: prs[0].title, draft: prs.every(p => p.draft), since: Math.min(...prs.map(p => p.at)), prs: prs.map(({ number, url, github }) => ({ number, url, github })),
    fixes: [...new Set(prs.flatMap(p => [...readsAs(p.body).fixes]))].flatMap(id => { const f = byId.get(id); return f ? [{ id, title: f.title }] : [] }),
  })).sort((a, b) => a.since - b.since)
}
/** The pull requests that name each finding. Numbers of another project's findings do not count. */
export function namedIn(pulls: Pull[], all: Finding[]): Map<number, Named[]> {
  const out = new Map<number, Named[]>(), ids = new Set(all.map(f => f.id))
  for (const p of pulls) { const r = readsAs(p.body); for (const id of r.named) if (ids.has(id)) out.set(id, [...out.get(id) ?? [], { number: p.number, url: p.url, state: p.state, fixes: r.fixes.has(id) }]) }
  return out
}

const mine = perWorkspace(() => ({ known: new Map<string, Pull[]>(), error: null as string | null }))
/** Why they could not be read, or null. */
export const pullsError = () => mine().error
const pullsOf = (names: string[]) => names.flatMap(n => mine().known.get(n) ?? [])
const ownOf = (all: Finding[]) => new Set(all.flatMap(f => f.fix?.prs.map(p => p.url) ?? []))
export const changesIn = (p: Parameters<typeof namesOf>[0] & { id: string }, all: Finding[]) => changesOf(p.id, pullsOf(namesOf(p)), all, ownOf(all))
export const namesIn = (p: Parameters<typeof namesOf>[0], all: Finding[]) => { const own = ownOf(all); return namedIn(pullsOf(namesOf(p)).filter(x => !own.has(x.url)), all) }

/** Looks at the repositories of every project. A repository that cannot be read keeps what was known. */
export async function lookAtPulls() {
  const m = mine(), { known } = m, names = [...new Set((await projects.all()).flatMap(namesOf))], before = JSON.stringify([[...known], m.error]), failed: string[] = []
  for (const n of [...known.keys()]) if (!names.includes(n)) known.delete(n)
  await Promise.all(names.map(async n => { try { known.set(n, await githubPulls(n)) } catch (e) { failed.push(`${n}: ${(e as Error).message}`) } }))
  m.error = failed.length ? `Pull requests could not be read. ${failed.sort()[0]}${failed.length > 1 ? `, and ${failed.length - 1} more` : ''}` : null
  if (JSON.stringify([[...known], m.error]) !== before) bus.emit('change', { what: 'pulls' })
}
