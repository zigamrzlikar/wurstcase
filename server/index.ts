#!/usr/bin/env node
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { DATA_DIR, LINEAR_CLIENT, PORT, ROOT } from './config.ts'
import { inUse, lookAtUsage, modelsOf } from './agents/index.ts'
import { getChromium } from './chromium.ts'
import { keptOut, knowledgeDir } from './places.ts'
import { setup, setupPatch } from './setup.ts'
import { dropKey, painting, storeKey } from './render.ts'
import { vault } from './vault.ts'
import { as, may, people, type Person, type Right } from './people.ts'
export { isLocal } from './people.ts'
import { local, useEdition } from './edition.ts'
import { files } from './workshop.ts'
import { LOCAL, onThisComputer } from './scope.ts'
import { afterwards, atomic, ballots, bus, decisions, defaultConfig, desks, directions, findings, flows, pains, pieces, projects, runs, settings } from './db.ts'
import { cleanSet } from './fields.ts'
import { isMarketing, MARKETING_KINDS, type MarketingKind } from './marketing.ts'
import { byHook, MARKET, rank, readingsLeft, unreadOf, waitingFor } from './marketing-rules.ts'
import * as marketing from './pieces.ts'
import { cameFrom, inBacklog, isTaken, lookAlike, ranked, ROUND, standing } from './backlog.ts'
import { mergeAll, mergeSame } from './merge.ts'
import { isMilestone, MILESTONES, PACES } from './milestones.ts'
import { isTeam } from './teams.ts'
import { planWaits } from './plan.ts'
import { approve, build } from './propose.ts'
import { save } from './items.ts'
import { choose as chooseRival, MOST_KEPT, readRival } from './rivals.ts'
import { coreOf, isEarly, PHASES } from './early.ts'
import { askPictures as reviewPictures, canSkip, choose, dropCourse, goOn, hintOf, readiness, sayStep, SCREEN_RULES, showAnyway, skipPart, startReview, stopReview } from './direction.ts'
import { bundleFor, detectDev, discover, findRepos, repoKey } from './discover.ts'
import { isProven, level, topFive } from './evidence.ts'
import { answer, cancelFlow, retryFlow, runStep, startFlow, suggested, suitsOf } from './flows.ts'
import { canFix, githubLabels } from './github.ts'
import { changesIn, namesIn, pullsError } from './pulls.ts'
import { nextOf, stuckBecause, todoOf, type Next } from './next.ts'
import { iconPath } from './icon.ts'
import { addConnection, placeName, removeConnection, send } from './notify.ts'
import { askPictures as votePictures, cast, endRound, handIn, retryVote, startVote, stopVote, takeNow, wish } from './vote.ts'
import { addFeed, BUILT_IN, FEEDS, fromAnything, removeFeed, takeIn } from './intake.ts'
import { openThread, shown } from './threads.ts'
import { VISUAL, waitsForYou } from './work.ts'
import { crewFor } from './agents/crew.ts'
import { stageOf } from './stage.ts'
import { slug } from './knowledge.ts'
import { allowed, ask, openSettings } from './mac-desktop.ts'
import * as linear from './linear.ts'
import { CALLBACK, cancelGithub, finishLinear, github, NEW_APP, signedIn, signInGithub, startLinear } from './signin.ts'
import { cancel, cancelAll, cancelProject, enqueue, holdNow, linearError, rounds, startPersonas, startScheduler } from './queue.ts'
import { tierFor, tiersOf } from './testbeds/index.ts'
import { planOf } from './rounds.ts'
import { SHAPES, STATUSES } from './weekly.ts'
import type { Again, Ballot, Direction, When, Finding, Flow, Guest, ItemKind, Project, ProjectConfig, Run, RunKind, Workflow } from './types.ts'
import { check, checkPlaces, ITEMS, JOBS, OWN, WORK } from './workflow.ts'
import { filterEach, flatEach, mapEach, someEach } from './each.ts'

class Bad extends Error { status: number; constructor(message: string, status = 400) { super(message); this.status = status } }
const found = <T,>(v: T | null, what: string): T => { if (!v) throw new Bad(`${what} was not found`, 404); return v }

const light = <T extends { output: unknown }>(r: T | null) => r && { ...r, output: null }
const KINDS = (Object.keys(JOBS) as RunKind[]).filter(k => !OWN.has(k))
/** Steps whose results belong to the step itself, not to the project. */
const ofStep = (s: { type: string; kind?: RunKind }) => s.type !== 'wait' && (s.type !== 'job' || OWN.has(s.kind!))

function marketingGist(kind: MarketingKind, o: any, n: (k: number, one: string, more?: string) => string): string | null {
  if (o.nothing) return 'Nothing to do'
  switch (kind) {
    case 'm-market': return o.choose ? 'Choose one of three markets' : `${MARKET[o.verdict as 'go']}${o.score === null ? '' : `, ${o.score} of 100`}`
    case 'm-landing': { const bad = o.pieces.filter((p: any) => p.stops).length; return bad ? `${bad} held` : `${n(o.pieces.length, 'page')} checked` }
    case 'm-policy': { const bad = o.pieces.reduce((k: number, p: any) => k + p.findings.length, 0); return bad ? n(bad, 'possible problem') : `${n(o.pieces.length, 'ad')} checked` }
    case 'm-brief': return n(o.claims.length, 'proven claim')
    case 'm-words': return n(o.complaints.length, 'problem')
    case 'm-viewers': return n(o.viewers.length, 'viewer')
    case 'm-platforms': return n(o.platforms.length, 'platform')
    case 'm-watch': return o.first ? 'First look' : n(o.changes.length, 'change')
    case 'm-ads': { const bad = o.looked.filter((l: any) => l.result === 'unreadable').length; return `${n(o.ads.length, 'ad')}${bad ? `, ${bad} not readable` : ''}` }
    case 'm-signals': return n(o.signals.length, 'signal')
    case 'm-teardown': return `${n(o.teardowns.length, 'teardown')}, ${n(o.patterns.length, 'pattern')}`
    case 'm-answers': return `Named in ${o.us} of ${o.questions.length}`
    case 'm-strategy': return o.proposal === null ? 'Still holds' : 'One proposal'
    case 'm-ideas': return n(o.ideas.length, 'idea')
    case 'm-formats': return o.recommended === null ? 'No paid ads yet' : o.formats[o.recommended].format
    case 'm-hooks': return n(o.hooks.length, 'hook')
    case 'm-visuals': return n(o.briefs.length, 'brief')
    case 'm-publish': return `${n(o.ready.length, 'piece')} ready to post`
    case 'm-results': return `${n(o.rows.length, 'piece')}, ${n(o.winners.length, 'winner')}`
    case 'm-tests': case 'm-moments': return n(o.proposals.length, 'proposal')
    case 'm-replies': return n(o.replies.length, 'reply', 'replies')
    case 'm-people': return n(o.questions.length, 'question')
    case 'm-own': return o.question ? 'Has a question for you' : o.title
    case 'm-facts': { const bad = o.pieces.reduce((k: number, p: any) => k + p.claims.filter((x: any) => x.result === 'wrong').length, 0); return bad ? `${bad} wrong` : `${n(o.pieces.length, 'piece')} checked` }
    default: return o.changed ? 'One piece changed' : n(o.pieces.length, 'piece')
  }
}
/** What a job came back with, in a few words. */
function gist(r: Run | null): string | null {
  const o = r?.output, n = (k: number, one: string, more = `${one}s`) => `${k.toLocaleString('en')} ${k === 1 ? one : more}`
  if (!r || r.status !== 'done' || !o) return null
  if (isMarketing(r.kind)) return marketingGist(r.kind, o, n)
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
    case 'direction': return ({ judge: 'Gave its verdict', ways: 'Proposed directions', draw: 'Drew one direction', try: 'A persona tried the task', argue: 'Argued against the favourite', split: 'Split the way there into steps', pictures: 'Made realistic pictures' } as Record<string, string>)[o.did] ?? null
    default: return null
  }
}
/** Jobs for a list: without their reports, with what they led to. */
async function listed(rs: Run[]) { const found = await findings.perRun(); return await mapEach(rs, async r => ({ ...light(r)!, gist: gist(r), found: found[r.id] ?? 0, about: r.params.findingId ? (await findings.get(r.params.findingId))?.title ?? null : null })) }
/** Where the work stands. The steps are only named, the page knows the rest from the project. */
const progress = (f: Flow | null) => f && { id: f.id, projectId: f.projectId, status: f.status, trigger: f.trigger, state: f.state, createdAt: f.createdAt, finishedAt: f.finishedAt, titles: Object.fromEntries(f.workflow.steps.map(s => [s.id, s.title])) }

