import { useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Background, BackgroundVariant, BaseEdge, EdgeLabelRenderer, Handle, Position, ReactFlow, type Edge, type EdgeProps, type Node, type NodeProps, type ReactFlowInstance } from '@xyflow/react'
import { REASONS } from '../../server/guests.ts'
import { crewText } from '../../server/agents/crew.ts'
import { sayOf } from '../../server/rivals.ts'
import { answersOf, HOLDS, ITEMS, LINEAR, ruleText, sides, START } from '../../server/workflow.ts'
import { ago, go, OUTCOME, span, STATUS, usd, useLive, type Doings, type Feed, type Listed, type Seat, tierName, type Link, type Overview, type Place, type Step } from './api.ts'
import { Face, Logo, useTint } from './brand.tsx'
import { Answers } from './Answers.tsx'
import { AgentMark, SettingsNow } from './Crew.tsx'
import type { Half } from '../../server/presets.ts'
import { glyph, Icon, iconOf, type IconName } from './Icon.tsx'
import { arrange, layout, lower, rounded, type Box, type Line } from './layout.ts'
import { Mark } from './Rivals.tsx'
import { aheadOf, useField } from './rivals.ts'
import { Beat, RunsNow, runsOf, Took } from './Runs.tsx'
import { steady } from './steady.ts'
import { MapOverview } from './MapOverview.tsx'
import { figuresOf, lineTone, noteOf, sourcesOf, standing, toneOf, visitsOf, type Source, type Tone } from './steps.ts'

export type Places = Record<string, Place>
export interface Editing { insert: (l: Link) => void; connect: (from: string, to: string) => void; remove: (l: Link) => void; followUp: () => void; /** Whether the building steps take from a source. */ use: (source: string, on: boolean) => void
  /** A line let go on the empty canvas: a new step there. `all` says where everything else is. */
  drop: (from: string, at: Place, all: Places) => void }
type Kind = 'seats' | 'more' | 'hub' | 'source' | 'add' | 'wait' | 'product' | 'stop' | 'fork' | 'people' | 'rivals' | 'findings'
type Data = { p: Overview; step?: Step; expanded: boolean; selected?: string; editing: boolean; /** Nothing leads to it. */ loose?: boolean; act?: () => void; /** Which part of the workflow it belongs to. */ part?: Part; source?: Source }

type FlowNode = Node<Data, Kind>
type EdgeData = { p: Overview; tone: Tone | 'off'; path: string; label: { x: number; y: number }; mid: { x: number; y: number }; answer?: string; back?: number; insert?: () => void; remove?: () => void }

