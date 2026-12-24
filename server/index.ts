#!/usr/bin/env node
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { DATA_DIR, LINEAR_CLIENT, PORT, ROOT } from './config.ts'
import { inUse, lookAtUsage, modelsOf } from './agents/index.ts'
import { getChromium } from './chromium.ts'
import { keptOut, knowledgeDir } from './places.ts'
import { setup, setupPatch } from './setup.ts'
import { PLACE } from './vault.ts'
import { ballots, bus, defaultConfig, directions, findings, flows, pains, projects, runs, settings } from './db.ts'
import { cleanSet } from './fields.ts'
import { cameFrom, inBacklog, isTaken, lookAlike, ranked, ROUND, standing } from './backlog.ts'
import { mergeAll, mergeSame } from './merge.ts'
import { planWaits } from './plan.ts'
import { approve, build } from './propose.ts'
import { save } from './items.ts'
import { choose as chooseRival, MOST_KEPT, readRival } from './rivals.ts'
import { coreOf, isEarly, PHASES } from './early.ts'
import { canSkip, choose, dropCourse, goOn, hintOf, readiness, sayStep, SCREEN_RULES, screensDir, showAnyway, skipPart, startReview, stopReview } from './direction.ts'
import { bundleFor, detectDev, discover, findRepos, repoKey } from './discover.ts'
import { isProven, level, topFive } from './evidence.ts'
import { answer, cancelFlow, retryFlow, runStep, startFlow, suggested, suitsOf } from './flows.ts'
import { canFix, githubLabels } from './github.ts'
import { iconPath } from './icon.ts'
import { addConnection, placeName, removeConnection, send } from './notify.ts'
import { ballotDir, cast, endRound, handIn, retryVote, startVote, stopVote, takeNow, wish } from './vote.ts'
import { addFeed, BUILT_IN, FEEDS, fromAnything, removeFeed, takeIn } from './intake.ts'
import { openThread, shown } from './threads.ts'
import { VISUAL, waitsForYou } from './work.ts'
import { crewFor } from './agents/crew.ts'
import { stageOf } from './stage.ts'
import { slug } from './knowledge.ts'
import { allowed, ask, openSettings } from './mac-desktop.ts'
import * as linear from './linear.ts'
import { CALLBACK, cancelGithub, finishLinear, github, NEW_APP, signedIn, signInGithub, startLinear } from './signin.ts'
import { cancel, cancelAll, cancelProject, enqueue, holdNow, linearError, startPersonas, startScheduler } from './queue.ts'
import { tierFor, tiersOf } from './testbeds/index.ts'
import type { Ballot, Direction, Finding, Flow, Guest, ItemKind, Project, ProjectConfig, Run, RunKind, Workflow } from './types.ts'
import { check, checkPlaces, ITEMS, JOBS, OWN, WORK } from './workflow.ts'

class Bad extends Error { status: number; constructor(message: string, status = 400) { super(message); this.status = status } }
const found = <T,>(v: T | null, what: string): T => { if (!v) throw new Bad(`${what} was not found`, 404); return v }

const light = <T extends { output: unknown }>(r: T | null) => r && { ...r, output: null }
const KINDS = (Object.keys(JOBS) as RunKind[]).filter(k => !OWN.has(k))
/** Steps whose results belong to the step itself, not to the project. */
const ofStep = (s: { type: string; kind?: RunKind }) => s.type !== 'wait' && (s.type !== 'job' || OWN.has(s.kind!))

/** What a job came back with, in a few words. */
function gist(r: Run | null): string | null {
  const o = r?.output, n = (k: number, one: string, more = `${one}s`) => `${k.toLocaleString('en')} ${k === 1 ? one : more}`
  if (!r || r.status !== 'done' || !o) return null
  switch (r.kind) {
    case 'index': return o.repos ? n(o.repos.reduce((k: number, x: any) => k + x.files, 0), 'file') : null
    case 'core': return o.features.length ? `${n(o.features.length, 'core feature')} to build` : 'The core is complete'
    case 'analyse': return isEarly(o) && coreOf(o) ? `Early, ${coreOf(o)!.done} of ${coreOf(o)!.of} core features work` : `${o.readiness?.score}% ready to launch`
    case 'document': return n(o.markdown?.split(/\s+/).length ?? 0, 'word')
    case 'plan': return n(o.phases?.length ?? 0, 'phase')
    case 'persona': return o.outcome ?? null
    case 'competitors': return `${n(o.competitors?.length ?? 0, 'product')} compared`
    case 'complaints': return n(o.complaints?.length ?? 0, 'problem')
    case 'visual': return !o.verdict ? 'No page to look at' : `${o.verdict === 'weak' ? 'Needs work' : o.verdict[0].toUpperCase() + o.verdict.slice(1)}${o.madeByAi.level === 'obvious' ? ', obviously AI-made' : ''}`
    case 'ux': return !o.verdict ? 'No page to look at' : `${o.needs.filter((x: any) => x.result === 'met').length} of ${o.needs.length} needs met`
    case 'verify': return o.checked?.length ? `${o.checked.filter((x: any) => x.verdict === 'confirmed').length} of ${o.checked.length} held up` : 'Nothing left to check'
    case 'ask': return o.headline ?? null
    case 'decide': return o.answer ?? null
    case 'pick': return o.ids.length ? `${o.ids.length} picked` : 'Nothing to pick'
    case 'vote': return o.titles.length ? `Drew ${o.titles.join(' and ')}` : null
    case 'notify': return `Sent to ${o.to}`
    case 'fix': return o.result === 'cloud' ? 'Handed to the cloud' : o.opened ? 'Draft pull request opened' : 'No change made'
    case 'retest': return o.verdict === 'fixed' ? 'Fixed' : o.verdict === 'still_there' ? 'Still there' : 'Could not tell'
    case 'propose': return o.waits ? 'Its plan waits for your yes' : 'Planned'
    case 'intake': return o.added.length ? `${o.added.length} new from ${o.from}` : `Nothing new in ${o.from}`
    case 'tryout': return o.result === 'met' ? 'Met it' : o.result === 'not_met' ? 'Did not meet it' : 'Could not tell'
    case 'expect': return o.behaviour.length > 90 ? `${o.behaviour.slice(0, 88)}…` : o.behaviour
    case 'critique': return o.verdict === 'good' ? 'Good as it is' : o.verdict === 'change' ? 'Good, with changes' : 'Would not build it'
    case 'compare': return o.verdict === 'better' ? 'Better than before' : o.verdict === 'worse' ? 'Worse than before' : o.verdict === 'same' ? 'No better than before' : 'Could not tell'
    case 'direction': return ({ judge: 'Gave its verdict', ways: 'Proposed directions', draw: 'Drew one direction', try: 'A persona tried the task', argue: 'Argued against the favourite', split: 'Split the way there into steps' } as Record<string, string>)[o.did] ?? null
    default: return null
  }
}
/** Jobs for a list: without their reports, with what they led to. */
function listed(rs: Run[]) { const found = findings.perRun(); return rs.map(r => ({ ...light(r)!, gist: gist(r), found: found[r.id] ?? 0, about: r.params.findingId ? findings.get(r.params.findingId)?.title ?? null : null })) }
/** Where the work stands. The steps are only named, the page knows the rest from the project. */
const progress = (f: Flow | null) => f && { id: f.id, projectId: f.projectId, status: f.status, trigger: f.trigger, state: f.state, createdAt: f.createdAt, finishedAt: f.finishedAt, titles: Object.fromEntries(f.workflow.steps.map(s => [s.id, s.title])) }