/** Findings as the page needs them, with the fix or retest that is under way. */
async function withWork(list: Finding[]): Promise<Finding[]> {
  const jobs = (await runs.active()).filter(r => ITEMS.has(r.kind))
  const votes = new Map<number, Finding['ballot']>()
  for (const b of await ballots.all()) if (b.status !== 'stopped' && !votes.has(b.findingId)) votes.set(b.findingId, { id: b.id, status: b.status, title: b.status === 'decided' ? b.candidates.find(c => c.id === b.champion)?.title ?? null : null })
  return list.map(f => { const r = jobs.find(j => j.params.findingId === f.id), ballot = votes.get(f.id); return { ...f, ...(ballot && { ballot }), ...(r && { working: { runId: r.id, kind: r.kind as ItemKind, status: r.status } }) } })
}

/** The job that adds pictures to something already drawn. */
const paintingNow = async (kind: 'vote' | 'direction', of: 'ballot' | 'review', id: number) => { const r = (await runs.active()).find(x => x.kind === kind && x.params.pictures && x.params[of] === id); return r ? { id: r.id, status: r.status, lastEvent: await runs.lastEvent(r.id) } : null }
/** A vote with what the page needs around it. */
async function aboutVote(b: Ballot) {
  const f = await findings.get(b.findingId), drawing = b.status === 'making' ? (await runs.active()).find(r => r.kind === 'vote' && r.params.ballot === b.id && !r.params.pictures) : null
  return { ...b, project: (await projects.get(b.projectId))?.name ?? '', finding: f && (await withWork([f]))[0], drawing: drawing ? { id: drawing.id, status: drawing.status, lastEvent: await runs.lastEvent(drawing.id) } : null, painting: await paintingNow('vote', 'ballot', b.id) }
}
/** Votes that wait for somebody, for the page's own bar. */
const votesNow = async (projectId: string) => mapEach((await ballots.all()).filter(b => b.projectId === projectId && ['making', 'open', 'stuck'].includes(b.status)), async b => ({ id: b.id, projectId: b.projectId, step: b.step, status: b.status, title: (await findings.get(b.findingId))?.title ?? '', at: b.createdAt, voted: b.rounds.at(-1)?.winner === null ? b.rounds.at(-1)!.votes.map(v => v.who) : [] }))

/** A direction review with what the page needs around it. */
async function aboutDirection(d: Direction) {
  const job = d.status === 'working' ? (await runs.active()).find(r => r.kind === 'direction' && r.params.review === d.id && !r.params.pictures) : null
  return { ...d, project: (await projects.get(d.projectId))?.name ?? '', current: (await projects.get(d.projectId))?.config.direction?.id === d.id, canSkip: canSkip(d), job: job ? { id: job.id, status: job.status, part: job.params.part, lastEvent: await runs.lastEvent(job.id) } : null, painting: await paintingNow('direction', 'review', d.id) }
}
/** The newest review of a project in short, and why a new one may be worth it. */
async function courseNow(p: Project) { const d = await directions.latest(p.id); return { review: d && { id: d.id, status: d.status, headline: d.view?.headline ?? null, call: d.view?.call ?? null, at: d.createdAt }, hint: await hintOf(p, d) } }

async function visit(projectId: string, personaId: string) {
  const last = await runs.latest(projectId, 'persona', { personaId, status: 'done' })
  return {
    personaId, run: light(await runs.latest(projectId, 'persona', { personaId })),
    outcome: last?.output?.outcome ?? null, story: last?.output?.story?.slice(0, 160) ?? null,
    shot: last && existsSync(join(DATA_DIR, 'shots', String(last.id), '1.jpg')) ? last.id : null,
  }
}

/** The people somebody brought in during the newest visits, with the visit of each. */
const guestsOf = (p: Project) => flatEach(p.config.personas, async x => {
  const host = await runs.latest(p.id, 'persona', { personaId: x.id, status: 'done' })
  return await mapEach(((host?.output?.guests ?? []) as Guest[]), async g => ({ ...g, for: x.id, visit: await visit(p.id, g.who.id) }))
})

/** A plan is made in the step that builds. */
const stepKind = (r: Run) => r.kind === 'propose' ? 'fix' : r.kind
/** Who works on which finding in each step that has an agent for every one of them: this time, and what was started by hand meanwhile. */
async function seatsOf(p: Project, workflow: Workflow, flow: Flow | null) {
  const steps = workflow.steps.filter(s => ITEMS.has(s.kind!)), active = (await runs.active()).filter(r => r.projectId === p.id && ITEMS.has(r.kind) && !steps.some(s => s.id === r.params.step))
  return Object.fromEntries((await mapEach(steps, async s => {
    const mine = flow ? await flatEach((flow.state[s.id]?.runs ?? []), async id => await runs.get(id) ?? []) : [], extra = active.filter(r => steps.find(x => x.kind === stepKind(r)) === s)
    // The newest try of each finding.
    const all = [...new Map([...mine, ...extra].sort((a, b) => a.id - b.id).map(r => [r.params.findingId, r])).values()]
    return [s.id, await mapEach(all, seat)] as const
  })).concat([['+now', await mapEach(active.filter(r => !steps.some(s => s.kind === stepKind(r))), seat)]]).filter(x => x[1].length))
}
const seat = async (r: Run) => {
  const t = r.threads.at(-1), f = await findings.get(r.params.findingId!), who = t ?? crewFor(await settings.get(), true, r.params.set)
  return { run: r.id, projectId: r.projectId, kind: r.kind, step: r.params.step ?? null, status: r.status, findingId: r.params.findingId!, title: f?.title ?? 'A finding that was removed', agent: who.agent, model: who.model, effort: who.effort, startedAt: r.startedAt, finishedAt: r.finishedAt, createdAt: r.createdAt, cost: r.cost, says: r.status === 'running' ? await runs.lastEvent(r.id) : r.status === 'failed' ? r.error : gist(r) }
}
/** Where everything that may be built stands. A finding is in one place only. */
async function building(all: Finding[]) {
  const busy = new Set((await runs.active()).filter(r => ITEMS.has(r.kind)).map(r => r.params.findingId)), out = { asked: 0, ready: 0, plan: 0, going: 0, review: 0, merged: 0 }
  for (const f of all) { const at = stageOf(f, busy.has(f.id), await waitsForYou(f)); if (at) out[at]++ }
  return out
}

