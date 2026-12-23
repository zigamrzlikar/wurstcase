/**
 * Testbeds come from add-ons and let a persona sign in on a chosen plan.
 * Each one runs a private copy of the product on this computer, with an account made for one visit. Nothing in it can
 * reach the live database, the live sign-in service or a payment provider: programs start without network access.
 */
import type { Project, Tier } from '../types.ts'
import { addons } from '../addons.ts'

export interface VisitContext {
  project: Project; runId: number; tier: string; person: { name: string }
  /** Where the code of a repository is right now: your folder, or the copy from GitHub. */
  code: (repo: string) => string
  signal: AbortSignal; log: (type: string, text: string) => void
}
export interface Visit {
  url: string
  /** Other local addresses the product itself uses. The browser may talk to these and nothing else. */
  origins: string[]
  storage?: Record<string, string>
  /** Told to the persona: how to sign in, and what cannot be judged here. */
  signIn: string; login?: { email: string; password: string }; limits: string
  /** Gets the copy ready for somebody the first person brought in. Only needed where they could not sign up like anybody else. */
  welcome?: (person: { name: string; email: string }) => { signIn: string; login?: Visit['login'] }
  stop: () => void
}
export interface Testbed {
  repo: string; tiers: Tier[]; start: (v: VisitContext) => Promise<Visit>
  /** The folder with a repository's installed packages, when that is not your own checkout. */
  packages?: (v: Pick<VisitContext, 'code' | 'log'>, repo: string) => Promise<string>
}

const BEDS = addons.flatMap(a => a.testbed ?? [])
export const testbedFor = (p: Pick<Project, 'repos'>) => BEDS.find(b => p.repos.some(r => r.name === b.repo))
export const tiersOf = (p: Pick<Project, 'repos'>): Tier[] => testbedFor(p)?.tiers ?? []
/** The chosen plan, or one by position, so a set of personas covers the plans before it repeats one. */
export const tierFor = (tiers: Tier[], chosen: string | undefined, position: number) => tiers.find(t => t.id === chosen) ?? tiers[Math.max(0, position) % (tiers.length || 1)]