/* What a node looks like. The same pieces are stacked on a phone. */
function Product({ d }: { d: Data }) {
  const { p } = d, tint = useTint(p)
  return <button className={`product ${d.selected === 'project' ? 'selected' : ''}`} style={{ '--tint': tint } as CSSProperties} onClick={() => go(d.expanded ? `/p/${p.id}/project` : `/p/${p.id}`)}>
    <span className={`cover ${p.cover?.device ?? 'none'}`}>{p.cover ? <img src={`/api/shots/${p.cover.run}/1.jpg`} alt="" /> : <Logo p={p} size={56} />}</span>
    <span className="product-foot"><Logo p={p} size={30} /><span><b>{p.name}</b><small>{p.paused ? 'Schedule paused' : standing(p)}</small></span></span>
    {p.readiness !== null && <span className="ready"><i style={{ width: `${p.early && p.core ? p.core.done / p.core.of * 100 : p.readiness}%` }} /></span>}
  </button>
}
/** A job, or a step you wrote. */
function Stop({ d }: { d: Data }) {
  const { p, step } = d, s = step!, f = figuresOf(p, s), runs = useContext(RunsNow), tone = toneOf(p, s)
  return <button className={`stop ${tone} ${d.selected === s.id ? 'selected' : ''} ${s.type} ${d.loose ? 'loose' : ''}`} onClick={() => go(`/p/${p.id}/${s.id}`)}>
    <span className="stop-head"><span className="glyph" aria-hidden><Icon name={glyph(s.kind ?? 'ask')} size={14} /></span><b title={s.title}>{s.title}</b>{s.times && <em>{s.times}×</em>}<i className={`dot ${tone}`} title={tone === 'asking' ? 'Needs you' : tone === 'idle' ? 'Not run yet' : tone === 'skipped' ? 'Not needed' : tone === 'paused' ? 'Paused' : STATUS[tone]} /></span>
    <span className="stop-body"><small>{d.loose ? 'Not connected' : noteOf(p, s)}</small><Beat runs={runsOf(runs, p, s)} /></span>
    <span className="figures">{f ? <><span>{f.running ? <Took r={f.running} /> : span(f.time)}</span>{f.cost > 0 && <span>{usd(f.cost)}</span>}<span>{f.running ? '' : ago(f.at)}</span></> : <span>No runs</span>}</span>
  </button>
}
function Fork({ d }: { d: Data }) {
  const s = d.step!, t = toneOf(d.p, s)
  return <button className={`stop fork ${t} ${d.selected === s.id ? 'selected' : ''} ${d.loose ? 'loose' : ''}`} title={s.by === 'rule' && s.rule ? ruleText(s.rule) : undefined} onClick={() => go(`/p/${d.p.id}/${s.id}`)}>
    <span className="pill"><Icon name="decide" size={14} /><b title={s.title}>{s.title}</b></span><small>{d.loose ? 'Not connected' : noteOf(d.p, s)}</small>
  </button>
}
function Visit({ d, of }: { d: Data; of: ReturnType<typeof visitsOf>[number] }) {
  const { p } = d, { who, visit: r, guest } = of, t = r?.run?.status ?? 'idle', view = `persona-${who.id}`
  const account = guest ? undefined : tierName(p, r?.run?.params.tier ?? p.signsInAs[who.id])?.split(/[ ,]/)[0]
  return <button className={`visit ${t} ${guest ? 'guest' : ''} ${d.selected === view ? 'selected' : ''}`} onClick={() => go(`/p/${p.id}/${view}`)}>
    <span className="visit-head"><Face persona={who} state={t} /><span><b>{who.name}</b><small className={t === 'done' ? `outcome ${r?.outcome?.replace(/ /g, '-')}` : ''}>{t === 'done' && r?.outcome ? OUTCOME[r.outcome] ?? r.outcome : t === 'idle' ? guest ? 'Did not come' : 'Not sent yet' : t === 'failed' ? 'Failed, see why' : STATUS[t]}</small></span>{account && <em className="tier">{account}</em>}{guest && <em className="tier came" title={`${REASONS[guest.reason].by} ${guest.host}`}><Icon name={guest.reason} size={12} />{guest.host.split(' ')[0]}</em>}</span>
    {r?.story ? <q>{r.story}</q> : <q className="goal">{who.goal}</q>}
    {r?.run?.startedAt && <span className="figures"><span><Took r={r.run} /></span>{r.run.cost > 0 && <span>{usd(r.run.cost)}</span>}<span>{r.run.finishedAt ? ago(r.run.finishedAt) : ''}</span></span>}
  </button>
}
/** The people of one step: each has a line of their own, which moves while they are using the product. */
const HEAD = 30, CARD = 116, PITCH = 132, INDENT = 24
export const BRANCH = 42
/** Rivals are shorter, because there are more of them. */
export const RIVAL = 54, RIVALS = 62
export const fanHeight = (n: number, card = CARD, pitch = PITCH) => HEAD + n * pitch - (pitch - card)
export const fanMiddle = (n: number, card = CARD, pitch = PITCH) => (HEAD + fanHeight(n, card, pitch)) / 2
/** Lines from one point to every card, and from there back together. */
export function Branches({ p, tones, hosts = [], card = CARD, pitch = PITCH, ends }: { /** Nothing follows them, so no lines lead on. */ ends?: boolean; p: Overview; tones: Tone[]; /** For somebody who was brought in: the place of who did it, where their line starts. */ hosts?: (number | undefined)[]; card?: number; pitch?: number }) {
  const tint = useTint(p), n = tones.length, mid = fanMiddle(n, card, pitch), w = 272 + BRANCH * 2
  const lines = tones.flatMap((t, i) => {
    const y = HEAD + i * pitch + card / 2, by = hosts[i]
    return [{ key: `${i}-in`, t, path: by !== undefined ? rounded([[BRANCH + 10, HEAD + by * pitch + card], [BRANCH + 10, y], [BRANCH + INDENT, y]]) : rounded([[0, mid], [BRANCH / 2, mid], [BRANCH / 2, y], [BRANCH, y]]) },
      ...(ends ? [] : [{ key: `${i}-out`, t: t === 'done' ? t : 'idle' as Tone, path: rounded([[w - BRANCH, y], [w - BRANCH / 2, y], [w - BRANCH / 2, mid], [w, mid]]) }])]
  }).sort((a, b) => Number(a.t === 'done') - Number(b.t === 'done') || Number(a.t === 'running') - Number(b.t === 'running'))
  return <svg width={w} height={fanHeight(n, card, pitch)} aria-hidden>{lines.map(l => <g key={l.key} style={l.t === 'done' || l.t === 'running' ? { stroke: tint } : undefined}><path d={l.path} className={`track ${l.t}`} style={l.t === 'done' || l.t === 'running' ? { stroke: tint } : undefined} />{l.t === 'running' && <path d={l.path} className="moving" />}</g>)}</svg>
}
function People({ d }: { d: Data }) {
  const s = d.step!, v = visitsOf(d.p, s), step = toneOf(d.p, s)
  return <div className={`people ${step} ${d.selected === s.id ? 'selected' : ''}`}>
    <Branches p={d.p} tones={v.map(x => step === 'idle' || step === 'skipped' ? 'idle' : x.visit?.run?.status ?? 'idle')} hosts={v.map(x => x.guest && v.findIndex(y => y.who.id === x.guest!.for))} />
    <button className="people-head" onClick={() => go(`/p/${d.p.id}/${s.id}`)}><b>{s.title}</b><small>{d.loose ? 'Not connected' : noteOf(d.p, s)}{s.times ? `, ${s.times}× in a row` : ''}</small></button>
    {v.map(x => <Visit key={x.who.id} d={d} of={x} />)}
  </div>
}
/** The rivals of the research, the strongest first: what each costs and on how much it is ahead. */
function RivalsNode({ d }: { d: Data }) {
  const s = d.step!, t = toneOf(d.p, s), f = useField(d.p)!
  return <div className={`people rivals-fan ${t} ${d.selected === s.id ? 'selected' : ''}`}>
    <Branches p={d.p} tones={f.rivals.map(() => t === 'skipped' ? 'idle' : t)} card={RIVAL} pitch={RIVALS} />
    <button className="people-head" onClick={() => go(`/p/${d.p.id}/${s.id}`)}><b>{s.title}</b><small>{d.loose ? 'Not connected' : t === 'done' && f.expected ? `You match ${f.yes} of ${f.expected} basics` : noteOf(d.p, s)}</small></button>
    {f.rivals.map(r => <button key={r.i} className={`rival ${d.selected === `rival-${r.i}` ? 'selected' : ''} ${sayOf(d.p.config.rivals, r) === 'out' ? 'out' : ''}`} title={r.weak && `Weak at: ${r.weak}`} onClick={() => go(`/p/${d.p.id}/rival-${r.i}`)}>
      <Mark name={r.name} /><span><b>{r.name}</b><small>{r.workaround ? 'The usual workaround' : r.price}</small></span>{sayOf(d.p.config.rivals, r) === 'out' ? <em className="none">Rejected</em> : f.known && <em className={r.ahead.length ? '' : 'none'}>{aheadOf(f, r)}</em>}
    </button>)}
  </div>
}
/** One agent at work on one finding: who it is, what it does right now, and for how long. */
const SEAT = 96, SEATS = 106, MOST = 6
const RANK: Partial<Record<Tone, number>> = { running: 0, queued: 1, failed: 2, done: 3 }
/** The busy ones first, then the newest. */
export const seatsOf = (p: Overview, step: string) => (p.seats[step] ?? []).toSorted((a, b) => (RANK[a.status] ?? 4) - (RANK[b.status] ?? 4) || b.run - a.run)
export function SeatCard({ s, on, title }: { s: Seat; on?: boolean; /** Shown in place of the finding. */ title?: string }) {
  const live = s.status === 'running'
  return <button className={`visit seat ${s.status} ${on ? 'selected' : ''}`} onClick={() => go(`/p/${s.projectId}/job-${s.run}`)}>
    <span className="visit-head"><AgentMark id={s.agent} state={s.status} /><span><b title={s.title}>{title ?? s.title}</b><small>{crewText(s)}</small></span></span>
    <span className={`seat-says ${live ? 'doing' : ''}`}>{live ? s.says ?? 'Starting' : s.status === 'queued' ? 'Waits for its turn' : s.says ?? STATUS[s.status]}</span>
    <span className="figures"><span>{live && s.startedAt ? <Took r={s as never} /> : s.startedAt && s.finishedAt ? span(s.finishedAt - s.startedAt) : STATUS[s.status]}</span>{s.cost > 0 && <span>{usd(s.cost)}</span>}<span>{s.finishedAt ? ago(s.finishedAt) : live ? 'Now' : ''}</span></span>
  </button>
}
/** The agents of a step side by side, like the people of a visit: one line for each, which moves while it works. */
function Seats({ d }: { d: Data }) {
  const id = d.step!.id, all = seatsOf(d.p, id), some = all.slice(0, MOST), live = all.filter(s => s.status === 'running').length, hand = id === '+now'
  const note = live ? `${live} ${live === 1 ? 'agent' : 'agents'} at work` : hand ? 'Waiting' : noteOf(d.p, d.step!)
  return <div className={`people seats ${live ? 'running' : ''} ${d.selected === id ? 'selected' : ''}`}>
    <Branches p={d.p} tones={some.map(s => s.status)} card={SEAT} pitch={SEATS} />
    <button className="people-head" onClick={() => go(hand ? `/build/${d.p.id}` : `/p/${d.p.id}/${id}`)}><b>{d.step!.title}</b><small>{note}{all.length > MOST ? `, ${all.length} in all` : ''}</small></button>
    {some.map(s => <SeatCard key={s.run} s={s} on={d.selected === `job-${s.run}`} />)}
  </div>
}
type Part = 'discover' | 'sources' | 'build'
const PARTS: Record<Part, { title: string; icon: IconName }> = { discover: { title: 'Discover', icon: 'search' }, sources: { title: 'Sources', icon: 'intake' }, build: { title: 'Build', icon: 'fix' } }
/** What each part of the workflow has for you, in a few words. */
function factsOf(p: Overview, part: Part, feeds: Feed[]): string {
  const b = p.backlog, some = (list: [number, string][], none: string) => list.filter(x => x[0]).slice(0, 2).map(([n, l]) => `${n} ${l}`).join(', ') || none
  if (part === 'discover') return some([[p.counts.new, 'to decide'], [p.votes.filter(v => v.status !== 'making').length, 'to vote on']], 'Nothing to decide')
  if (part === 'sources') { const used = sourcesOf(p, feeds).filter(x => x.used); return `${used.length} in use` }
  return some([[b.plan, 'to approve'], [b.going, 'being built'], [b.review, 'to review'], [b.ready, 'ready']], 'Nothing decided yet')
}
/** The way through the whole workflow in one line. Each part brings you to its place on the canvas. */
function Way({ p, show, presets }: { p: Overview; show: (part: Part) => void; presets?: () => void }) {
  const feeds = useContext(SettingsNow)?.feeds ?? none
  return <nav className="way-bar float" aria-label="Parts of the workflow">{(['discover', 'sources', 'build'] as const).map(k => <button key={k} onClick={() => show(k)}><Icon name={PARTS[k].icon} size={14} /><b>{PARTS[k].title}</b><small>{factsOf(p, k, feeds)}</small></button>)}{presets && <button className="way-presets" onClick={() => presets()}><Icon name="arrange" size={13} /><b>Presets</b></button>}</nav>
}
/** The one place everything meets before it is built, wherever it came from. */
function Hub({ d }: { d: Data }) {
  const { ready: n, asked } = d.p.backlog
  return <button className={`tally hub ${n ? 'has' : ''} ${d.selected === '+backlog' ? 'selected' : ''}`} onClick={() => go(`/p/${d.p.id}/+backlog`)}><b>Backlog</b><strong>{n}</strong><small>{asked ? `${asked} ${asked === 1 ? 'needs' : 'need'} your yes` : n ? 'Ready to build' : 'Nothing decided'}</small></button>
}
/** A tool that work comes from: how much of it waits in the backlog, and when it was last asked. */
function SourceNode({ d }: { d: Data }) {
  const { p, source: x } = d, { step: s, key, used } = x!, f = s ? figuresOf(p, s) : null, tone = s ? toneOf(p, s) : p.counts.inLinear ? 'done' : 'idle', on = d.selected === x!.view || (!!s && d.selected === s.id)
  return <button className={`stop source ${tone} ${used ? '' : 'unused'} ${on ? 'selected' : ''}`} onClick={() => go(`/p/${p.id}/${x!.view}`)}>
    <span className="stop-head"><span className="glyph" aria-hidden><Icon name={key === 'linear' ? 'open' : 'intake'} size={14} /></span><b title={x!.name}>{x!.name}</b><i className={`dot ${used ? tone : 'idle'}`} title={used ? tone === 'idle' ? 'Not asked yet' : tone === 'done' ? 'Used for building' : noteOf(p, s!) : 'Not used for building'} /></span>
    <span className="stop-body"><small>{!used ? 'Not used for building' : tone === 'failed' ? 'Failed, see why' : tone === 'running' || tone === 'queued' ? 'Asking' : x!.all ? `${x!.all} open` : s || p.counts.inLinear ? 'Nothing open' : 'Nothing sent'}</small></span>
    <span className="figures"><span>{used && x!.asked ? `${x!.asked} need your yes` : key === 'linear' && p.counts.inLinear ? `${p.counts.done} of ${p.counts.inLinear} done` : f ? '' : s ? 'Not asked yet' : 'No issues'}</span>{f && <span>{ago(f.at)}</span>}</span>
  </button>
}
/** A gate the workflow stops at. While it waits for you, you can answer right here. */
function WaitNode({ d }: { d: Data }) {
  const { p, step } = d, s = step!, t = toneOf(p, s), open = t === 'asking' || t === 'paused'
  return <div className={`stop gate ${t} ${d.selected === s.id ? 'selected' : ''} ${d.loose ? 'loose' : ''}`}>
    <button className="gate-main" onClick={() => go(`/p/${p.id}/${s.id}`)}><span className="stop-head"><span className="glyph" aria-hidden><Icon name={iconOf(s)} size={14} /></span><b title={s.title}>{s.title}</b><i className={`dot ${t}`} title={t === 'asking' ? 'Needs you' : t === 'paused' ? 'Paused' : t === 'done' ? 'Done' : 'Not reached yet'} /></span><span className="stop-body"><small>{d.loose ? 'Not connected' : noteOf(p, s)}</small></span></button>
    <span className={open ? 'gate-acts nodrag' : 'figures'}>{open ? <Answers p={p} s={s} /> : <span>{HOLDS[s.hold!].label}</span>}</span>
  </div>
}
const AddNode = ({ d }: { d: Data }) => <button className="more-steps add-source" onClick={d.act}><Icon name="plus" size={14} /><span><b>Add a source</b></span></button>
function FindingsNode({ d }: { d: Data }) {
  const s = d.p.peek.severity, n = d.p.counts.new
  return <button className={`tally ${n ? 'has' : ''} ${d.selected === 'findings' ? 'selected' : ''}`} onClick={() => go(`/p/${d.p.id}/findings`)}>
    <b>Findings</b><strong>{n}</strong>
    {n > 0 && <span className="severity" aria-hidden>{['high', 'medium', 'low'].map((k, i) => s[i] > 0 && <i key={k} className={k} style={{ flexGrow: s[i] }} />)}</span>}
    <small>{n ? s[0] ? `${s[0]} important` : d.p.config.evidence ? 'proven' : 'to review' : d.p.counts.accepted ? 'All reviewed' : 'None yet'}</small>
  </button>
}
/** Offered behind the backlog while nothing follows it. */
const More = ({ d }: { d: Data }) => <button className="more-steps" onClick={d.act}><Icon name="plus" size={14} /><span><b>Let agents build it</b><small>Pick, vote, implement, try, tell</small></span></button>
const VIEW: Record<Kind, (x: { d: Data }) => ReactNode> = { hub: Hub, source: SourceNode, wait: WaitNode, add: AddNode, seats: Seats, more: More, product: Product, stop: Stop, fork: Fork, people: People, rivals: RivalsNode, findings: FindingsNode }