/** Why the newest plan for a finding was not made, if that is how it ended. */
const planFailed = async (f: Finding) => { if (f.fix || f.work?.plan || f.status !== 'accepted') return null; const r = (await runs.forFinding(f.id)).find(x => x.kind === 'propose'); return r?.status === 'failed' ? r.error ?? 'The plan was not finished' : null }
const busyNow = async () => new Set((await runs.active()).filter(r => ITEMS.has(r.kind)).map(r => r.params.findingId))
/** The findings part of the first page. What waits inside a workflow, a vote or a review the page knows from the project. */
async function next(): Promise<Next> {
  const busy = await busyNow(), all = await findings.all(), todo = await flatEach(all, async f => todoOf(f, busy.has(f.id), await waitsForYou(f), await planFailed(f)) ?? []), voting = (await ballots.all()).filter(b => ['making', 'open', 'stuck'].includes(b.status)).map(b => b.findingId)
  const each = (await projects.all()).map(p => ({ p, own: all.filter(f => f.projectId === p.id) })), named = new Map(each.flatMap(x => [...namesIn(x.p, x.own)]))
  return { todo, changes: each.flatMap(x => changesIn(x.p, x.own)), pullsError: pullsError(), ...nextOf(all, new Set([...todo.map(t => t.id), ...voting, ...busy].filter(id => id !== undefined)), named) }
}
/** How much you wanted built and is not being built, because it failed. */
const stuckIn = async (all: Finding[]) => { const busy = await busyNow(); return (await filterEach(all, async f => stuckBecause(f, stageOf(f, busy.has(f.id), await waitsForYou(f)), await planFailed(f)))).length }

/** What waits to be built from each source, and how much of it nobody said yes to. */
async function perSource(all: Finding[]) {
  const out: Record<string, { all: number; asked: number }> = {}
  for (const f of all) if (inBacklog(f)) for (const k of cameFrom(f)) { const x = out[k] ??= { all: 0, asked: 0 }; x.all++; if (await waitsForYou(f)) x.asked++ }
  return out
}

async function overview(p: Project) {
  const analysis = (await runs.latest(p.id, 'analyse', { status: 'done' }))?.output
  const all = await findings.forProject(p.id), open = all.filter(f => f.status === 'new' && !f.later), fresh = p.config.evidence ? open.filter(f => f.core || isProven(f)) : open
  const done = async (k: RunKind) => (await runs.latest(p.id, k, { status: 'done' }))?.output
  const visits = (await mapEach(p.config.personas, async x => ({ device: x.device, run: (await visit(p.id, x.id)).shot }))).filter(v => v.run)
  const best = visits.find(v => v.device === 'desktop') ?? visits[0]
  const plan = await done('plan'), rivals = await done('competitors'), index = await done('index'), docs = await done('document')
  const tiers = tiersOf(p), heard = await pains.forProject(p.id), ideal = await suggested(p), workflow = p.config.workflow ?? ideal.workflow
  return {
    ...p,
    /** The steps this project goes through, and why they were suggested. Null when you made it your own. */
    workflow, why: p.config.workflow ? null : ideal.why, suits: await suitsOf(p), flow: progress(await flows.latest(p.id)), votes: await votesNow(p.id), course: await courseNow(p),
    seats: await seatsOf(p, workflow, await flows.latest(p.id)), build: await building(all), stuck: await stuckIn(all), pulls: changesIn(p, all).filter(c => !c.draft).length, backlog: await building(all.filter(f => isTaken(f, p.config.skips))), sources: await perSource(all),
    asks: Object.fromEntries(await mapEach(workflow.steps.filter(ofStep), async s => { const r = await runs.latest(p.id, s.type === 'job' ? s.kind! : s.type as RunKind, { step: s.id }); return [s.id, r && { ...light(r)!, gist: gist(r) }] })),
    /** Accounts personas can sign in with, and the one each of them uses unless you pick another. */
    tiers, signsInAs: Object.fromEntries(p.config.personas.map((x, i) => [x.id, tierFor(tiers, x.tier, i)?.id ?? null])),
    oneLiner: analysis?.oneLiner ?? null, stage: analysis?.stage ?? null, surface: analysis?.surface ?? null, readiness: analysis?.readiness?.score ?? null,
    /** Still building its core: then that is what counts, and not how close a launch is. */
    early: !!analysis && isEarly(analysis, p.config.phase), core: coreOf(analysis),
    stages: Object.fromEntries(await mapEach(KINDS, async k => [k, light(await runs.latest(p.id, k))])),
    personaRuns: await mapEach(p.config.personas, async x => visit(p.id, x.id)), guests: await guestsOf(p),
    hasIcon: !!iconPath(p), canFix: canFix(p),
    cover: best ?? null,
    /** A line of real content for each step, so the canvas says something before you open it. */
    peek: {
      index: index ? `${index.repos.reduce((n: number, r: any) => n + r.files, 0).toLocaleString('en')} files, ${index.repos[0].languages[0]?.name ?? 'mixed'}` : null,
      features: analysis ? ['working', 'partial', 'stub'].map(s => analysis.features.filter((f: any) => f.state === s).length) : null,
      document: docs ? `${docs.markdown.split(/\s+/).length.toLocaleString('en')} words` : null,
      phases: plan?.phases.map((x: any) => ({ name: x.name, tasks: x.tasks.length })) ?? null,
      rivals: rivals?.competitors.map((x: any) => x.name) ?? null,
      visual: gist(await runs.latest(p.id, 'visual', { status: 'done' })), ux: gist(await runs.latest(p.id, 'ux', { status: 'done' })),
      missing: gist(await runs.latest(p.id, 'core', { status: 'done' })),
      complaints: heard.length ? { problems: heard.length, people: heard.reduce((n, x) => n + x.people, 0) } : null,
      unchecked: open.filter(f => level(f) === 'unchecked').length,
      severity: ['high', 'medium', 'low'].map(s => fresh.filter(f => f.severity === s).length),
    },
    /** What its marketing waits for from you. A project you left out of marketing asks for nothing. */
    marketing: p.config.again.status === 'excluded' ? [] : waitingFor({ desk: await desks.get(p.id), pieces: await pieces.forProject(p.id), question: (await done('m-own'))?.question ?? null }),
    counts: { new: fresh.length, later: all.filter(f => f.later).length, accepted: all.filter(f => f.status === 'accepted').length, inLinear: all.filter(f => f.linearIdentifier).length, done: all.filter(f => f.linearDone).length },
  }
}

/** Says what is wrong as an answer, not as a crash. */
const told = async <T,>(fn: () => Promise<T>): Promise<T> => { try { return await fn() } catch (e) { throw new Bad((e as Error).message) } }
/** Everything about the marketing of one project: what you wrote and answered, its pieces, and the newest result of each step. */
async function marketingOf(id: string, /** Only what a page about all projects shows. */ short?: readonly MarketingKind[]) {
  const all = await pieces.forProject(id), r = rank(all, p => p.pattern)
  const p = (await projects.get(id))!
  return { id, words: (await pains.forProject(id)), again: p.config.again, days: (await settings.get()).days, plan: await planOf(p, gist), desk: await desks.get(id), address: await marketing.addressOf(id), decisions: await decisions.forProject(id, 200), pieces: all.map(p => ({ ...p, readingsLeft: readingsLeft(p) })), ranking: { ...r, hooks: byHook(r.rows) }, outputs: Object.fromEntries(await mapEach(MARKETING_KINDS, async k => { const x = await runs.latest(id, k, { status: 'done' }); return [k, x && { ...x, gist: gist(x), ...(short && !short.includes(k) && { output: { unread: unreadOf(x.output) } }) }] })), last: Object.fromEntries(await mapEach(MARKETING_KINDS, async k => { const x = await runs.latest(id, k); return [k, light(x)] })), active: (await runs.active()).filter(x => x.projectId === id && isMarketing(x.kind)).map(light) }
}

const SHOWN = ['m-teardown', 'm-platforms', 'm-brief', 'm-ads', 'm-signals', 'm-hooks', 'm-words', 'm-watch', 'm-tests', 'm-drafts', 'm-answers', 'm-own'] as const

async function state() {
  const s = await settings.get(), usage = await settings.usage()
  return { projects: await mapEach(await projects.all(), overview), settings: s, usage, usages: await mapEach(await inUse(), async id => ({ id, ...await settings.usage(id) })), hold: await holdNow(), secretsIn: vault().place, feedTypes: FEEDS, builtIn: BUILT_IN, knowledge: await knowledgeDir(), active: await mapEach(await runs.active(), async r => ({ ...light(r)!, lastEvent: r.status === 'running' ? await runs.lastEvent(r.id) : null })), linearError: linearError() }
}

