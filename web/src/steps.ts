/** What the page says about a step: where it stands, and one line of what it found. */
import { activePersonas } from '../../server/evidence.ts'
import { feedOf, LINEAR, OWN, sourcesIn, START } from '../../server/workflow.ts'
import { chosen } from '../../server/fields.ts'
import { isMarketingHold, stepOf } from '../../server/marketing.ts'
import { ago, STATUS, type Feed, type Link, type Overview, type Persona, type Run, type Step } from './api.ts'

export type Tone = 'idle' | 'asking' | 'paused' | 'skipped' | Run['status']
const worst = (runs: (Run | null)[]): Tone => (['running', 'queued', 'failed', 'done'] as Tone[]).find(t => runs.some(r => r?.status === t)) ?? 'idle'
/** These people, each followed by whoever they brought in. */
export const withGuests = (p: Overview, people: Persona[]) => people.flatMap(x => [{ who: x, visit: p.personaRuns.find(r => r.personaId === x.id), guest: undefined }, ...p.guests.filter(g => g.for === x.id).map(g => ({ who: g.who, visit: g.visit, guest: g }))])
export const visitsOf = (p: Overview, s: Step) => { const who = s.personas?.length ? p.config.personas.filter(x => s.personas!.includes(x.id)) : activePersonas(p.config.personas); return withGuests(p, who) }

/** The newest job of a step, whether or not a workflow started it. */
export const lastRun = (p: Overview, s: Step) => s.type === 'job' && !OWN.has(s.kind!) ? p.stages[s.kind!] : p.asks[s.id] ?? null
/** Votes of a step that are not decided yet. */
export const votesOf = (p: Overview, s: Step) => p.votes.filter(v => v.step === s.id)

export function toneOf(p: Overview, s: Step): Tone {
  const now = p.flow?.state[s.id], going = p.flow?.status === 'active'
  if (now?.status === 'asking' && going) return 'asking'
  if (now?.status === 'failed') { const r = lastRun(p, s); return r && r.status !== 'failed' && r.createdAt > (now.at ?? 0) ? r.status : p.flow!.status === 'cancelled' ? 'cancelled' : 'failed' }
  if (s.type === 'wait') return now?.status === 'paused' && going ? 'paused' : now?.status === 'done' || now?.status === 'skipped' ? now.status : 'idle'
  if (s.type === 'decide') return now?.status === 'running' ? 'running' : now?.answer || now?.sorted ? 'done' : now?.status === 'skipped' ? 'skipped' : 'idle'
  // These may start several jobs, so the workflow knows better than the last job.
  if (OWN.has(s.kind!) && now && now.status !== 'waiting') return now.status === 'running' && votesOf(p, s).some(v => v.status !== 'making') ? 'asking' : now.status === 'asking' ? 'running' : now.status as Tone
  const t = s.kind === 'persona' ? worst(visitsOf(p, s).map(v => v.visit?.run ?? null)) : lastRun(p, s)?.status ?? 'idle'
  return going && now?.status === 'waiting' && t !== 'running' && t !== 'queued' ? 'idle' : going && now?.status === 'skipped' && t !== 'running' ? 'skipped' : t
}

/** What the newest run of a step took and cost, all its visits together. */
export function figuresOf(p: Overview, s: Step) {
  const runs = (s.kind === 'persona' ? visitsOf(p, s).map(v => v.visit?.run) : [lastRun(p, s)]).filter(r => !!r?.startedAt) as Run[]
  if (s.type === 'decide' || s.type === 'wait' || !runs.length) return null
  return { running: runs.find(r => r.status === 'running'), time: runs.reduce((n, r) => n + (r.finishedAt ?? Date.now()) - r.startedAt!, 0), cost: runs.reduce((n, r) => n + r.cost, 0), at: Math.max(...runs.map(r => r.finishedAt ?? r.startedAt!)) }
}

/** How far the product has come, by the measure that fits its stage. */
export const standing = (p: Overview) => p.readiness === null ? 'Getting to know it' : p.early ? p.core ? `Early, ${p.core.done} of ${p.core.of} core features work` : 'Early version' : `${p.readiness}% ready to launch`

const HOUR = 3_600_000, two = (n: number) => String(n).padStart(2, '0')
/** When a pause ends: the hour, and the day if it is not today. */
export const clock = (at: number, now = Date.now()) => { const d = new Date(at), time = `${two(d.getHours())}:${two(d.getMinutes())}`; return d.toDateString() === new Date(now).toDateString() ? time : at - now < 6 * 24 * HOUR ? `${d.toLocaleDateString('en', { weekday: 'short' })} ${time}` : `${d.toLocaleDateString('en', { day: 'numeric', month: 'short' })}, ${time}` }
/** What a step waits for, before it does. */
export function holdText(s: Step): string {
  if (s.hold === 'for') { const h = chosen<number>('wait-for', s.set, 'hours'); return h % 24 ? `${h} ${h === 1 ? 'hour' : 'hours'}` : h === 24 ? 'A day' : `${h / 24} days` }
  if (s.hold === 'until') { const on = chosen<string>('wait-until', s.set, 'days'); return `Until ${two(chosen<number>('wait-until', s.set, 'hour'))}:00${on === 'week' ? ', weekdays' : on === 'weekend' ? ', weekends' : ''}` }
  if (s.hold === 'changes') { const n = chosen<number>('wait-changes', s.set, 'open'); return n ? `Until ${n} or fewer are open` : 'Until all are reviewed' }
  if (isMarketingHold(s.hold)) return stepOf(s.hold)!.hint
  return 'Stops for your yes'
}
/** Steps that wait for a word from you. */
export const asksOf = (p: Overview) => p.workflow.steps.filter(s => (s.type === 'decide' || s.type === 'wait') && toneOf(p, s) === 'asking')