const wrap = (kind: Kind) => ({ data }: NodeProps<FlowNode>) => {
  const View = VIEW[kind], step = data.editing && kind !== 'more' && kind !== 'add' && data.step?.id !== '+now', into = step && kind !== 'findings' && (kind !== 'source' || data.source!.view === data.step?.id), dock = kind === 'source' || kind === 'wait' ? 'stop' : kind === 'hub' || kind === 'findings' ? 'tally' : kind
  return <>{kind !== 'product' && <Handle type="target" position={Position.Left} isConnectable={into} className={into ? `dock ${dock}-dock` : ''} />}<View d={data} /><Handle type="source" position={Position.Right} isConnectable={step} className={step ? `dock ${dock}-dock` : ''} /></>
}
const nodeTypes = { hub: wrap('hub'), source: wrap('source'), wait: wrap('wait'), add: wrap('add'), seats: wrap('seats'), more: wrap('more'), product: wrap('product'), stop: wrap('stop'), fork: wrap('fork'), people: wrap('people'), rivals: wrap('rivals'), findings: wrap('findings') }

function Track({ data }: EdgeProps<Edge<EdgeData>>) {
  const { p, tone: t, path, label, mid, answer, back, insert, remove } = data!, tint = useTint(p), [hot, setHot] = useState(false)
  const at = (q: { x: number; y: number }) => ({ transform: `translate(-50%,-50%) translate(${q.x}px,${q.y}px)` })
  return <g onMouseEnter={() => setHot(true)} onMouseLeave={() => setHot(false)}><BaseEdge path={path} className={`track ${t} ${hot && remove ? 'hot' : ''}`} style={t === 'done' || t === 'running' ? { stroke: tint } : undefined} />{t === 'running' && <path d={path} className="moving" style={{ stroke: tint }} />}
    <EdgeLabelRenderer>
      {answer && <span className={`answer ${t}`} style={at(label)}>{back ? `${answer}, again${back > 1 ? ` up to ${back}×` : ''}` : answer}</span>}
      {(insert || remove) && <span className={`on-line nopan nodrag ${hot ? 'hot' : ''}`} style={at(mid)}>{insert && <button className="insert" title="Add a step here" aria-label="Add a step here" onClick={insert}><Icon name="plus" size={13} /></button>}{remove && <button className="insert cut" title="Remove this line" aria-label="Remove this line" onClick={remove}><Icon name="close" size={11} /></button>}</span>}
    </EdgeLabelRenderer></g>
}
export const edgeTypes = { track: Track }

