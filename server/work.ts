/** What happens to findings after they were reported: which ones to work on, and telling somebody about it. */
import { ballots, findings, flows, projects, runs } from './db.ts'
import { runAgent } from './agents/index.ts'
import { isTaken, ranked, standing } from './backlog.ts'
import { isProven } from './evidence.ts'
import { chosen } from './fields.ts'
import { getKey, syncStates } from './linear.ts'
import { linkTo, placeName, send } from './notify.ts'
import { emptyDir, list, obj, setting, str, VOICE, type Ctx, type StageResult } from './stages.ts'
import type { Choices, Finding, Flow, Run, Step } from './types.ts'
import { isOutside, line, caution } from './told.ts'
import { planWaits } from './plan.ts'
import { before, groupOf, ITEMS } from './workflow.ts'

const WEIGHT = { high: 3, medium: 2, low: 1 }, SIZE = { S: 1, M: 2, L: 3 }
export const VISUAL = ['ui', 'ux']

/** Findings nobody works on yet that fit the settings of a step, in the order of the backlog. What nobody has proven comes after everything in it. */
export function eligible(projectId: string, kind: 'pick' | 'vote' | 'fix' | 'tryout' | 'expect' | 'critique', set?: Choices): Finding[] {
  const skips = projects.get(projectId)?.config.skips ?? [], get = <T extends string | string[]>(k: string) => chosen<T>(kind, set, k), from = get<string>('from'), state = get<string>('state').toLowerCase()
  const busy = new Set(runs.active().filter(r => ITEMS.has(r.kind)).map(r => r.params.findingId))
  const fit = ranked(findings.forProject(projectId).filter(f => {
    if (f.status === 'dismissed' || f.later || f.linearDone || f.kind === 'launch' || busy.has(f.id) || ['not_there', 'duplicate'].includes(f.proof?.verdict ?? '')) return false
    if (!isTaken(f, skips)) return false
    // So does one whose plan you have not read.
    if (planWaits(f)) return false
    // One that was tried already waits for you, unless the attempt broke off.
    if (f.fix && (f.fix.prs.length || !f.fix.error)) return false
    if (from === 'kept' && f.status !== 'accepted' && !f.linearIdentifier) return false
    if (from === 'linear' && (!f.linearIdentifier || (state && f.linearState?.toLowerCase() !== state))) return false
    if (from === 'proven' && !isProven(f)) return false
    if (kind === 'vote' && (!votable(f, set) || ballots.forFinding(f.id))) return false
    return kind !== 'pick' || (get<string[]>('kinds').includes(f.kind) && WEIGHT[f.severity] >= WEIGHT[get<string>('least') as 'high'] && SIZE[f.effort] <= SIZE[get<string>('largest') as 'S'])
  }))
  return [...fit.filter(f => standing(f) === 'ranked'), ...fit.filter(f => standing(f) !== 'ranked')]
}

/** What a vote step may ask about. */
export const votable = (f: Finding, set?: Choices) => VISUAL.includes(f.kind) || (f.kind === 'feature' && chosen<boolean>('vote', set, 'features'))

const output = (flow: Flow, step: Step) => (flow.state[step.id]?.runs ?? []).map(id => runs.get(id)).filter((r): r is Run => r?.status === 'done')
const alive = (ids: Iterable<number>) => [...new Map([...ids].flatMap(id => findings.now(id) ?? []).map(f => [f.id, f])).values()].filter(f => f.status !== 'dismissed' && !f.linearDone && !['not_there', 'duplicate'].includes(f.proof?.verdict ?? ''))
/** What reaches a step that waits for your yes, or null when no step before it chose any. */
export const offered = (flow: Flow, step: Step) => { const here = arriving(flow, step.id); return here && alive(here).map(f => f.id) }
/** Changes of a project that wait for you to look at them. */
export const openChanges = (projectId: string) => findings.forProject(projectId).filter(f => f.fix?.prs.some(p => p.state === 'open')).length
/** Whether a finding goes on behind a step that looked at it. */
const passes = (step: Step, f: Finding) => step.kind === 'tryout' ? chosen(step.kind, step.set, 'pass') === 'all' || !f.work?.tries.length || f.work.tries.some(t => t.result !== 'not_met') : step.kind === 'critique' ? f.work?.review?.verdict !== 'drop' : true