/** A place that work comes from: what the factory found, Linear, or a tool that a step reads. `used`: the building steps take from it. */
export interface Source { key: string; name: string; view: string; step?: Step; used: boolean; all: number; asked: number }
export const feedName = (key: string, feeds: Feed[]) => feeds.find(f => f.id === key)?.name ?? ({ github: 'GitHub issues', linear: 'Linear' } as Record<string, string>)[key] ?? 'Choose a source'
export function sourcesOf(p: Overview, feeds: Feed[]): Source[] {
  const steps = sourcesIn(p.workflow), mine = steps.find(s => feedOf(s, feeds) === 'linear')
  const one = (key: string, name: string, view: string, step?: Step): Source => ({ key, name, view, step, used: !p.config.skips.includes(key), ...p.sources[key] ?? { all: 0, asked: 0 } })
  return [one('discover', 'Findings', 'findings'), one('linear', 'Linear', 'linear', mine), ...steps.filter(s => s !== mine).map(s => { const k = feedOf(s, feeds); return one(k, feedName(k, feeds), s.id, s) })]
}

export function noteOf(p: Overview, s: Step): string {
  const t = toneOf(p, s), now = p.flow?.state[s.id], r = lastRun(p, s), { peek } = p
  if (s.kind === 'vote' && now?.status === 'running') { const v = votesOf(p, s), open = v.filter(x => x.status !== 'making').length; return open ? `${open} ${open === 1 ? 'vote needs' : 'votes need'} you` : 'Drawing designs' }
  if (s.type === 'wait') return t === 'asking' ? now?.offer ? `${now.offer.length} to approve` : s.hold === 'ideas' ? 'Ideas to pick from' : s.hold === 'material' ? 'Needs a note from you' : s.hold === 'question' ? 'Has a question for you' : 'Needs your yes' : t === 'paused' ? now?.until ? `Until ${clock(now.until)}` : 'Waits for your reviews' : t === 'skipped' ? now?.why ? 'You said not now' : 'Not needed this time' : t === 'done' && now?.why ? now.why : holdText(s)
  if (t === 'asking') return 'Needs your answer'
  if (t === 'failed') { const v = s.kind === 'persona' ? visitsOf(p, s) : []; return v.length > 1 ? `${v.filter(x => x.visit?.run?.status === 'failed').length} of ${v.length} failed` : 'Failed, see why' }
  if (s.type === 'decide') return t === 'running' ? 'The agent is deciding' : now?.answer ? now.answer : now?.sorted ? now.why! : s.by === 'type' ? 'By type of work' : s.by === 'me' ? 'You decide' : s.by === 'claude' ? 'The agent decides' : 'Not decided yet'
  if (t === 'running' || t === 'queued' || t === 'cancelled') return s.kind === 'persona' && t === 'running' ? 'Using it now' : STATUS[t]
  if (t === 'skipped') return 'Not needed this time'
  if (s.type === 'ask' || OWN.has(s.kind!)) return p.asks[s.id]?.gist ?? (r?.status === 'done' ? ago(r.finishedAt) : 'Not run yet')
  const f = peek.features, done: Partial<Record<string, string | null>> = {
    index: peek.index, visual: peek.visual, ux: peek.ux, core: peek.missing, analyse: p.early && p.core ? `${p.core.done} of ${p.core.of} core features work` : f && `${f[0]} of ${f[0] + f[1] + f[2]} features work`, document: peek.document, plan: peek.phases && `${peek.phases.length} phases`,
    competitors: peek.rivals && `${peek.rivals.length} compared`, complaints: peek.complaints && `${peek.complaints.problems} problems, ${peek.complaints.people} people`, verify: peek.unchecked ? `${peek.unchecked} left to check` : 'Everything checked',
  }
  if (s.kind === 'persona') { const v = visitsOf(p, s); return v.length ? `${v.filter(x => x.visit?.run?.status === 'done').length} of ${v.length} reported` : 'Created by the analysis' }
  return r?.status === 'done' ? done[s.kind!] ?? ago(r.finishedAt) : 'Not run yet'
}

/** How a line looks: travelled, being travelled, or not taken. */
export function lineTone(p: Overview, l: Pick<Link, 'from' | 'to' | 'answer' | 'back'>): Tone | 'off' {
  const by = (id: string) => p.workflow.steps.find(s => s.id === id), from = by(l.from), to = by(l.to), answer = p.flow?.state[l.from]?.answer, sorted = p.flow?.state[l.from]?.sorted
  if (l.back) return answer === l.answer && p.flow?.state[l.from]?.loops ? 'done' : 'off'
  if (sorted && !sorted[l.answer ?? '']?.length) return 'off'
  if (from?.type === 'decide' && answer && answer !== l.answer) return 'off'
  const a = l.from === START ? 'done' : l.from === LINEAR ? to && toneOf(p, to) !== 'idle' ? 'done' : 'idle' : from ? toneOf(p, from) : 'idle', b = to ? toneOf(p, to) : a
  if (a === 'skipped' || b === 'skipped') return 'off'
  // Nobody came along a branch that never ran, whatever its next step is doing.
  if (from && from.type !== 'decide' && a === 'idle') return 'idle'
  if (from?.type === 'decide' && !answer && !sorted && l.answer !== 'Yes') return 'idle'
  if (to?.type === 'decide') return b === 'done' || a === 'done' && b === 'idle' ? 'done' : b === 'asking' ? 'done' : a === 'done' ? b : 'idle'
  if (a === 'asking' || a === 'paused') return 'idle'
  if (b === 'paused') return 'done'
  return !to && a === 'done' ? 'done' : b === 'asking' ? 'done' : b
}
