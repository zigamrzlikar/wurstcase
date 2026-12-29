import { MARKETING_KINDS, stepOf, type MarketingKind } from '../../server/marketing.ts'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Waiting } from '../../server/marketing-rules.ts'
import type { Part } from '../../server/course.ts'
import type { Stage } from '../../server/stage.ts'
import type { Suits } from '../../server/workflow.ts'
import type { Place as OpenAt, Shown } from '../../server/threads.ts'
import type { AgentId, Ballot, Call, Direction, Finding, Flow, Guest, Pain, Project, Run, RunEvent, RunKind, Settings, Source, Step, StepState, Tier, Usage, Way, Workflow } from '../../server/types.ts'

export type { Ballot, Candidate as Design, Choice, Choices, Connection, Feed, Finding, Group, Guest, Link, Pain, Persona, Place, Project, ProjectConfig, Run, RunKind, Settings, Step, StepState, Voter, Workflow } from '../../server/types.ts'
export type Listed = Run & { gist: string | null; found: number; about: string | null }
export interface Doings { runs: Listed[]; flows: Progress[] }
export type Progress = Pick<Flow, 'id' | 'projectId' | 'status' | 'trigger' | 'state' | 'createdAt' | 'finishedAt'> & { titles: Record<string, string> }
export interface Went { personaId: string; run: Run | null; outcome: string | null; story: string | null; shot: number | null }
export interface Overview extends Project {
  workflow: Workflow; why: string[] | null; suits: Suits; votes: VoteNow[]; /** The newest direction review, and why a new one may be worth it. */ course: { review: { id: number; status: Direction['status']; headline: string | null; call: Call | null; at: number } | null; hint: string | null }; flow: Progress | null; /** For each step, the agents that worked on findings this time. */ seats: Record<string, Seat[]>; build: Record<Stage, number>; /** What you wanted built and failed. */ stuck: number; /** Ready on GitHub, and not opened by Wurstcase. */ pulls: number; /** The same for the sources the building steps take from. */ backlog: Record<Stage, number>; sources: Record<string, { all: number; asked: number }>; asks: Record<string, (Run & { gist: string | null }) | null>
  tiers: Tier[]; signsInAs: Record<string, string | null>
  oneLiner: string | null; stage: string | null; surface: string | null; readiness: number | null; early: boolean; core: { done: number; of: number } | null
  stages: Record<RunKind, Run | null>
  personaRuns: Went[]
  /** The people somebody brought in during the newest visits. `for` is the persona who did. */
  guests: (Guest & { for: string; visit: Went })[]
  hasIcon: boolean; canFix: boolean; cover: { run: number; device: 'desktop' | 'mobile' } | null
  peek: { index: string | null; features: number[] | null; document: string | null; phases: { name: string; tasks: number }[] | null; rivals: string[] | null; visual: string | null; ux: string | null; missing: string | null; complaints: { problems: number; people: number } | null; unchecked: number; severity: number[] }
  /** What its marketing waits for from you. */
  marketing: Waiting[]
  counts: { new: number; later: number; accepted: number; inLinear: number; done: number }
}
export const tierName = (p: Overview, id: string | null | undefined) => p.tiers.find(t => t.id === id)?.label ?? null
export interface State { projects: Overview[]; settings: Settings; usage: Usage; usages: (Usage & { id: AgentId })[]; builtIn: Record<string, string>; hold: string | null; active: (Run & { lastEvent: string | null })[]; linearError: string | null; secretsIn: string; knowledge: string; feedTypes: Record<string, { label: string; at: string; url: string; key: string; hint: string }> }
export type { AgentId } from '../../server/types.ts'
export type SetupInfo = import('../../server/setup.ts').Setup
/** A vote that is going on, in short. */
export interface VoteNow { id: number; projectId: string; step: string | null; status: Ballot['status']; title: string; at: number; voted: string[] }
export type PictureJob = { id: number; status: Run['status']; lastEvent: string | null }
/** Who makes realistic pictures, or why nobody does. */
export type Painting = Awaited<ReturnType<typeof import('../../server/render.ts').painting>>
export interface VoteDetail extends Ballot { painting: PictureJob | null; project: string; finding: Finding | undefined; drawing: { id: number; status: Run['status']; lastEvent: string | null } | null }
export interface Detail extends Overview { outputs: Partial<Record<RunKind, Run | null>>; personaOutputs: Run[]; findings: Finding[]; complaints: Pain[]; top: number[]; runs: Listed[]; askOutputs: Record<string, Run | null> }
export interface DirectionDetail extends Direction { painting: PictureJob | null; project: string; /** It is the direction the product has now. */ current: boolean; canSkip: boolean; job: { id: number; status: Run['status']; part: Part; lastEvent: string | null } | null }
export interface Ready { projectId: string; analysed: boolean; unproven: number; people: number; hint: string | null; has: Record<Source['kind'], number> }
export interface Directions { reviews: (Omit<DirectionDetail, 'sources' | 'trials' | 'ways'> & { ways: Pick<Way, 'id' | 'title'>[] })[]; ready: Ready[] }
export type RunDetail = Omit<Run, 'threads'> & { threads: Shown[]; events: RunEvent[] }
export type { OpenAt, Shown }
/** An agent at work on one finding. */
export interface Seat { run: number; projectId: string; kind: RunKind; step: string | null; status: Run['status']; findingId: number; title: string; agent: AgentId; model: string; effort: string; startedAt: number | null; finishedAt: number | null; createdAt: number; cost: number; says: string | null }
export interface Building { findings: (Finding & { asks: boolean })[]; seats: Seat[] }
export type { Idea, Next, Todo } from '../../server/next.ts'
export type { Change } from '../../server/pulls.ts'
export type { Github } from '../../server/signin.ts'
export interface Linear { connected: boolean; signedIn?: boolean; /** Linear's form for an app of your own, while the factory has none. */ newApp?: string; callback?: string; user?: string; organisation?: string; error?: string; teams: { id: string; name: string; key: string; projects: { id: string; name: string }[] }[] }
export interface Candidate { name: string; bundle: string | null; repos: { name: string; path: string }[]; lastCommit: string; hasUi: boolean; keptOut: boolean }

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, { method, headers: method === 'GET' ? {} : { 'content-type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) })
  const data = await res.json().catch(() => ({ error: 'The factory sent an unreadable answer' }))
  if (!res.ok) throw new Error(data.error)
  return data
}

const listeners = new Set<() => void>()
let online = true
const onlineListeners = new Set<(v: boolean) => void>()
const setOnline = (v: boolean) => { if (v !== online) { online = v; onlineListeners.forEach(l => l(v)) } }
let timer: ReturnType<typeof setTimeout> | undefined
/** Bursts of changes become one refresh. */
const refreshAll = () => { clearTimeout(timer); timer = setTimeout(() => listeners.forEach(l => l()), 250) }
export function listen() {
  const es = new EventSource('/api/live')
  es.onmessage = refreshAll
  es.onopen = () => { setOnline(true); refreshAll() }
  es.onerror = () => setOnline(false)
}
export function useOnline() { const [v, set] = useState(online); useEffect(() => { onlineListeners.add(set); return () => { onlineListeners.delete(set) } }, []); return v }

/** Loads a path and keeps it fresh while the page is open. */
export function useLive<T>(path: string | null) {
  const [got, set] = useState<{ path: string | null; data: T | null; error: string | null }>({ path: null, data: null, error: null })
  const current = useRef(path); current.current = path
  const load = useCallback(() => {
    if (!path) return
    api<T>('GET', path).then(data => { if (current.current === path) set({ path, data, error: null }) }, e => { if (current.current === path) set(s => ({ path, data: s.path === path ? s.data : null, error: e.message })) })
  }, [path])
  useEffect(() => { load(); listeners.add(load); return () => { listeners.delete(load) } }, [load])
  return got.path === path ? { data: got.data, error: got.error, reload: load } : { data: null, error: null, reload: load }
}

export const go = (path: string) => { location.hash = path }
export function useRoute() {
  const read = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
  const [r, set] = useState(read)
  useEffect(() => { const f = () => set(read()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return r
}

export const LABEL: Record<RunKind, string> = { index: 'Index', analyse: 'Analyse', core: 'Missing core features', document: 'Document', plan: 'Launch plan', persona: 'Personas', competitors: 'Competitors', complaints: 'Real complaints', verify: 'Proof', visual: 'Improve visual design', ux: 'Improve UX', ask: 'Custom step', decide: 'Decision', pick: 'Pick findings', vote: 'Design for a vote', propose: 'Plan the change', fix: 'Implement', retest: 'Try the change', notify: 'Message', intake: 'Bring in requests', tryout: 'Personas try it', expect: 'Work out what is right', critique: 'Review the suggestion', compare: 'Compare before and after', direction: 'Direction review', ...Object.fromEntries(MARKETING_KINDS.map(k => [k, stepOf(k)!.label])) as Record<MarketingKind, string> }
/** The person of a visit: one of the project's own, or somebody they brought in. */
export const whoOf = (r: Pick<Run, 'params'>, p?: Overview) => p?.config.personas.find(x => x.id === r.params.personaId) ?? r.params.guest?.who
/** What a job is called in a list, with its person or its own title. */
export const nameOf = (r: Run, p?: Overview) => whoOf(r, p)?.name ?? (typeof r.params.title === 'string' ? r.params.title : LABEL[r.kind] ?? r.kind)
/** Where a job's report opens. */
export const placeOf = (r: Run, p?: Overview) => {
  if (r.kind === 'direction') return `/direction/${r.params.review}`
  if (r.kind === 'vote' && r.params.ballot) return `/vote/${r.params.ballot}`
  if (r.params.findingId) return `/findings/${r.projectId}/${r.params.findingId}`
  const steps = p?.workflow.steps ?? [], step = steps.find(s => s.id === r.params.step) ?? steps.find(s => s.kind === r.kind)
  return `/p/${r.projectId}/${p?.config.personas.some(x => x.id === r.params.personaId) || p?.guests.some(g => g.who.id === r.params.personaId) ? `persona-${r.params.personaId}` : step?.id ?? r.kind}`
}
export const OUTCOME: Record<string, string> = { achieved: 'Got it done', partly: 'Partly got there', 'gave up': 'Gave up', 'could not test': 'Could not test' }
export const STATUS: Record<Run['status'], string> = { queued: 'Waiting', running: 'Running', done: 'Done', failed: 'Failed', cancelled: 'Cancelled' }
export function ago(t: number | null) {
  if (!t) return ''
  const s = (Date.now() - t) / 1000
  return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86400)} d ago`
}
/** A length of time, short enough for a column. */
export function span(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000)), two = (n: number) => String(n).padStart(2, '0')
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${two(s % 60)}s` : `${Math.floor(s / 3600)}h ${two(Math.floor(s / 60) % 60)}m`
}
/** Codex counts no money for a plan, so nothing is shown there. */
export const usd = (v: number) => v ? `$${v.toFixed(2)}` : '–'
export const took = (r: Run) => r.startedAt ? span((r.finishedAt ?? Date.now()) - r.startedAt) : ''