/** The findings that arrive at a step along its lines, or null when nothing before it chose any. */
export function arriving(flow: Flow, id: string): Set<number> | null {
  let all: Set<number> | null = null
  for (const l of flow.workflow.links) {
    const s = l.to === id && !l.back ? flow.workflow.steps.find(x => x.id === l.from) : undefined
    const got = s && flow.state[s.id] && !['skipped', 'waiting'].includes(flow.state[s.id].status) ? leaving(flow, s, l.answer) : null
    if (got) all = new Set([...all ?? [], ...got])
  }
  return all
}
function leaving(flow: Flow, s: Step, answer?: string): Set<number> | null {
  const st = flow.state[s.id]
  if (s.type === 'decide' && s.by === 'type') return new Set(st.sorted?.[answer ?? ''] ?? [])
  if (s.type === 'decide' && st.answer !== answer) return null
  const into = arriving(flow, s.id)
  if (s.type === 'wait') return into && st.let ? new Set([...into].filter(x => st.let!.includes(findings.now(x)?.id ?? x))) : into
  if (s.kind === 'pick' || s.kind === 'intake') return new Set([...into ?? [], ...output(flow, s).flatMap(r => r.output.ids as number[])].map(id => findings.now(id)?.id ?? id))
  const own = s.kind === 'vote' ? ballots.ofStep(flow.id, s.id).map(b => b.findingId) : ITEMS.has(s.kind!) ? output(flow, s).map(r => findings.now(r.params.findingId!)?.id ?? r.params.findingId!) : []
  if (!into && !own.length) return ITEMS.has(s.kind!) || s.kind === 'vote' ? new Set() : null
  return new Set([...into ?? own].filter(x => { const f = findings.get(x); return f && passes(s, f) }))
}

/** Requests from outside that nobody said yes to. A design that people chose is a yes. */
export const waitsForYou = (f: Finding) => isOutside(f) && f.status === 'new' && (!f.linearIdentifier || f.origin?.type === 'linear') && ballots.forFinding(f.id)?.status !== 'decided'

/** The findings a step works on: what the steps before it chose and let through, or by its own settings if there were none. */
export function handedOn(flow: Flow, step: Step): Finding[] {
  const here = arriving(flow, step.id), earlier = before(flow.workflow, step.id).filter(s => flow.state[s.id]?.status !== 'skipped')
  if (step.kind === 'retest' || step.kind === 'compare') return (here ? alive(here) : findings.forProject(flow.projectId).filter(f => !f.fix?.retest)).filter(f => f.fix?.prs.some(p => p.state === 'open'))
  const kind = step.kind as 'vote' | 'fix' | 'tryout' | 'expect' | 'critique', most = chosen<number>(kind, step.set, 'most')
  if (!here) return eligible(flow.projectId, kind, step.set).slice(0, most)
  const list = alive(here)
  if (kind === 'vote') return list.filter(f => votable(f, step.set) && ballots.forFinding(f.id)?.status !== 'decided').slice(0, most)
  if (kind !== 'fix') return list
  // Behind a vote, what changes the looks waits until its design was chosen. A stopped vote means not now.
  const votes = earlier.filter(s => s.kind === 'vote'), chosenFor = (f: Finding) => ballots.forFinding(f.id)?.status === 'decided'
  return list.filter(f => (!votes.some(v => votable(f, v.set)) || chosenFor(f)) && (!f.fix || (!f.fix.prs.length && f.fix.error)))
}
/** Sorts what arrives by its type. */
export function sortByType(flow: Flow, step: Step): Record<string, number[]> {
  const here = arriving(flow, step.id), list = here ? alive(here) : eligible(flow.projectId, 'fix').slice(0, 3), groups = step.groups ?? []
  const out: Record<string, number[]> = Object.fromEntries(groups.map(g => [g.answer, []]))
  for (const f of list) { const a = groupOf(groups, f.kind); if (a) out[a].push(f.id) }
  return out
}