const size = (s: Step, p: Overview, expanded: boolean): Omit<Box, 'id'> & { type: Kind } => {
  if (s.type === 'decide') return { type: 'fork', w: 160, h: 98, at: 57, open: true }
  if (s.type === 'wait') return { type: 'wait', w: 188, h: 98, at: 57, open: true }
  const n = s.kind === 'persona' ? visitsOf(p, s).length : 0
  if (n && expanded) return { type: 'people', w: 272 + BRANCH * 2, h: fanHeight(n), at: fanMiddle(n), open: true }
  const r = expanded && s.kind === 'competitors' ? p.peek.rivals?.length : 0
  if (r) return { type: 'rivals', w: 272 + BRANCH * 2, h: fanHeight(r, RIVAL, RIVALS), at: fanMiddle(r, RIVAL, RIVALS), open: true, grown: true }
  const a = expanded && ITEMS.has(s.kind!) ? Math.min(MOST, p.seats[s.id]?.length ?? 0) : 0
  if (a) return { type: 'seats', w: 272 + BRANCH * 2, h: fanHeight(a, SEAT, SEATS), at: fanMiddle(a, SEAT, SEATS), open: true, grown: true }
  return { type: 'stop', w: 188, h: 98, at: 57, open: true }
}
/** Work you started yourself, while no step of the workflow does that kind of work. */
const byHand: Step = { id: '+now', type: 'job', kind: 'fix', title: 'Started by hand' }