const enrolled = async () => new Map((await projects.all()).flatMap(p => p.repos.map(r => [repoKey(r.path), p.name] as const)))

async function enrol(body: any): Promise<Project> {
  const known = new Map((await findRepos()).map(r => [r.path, r]))
  const repos = (Array.isArray(body.repos) ? body.repos : []).map((p: string) => known.get(p)).filter(Boolean)
  if (!body.name?.trim() || !repos.length) throw new Bad('Choose a name and at least one repository from your project folders')
  const taken = await enrolled()
  for (const repo of repos) {
    const owner = taken.get(repoKey(repo.path))
    if (owner) throw new Bad(`${owner} already includes one of these repositories`)
  }
  let id = slug(body.name); while (await projects.get(id)) id += '-2'
  const existing = (await mapEach(repos, async (r: any) => bundleFor(r.name))).find(Boolean) ?? null
  const bundle = existing ?? (body.createBundle && await knowledgeDir() && !await someEach(repos, async (r: any) => keptOut(r.name)) ? slug(body.name) : null)
  await projects.insert({ id, name: body.name.trim(), repos, paused: false, createdAt: Date.now(), config: { ...defaultConfig(), bundle, ...detectDev(repos), ...cleanConfig({ source: body.source, url: body.url }) } })
  // With several projects at once you may want to start them one by one.
  if (body.start !== false) await startFlow(id, 'enrolment')
  return (await projects.get(id))!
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
  if (PACES.includes(c?.pace)) out.pace = c.pace
  if (c?.targets && typeof c.targets === 'object') out.targets = Object.fromEntries(MILESTONES.flatMap(({ id }) => { const d = c.targets[id]; if (!d) return []; if (!/^\d{4}-\d\d-\d\d$/.test(d) || Number.isNaN(Date.parse(d))) throw new Bad('That is not a day'); return [[id, d]] }))
  if (c?.schedule) { const d = (v: unknown) => Math.max(0, Math.min(365, Math.round(Number(v) || 0))); out.schedule = { refresh: d(c.schedule.refresh), persona: d(c.schedule.persona), competitors: d(c.schedule.competitors), complaints: d(c.schedule.complaints ?? 30) } }
  if (Array.isArray(c?.personas)) out.personas = c.personas.slice(0, 12).map((p: any) => ({ id: slug(p.id || p.name), name: String(p.name), role: String(p.role), goal: String(p.goal), context: String(p.context ?? ''), device: p.device === 'mobile' ? 'mobile' : 'desktop', patience: ['low', 'medium', 'high'].includes(p.patience) ? p.patience : 'medium', ...(typeof p.tier === 'string' && p.tier ? { tier: slug(p.tier) } : {}), ...(Array.isArray(p.pains) && p.pains.length ? { pains: p.pains.slice(0, 5).map((x: unknown) => slug(String(x))) } : {}) }))
  return out
}