export async function pick(c: Ctx): Promise<StageResult> {
  const most = setting<number>(c, 'most')
  if (setting(c, 'from') === 'linear' && await getKey()) await syncStates().catch(e => c.log('blocked', `Linear could not be asked, so the last known states count: ${e.message}`))
  const fit = eligible(c.project.id, 'pick', c.run.params.set)
  c.log('step', `${fit.length} findings fit`)
  let ids = fit.slice(0, most).map(f => f.id), why = fit.length ? 'The top of the backlog' : 'No finding fits these settings', cost = 0
  if (setting(c, 'by') === 'claude' && fit.length > 1) {
    const r = await runAgent<any>({
      cwd: emptyDir(), signal: c.signal, onEvent: c.log, tools: [],
      system: `You choose what a small team works on next. You prefer changes that help most people soonest, that can be done without a product decision, and that do not get in each other's way.\n${VOICE}`,
      schema: obj({ ids: list({ type: 'integer' }, most), why: { type: 'string', description: 'Why these and not the others, in one or two sentences' } }),
      prompt: `Choose up to ${most} of these findings about "${c.project.name}" to implement next, best first.\n\n${fit.slice(0, 60).map(f => line(f, `${f.kind}, ${f.severity}, effort ${f.effort}${isProven(f) ? ', proven' : ''}${f.origin?.people ? `, ${f.origin.people} people` : ''}`)).join('\n')}\n${caution(...fit)}`,
    })
    ids = [...new Set<number>(r.output.ids)].filter(id => fit.some(f => f.id === id)).slice(0, most); why = r.output.why; cost = r.cost
  }
  return { output: { ids, picked: ids.map(id => ({ id, title: findings.get(id)!.title })), fit: fit.length, why }, cost }
}

/** Fills a message with what happened in this round. Lines that have nothing to say are left out. */
export function fill(message: string, projectId: string, flow: Flow | null): string {
  const mine = flow ? Object.values(flow.state).flatMap(s => s.runs).flatMap(id => runs.get(id) ?? []) : [], done = (k: string) => mine.filter(r => r.kind === k && r.status === 'done')
  const lines = (label: string, xs: string[]) => xs.length ? `${label}:\n${xs.map(x => `- ${x}`).join('\n')}` : ''
  const about = [...new Set(done('fix').map(r => r.params.findingId!))].flatMap(id => findings.get(id) ?? []), RESULT = { fixed: ', fixed when tried', still_there: ', still there when tried', could_not_tell: ', could not be tried' }
  const parts: Record<string, string> = {
    project: projects.get(projectId)?.name ?? '', link: linkTo(`p/${projectId}`),
    picked: lines('Picked', done('pick').flatMap(r => r.output.picked.map((x: any) => x.title))),
    pulls: lines('Changes', about.map(f => f.fix?.prs.length ? `${f.fix.title}${f.fix.retest ? RESULT[f.fix.retest.verdict] : ''}: ${f.fix.prs.map(p => p.url).join(' ')}` : f.fix?.cloud?.state === 'working' ? `${f.title}: an agent in the cloud is on it${f.fix.cloud.url ? `, ${f.fix.cloud.url}` : ''}` : `${f.title}: no change made`)),
    votes: lines('Votes', flow ? ballots.all().filter(b => b.flow === flow.id && b.status !== 'stopped').map(b => `${findings.get(b.findingId)?.title}: ${b.status === 'decided' ? b.candidates.find(x => x.id === b.champion)?.title : linkTo(`vote/${b.id}`)}`) : []),
    findings: (n => n ? `${n} new finding${n === 1 ? '' : 's'}` : '')(findings.forProject(projectId).filter(f => mine.some(r => r.id === f.runId)).length),
  }
  return message.split('\n').flatMap(l => { const empty = [...l.matchAll(/\{(\w+)\}/g)].some(m => parts[m[1]] === ''); return empty && !l.replace(/\{\w+\}|[\s:,.-]/g, '') ? [] : [l.replace(/\{(\w+)\}/g, (all, k) => parts[k] ?? all)] }).join('\n').trim()
}
export async function notify(c: Ctx): Promise<StageResult> {
  const to = setting<string>(c, 'to'), text = fill(setting<string>(c, 'message'), c.project.id, c.run.params.flow ? flows.get(c.run.params.flow) : null)
  await send(to, c.project.name, text, linkTo(`p/${c.project.id}`))
  c.log('step', `Sent to ${placeName(to)}`)
  return { output: { to: placeName(to), text }, cost: 0 }
}