/** One project as nodes and lines, all in one flow: what the factory finds out and what other tools ask for meet in the backlog, and from there it is built. */
function lane(p: Overview, y: number, expanded: boolean, feeds: Feed[], selected?: string, edit?: Editing, places?: Places | null, presets?: (half?: Half) => void, addSource?: () => void) {
  const { steps, links } = p.workflow, { front, behind } = sides(p.workflow), kind: Record<string, Kind> = { project: 'product', findings: 'findings', [LINEAR]: 'hub' }
  // Each source stands beside the findings. Linear is always one, and the step that reads it is part of its node.
  const all = sourcesOf(p, feeds), found = all[0], from = new Map(all.slice(1).filter(x => expanded || x.step).map(x => [x.key === 'linear' ? '+linear' : x.step!.id, x])), hidden = from.get('+linear')?.step?.id
  const shown = steps.filter(s => s.id !== hidden)
  const boxes: Box[] = [{ id: 'project', w: 252, h: 212, at: 106 }, ...shown.filter(s => !from.has(s.id)).map(s => { const { type, ...b } = size(s, p, expanded); kind[s.id] = type; return { id: s.id, ...b } }), { id: 'findings', w: 148, h: 128, at: 64 }, ...[...from.keys()].map(id => { kind[id] = 'source'; return { id, w: 188, h: 98, at: 57, open: true, late: true } })]
  const lines: (Line & { link?: Link; /** Only holds its place. */ quiet?: boolean; source?: string })[] = links.filter(l => l.to !== hidden && !(l.from === START && from.has(l.to))).map(l => ({ ...l, from: l.from === START ? 'project' : l.from, link: l }))
  for (const s of steps) {
    // What runs behind the backlog works on findings that are there already.
    if (!front.has(s.id) || s.id === hidden || from.has(s.id)) continue
    // The overview page is an end in itself: it reports no findings.
    if (s.type === 'decide') for (const a of answersOf(s)) { if (!links.some(l => l.from === s.id && l.answer === a)) lines.push({ from: s.id, to: 'findings', answer: a, link: { from: s.id, to: 'findings', answer: a } }) }
    else if (s.kind !== 'document' && s.kind !== 'index' && !links.some(l => l.from === s.id && !l.back)) lines.push({ from: s.id, to: 'findings', link: { from: s.id, to: 'findings' } })
  }
  if (!lines.some(l => l.to === 'findings')) lines.push({ from: steps.findLast(s => front.has(s.id) && s.id !== hidden && !from.has(s.id))?.id ?? 'project', to: 'findings' })
  lines.push({ from: 'findings', to: LINEAR, source: 'discover', quiet: !found.used })
  for (const [id, x] of from) lines.push({ from: id, to: LINEAR, source: x.key, quiet: !x.used })
  if (expanded && addSource) { boxes.push({ id: '+source', w: 188, h: 40, at: 20, open: true, late: true }); kind['+source'] = 'add'; lines.push({ from: '+source', to: LINEAR, quiet: true }) }
  boxes.push({ id: LINEAR, w: 148, h: 128, at: 64 })
  if (expanded && p.seats['+now']) { const { type, ...b } = size(byHand, p, true); boxes.push({ id: '+now', ...b }); kind['+now'] = type; lines.push({ from: LINEAR, to: '+now' }) }
  if ((edit || presets) && !behind.size) { boxes.push({ id: '+more', w: 240, h: 58, at: 29, open: true }); kind['+more'] = 'more'; lines.push({ from: LINEAR, to: '+more' }) }
  const partOf = (id: string): Part => from.has(id) || id === '+source' ? 'sources' : id === LINEAR || id[0] === '+' || behind.has(id) ? 'build' : 'discover', gap = edit ? 76 : expanded ? 52 : 40
  // Building used to stand below, on a row of its own. A canvas kept from then is joined here: that half moves behind the findings as one piece.
  const f = places?.findings, hub = places?.[LINEAR]
  if (places && f && hub && hub.x < f.x + 148) { const dx = f.x + 168 + gap - hub.x, dy = f.y - hub.y; places = Object.fromEntries(Object.entries(places).map(([id, q]) => [id, id === LINEAR || behind.has(id) ? { x: q.x + dx, y: q.y + dy } : q])) }
  const at = places ? arrange(boxes, lines, places) : layout(boxes, lines, gap)
  const nodes: FlowNode[] = boxes.map(b => ({ id: `${p.id}:${b.id}`, type: kind[b.id], position: { x: at.boxes[b.id].x, y: y + at.boxes[b.id].y }, data: { p, step: b.id === '+now' ? byHand : from.get(b.id)?.step ?? steps.find(s => s.id === b.id), expanded, selected, editing: !!edit, part: partOf(b.id), ...(from.has(b.id) && { source: from.get(b.id) }), ...(b.id === '+more' && { act: edit?.followUp ?? (() => presets?.('build')) }), ...(b.id === '+source' && { act: addSource }), loose: !['project', 'findings', LINEAR].includes(b.id) && b.id[0] !== '+' && !front.has(b.id) && !behind.has(b.id) } }))
  const edges: Edge<EdgeData>[] = lines.map((l, i) => ({
    id: `${p.id}:${i}:${l.from}>${l.to}`, type: 'track', source: `${p.id}:${l.from}`, target: `${p.id}:${l.to}`, zIndex: 0,
    data: {
      p, tone: l.to === '+more' ? 'idle' : l.to === '+now' ? 'running' : l.source === 'discover' ? p.counts.accepted || p.counts.inLinear ? 'done' : 'idle' : l.source ? from.get(l.from)?.step && toneOf(p, from.get(l.from)!.step!) === 'running' ? 'running' : from.get(l.from)?.all ? 'done' : 'idle' : lineTone(p, l.link ?? l), ...at.lines[i], answer: l.answer, back: l.back ? steps.find(s => s.id === l.from)?.max ?? 1 : undefined,
      insert: edit && l.link && !l.back ? () => edit.insert(l.link!) : undefined, remove: edit && l.source ? () => edit.use(l.source!, false) : edit && l.link && l.to !== 'findings' ? () => edit.remove(l.link!) : undefined,
    },
  }))
  for (const [i, l] of lines.entries()) if (l.quiet) edges[i].hidden = true
  // Everything was laid out from the top of this lane.
  if (y) for (const e of edges) e.data = lower(e.data!, y)
  // Travelled lines lie on top of the ones that were not taken.
  const over = (e: Edge<EdgeData>) => ['off', 'idle', 'skipped', 'cancelled', 'queued'].includes(e.data!.tone) ? 0 : 1
  const { '+more': _, '+now': __, ...spots } = at.boxes
  return { nodes, edges: edges.filter(e => !e.hidden).sort((a, b) => over(a) - over(b)), height: at.height, spots }
}