/** Findings as the page needs them, with the fix or retest that is under way. */
function withWork(list: Finding[]): Finding[] {
  const jobs = runs.active().filter(r => ITEMS.has(r.kind))
  const votes = new Map<number, Finding['ballot']>()
  for (const b of ballots.all()) if (b.status !== 'stopped' && !votes.has(b.findingId)) votes.set(b.findingId, { id: b.id, status: b.status, title: b.status === 'decided' ? b.candidates.find(c => c.id === b.champion)?.title ?? null : null })
  return list.map(f => { const r = jobs.find(j => j.params.findingId === f.id), ballot = votes.get(f.id); return { ...f, ...(ballot && { ballot }), ...(r && { working: { runId: r.id, kind: r.kind as ItemKind, status: r.status } }) } })
}

/** A vote with what the page needs around it. */
function aboutVote(b: Ballot) {
  const f = findings.get(b.findingId), drawing = b.status === 'making' ? runs.active().find(r => r.kind === 'vote' && r.params.ballot === b.id) : null
  return { ...b, project: projects.get(b.projectId)?.name ?? '', finding: f && withWork([f])[0], drawing: drawing ? { id: drawing.id, status: drawing.status, lastEvent: runs.lastEvent(drawing.id) } : null }
}
/** Votes that wait for somebody, for the page's own bar. */
const votesNow = (projectId: string) => ballots.all().filter(b => b.projectId === projectId && ['making', 'open', 'stuck'].includes(b.status)).map(b => ({ id: b.id, projectId: b.projectId, step: b.step, status: b.status, title: findings.get(b.findingId)?.title ?? '', voted: b.rounds.at(-1)?.winner === null ? b.rounds.at(-1)!.votes.map(v => v.who) : [] }))

/** A direction review with what the page needs around it. */
function aboutDirection(d: Direction) {
  const job = d.status === 'working' ? runs.active().find(r => r.kind === 'direction' && r.params.review === d.id) : null
  return { ...d, project: projects.get(d.projectId)?.name ?? '', current: projects.get(d.projectId)?.config.direction?.id === d.id, canSkip: canSkip(d), job: job ? { id: job.id, status: job.status, part: job.params.part, lastEvent: runs.lastEvent(job.id) } : null }
}
/** The newest review of a project in short, and why a new one may be worth it. */
function courseNow(p: Project) { const d = directions.latest(p.id); return { review: d && { id: d.id, status: d.status, headline: d.view?.headline ?? null, call: d.view?.call ?? null }, hint: hintOf(p, d) } }

function visit(projectId: string, personaId: string) {
  const last = runs.latest(projectId, 'persona', { personaId, status: 'done' })
  return {
    personaId, run: light(runs.latest(projectId, 'persona', { personaId })),
    outcome: last?.output?.outcome ?? null, story: last?.output?.story?.slice(0, 160) ?? null,
    shot: last && existsSync(join(DATA_DIR, 'shots', String(last.id), '1.jpg')) ? last.id : null,
  }
}

/** The people somebody brought in during the newest visits, with the visit of each. */
const guestsOf = (p: Project) => p.config.personas.flatMap(x => {
  const host = runs.latest(p.id, 'persona', { personaId: x.id, status: 'done' })
  return ((host?.output?.guests ?? []) as Guest[]).map(g => ({ ...g, for: x.id, visit: visit(p.id, g.who.id) }))
})