type Handler = (m: string[], body: any) => unknown
/** What needs an admin. Anything else that is not a GET needs somebody who may work here, and a GET somebody who may look. */
const MANAGE = new Set([
  'POST ^\\/api\\/browser$',
  'POST ^\\/api\\/projects$',
  'DELETE ^\\/api\\/projects\\/([\\w-]+)$',
  'POST ^\\/api\\/projects\\/([\\w-]+)\\/marketing\\/proposals\\/(\\d+)$',
  'POST ^\\/api\\/connections$',
  'DELETE ^\\/api\\/connections\\/([\\w-]+)$',
  'POST ^\\/api\\/connections\\/([\\w-]+)\\/test$',
  'POST ^\\/api\\/sources$',
  'DELETE ^\\/api\\/sources\\/([\\w-]+)$',
  'PATCH ^\\/api\\/settings$',
  'POST ^\\/api\\/linear$',
  'DELETE ^\\/api\\/linear$',
  'POST ^\\/api\\/linear\\/sign-in$',
  'POST ^\\/api\\/pictures$',
  'DELETE ^\\/api\\/pictures$',
  'POST ^\\/api\\/github\\/sign-in$',
  'DELETE ^\\/api\\/github\\/sign-in$',
  'POST ^\\/api\\/linear\\/projects$',
])
/** What only makes sense on your own computer: its folders, its programs, the sign-ins they have, and addresses this server would open for whoever names them. */
const HERE = new Set([
  'POST ^\\/api\\/browser$',
  'GET ^\\/api\\/setup$',
  'GET ^\\/api\\/discover$',
  'POST ^\\/api\\/projects$',
  'POST ^\\/api\\/runs\\/(\\d+)\\/open$',
  'GET ^\\/api\\/notifications$',
  'POST ^\\/api\\/notifications\\/ask$',
  'POST ^\\/api\\/notifications\\/settings$',
  'GET ^\\/api\\/models$',
  'POST ^\\/api\\/linear\\/sign-in$',
  'GET ^\\/api\\/github$',
  'POST ^\\/api\\/github\\/sign-in$',
  'DELETE ^\\/api\\/github\\/sign-in$',
  'POST ^\\/api\\/connections$',
  'POST ^\\/api\\/connections\\/([\\w-]+)\\/test$',
  'POST ^\\/api\\/sources$',
])
const named = (method: string, re: RegExp) => `${method} ${re.source}`
export const rightFor = (method: string, re: RegExp): Right => method === 'GET' ? 'read' : MANAGE.has(named(method, re)) ? 'manage' : 'work'
export const routes: [string, RegExp, Handler][] = [
  ['GET', /^\/api\/state$/, state],
  ['GET', /^\/api\/setup$/, async () => setup()],
  ['POST', /^\/api\/browser$/, async () => { await getChromium(); return { ok: true } }],
  ['GET', /^\/api\/discover$/, async () => { const taken = await enrolled(); return (await discover()).filter(c => !c.repos.some(r => taken.has(repoKey(r.path)))) }],
  ['POST', /^\/api\/projects$/, async (_, b) => enrol(b)],
  ['GET', /^\/api\/projects\/([\w-]+)$/, async ([id]) => {
    const p = found(await projects.get(id), 'The project')
    return { ...await overview(p), outputs: Object.fromEntries(await mapEach(KINDS.filter(k => k !== 'persona' && !isMarketing(k)), async k => [k, await runs.latest(id, k, { status: 'done' })])), personaOutputs: (await mapEach([...p.config.personas.map(x => x.id), ...(await guestsOf(p)).map(g => g.who.id)], async personaId => runs.latest(id, 'persona', { personaId, status: 'done' }))).filter(Boolean), findings: await withWork(await findings.forProject(id)), complaints: await pains.forProject(id), top: topFive(await findings.forProject(id)).map(f => f.id), runs: await listed(await runs.forProject(id)), askOutputs: Object.fromEntries(await mapEach((p.config.workflow ?? (await suggested(p)).workflow).steps.filter(s => ofStep(s) && s.type !== 'decide'), async s => [s.id, await runs.latest(id, s.type === 'job' ? s.kind! : 'ask', { step: s.id, status: 'done' })])) }
  }],
  ['PATCH', /^\/api\/projects\/([\w-]+)$/, async ([id], b) => { found(await projects.get(id), 'The project'); const config = cleanConfig(b.config); if (config.devRepo && !found(await projects.get(id), 'The project').repos.some(r => r.path === config.devRepo)) throw new Bad('The command must run in one of the project\'s repositories'); const now = (await projects.update(id, { name: typeof b.name === 'string' && b.name.trim() ? b.name.trim() : undefined, paused: typeof b.paused === 'boolean' ? b.paused : undefined, config }))!; if (config.phase && !isEarly((await runs.latest(id, 'analyse', { status: 'done' }))?.output, config.phase)) await findings.bringAllBack(id); return now }],
  ['POST', /^\/api\/projects\/([\w-]+)\/rivals$/, async ([id], b) => {
    const r = readRival(b), say = b.say === 'in' || b.say === 'out' ? b.say : null
    if (!r) throw new Bad('Type the name or the address of a product')
    return await atomic(async () => {
      const rivals = chooseRival(found(await projects.get(id), 'The project').config.rivals, r, say)
      if (say === 'in' && rivals.filter(x => x.say === 'in').length > MOST_KEPT) throw new Bad(`One run compares at most ${MOST_KEPT} products that you chose. Take one out first.`)
      return await projects.update(id, { config: { rivals } })
    })
  }],
  ['DELETE', /^\/api\/projects\/([\w-]+)$/, async ([id]) => { await cancelProject(id); await projects.remove(id); return { ok: true } }],
  ['POST', /^\/api\/projects\/([\w-]+)\/run$/, async ([id], b) => {
    const p = found(await projects.get(id), 'The project')
    if (b.kind === 'pipeline') return progress(await startFlow(id, 'manual'))
    if (b.step) {
      const step = (p.config.workflow ?? (await suggested(p)).workflow).steps.find(s => s.id === b.step)
      if (!step || step.type === 'decide' || step.type === 'wait') throw new Bad('This step cannot run on its own')
      if (step.kind && (step.kind === 'vote' || ITEMS.has(step.kind))) throw new Bad('This step works on the findings before it. Start the workflow from here instead.')
      return await runStep(p, step)
    }
    if (!KINDS.includes(b.kind)) throw new Bad('Unknown job')
    if (b.kind !== 'persona') return await enqueue(id, b.kind, 'manual')
    if (!p.config.personas.length) throw new Bad('Personas are created by the analysis. Run it first.')
    if (b.tier && !tiersOf(p).some(t => t.id === b.tier)) throw new Bad('This product has no such plan')
    if (b.personaId && !p.config.personas.some(x => x.id === b.personaId)) throw new Bad('This person cannot be sent on their own. Send whoever brought them in.')
    return b.personaId ? await enqueue(id, 'persona', 'manual', { personaId: b.personaId, ...(b.tier ? { tier: b.tier } : {}) }) : await startPersonas(p, 'manual')
  }],
  ['GET', /^\/api\/marketing$/, async () => mapEach(await projects.all(), p => marketingOf(p.id, SHOWN))],
  ['GET', /^\/api\/projects\/([\w-]+)\/marketing$/, async ([id]) => { found(await projects.get(id), 'The project'); return await marketingOf(id) }],
  ['POST', /^\/api\/projects\/([\w-]+)\/marketing\/(write|note|ideas|answer|campaign)$/, async ([id, what], b) => {
    found(await projects.get(id), 'The project')
    await told(async () => what === 'write' ? await marketing.write(id, b) : what === 'note' ? await marketing.addNote(id, b.text) : what === 'answer' ? await marketing.answerQuestion(id, b.question, b.text) : what === 'campaign' ? await marketing.campaign(id, b) : await marketing.pickIdeas(id, Array.isArray(b.ids) ? b.ids.map(Number) : []))
    return await marketingOf(id)
  }],
  /** Starts market research: with nothing, a market or an idea, or for a market that is on the list. */
  ['POST', /^\/api\/projects\/([\w-]+)\/marketing\/research$/, async ([id], b) => {
    found(await projects.get(id), 'The project')
    await told(() => atomic(async () => { const market = await marketing.beginMarket(id, b); await enqueue(id, 'm-market', 'manual', market === null ? { wide: true } : { market }) }))
    return await marketingOf(id)
  }],
  ['POST', /^\/api\/projects\/([\w-]+)\/marketing\/(idea|handover|paid)$/, async ([id, what], b) => {
    found(await projects.get(id), 'The project')
    const got = await told<unknown>(() => what === 'idea' ? marketing.sayIdea(id, b) : what === 'handover' ? marketing.handOver(id, b) : marketing.importPaid(id, b.csv))
    return what === 'paid' ? got : await marketingOf(id)
  }],
  /** Whether and how it comes round again, and a round you start by hand. */
  ['POST', /^\/api\/projects\/([\w-]+)\/marketing\/again$/, ([id], b) => atomic(async () => {
    const p = found(await projects.get(id), 'The project'), old = p.config.again, now = Date.now()
    if (b.shape !== undefined && !Object.hasOwn(SHAPES, b.shape) || b.status !== undefined && !Object.hasOwn(STATUSES, b.status) || b.round !== undefined && b.round !== 'first' && b.round !== 'second') throw new Bad('That is not one of the choices')
    const status = b.status ?? old.status, stops = b.status === 'parked' || b.status === 'excluded'
    if (b.round && status === 'excluded') throw new Bad('This project is left out of marketing')
    const again: Again = { ...old, ...(stops && { asked: undefined }), shape: b.shape ?? old.shape, status, since: status === 'active' && old.status !== 'active' ? now : old.since, ...(b.round && { asked: { round: b.round, at: now } }) }
    if (b.round && !SHAPES[again.shape][again.asked!.round].length) throw new Bad('This kind of project does nothing on that day')
    await projects.update(id, { config: { again } }); if (b.round) afterwards(() => void rounds(Date.now(), true).catch(e => console.error(`Round: ${e.message}`)))
    return await marketingOf(id)
  })],
  ['DELETE', /^\/api\/projects\/([\w-]+)\/marketing\/notes\/(\d+)$/, async ([id, n]) => { found(await projects.get(id), 'The project'); await marketing.dropNote(id, +n); return await marketingOf(id) }],
  ['POST', /^\/api\/projects\/([\w-]+)\/marketing\/proposals\/(\d+)$/, async ([id, n], b) => { found(await projects.get(id), 'The project'); await told(() => marketing.answerProposal(id, +n, b)); return await marketingOf(id) }],
  ['POST', /^\/api\/pieces\/(\d+)\/(say|edit|prepare|handed|posted|numbers|paid)$/, async ([id, what], b) => {
    const p = found(await pieces.get(+id), 'The piece')
    await told<unknown>(() => what === 'edit' ? marketing.edit(p.id, b) : what === 'prepare' ? marketing.prepare(p.id) : what === 'handed' ? marketing.handed(p.id) : what === 'posted' ? marketing.posted(p.id, b) : what === 'numbers' ? marketing.numbers(p.id, b) : what === 'paid' ? marketing.paid(p.id, b) : atomic(async () => {
      const now = await marketing.say(p.id, b)
      // Your note goes to the writer, who makes a new version that waits for you again.
      if (b.say === 'change') await enqueue(p.projectId, 'm-drafts', 'manual', { piece: p.id, change: now.say!.note })
    }))
    return await marketingOf(p.projectId)
  }],
  ['PUT', /^\/api\/projects\/([\w-]+)\/workflow$/, async ([id], b) => {
    found(await projects.get(id), 'The project')
    let workflow = null
    if (b.workflow) try { workflow = check(b.workflow) } catch (e) { throw new Bad((e as Error).message) }
    await projects.update(id, { config: { workflow, ...('places' in b && { places: checkPlaces(b.places, workflow ?? (await suggested((await projects.get(id))!)).workflow) }) } })
    return { ok: true }
  }],
  ['PUT', /^\/api\/projects\/([\w-]+)\/places$/, async ([id], b) => {
    const p = found(await projects.get(id), 'The project')
    await projects.update(id, { config: { places: checkPlaces(b.places, p.config.workflow ?? (await suggested(p)).workflow) } })
    return { ok: true }
  }],
  ['POST', /^\/api\/projects\/([\w-]+)\/flow$/, async ([id], b) => {
    const p = found(await projects.get(id), 'The project')
    if (await flows.active(id)) throw new Bad('This workflow is already going. Stop it first, or wait for it to end.')
    if (b.from && !(p.config.workflow ?? (await suggested(p)).workflow).steps.some(s => s.id === b.from)) throw new Bad('This step is not in the workflow')
    return progress(await startFlow(id, 'manual', b.from || undefined))
  }],
  ['POST', /^\/api\/flows\/(\d+)\/(stop|continue|answer)$/, async ([id, what], b) => {
    found(await flows.get(+id), 'The workflow run')
    if (what === 'stop') await cancelFlow(+id)
    else if (what === 'continue') await retryFlow(+id)
    else try { await answer(+id, String(b.step), String(b.answer), Array.isArray(b.only) ? b.only.map(Number) : undefined, String(b.said ?? '')) } catch (e) { throw new Bad((e as Error).message) }
    return progress(await flows.get(+id))
  }],
  ['GET', /^\/api\/activity$/, async () => ({ runs: await listed(await runs.recent(300)), flows: (await flows.recent()).map(progress) })],
  ['GET', /^\/api\/runs\/(\d+)$/, async ([id]) => { const r = found(await runs.get(+id), 'The run'); return { ...r, threads: await shown(r), events: await runs.events(+id) } }],
  ['POST', /^\/api\/runs\/(\d+)\/open$/, async ([id], b) => { try { await openThread(found(await runs.get(+id), 'The run'), Number(b.thread) || 0, b.place === 'terminal' ? 'terminal' : 'app') } catch (e) { throw new Bad((e as Error).message) } return { ok: true } }],
  ['GET', /^\/api\/next$/, next],
  ['GET', /^\/api\/build$/, async () => ({ findings: await mapEach((await withWork(await filterEach(await findings.all(), async f => f.kind !== 'launch' && (f.status === 'accepted' || f.fix || f.linearIdentifier || await waitsForYou(f))))), async f => ({ ...f, asks: await waitsForYou(f) })), seats: await mapEach((await runs.active()).filter(r => ITEMS.has(r.kind)), seat) })],
  ['POST', /^\/api\/runs\/(\d+)\/cancel$/, async ([id]) => { await cancel(+id); return { ok: true } }],
  ['GET', /^\/api\/findings$/, async () => withWork(await findings.all())],
  ['POST', /^\/api\/findings\/(\d+)$/, async ([id], b) => {
    found(await findings.get(+id), 'The finding')
    if (b.later === false) { await findings.bringForward(+id); return await findings.get(+id) }
    if (!['new', 'accepted', 'dismissed'].includes(b.status)) throw new Bad('Unknown status')
    await findings.setStatus(+id, b.status)
    return await findings.get(+id)
  }],
  /** The team and the milestone of one finding or several. Null goes back to where the factory puts them. */
  ['POST', /^\/api\/findings\/place$/, async (_, b) => {
    const ids = Array.isArray(b.ids) ? b.ids.map(Number).filter(Number.isInteger).slice(0, 2000) : []
    if (!ids.length || b.team === undefined && b.milestone === undefined) throw new Bad('Choose findings, and a team or a milestone')
    if (b.team != null && !isTeam(b.team) || b.milestone != null && !isMilestone(b.milestone)) throw new Bad('That is not one of the choices')
    await findings.place(ids, { team: b.team, milestone: b.milestone })
    return { ok: true }
  }],
  ['POST', /^\/api\/findings\/(\d+)\/linear$/, async ([id]) => { const f = await linear.pushFinding(+id); await findings.setStatus(+id, 'accepted'); return f }],
  ['POST', /^\/api\/findings\/(\d+)\/(fix|retest)$/, async ([id, kind], b) => {
    const f = found(await findings.get(+id), 'The finding'), p = (await projects.get(f.projectId))!
    if (!canFix(p)) throw new Bad(`${p.name} is not on GitHub, so there is nowhere to open a pull request`)
    if (f.status === 'dismissed') throw new Bad('Bring this finding back first')
    if (kind === 'retest' && !f.fix?.prs.some(x => x.state === 'open')) throw new Bad('There is no open pull request to try')
    if (f.status === 'new') await findings.setStatus(f.id, 'accepted')
    const set = cleanSet({ type: 'job', kind: kind as RunKind }, b.set)
    if (kind === 'retest') return await enqueue(p.id, 'retest', 'manual', { findingId: f.id, ...(set && { set }) })
    try { return await build((await findings.get(f.id))!, 'manual', { ...(set && { set }) }) } catch (e) { throw new Bad((e as Error).message) }
  }],
  // Your word on a plan: build it like this, change it, or leave it for now.
  ['POST', /^\/api\/findings\/(\d+)\/plan$/, ([id], b) => atomic(async () => {
    const f = found(await findings.get(+id), 'The finding')
    if (!planWaits(f)) throw new Bad('There is no plan waiting for a yes')
    if ((await runs.active()).some(r => ITEMS.has(r.kind) && r.params.findingId === f.id)) throw new Bad('An agent is at work on this now')
    if (b.say === 'yes') return await approve(f)
    if (b.say === 'drop') { await save(f.id, { plan: null }); return { ok: true } }
    const note = String(b.note ?? '').trim().slice(0, 1500)
    if (b.say !== 'change' || !note) throw new Bad('Say what should be different')
    return await enqueue(f.projectId, 'propose', 'manual', { findingId: f.id, note, ...(f.work!.plan!.set && { set: f.work!.plan!.set }) })
  })],
  ['GET', /^\/api\/backlog$/, async () => { const all = (await findings.all()).filter(inBacklog), open = all.filter(f => !f.fix); return { findings: await mapEach(ranked(await withWork(all)), async f => ({ ...f, asks: await waitsForYou(f), standing: standing(f) })), pairs: lookAlike(open), checking: [...new Set((await runs.active()).filter(r => r.kind === 'verify').map(r => r.projectId))] } }],
  // One round of checks: the ones you chose, or the most important of a project.
  ['POST', /^\/api\/projects\/([\w-]+)\/check$/, async ([id], b) => {
    found(await projects.get(id), 'The project')
    const want = Array.isArray(b.ids) ? b.ids.slice(0, 50).map(Number) : null, open = ranked(await findings.unchecked(id)), ids = (want ? open.filter(f => want.includes(f.id)) : open.slice(0, ROUND)).map(f => f.id)
    if (!ids.length) throw new Bad('Everything here has been checked')
    if ((await runs.active()).some(r => r.projectId === id && r.kind === 'verify')) throw new Bad('A check is already going on')
    return await enqueue(id, 'verify', 'manual', { ids })
  }],
  ['POST', /^\/api\/backlog\/merge$/, async (_, b) => { try { return await mergeAll((Array.isArray(b.ids) ? b.ids : []).slice(0, 20).map(Number)) } catch (e) { throw new Bad((e as Error).message) } }],
  ['POST', /^\/api\/findings\/(\d+)\/apart$/, async ([id], b) => { found(await findings.get(+id), 'The finding'); found(await findings.get(Number(b.from)), 'The other finding'); await findings.part(+id, Number(b.from)); return { ok: true } }],
  ['POST', /^\/api\/findings\/(\d+)\/vote$/, async ([id], b) => {
    const f = found(await findings.get(+id), 'The finding')
    if (f.status === 'dismissed') throw new Bad('Bring this finding back first')
    if (![...VISUAL, 'feature'].includes(f.kind)) throw new Bad('Only UI, UX and feature findings can be voted on')
    if (f.fix?.prs.some(p => p.state === 'open')) throw new Bad('A change for this is already open')
    return await aboutVote(await startVote(f, { implement: b.implement !== false, note: String(b.note ?? '').trim().slice(0, 1500), set: cleanSet({ type: 'job', kind: 'vote' }, b.set) }))
  }],
  ['GET', /^\/api\/votes$/, async () => mapEach((await ballots.all()).filter(b => b.status !== 'stopped').slice(0, 60), aboutVote)],
  ['GET', /^\/api\/votes\/(\d+)$/, async ([id]) => aboutVote(found(await ballots.get(+id), 'The vote'))],
  ['POST', /^\/api\/votes\/(\d+)\/(cast|end|take|stop|retry|hand-in|wish|implement|pictures)$/, async ([id, what], b) => {
    found(await ballots.get(+id), 'The vote')
    const act: Record<string, () => Promise<Ballot>> = {
      cast: () => cast(+id, b.who, b.pick, b.why), end: () => endRound(+id), take: () => takeNow(+id, Number(b.pick)), stop: () => stopVote(+id), retry: () => retryVote(+id), pictures: () => votePictures(+id),
      'hand-in': () => handIn(+id, b.who, b), wish: () => wish(+id, b.who, b.text), implement: () => atomic(async () => { await ballots.save({ ...(await ballots.get(+id))!, implement: !!b.implement }); return (await ballots.get(+id))! }),
    }
    try { return await aboutVote(await act[what]()) } catch (e) { throw new Bad((e as Error).message) }
  }],
  ['GET', /^\/api\/directions$/, async () => ({ reviews: (await mapEach(await directions.all(), aboutDirection)).map(({ sources, trials, ways, ...d }) => ({ ...d, ways: ways.map(({ id, title }) => ({ id, title })) })), ready: await mapEach(await projects.all(), readiness) })],
  ['GET', /^\/api\/directions\/(\d+)$/, async ([id]) => aboutDirection(found(await directions.get(+id), 'The review'))],
  ['POST', /^\/api\/projects\/([\w-]+)\/direction$/, async ([id], b) => {
    const p = found(await projects.get(id), 'The project')
    if (b.later) { await projects.update(id, { config: { directionLater: Date.now() } }); return { ok: true } }
    try { return await aboutDirection(await startReview(p, b.people)) } catch (e) { throw new Bad((e as Error).message) }
  }],
  ['POST', /^\/api\/directions\/(\d+)\/(go|stop|anyway|skip|choose|drop|step|pictures)$/, async ([id, what], b) => {
    found(await directions.get(+id), 'The review')
    const act: Record<string, () => unknown> = {
      go: () => goOn(+id), pictures: () => reviewPictures(+id), stop: async () => { const job = await stopReview(+id); if (job) await cancel(job) }, anyway: () => showAnyway(+id), skip: () => skipPart(+id),
      choose: () => choose(+id, Number(b.way)), drop: () => dropCourse(+id), step: () => sayStep(+id, Number(b.at), b.yes === true),
    }
    try { await act[what]() } catch (e) { throw new Bad((e as Error).message) }
    return await aboutDirection((await directions.get(+id))!)
  }],
  ['POST', /^\/api\/connections$/, async (_, b) => { try { return await addConnection(b) } catch (e) { throw new Bad((e as Error).message) } }],
  ['DELETE', /^\/api\/connections\/([\w-]+)$/, async ([id]) => { await removeConnection(id); return { ok: true } }],
  ['POST', /^\/api\/connections\/([\w-]+)\/test$/, async ([id]) => { try { await send(id, 'Wurstcase', 'This is a test message. The connection works.') } catch (e) { throw new Bad((e as Error).message) } return { ok: true, to: await placeName(id) } }],
  ['GET', /^\/api\/notifications$/, async () => ({ allowed: await allowed() })],
  ['POST', /^\/api\/notifications\/ask$/, async () => ({ allowed: await ask() })],
  ['POST', /^\/api\/notifications\/settings$/, async () => { await openSettings(); return { ok: true } }],
  ['POST', /^\/api\/sources$/, async (_, b) => { try { return await addFeed(b) } catch (e) { throw new Bad((e as Error).message) } }],
  ['DELETE', /^\/api\/sources\/([\w-]+)$/, async ([id]) => { await removeFeed(id); return { ok: true } }],
  ['POST', /^\/api\/projects\/([\w-]+)\/intake$/, async ([id], b) => {
    found(await projects.get(id), 'The project')
    const set = cleanSet({ type: 'job', kind: 'intake' }, { feed: b.feed, filter: b.filter, product: b.product, most: b.most })
    return await enqueue(id, 'intake', 'manual', { ...(set && { set }) })
  }],
  // For the form on the page, and for scripts on this computer that have something to hand in.
  ['POST', /^\/api\/projects\/([\w-]+)\/items$/, async ([id], b) => {
    found(await projects.get(id), 'The project')
    const hand = !Array.isArray(b.items), rows = (hand ? [b] : b.items).slice(0, 100).filter((r: any) => r && typeof r === 'object').map((r: any) => ({ ...fromAnything(r), ...(WORK.some(k => k[0] === r.kind) && { kind: r.kind }) }))
    const key = `${Date.now()}`, name = String(b.source ?? '').trim().slice(0, 40), mine = hand && !name
    const got = await takeIn(id, 0, { feed: null, type: mine ? 'hand' : 'list', name: mine ? 'You' : name || 'Another tool' }, hand ? rows.map((r: any) => ({ ...r, key })) : rows)
    if (!got.length) throw new Bad('Give it a title')
    if (mine) await findings.setStatus(got[0].id, 'accepted')
    await mergeSame(id)
    return { items: got }
  }],
  ['PATCH', /^\/api\/settings$/, (_, b) => atomic(async () => {
    const s = await settings.get(), n = (v: unknown, lo: number, hi: number, d: number) => Number.isFinite(Number(v)) && v !== undefined ? Math.max(lo, Math.min(hi, Number(v))) : d
    const when = (v: any, d: When): When => v ? { day: Math.round(n(v.day, 0, 6, d.day)), hour: Math.round(n(v.hour, 0, 23, d.hour)) } : d
    const voters = Array.isArray(b.voters) ? b.voters.slice(0, 12).flatMap((v: any) => { const name = String(v?.name ?? '').trim().slice(0, 40); return name ? [{ id: slug(String(v.id || name)) || 'someone', name }] : [] }) : s.voters
    if (!voters.length || new Set(voters.map((v: any) => v.id)).size !== voters.length) throw new Bad('Every voter needs a different name, and there has to be at least one')
    const to = b.alerts?.to === 'mac' || s.connections.some(c => c.id === b.alerts?.to) ? b.alerts.to : s.alerts.to, on = (k: 'asking' | 'failed' | 'vote') => typeof b.alerts?.[k] === 'boolean' ? b.alerts[k] : s.alerts[k]
    let own: ReturnType<typeof setupPatch>
    try { own = setupPatch(b, s) } catch (e) { throw new Bad((e as Error).message) }
    await settings.set({ ...own, voters, alerts: { asking: on('asking'), failed: on('failed'), vote: on('vote'), to }, concurrency: Math.round(n(b.concurrency, 1, 4, s.concurrency)), maxCostPerRun: n(b.maxCostPerRun, 0.2, 25, s.maxCostPerRun), weeklyUsageLimit: n(b.weeklyUsageLimit, 0.05, 1, s.weeklyUsageLimit), schedulerOn: typeof b.schedulerOn === 'boolean' ? b.schedulerOn : s.schedulerOn, days: { first: when(b.days?.first, s.days.first), second: when(b.days?.second, s.days.second) } })
    return await settings.get()
  })],
  /** What the pickers of a step offer from the project's own tools. A tool that does not answer offers nothing. */
  ['GET', /^\/api\/projects\/([\w-]+)\/ideas$/, async ([id]) => {
    const p = found(await projects.get(id), 'The project'), nothing = () => [] as string[]
    const [labels, states] = await Promise.all([canFix(p) ? githubLabels(p).catch(nothing) : [], p.config.linearTeamId && await linear.getKey() ? linear.openStates(p.config.linearTeamId).catch(nothing) : []])
    return { labels, states }
  }],
  ['GET', /^\/api\/models$/, async () => { const [claude, codex] = await Promise.all([modelsOf('claude'), modelsOf('codex')]); return { claude, codex } }],
  ['GET', /^\/api\/linear$/, async () => (await linear.getKey()) ? { connected: true, signedIn: await signedIn(), ...await linear.workspace().catch(e => ({ error: e.message, teams: [] })) } : { connected: false, teams: [], ...(!LINEAR_CLIENT && { newApp: NEW_APP, callback: CALLBACK }) }],
  ['POST', /^\/api\/linear$/, async (_, b) => ({ connected: true, ...await linear.connect(String(b.key ?? '').trim()) })],
  ['DELETE', /^\/api\/linear$/, async () => { await linear.disconnect(); return { connected: false, teams: [] } }],
  ['POST', /^\/api\/linear\/sign-in$/, (_, b) => startLinear(String(b.client ?? ''))],
  ['GET', /^\/api\/pictures$/, async () => painting()],
  ['POST', /^\/api\/pictures$/, async (_, b) => { try { await storeKey(String(b.key ?? '')) } catch (e) { throw new Bad((e as Error).message) } return await painting() }],
  ['DELETE', /^\/api\/pictures$/, async () => { await dropKey(); return await painting() }],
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
const sent = (res: ServerResponse, data: Buffer, name: string, cache = 'no-cache') => { res.writeHead(200, { 'content-type': MIME[extname(name)] ?? 'application/octet-stream', 'cache-control': cache, 'x-content-type-options': 'nosniff' }); res.end(data) }
const readBody = async (req: IncomingMessage, most: number) => {
  let s = ''
  for await (const c of req) { s += c; if (s.length > most) throw new Bad('Too large', 413) }
  let v: unknown
  try { v = s ? JSON.parse(s) : {} } catch { throw new Bad('The request is not valid JSON') }
  if (!v || typeof v !== 'object') throw new Bad('The request has to be an object')
  return v as any
}

const say = (res: ServerResponse, status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
/** The path of a request. Numbers no record can have are refused here, before a database is asked for them. */
const pathOf = (url: string) => { let p: string; try { p = decodeURIComponent(new URL(url, 'http://x').pathname) } catch { throw new Bad('This is not an address') } if (/\/\d{16,}(?=\/|\.|$)/.test(p)) throw new Bad('There is no such number'); return p }
/** Answers the page and the API. Who is asking, and in which workspace, is up to the edition. */
export const answers = async (req: IncomingMessage, res: ServerResponse) => {
  const json = (status: number, body: unknown) => say(res, status, body)
  try {
    const no = people().refuse(req)
    if (no) return json(403, { error: no })
    const path = pathOf(req.url!)
    const dist = join(ROOT, 'dist'), page = normalize(join(dist, path))
    if (!path.startsWith('/api/') && path !== '/oauth/linear') {
      if (page.startsWith(dist) && existsSync(page) && statSync(page).isFile()) return file(res, page, path.startsWith('/assets/') ? 'max-age=31536000' : 'no-cache')
      if (existsSync(join(dist, 'index.html'))) return file(res, join(dist, 'index.html'))
      return json(503, { error: 'The page is not built yet. Run: npm run build' })
    }
    const who = await people().who(req)
    if (!who) return json(401, { error: 'Sign in first' })
    if (!may(who, 'read')) return json(403, { error: 'You may not look at this' })
    await as(who, () => api(req, res, path, who))
  } catch (e) { json(e instanceof Bad ? e.status : 500, { error: (e as Error).message }) }
}
export const server = createServer((req, res) => void answers(req, res))

/** How often an open page is asked whether it may still listen. */
export const BEAT = { every: 25_000 }
async function api(req: IncomingMessage, res: ServerResponse, path: string, who: Person): Promise<unknown> {
  const json = (status: number, body: unknown) => say(res, status, body)
  if (path === '/api/live') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' }); res.write(': hello\n\n')
    const send = (e: object, workspace: string | null) => { if ((workspace ?? LOCAL) === who.workspace) res.write(`data: ${JSON.stringify(e)}\n\n`) }
    const stop = () => { bus.off('change', send); clearInterval(beat) }
    // Whoever signed out, was removed or is somewhere else now hears nothing more.
    const beat = setInterval(() => void people().who(req).then(now => { if (now && now.id === who.id && now.workspace === who.workspace && may(now, 'read')) return void res.write(': beat\n\n'); stop(); res.end() }, () => {}), BEAT.every)
    bus.on('change', send); req.on('close', stop)
    return
  }
  if (path === '/oauth/linear') {
    if (!onThisComputer()) return json(404, { error: 'Not found' })
    const said = await finishLinear(new URL(req.url!, 'http://x').searchParams).then(() => '', (e: Error) => e.message)
    if (!said) { res.writeHead(302, { location: '/#/settings/connections', 'cache-control': 'no-store' }); return void res.end() }
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
    return void res.end(`${said}\n\nGo back to http://localhost:${PORT}/#/settings/connections`)
  }
  const icon = /^\/api\/projects\/([\w-]+)\/icon$/.exec(path)
  if (icon) { const pr = await projects.get(icon[1]), f = pr && iconPath(pr); if (!f) return json(404, { error: 'No logo' }); res.setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox"); return file(res, f, 'max-age=3600') }
  const design = /^\/api\/votes\/(\d+)\/(\d+(?:-real)?\.(?:html|png|jpg|webp))$/.exec(path)
  if (design) {
    const p = await ballots.get(+design[1]) && await files.get(`ballots/${design[1]}/${design[2]}`)
    if (!p) return json(404, { error: 'No such design' })
    // Drawn by an agent, so it gets no scripts, no network and no access to this page.
    res.setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox")
    return sent(res, p, design[2])
  }
  const screen = /^\/api\/directions\/(\d+)\/(\d+)\/(\d+\.html|\d+-real\.(?:png|webp))$/.exec(path)
  if (screen) {
    const p = await directions.get(+screen[1]) && await files.get(`directions/${screen[1]}/${screen[2]}/${screen[3]}`)
    if (!p) return json(404, { error: 'No such screen' })
    res.setHeader('content-security-policy', SCREEN_RULES)
    return sent(res, p, screen[3])
  }
  const shot = /^\/api\/shots\/(\d+)\/((?:ref-)?\d+\.jpg)$/.exec(path)
  if (shot) { const p = await runs.get(+shot[1]) && await files.get(`shots/${shot[1]}/${shot[2]}`); return p ? sent(res, p, shot[2], 'max-age=86400') : json(404, { error: 'No such picture' }) }
  if (path.startsWith('/api/')) {
    for (const [method, re, handler] of routes) {
      const m = method === req.method && re.exec(path)
      if (!m) continue
      if (HERE.has(named(method, re)) && !onThisComputer()) return json(404, { error: 'This needs Wurstcase on your own computer' })
      const right = rightFor(method, re)
      if (!may(who, right)) return json(403, { error: right === 'manage' ? 'Only an admin can do this' : 'You can look at everything here, but not change it' })
      return json(200, await handler(m.slice(1), method === 'GET' ? {} : await readBody(req, path.endsWith('/hand-in') ? 1.2e7 : 1e6)))
    }
    return json(404, { error: 'Not found' })
  }
}

if (import.meta.main) {
  useEdition(local())
  const quit = () => { cancelAll(); cancelGithub(); server.close(); setTimeout(() => process.exit(0), 1500) }
  process.on('SIGINT', quit); process.on('SIGTERM', quit)
  server.on('error', e => { console.error((e as NodeJS.ErrnoException).code === 'EADDRINUSE' ? `Port ${PORT} is in use. Is the factory already running? Otherwise set FACTORY_PORT.` : e); process.exit(1) })
  server.listen(PORT, '127.0.0.1', async () => { await startScheduler(); void lookAtUsage(); console.log(`Wurstcase: http://localhost:${PORT}\nIts data: ${DATA_DIR}`) })
}