/** Places are kept as they were for the narrower steps of before, so a workflow you arranged keeps its shape. */
const SPREAD = 1.2
const spread = (at: Places, by: number): Places => Object.fromEntries(Object.entries(at).map(([k, v]) => [k, { x: Math.round(v.x * by), y: v.y }]))

const none: never[] = []
const query = matchMedia('(max-width: 760px)')
export function useNarrow() {
  const [v, set] = useState(query.matches)
  useEffect(() => { const f = () => set(query.matches); query.addEventListener('change', f); return () => query.removeEventListener('change', f) }, [])
  return v
}

function Stack({ nodes, expanded, presets }: { nodes: FlowNode[]; expanded: boolean; presets?: () => void }) {
  const d = nodes[0].data, ran = (s: Step) => toneOf(d.p, s) !== 'skipped', feeds = useContext(SettingsNow)?.feeds ?? none
  const steps = nodes.slice(1).filter(n => expanded ? !n.data.step || ran(n.data.step) || n.data.editing || n.type === 'source' : n.type === 'findings' || n.type === 'hub' || ['persona', 'competitors', 'plan'].includes(n.data.step?.kind ?? '') || (n.data.step && toneOf(d.p, n.data.step) === 'asking'))
  const head = (k: Part) => <div className="way-head"><button onClick={() => go(k === 'discover' ? `/findings/${d.p.id}` : k === 'build' ? `/build/${d.p.id}` : `/p/${d.p.id}/+backlog`)}><Icon name={PARTS[k].icon} size={16} /><b>{PARTS[k].title}</b><small>{factsOf(d.p, k, feeds)}</small></button>{k === 'build' && presets && <button className="small" onClick={() => presets()}><Icon name="arrange" size={13} />Presets</button>}</div>
  return <section className="stack"><Product d={d} />{(['discover', 'sources', 'build'] as const).map(k => { const mine = steps.filter(n => n.data.part === k).sort((a, b) => Number(b.type === 'hub') - Number(a.type === 'hub')); return mine.length > 0 && <div key={k} className="stack-steps">{expanded && head(k)}{mine.map(n => { const V = VIEW[n.type!]; return <V key={n.id} d={n.data} /> })}</div> })}</section>
}