/** A plan is made in the step that builds. */
const stepKind = (r: Run) => r.kind === 'propose' ? 'fix' : r.kind
/** Who works on which finding in each step that has an agent for every one of them: this time, and what was started by hand meanwhile. */
function seatsOf(p: Project, workflow: Workflow, flow: Flow | null) {
  const steps = workflow.steps.filter(s => ITEMS.has(s.kind!)), active = runs.active().filter(r => r.projectId === p.id && ITEMS.has(r.kind) && !steps.some(s => s.id === r.params.step))
  return Object.fromEntries(steps.map(s => {
    const mine = flow ? (flow.state[s.id]?.runs ?? []).flatMap(id => runs.get(id) ?? []) : [], extra = active.filter(r => steps.find(x => x.kind === stepKind(r)) === s)
    // The newest try of each finding.
    const all = [...new Map([...mine, ...extra].sort((a, b) => a.id - b.id).map(r => [r.params.findingId, r])).values()]
    return [s.id, all.map(seat)] as const
  }).concat([['+now', active.filter(r => !steps.some(s => s.kind === stepKind(r))).map(seat)]]).filter(x => x[1].length))
}
const seat = (r: Run) => {
  const t = r.threads.at(-1), f = findings.get(r.params.findingId!), who = t ?? crewFor(settings.get(), true, r.params.set)
  return { run: r.id, projectId: r.projectId, kind: r.kind, step: r.params.step ?? null, status: r.status, findingId: r.params.findingId!, title: f?.title ?? 'A finding that was removed', agent: who.agent, model: who.model, effort: who.effort, startedAt: r.startedAt, finishedAt: r.finishedAt, createdAt: r.createdAt, cost: r.cost, says: r.status === 'running' ? runs.lastEvent(r.id) : r.status === 'failed' ? r.error : gist(r) }
}
/** Where everything that may be built stands. A finding is in one place only. */
function building(all: Finding[]) {
  const busy = new Set(runs.active().filter(r => ITEMS.has(r.kind)).map(r => r.params.findingId)), out = { asked: 0, ready: 0, plan: 0, going: 0, review: 0, merged: 0 }
  for (const f of all) { const at = stageOf(f, busy.has(f.id), waitsForYou(f)); if (at) out[at]++ }
  return out
}

/** What waits to be built from each source, and how much of it nobody said yes to. */
function perSource(all: Finding[]) {
  const out: Record<string, { all: number; asked: number }> = {}
  for (const f of all) if (inBacklog(f)) for (const k of cameFrom(f)) { const x = out[k] ??= { all: 0, asked: 0 }; x.all++; if (waitsForYou(f)) x.asked++ }
  return out
}

function overview(p: Project) {
  const analysis = runs.latest(p.id, 'analyse', { status: 'done' })?.output
  const all = findings.forProject(p.id), open = all.filter(f => f.status === 'new' && !f.later), fresh = p.config.evidence ? open.filter(f => f.core || isProven(f)) : open
  const done = (k: RunKind) => runs.latest(p.id, k, { status: 'done' })?.output
  const visits = p.config.personas.map(x => ({ device: x.device, run: visit(p.id, x.id).shot })).filter(v => v.run)
  const best = visits.find(v => v.device === 'desktop') ?? visits[0]
  const plan = done('plan'), rivals = done('competitors'), index = done('index'), docs = done('document')
  const tiers = tiersOf(p), heard = pains.forProject(p.id), ideal = suggested(p), workflow = p.config.workflow ?? ideal.workflow
  return {
    ...p,
    /** The steps this project goes through, and why they were suggested. Null when you made it your own. */
    workflow, why: p.config.workflow ? null : ideal.why, suits: suitsOf(p), flow: progress(flows.latest(p.id)), votes: votesNow(p.id), course: courseNow(p),
    seats: seatsOf(p, workflow, flows.latest(p.id)), build: building(all), backlog: building(all.filter(f => isTaken(f, p.config.skips))), sources: perSource(all),
    asks: Object.fromEntries(workflow.steps.filter(ofStep).map(s => { const r = runs.latest(p.id, s.type === 'job' ? s.kind! : s.type as RunKind, { step: s.id }); return [s.id, r && { ...light(r)!, gist: gist(r) }] })),
    /** Accounts personas can sign in with, and the one each of them uses unless you pick another. */
    tiers, signsInAs: Object.fromEntries(p.config.personas.map((x, i) => [x.id, tierFor(tiers, x.tier, i)?.id ?? null])),
    oneLiner: analysis?.oneLiner ?? null, stage: analysis?.stage ?? null, surface: analysis?.surface ?? null, readiness: analysis?.readiness?.score ?? null,
    /** Still building its core: then that is what counts, and not how close a launch is. */
    early: !!analysis && isEarly(analysis, p.config.phase), core: coreOf(analysis),
    stages: Object.fromEntries(KINDS.map(k => [k, light(runs.latest(p.id, k))])),
    personaRuns: p.config.personas.map(x => visit(p.id, x.id)), guests: guestsOf(p),
    hasIcon: !!iconPath(p), canFix: canFix(p),
    cover: best ?? null,
    /** A line of real content for each step, so the canvas says something before you open it. */
    peek: {
      index: index ? `${index.repos.reduce((n: number, r: any) => n + r.files, 0).toLocaleString('en')} files, ${index.repos[0].languages[0]?.name ?? 'mixed'}` : null,
      features: analysis ? ['working', 'partial', 'stub'].map(s => analysis.features.filter((f: any) => f.state === s).length) : null,
      document: docs ? `${docs.markdown.split(/\s+/).length.toLocaleString('en')} words` : null,
      phases: plan?.phases.map((x: any) => ({ name: x.name, tasks: x.tasks.length })) ?? null,
      rivals: rivals?.competitors.map((x: any) => x.name) ?? null,
      visual: gist(runs.latest(p.id, 'visual', { status: 'done' })), ux: gist(runs.latest(p.id, 'ux', { status: 'done' })),
      missing: gist(runs.latest(p.id, 'core', { status: 'done' })),
      complaints: heard.length ? { problems: heard.length, people: heard.reduce((n, x) => n + x.people, 0) } : null,
      unchecked: open.filter(f => level(f) === 'unchecked').length,
      severity: ['high', 'medium', 'low'].map(s => fresh.filter(f => f.severity === s).length),
    },
    counts: { new: fresh.length, later: all.filter(f => f.later).length, accepted: all.filter(f => f.status === 'accepted').length, inLinear: all.filter(f => f.linearIdentifier).length, done: all.filter(f => f.linearDone).length },
  }
}

function state() {
  const s = settings.get(), usage = settings.usage()
  return { projects: projects.all().map(overview), settings: s, usage, usages: inUse().map(id => ({ id, ...settings.usage(id) })), hold: holdNow(), secretsIn: PLACE, feedTypes: FEEDS, builtIn: BUILT_IN, knowledge: knowledgeDir(), active: runs.active().map(r => ({ ...light(r)!, lastEvent: r.status === 'running' ? runs.lastEvent(r.id) : null })), linearError }
}

const enrolled = () => new Map(projects.all().flatMap(p => p.repos.map(r => [repoKey(r.path), p.name] as const)))

function enrol(body: any): Project {
  const known = new Map(findRepos().map(r => [r.path, r]))
  const repos = (Array.isArray(body.repos) ? body.repos : []).map((p: string) => known.get(p)).filter(Boolean)
  if (!body.name?.trim() || !repos.length) throw new Bad('Choose a name and at least one repository from your project folders')
  const taken = enrolled()
  for (const repo of repos) {
    const owner = taken.get(repoKey(repo.path))
    if (owner) throw new Bad(`${owner} already includes one of these repositories`)
  }
  let id = slug(body.name); while (projects.get(id)) id += '-2'
  const existing = repos.map((r: any) => bundleFor(r.name)).find(Boolean) ?? null
  const bundle = existing ?? (body.createBundle && knowledgeDir() && !repos.some((r: any) => keptOut(r.name)) ? slug(body.name) : null)
  projects.insert({ id, name: body.name.trim(), repos, paused: false, createdAt: Date.now(), config: { ...defaultConfig(), bundle, ...detectDev(repos), ...cleanConfig({ source: body.source, url: body.url }) } })
  // With several projects at once you may want to start them one by one.
  if (body.start !== false) startFlow(id, 'enrolment')
  return projects.get(id)!
}