export function Flow({ projects, expanded = false, selected, panel = 0, edit, move, presets, addSource }: { /** Opens the ready-made beginnings. */ presets?: (half?: Half) => void; /** Offers other places that work can come from. */ addSource?: () => void; projects: Overview[]; expanded?: boolean; selected?: string; panel?: number; edit?: Editing; /** Keeps where the nodes of one project were put. Null arranges them again. */ move?: (places: Places | null) => Promise<boolean> }) {
  // While a node is dragged, and until the factory has saved it, the page knows better where things are.
  const [held, setHeld] = useState<Places | null>(null), kept = JSON.stringify(projects[0]?.config.places ?? null), saved = move ? held ?? projects[0]?.config.places : null, places = useMemo(() => saved ? spread(saved, SPREAD) : null, [saved])
  useEffect(() => setHeld(null), [kept])
  const sizes = useRef(new Map<string, { width: number; height: number }>()), was = useRef({ nodes: new Map<string, FlowNode>(), edges: new Map<string, Edge<EdgeData>>() })
  const feeds = useContext(SettingsNow)?.feeds ?? none
  const { nodes, edges, lanes, spots } = useMemo(() => {
    let spots: Places = {}
    let y = 0
    const nodes: FlowNode[] = [], edges: Edge<EdgeData>[] = [], lanes: FlowNode[][] = []
    for (const p of projects) { const l = lane(p, y, expanded, feeds, selected, edit, places, presets, addSource); spots = l.spots; nodes.push(...l.nodes); lanes.push(l.nodes); edges.push(...l.edges); y += l.height + 48 }
    return { nodes: steady(nodes, was.current.nodes, sizes.current), edges: steady(edges, was.current.edges), lanes, spots }
  }, [projects, expanded, feeds, selected, edit, places, presets, addSource])
  const [flow, setFlow] = useState<ReactFlowInstance<FlowNode, Edge<EdgeData>> | null>(null)
  const runs = useLive<Doings>('/activity').data?.runs ?? none, narrow = useNarrow(), field = useField(projects[0])
  // An open panel covers the right side, so bring the selected step into the part that is still free.
  const inside = (n: FlowNode) => n.type === 'people' ? visitsOf(n.data.p, n.data.step!).findIndex(v => `persona-${v.who.id}` === selected) : n.type === 'rivals' ? field?.rivals.findIndex(r => `rival-${r.i}` === selected) ?? -1 : n.type === 'seats' ? seatsOf(n.data.p, n.data.step!.id).findIndex(s => `job-${s.run}` === selected) : -1
  const spot = nodes.find(n => n.id.endsWith(`:${selected === '+backlog' ? LINEAR : selected === 'linear' ? '+linear' : selected}`) || (!!selected && n.type === 'source' && n.data.step?.id === selected)) ?? nodes.find(n => inside(n) >= 0), fan = spot?.type === 'people' || spot?.type === 'rivals' || spot?.type === 'seats', [card, pitch] = spot?.type === 'rivals' ? [RIVAL, RIVALS] : spot?.type === 'seats' ? [SEAT, SEATS] : [CARD, PITCH]
  const x = spot?.position.x, y = spot && spot.position.y + (fan ? HEAD + card / 2 + Math.max(0, inside(spot)) * pitch : 60), half = fan ? 136 + BRANCH : spot?.type === 'fork' ? 80 : spot?.type === 'hub' || spot?.type === 'findings' ? 74 : 94
  // Moving a node does not move the view with it.
  const target = useRef({ x, y, half }); target.current = { x, y, half }
  useEffect(() => { const t = target.current; if (flow && panel && t.x !== undefined && t.y !== undefined) void flow.setCenter(t.x + t.half + panel / 2 / 0.9, t.y, { zoom: 0.9, duration: 420 }) }, [flow, panel, selected, x === undefined])
  const fit = { padding: { top: '64px', bottom: '84px', left: '36px', right: '36px' }, maxZoom: 1.05 } as const
  // The overview fits the width, so it stays readable; more projects continue below and scroll.
  const start = (f: ReactFlowInstance<FlowNode, Edge<EdgeData>>) => {
    const b = f.getNodesBounds(nodes), w = innerWidth, h = innerHeight - 76, zoom = Math.min(1.05, (w - 72) / b.width), first = nodes.find(n => n.type === 'product'), stopped = nodes.find(n => n.data.step && n.type !== 'source' && ['asking', 'paused'].includes(toneOf(n.data.p, n.data.step)))
    // While it waits for you, that is the place to look at.
    if (expanded && zoom < 0.62 && stopped) return void f.setViewport({ x: w / 2 - (stopped.position.x + 94) * 0.8, y: h / 2 - 30 - (stopped.position.y + 57) * 0.8, zoom: 0.8 })
    // A workflow too long to read in one view opens at its beginning; the button beside the zoom shows all of it.
    if (expanded && zoom < 0.42 && first) return void f.setViewport({ x: 36 - first.position.x * 0.62, y: h / 2 - 30 - (first.position.y + 106) * 0.62, zoom: 0.62 })
    if (expanded || (h - 114) / b.height > Math.min(zoom, 0.72)) void f.fitView(fit)
    else void f.setViewport({ x: (w - b.width * zoom) / 2 - b.x * zoom, y: 30 - b.y * zoom, zoom })
  }
  const shape = nodes.map(n => n.id).join()
  useEffect(() => {
    if (!flow || panel) return
    // New nodes are measured first.
    const t = setTimeout(() => start(flow), 60), f = () => start(flow)
    addEventListener('resize', f); return () => { clearTimeout(t); removeEventListener('resize', f) }
  }, [flow, panel > 0, shape, expanded])
  if (narrow) return <RunsNow value={runs}><div className="stacks">{lanes.map(l => <Stack key={l[0].id} nodes={l} expanded={expanded} presets={presets} />)}</div></RunsNow>
  const id = (v: string) => v.slice(v.indexOf(':') + 1), source = (v: string) => id(v) === 'project' ? START : id(v)
  // A line from a source to the backlog says that building takes from it.
  const sourceKey = (v: string) => id(v) === 'findings' ? 'discover' : nodes.find(n => n.id === v)?.data.source?.key, fixed = (v: string) => id(v) === 'findings' || id(v) === '+linear'
  const show = (part: Part) => { const mine = nodes.filter(n => n.data.part === part || (part === 'sources' && ['findings', 'hub'].includes(n.type!))); void flow?.fitView({ ...fit, nodes: mine, maxZoom: 0.95, duration: 420 }) }
  const dragged = (n: FlowNode) => spread({ ...spots, [id(n.id)]: { x: Math.round(n.position.x), y: Math.round(n.position.y) } }, 1 / SPREAD)
  return <RunsNow value={runs}>
    <ReactFlow<FlowNode, Edge<EdgeData>> onInit={setFlow} onNodesChange={cs => { for (const c of cs) if (c.type === 'dimensions' && c.dimensions) sizes.current.set(c.id, c.dimensions) }} nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} minZoom={0.15} maxZoom={1.6} className={edit ? 'editing' : ''}
      onConnect={c => { const key = sourceKey(c.source); if (key && id(c.target) === LINEAR) edit?.use(key, true); else if (!fixed(c.source)) edit?.connect(source(c.source), id(c.target)) }} connectionRadius={46}
      onConnectEnd={(e, c) => { if (!edit || !flow || c.toNode || !c.fromNode || c.fromHandle?.type !== 'source' || fixed(c.fromNode.id)) return; const t = 'changedTouches' in e ? e.changedTouches[0] : e, q = flow.screenToFlowPosition({ x: t.clientX, y: t.clientY }); edit.drop(source(c.fromNode.id), { x: Math.round((q.x - 94) / SPREAD), y: Math.round(q.y - 57) }, spread(spots, 1 / SPREAD)) }}
      onNodeDrag={(_, n) => setHeld(dragged(n))} onNodeDragStop={(_, n) => { const all = dragged(n); setHeld(all); void move?.(all).then(ok => ok || setHeld(null)) }} nodeDragThreshold={5}
      nodesDraggable={!!move} nodesConnectable={!!edit} nodesFocusable={false} edgesFocusable={false} elementsSelectable={false} panOnScroll proOptions={{ hideAttribution: true }}>
      <Background variant={BackgroundVariant.Cross} gap={36} size={5} color="var(--grid)" />
      <MapOverview<FlowNode> look={n => n.data.step ? toneOf(n.data.p, n.data.step) : ''} cover={panel} />
    </ReactFlow>
    {expanded && projects[0] && <Way p={projects[0]} show={show} presets={presets} />}
    <div className="zoom float" role="group" aria-label="Zoom">
      <button className="icon-button" aria-label="Zoom out" onClick={() => flow?.zoomOut({ duration: 200 })}><Icon name="zoomout" /></button>
      <button className="icon-button" aria-label="Zoom in" onClick={() => flow?.zoomIn({ duration: 200 })}><Icon name="zoomin" /></button>
      <button className="icon-button" aria-label="Show everything" onClick={() => flow?.fitView({ ...fit, duration: 300 })}><Icon name="fit" /></button>
      {move && places && <button className="tidy" onClick={() => { setHeld(null); void move(null) }}><Icon name="arrange" size={14} />Tidy up</button>}
    </div>
  </RunsNow>
}