/** Only these settings can be changed over the API, each checked for its type. */
function cleanConfig(c: any): Partial<ProjectConfig> {
  const out: Partial<ProjectConfig> = {}
  if (typeof c?.url === 'string') { if (c.url && !/^https?:\/\//.test(c.url)) throw new Bad('The address must start with http:// or https://'); out.url = c.url.trim() }
  for (const k of ['devCommand', 'devRepo', 'linearTeamId', 'linearProjectId'] as const) if (typeof c?.[k] === 'string') out[k] = c[k].trim()
  if (typeof c?.idea === 'string') out.idea = c.idea.trim().slice(0, 4000)
  if (PHASES.some(x => x[0] === c?.phase)) out.phase = c.phase
  if (Array.isArray(c?.skips)) out.skips = [...new Set<string>(c.skips.map(String))].filter(x => /^[\w-]{1,40}$/.test(x)).slice(0, 30)
  if (c?.source === 'folder' || c?.source === 'remote') out.source = c.source
  for (const k of ['allowWrites', 'autoPush', 'evidence'] as const) if (typeof c?.[k] === 'boolean') out[k] = c[k]
  if (c?.schedule) { const d = (v: unknown) => Math.max(0, Math.min(365, Math.round(Number(v) || 0))); out.schedule = { refresh: d(c.schedule.refresh), persona: d(c.schedule.persona), competitors: d(c.schedule.competitors), complaints: d(c.schedule.complaints ?? 30) } }
  if (Array.isArray(c?.personas)) out.personas = c.personas.slice(0, 12).map((p: any) => ({ id: slug(p.id || p.name), name: String(p.name), role: String(p.role), goal: String(p.goal), context: String(p.context ?? ''), device: p.device === 'mobile' ? 'mobile' : 'desktop', patience: ['low', 'medium', 'high'].includes(p.patience) ? p.patience : 'medium', ...(typeof p.tier === 'string' && p.tier ? { tier: slug(p.tier) } : {}), ...(Array.isArray(p.pains) && p.pains.length ? { pains: p.pains.slice(0, 5).map((x: unknown) => slug(String(x))) } : {}) }))
  return out
}

type Handler = (m: string[], body: any) => unknown
const routes: [string, RegExp, Handler][] = [
  ['GET', /^\/api\/state$/, state],
  ['GET', /^\/api\/setup$/, () => setup()],
  ['POST', /^\/api\/browser$/, async () => { await getChromium(); return { ok: true } }],
  ['GET', /^\/api\/discover$/, () => { const taken = enrolled(); return discover().filter(c => !c.repos.some(r => taken.has(repoKey(r.path)))) }],
  ['POST', /^\/api\/projects$/, (_, b) => enrol(b)],
  ['GET', /^\/api\/projects\/([\w-]+)$/, ([id]) => {
    const p = found(projects.get(id), 'The project')
    return { ...overview(p), outputs: Object.fromEntries(KINDS.filter(k => k !== 'persona').map(k => [k, runs.latest(id, k, { status: 'done' })])), personaOutputs: [...p.config.personas.map(x => x.id), ...guestsOf(p).map(g => g.who.id)].map(personaId => runs.latest(id, 'persona', { personaId, status: 'done' })).filter(Boolean), findings: withWork(findings.forProject(id)), complaints: pains.forProject(id), top: topFive(findings.forProject(id)).map(f => f.id), runs: listed(runs.forProject(id)), askOutputs: Object.fromEntries((p.config.workflow ?? suggested(p).workflow).steps.filter(s => ofStep(s) && s.type !== 'decide').map(s => [s.id, runs.latest(id, s.type === 'job' ? s.kind! : 'ask', { step: s.id, status: 'done' })])) }
  }],
  ['PATCH', /^\/api\/projects\/([\w-]+)$/, ([id], b) => { found(projects.get(id), 'The project'); const config = cleanConfig(b.config); if (config.devRepo && !found(projects.get(id), 'The project').repos.some(r => r.path === config.devRepo)) throw new Bad('The command must run in one of the project\'s repositories'); const now = projects.update(id, { name: typeof b.name === 'string' && b.name.trim() ? b.name.trim() : undefined, paused: typeof b.paused === 'boolean' ? b.paused : undefined, config })!; if (config.phase && !isEarly(runs.latest(id, 'analyse', { status: 'done' })?.output, config.phase)) findings.bringAllBack(id); return now }],
  ['POST', /^\/api\/projects\/([\w-]+)\/rivals$/, ([id], b) => {
    const p = found(projects.get(id), 'The project'), r = readRival(b), say = b.say === 'in' || b.say === 'out' ? b.say : null
    if (!r) throw new Bad('Type the name or the address of a product')
    const rivals = chooseRival(p.config.rivals, r, say)
    if (say === 'in' && rivals.filter(x => x.say === 'in').length > MOST_KEPT) throw new Bad(`One run compares at most ${MOST_KEPT} products that you chose. Take one out first.`)
    return projects.update(id, { config: { rivals } })
  }],
  ['DELETE', /^\/api\/projects\/([\w-]+)$/, ([id]) => { cancelProject(id); projects.remove(id); return { ok: true } }],
  ['POST', /^\/api\/projects\/([\w-]+)\/run$/, ([id], b) => {
    const p = found(projects.get(id), 'The project')
    if (b.kind === 'pipeline') return progress(startFlow(id, 'manual'))
    if (b.step) {
      const step = (p.config.workflow ?? suggested(p).workflow).steps.find(s => s.id === b.step)
      if (!step || step.type === 'decide' || step.type === 'wait') throw new Bad('This step cannot run on its own')
      if (step.kind && (step.kind === 'vote' || ITEMS.has(step.kind))) throw new Bad('This step works on the findings before it. Start the workflow from here instead.')
      return runStep(p, step)
    }
    if (!KINDS.includes(b.kind)) throw new Bad('Unknown job')
    if (b.kind !== 'persona') return enqueue(id, b.kind, 'manual')
    if (!p.config.personas.length) throw new Bad('Personas are created by the analysis. Run it first.')
    if (b.tier && !tiersOf(p).some(t => t.id === b.tier)) throw new Bad('This product has no such plan')
    if (b.personaId && !p.config.personas.some(x => x.id === b.personaId)) throw new Bad('This person cannot be sent on their own. Send whoever brought them in.')
    return b.personaId ? enqueue(id, 'persona', 'manual', { personaId: b.personaId, ...(b.tier ? { tier: b.tier } : {}) }) : startPersonas(p, 'manual')
  }],
  ['PUT', /^\/api\/projects\/([\w-]+)\/workflow$/, ([id], b) => {
    found(projects.get(id), 'The project')
    let workflow = null
    if (b.workflow) try { workflow = check(b.workflow) } catch (e) { throw new Bad((e as Error).message) }
    projects.update(id, { config: { workflow, ...('places' in b && { places: checkPlaces(b.places, workflow ?? suggested(projects.get(id)!).workflow) }) } })
    return { ok: true }
  }],
  ['PUT', /^\/api\/projects\/([\w-]+)\/places$/, ([id], b) => {
    const p = found(projects.get(id), 'The project')
    projects.update(id, { config: { places: checkPlaces(b.places, p.config.workflow ?? suggested(p).workflow) } })
    return { ok: true }
  }],
  ['POST', /^\/api\/projects\/([\w-]+)\/flow$/, ([id], b) => {
    const p = found(projects.get(id), 'The project')
    if (flows.active(id)) throw new Bad('This workflow is already going. Stop it first, or wait for it to end.')
    if (b.from && !(p.config.workflow ?? suggested(p).workflow).steps.some(s => s.id === b.from)) throw new Bad('This step is not in the workflow')
    return progress(startFlow(id, 'manual', b.from || undefined))
  }],
  ['POST', /^\/api\/flows\/(\d+)\/(stop|continue|answer)$/, ([id, what], b) => {
    found(flows.get(+id), 'The workflow run')
    if (what === 'stop') cancelFlow(+id)
    else if (what === 'continue') retryFlow(+id)
    else try { answer(+id, String(b.step), String(b.answer), Array.isArray(b.only) ? b.only.map(Number) : undefined) } catch (e) { throw new Bad((e as Error).message) }
    return progress(flows.get(+id))
  }],
  ['GET', /^\/api\/activity$/, () => ({ runs: listed(runs.recent(300)), flows: flows.recent().map(progress) })],
  ['GET', /^\/api\/runs\/(\d+)$/, ([id]) => { const r = found(runs.get(+id), 'The run'); return { ...r, threads: shown(r), events: runs.events(+id) } }],
  ['POST', /^\/api\/runs\/(\d+)\/open$/, async ([id], b) => { try { await openThread(found(runs.get(+id), 'The run'), Number(b.thread) || 0, b.place === 'terminal' ? 'terminal' : 'app') } catch (e) { throw new Bad((e as Error).message) } return { ok: true } }],
  ['GET', /^\/api\/build$/, () => ({ findings: withWork(findings.all().filter(f => f.kind !== 'launch' && (f.status === 'accepted' || f.fix || f.linearIdentifier || waitsForYou(f)))).map(f => ({ ...f, asks: waitsForYou(f) })), seats: runs.active().filter(r => ITEMS.has(r.kind)).map(seat) })],
  ['POST', /^\/api\/runs\/(\d+)\/cancel$/, ([id]) => { cancel(+id); return { ok: true } }],
  ['GET', /^\/api\/findings$/, () => withWork(findings.all())],
  ['POST', /^\/api\/findings\/(\d+)$/, async ([id], b) => {
    found(findings.get(+id), 'The finding')
    if (b.later === false) { findings.bringForward(+id); return findings.get(+id) }
    if (!['new', 'accepted', 'dismissed'].includes(b.status)) throw new Bad('Unknown status')
    findings.setStatus(+id, b.status)
    return findings.get(+id)
  }],
  ['POST', /^\/api\/findings\/(\d+)\/linear$/, async ([id]) => { const f = await linear.pushFinding(+id); findings.setStatus(+id, 'accepted'); return f }],
  ['POST', /^\/api\/findings\/(\d+)\/(fix|retest)$/, ([id, kind], b) => {
    const f = found(findings.get(+id), 'The finding'), p = projects.get(f.projectId)!
    if (!canFix(p)) throw new Bad(`${p.name} is not on GitHub, so there is nowhere to open a pull request`)
    if (f.status === 'dismissed') throw new Bad('Bring this finding back first')
    if (kind === 'retest' && !f.fix?.prs.some(x => x.state === 'open')) throw new Bad('There is no open pull request to try')
    if (f.status === 'new') findings.setStatus(f.id, 'accepted')
    const set = cleanSet({ type: 'job', kind: kind as RunKind }, b.set)
    if (kind === 'retest') return enqueue(p.id, 'retest', 'manual', { findingId: f.id, ...(set && { set }) })
    try { return build(findings.get(f.id)!, 'manual', { ...(set && { set }) }) } catch (e) { throw new Bad((e as Error).message) }
  }],
  // Your word on a plan: build it like this, change it, or leave it for now.
  ['POST', /^\/api\/findings\/(\d+)\/plan$/, ([id], b) => {
    const f = found(findings.get(+id), 'The finding')
    if (!planWaits(f)) throw new Bad('There is no plan waiting for a yes')
    if (runs.active().some(r => ITEMS.has(r.kind) && r.params.findingId === f.id)) throw new Bad('An agent is at work on this now')
    if (b.say === 'yes') return approve(f)
    if (b.say === 'drop') { save(f.id, { plan: null }); return { ok: true } }
    const note = String(b.note ?? '').trim().slice(0, 1500)
    if (b.say !== 'change' || !note) throw new Bad('Say what should be different')
    return enqueue(f.projectId, 'propose', 'manual', { findingId: f.id, note, ...(f.work!.plan!.set && { set: f.work!.plan!.set }) })
  }],
  ['GET', /^\/api\/backlog$/, () => { const all = findings.all().filter(inBacklog), open = all.filter(f => !f.fix); return { findings: ranked(withWork(all)).map(f => ({ ...f, asks: waitsForYou(f), standing: standing(f) })), pairs: lookAlike(open), checking: [...new Set(runs.active().filter(r => r.kind === 'verify').map(r => r.projectId))] } }],
  // One round of checks: the ones you chose, or the most important of a project.
  ['POST', /^\/api\/projects\/([\w-]+)\/check$/, ([id], b) => {
    found(projects.get(id), 'The project')
    const want = Array.isArray(b.ids) ? b.ids.slice(0, 50).map(Number) : null, open = ranked(findings.unchecked(id)), ids = (want ? open.filter(f => want.includes(f.id)) : open.slice(0, ROUND)).map(f => f.id)
    if (!ids.length) throw new Bad('Everything here has been checked')
    if (runs.active().some(r => r.projectId === id && r.kind === 'verify')) throw new Bad('A check is already going on')
    return enqueue(id, 'verify', 'manual', { ids })
  }],
  ['POST', /^\/api\/backlog\/merge$/, (_, b) => { try { return mergeAll((Array.isArray(b.ids) ? b.ids : []).slice(0, 20).map(Number)) } catch (e) { throw new Bad((e as Error).message) } }],
  ['POST', /^\/api\/findings\/(\d+)\/apart$/, ([id], b) => { found(findings.get(+id), 'The finding'); found(findings.get(Number(b.from)), 'The other finding'); findings.part(+id, Number(b.from)); return { ok: true } }],
  ['POST', /^\/api\/findings\/(\d+)\/vote$/, ([id], b) => {
    const f = found(findings.get(+id), 'The finding')
    if (f.status === 'dismissed') throw new Bad('Bring this finding back first')
    if (![...VISUAL, 'feature'].includes(f.kind)) throw new Bad('Only UI, UX and feature findings can be voted on')
    if (f.fix?.prs.some(p => p.state === 'open')) throw new Bad('A change for this is already open')
    return aboutVote(startVote(f, { implement: b.implement !== false, note: String(b.note ?? '').trim().slice(0, 1500), set: cleanSet({ type: 'job', kind: 'vote' }, b.set) }))
  }],
  ['GET', /^\/api\/votes$/, () => ballots.all().filter(b => b.status !== 'stopped').slice(0, 60).map(aboutVote)],
  ['GET', /^\/api\/votes\/(\d+)$/, ([id]) => aboutVote(found(ballots.get(+id), 'The vote'))],
  ['POST', /^\/api\/votes\/(\d+)\/(cast|end|take|stop|retry|hand-in|wish|implement)$/, ([id, what], b) => {
    const old = found(ballots.get(+id), 'The vote')
    const act: Record<string, () => Ballot> = {
      cast: () => cast(+id, b.who, b.pick, b.why), end: () => endRound(+id), take: () => takeNow(+id, Number(b.pick)), stop: () => stopVote(+id), retry: () => retryVote(+id),
      'hand-in': () => handIn(+id, b.who, b), wish: () => wish(+id, b.who, b.text), implement: () => { ballots.save({ ...old, implement: !!b.implement }); return ballots.get(+id)! },
    }
    try { return aboutVote(act[what]()) } catch (e) { throw new Bad((e as Error).message) }
  }],
  ['GET', /^\/api\/directions$/, () => ({ reviews: directions.all().map(aboutDirection).map(({ sources, trials, ways, ...d }) => ({ ...d, ways: ways.map(({ id, title }) => ({ id, title })) })), ready: projects.all().map(readiness) })],
  ['GET', /^\/api\/directions\/(\d+)$/, ([id]) => aboutDirection(found(directions.get(+id), 'The review'))],
  ['POST', /^\/api\/projects\/([\w-]+)\/direction$/, ([id], b) => {
    const p = found(projects.get(id), 'The project')
    if (b.later) { projects.update(id, { config: { directionLater: Date.now() } }); return { ok: true } }
    try { return aboutDirection(startReview(p, b.people)) } catch (e) { throw new Bad((e as Error).message) }
  }],
  ['POST', /^\/api\/directions\/(\d+)\/(go|stop|anyway|skip|choose|drop|step)$/, ([id, what], b) => {
    found(directions.get(+id), 'The review')
    const act: Record<string, () => unknown> = {
      go: () => goOn(+id), stop: () => { const job = stopReview(+id); if (job) cancel(job) }, anyway: () => showAnyway(+id), skip: () => skipPart(+id),
      choose: () => choose(+id, Number(b.way)), drop: () => dropCourse(+id), step: () => sayStep(+id, Number(b.at), b.yes === true),
    }
    try { act[what]() } catch (e) { throw new Bad((e as Error).message) }
    return aboutDirection(directions.get(+id)!)
  }],
  ['POST', /^\/api\/connections$/, async (_, b) => { try { return await addConnection(b) } catch (e) { throw new Bad((e as Error).message) } }],
  ['DELETE', /^\/api\/connections\/([\w-]+)$/, async ([id]) => { await removeConnection(id); return { ok: true } }],
  ['POST', /^\/api\/connections\/([\w-]+)\/test$/, async ([id]) => { try { await send(id, 'Wurstcase', 'This is a test message. The connection works.') } catch (e) { throw new Bad((e as Error).message) } return { ok: true, to: placeName(id) } }],
  ['GET', /^\/api\/notifications$/, async () => ({ allowed: await allowed() })],
  ['POST', /^\/api\/notifications\/ask$/, async () => ({ allowed: await ask() })],
  ['POST', /^\/api\/notifications\/settings$/, async () => { await openSettings(); return { ok: true } }],
  ['POST', /^\/api\/sources$/, async (_, b) => { try { return await addFeed(b) } catch (e) { throw new Bad((e as Error).message) } }],
  ['DELETE', /^\/api\/sources\/([\w-]+)$/, async ([id]) => { await removeFeed(id); return { ok: true } }],
  ['POST', /^\/api\/projects\/([\w-]+)\/intake$/, ([id], b) => {
    found(projects.get(id), 'The project')
    const set = cleanSet({ type: 'job', kind: 'intake' }, { feed: b.feed, filter: b.filter, product: b.product, most: b.most })
    return enqueue(id, 'intake', 'manual', { ...(set && { set }) })
  }],
  // For the form on the page, and for scripts on this computer that have something to hand in.
  ['POST', /^\/api\/projects\/([\w-]+)\/items$/, ([id], b) => {
    found(projects.get(id), 'The project')
    const hand = !Array.isArray(b.items), rows = (hand ? [b] : b.items).slice(0, 100).filter((r: any) => r && typeof r === 'object').map((r: any) => ({ ...fromAnything(r), ...(WORK.some(k => k[0] === r.kind) && { kind: r.kind }) }))
    const key = `${Date.now()}`, name = String(b.source ?? '').trim().slice(0, 40), mine = hand && !name
    const got = takeIn(id, 0, { feed: null, type: mine ? 'hand' : 'list', name: mine ? 'You' : name || 'Another tool' }, hand ? rows.map((r: any) => ({ ...r, key })) : rows)
    if (!got.length) throw new Bad('Give it a title')
    if (mine) findings.setStatus(got[0].id, 'accepted')
    mergeSame(id)
    return { items: got }
  }],
  ['PATCH', /^\/api\/settings$/, (_, b) => {
    const s = settings.get(), n = (v: unknown, lo: number, hi: number, d: number) => Number.isFinite(Number(v)) && v !== undefined ? Math.max(lo, Math.min(hi, Number(v))) : d
    const voters = Array.isArray(b.voters) ? b.voters.slice(0, 12).flatMap((v: any) => { const name = String(v?.name ?? '').trim().slice(0, 40); return name ? [{ id: slug(String(v.id || name)) || 'someone', name }] : [] }) : s.voters
    if (!voters.length || new Set(voters.map((v: any) => v.id)).size !== voters.length) throw new Bad('Every voter needs a different name, and there has to be at least one')
    const to = b.alerts?.to === 'mac' || s.connections.some(c => c.id === b.alerts?.to) ? b.alerts.to : s.alerts.to, on = (k: 'asking' | 'failed' | 'vote') => typeof b.alerts?.[k] === 'boolean' ? b.alerts[k] : s.alerts[k]
    let own: ReturnType<typeof setupPatch>
    try { own = setupPatch(b, s) } catch (e) { throw new Bad((e as Error).message) }
    settings.set({ ...own, voters, alerts: { asking: on('asking'), failed: on('failed'), vote: on('vote'), to }, concurrency: Math.round(n(b.concurrency, 1, 4, s.concurrency)), maxCostPerRun: n(b.maxCostPerRun, 0.2, 25, s.maxCostPerRun), weeklyUsageLimit: n(b.weeklyUsageLimit, 0.05, 1, s.weeklyUsageLimit), schedulerOn: typeof b.schedulerOn === 'boolean' ? b.schedulerOn : s.schedulerOn })
    return settings.get()
  }],
  /** What the pickers of a step offer from the project's own tools. A tool that does not answer offers nothing. */
  ['GET', /^\/api\/projects\/([\w-]+)\/ideas$/, async ([id]) => {
    const p = found(projects.get(id), 'The project'), nothing = () => [] as string[]
    const [labels, states] = await Promise.all([canFix(p) ? githubLabels(p).catch(nothing) : [], p.config.linearTeamId && await linear.getKey() ? linear.openStates(p.config.linearTeamId).catch(nothing) : []])
    return { labels, states }
  }],
  ['GET', /^\/api\/models$/, async () => { const [claude, codex] = await Promise.all([modelsOf('claude'), modelsOf('codex')]); return { claude, codex } }],
  ['GET', /^\/api\/linear$/, async () => (await linear.getKey()) ? { connected: true, signedIn: await signedIn(), ...await linear.workspace().catch(e => ({ error: e.message, teams: [] })) } : { connected: false, teams: [], ...(!LINEAR_CLIENT && { newApp: NEW_APP, callback: CALLBACK }) }],
  ['POST', /^\/api\/linear$/, async (_, b) => ({ connected: true, ...await linear.connect(String(b.key ?? '').trim()) })],
  ['DELETE', /^\/api\/linear$/, async () => { await linear.disconnect(); return { connected: false, teams: [] } }],
  ['POST', /^\/api\/linear\/sign-in$/, (_, b) => startLinear(String(b.client ?? ''))],
  ['GET', /^\/api\/github$/, () => github()],
  ['POST', /^\/api\/github\/sign-in$/, () => signInGithub()],
  ['DELETE', /^\/api\/github\/sign-in$/, () => { cancelGithub(); return {} }],
  ['POST', /^\/api\/linear\/projects$/, (_, b) => linear.createProject(String(b.name), String(b.teamId))],
]

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json' }
function file(res: ServerResponse, path: string, cache = 'no-cache') {
  res.writeHead(200, { 'content-type': MIME[extname(path)] ?? 'application/octet-stream', 'cache-control': cache, 'x-content-type-options': 'nosniff' })
  createReadStream(path).pipe(res)
}
const readBody = async (req: IncomingMessage, most: number) => {
  let s = ''
  for await (const c of req) { s += c; if (s.length > most) throw new Bad('Too large', 413) }
  try { return s ? JSON.parse(s) : {} } catch { throw new Bad('The request is not valid JSON') }
}

/** This server can start programs, so it answers only pages it served itself, on this computer. */
export function isLocal(req: Pick<IncomingMessage, 'headers' | 'method'>, port: number) {
  const hosts = [`localhost:${port}`, `127.0.0.1:${port}`]
  if (!hosts.includes(req.headers.host ?? '')) return false
  const { origin } = req.headers
  if (origin && !hosts.some(h => origin === `http://${h}`)) return false
  return req.method === 'GET' || req.headers['content-type'] === 'application/json'
}

export const server = createServer(async (req, res) => {
  const json = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
  try {
    if (!isLocal(req, PORT)) return json(403, { error: 'Only the factory page on this computer can use this address' })
    const path = decodeURIComponent(new URL(req.url!, 'http://x').pathname)
    if (path === '/api/live') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' }); res.write(': hello\n\n')
      const send = (e: object) => res.write(`data: ${JSON.stringify(e)}\n\n`)
      const beat = setInterval(() => res.write(': beat\n\n'), 25_000)
      bus.on('change', send); req.on('close', () => { bus.off('change', send); clearInterval(beat) })
      return
    }
    if (path === '/oauth/linear') {
      const said = await finishLinear(new URL(req.url!, 'http://x').searchParams).then(() => '', (e: Error) => e.message)
      if (!said) { res.writeHead(302, { location: '/#/settings/connections', 'cache-control': 'no-store' }); return void res.end() }
      res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
      return void res.end(`${said}\n\nGo back to http://localhost:${PORT}/#/settings/connections`)
    }
    const icon = /^\/api\/projects\/([\w-]+)\/icon$/.exec(path)
    if (icon) { const pr = projects.get(icon[1]), f = pr && iconPath(pr); if (!f) return json(404, { error: 'No logo' }); res.setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox"); return file(res, f, 'max-age=3600') }
    const design = /^\/api\/votes\/(\d+)\/(\d+\.(?:html|png|jpg|webp))$/.exec(path)
    if (design) {
      const p = join(ballotDir(+design[1]), design[2])
      if (!existsSync(p)) return json(404, { error: 'No such design' })
      // Drawn by an agent, so it gets no scripts, no network and no access to this page.
      res.setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox")
      return file(res, p)
    }
    const screen = /^\/api\/directions\/(\d+)\/(\d+)\/(\d+\.html)$/.exec(path)
    if (screen) {
      const p = join(screensDir(+screen[1]), screen[2], screen[3])
      if (!existsSync(p)) return json(404, { error: 'No such screen' })
      res.setHeader('content-security-policy', SCREEN_RULES)
      return file(res, p)
    }
    const shot = /^\/api\/shots\/(\d+)\/((?:ref-)?\d+\.jpg)$/.exec(path)
    if (shot) { const p = join(DATA_DIR, 'shots', shot[1], shot[2]); return existsSync(p) ? file(res, p, 'max-age=86400') : json(404, { error: 'No such picture' }) }
    if (path.startsWith('/api/')) {
      for (const [method, re, handler] of routes) { const m = method === req.method && re.exec(path); if (m) return json(200, await handler(m.slice(1), method === 'GET' ? {} : await readBody(req, path.endsWith('/hand-in') ? 1.2e7 : 1e6))) }
      return json(404, { error: 'Not found' })
    }
    const dist = join(ROOT, 'dist'), p = normalize(join(dist, path))
    if (p.startsWith(dist) && existsSync(p) && statSync(p).isFile()) return file(res, p, path.startsWith('/assets/') ? 'max-age=31536000' : 'no-cache')
    if (existsSync(join(dist, 'index.html'))) return file(res, join(dist, 'index.html'))
    json(503, { error: 'The page is not built yet. Run: npm run build' })
  } catch (e) { json(e instanceof Bad ? e.status : 500, { error: (e as Error).message }) }
})

if (import.meta.main) {
  const quit = () => { cancelAll(); cancelGithub(); server.close(); setTimeout(() => process.exit(0), 1500) }
  process.on('SIGINT', quit); process.on('SIGTERM', quit)
  server.on('error', e => { console.error((e as NodeJS.ErrnoException).code === 'EADDRINUSE' ? `Port ${PORT} is in use. Is the factory already running? Otherwise set FACTORY_PORT.` : e); process.exit(1) })
  server.listen(PORT, '127.0.0.1', () => { startScheduler(); void lookAtUsage(); console.log(`Wurstcase: http://localhost:${PORT}\nIts data: ${DATA_DIR}`) })
}
