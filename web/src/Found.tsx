/** How the competitors were found, drawn like the workflow: what it started from, what it searched, what it weighed and what came of it. */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Background, BackgroundVariant, Handle, Position, ReactFlow, type Edge, type Node, type NodeProps, type ReactFlowInstance } from '@xyflow/react'
import { chosen } from '../../server/fields.ts'
import { kept, sameRival, sayOf, trailOf, type Trail, type Weighed } from '../../server/rivals.ts'
import { ago, api, go, useLive, type Detail, type Finding, type Overview, type Run, type RunDetail, type Step } from './api.ts'
import { AddRival, RivalActs, waiting } from './Choice.tsx'
import { Branches, BRANCH, edgeTypes, fanHeight, fanMiddle, RIVAL, RIVALS, useNarrow } from './Flow.tsx'
import { Icon, type IconName } from './Icon.tsx'
import { layout, type Box, type Line } from './layout.ts'
import { Mark } from './Rivals.tsx'
import { nameFor } from './rivals.ts'
import { Act, Empty, Facts, FindingLines, Note, Points, Section, Sites, Tags } from './ui.tsx'

/** So many searches are drawn. The rest is one click away. */
const SHOWN = 8
interface All { p: Overview; step: Step; base: string; trail: Trail; /** When the research began. */ at: number | null; busy: boolean; /** The run is from before reasons were written down. */ old: boolean; must: string[]; findings: Finding[] }
type Data = { a: All; at?: string }
type Kind = 'from' | 'you' | 'searches' | 'weigh' | 'in' | 'out' | 'unknown' | 'result'
const some = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`
const led = (t: Trail, q: string) => [...t.compared, ...t.leftOut ?? []].filter(r => r.foundBy === q)

function useAll(p: Overview, view: string): { all: All | null; error: string | null; none: boolean } {
  const { data: d, error } = useLive<Detail>(`/projects/${p.id}`), last = p.stages.competitors, done = d?.outputs.competitors as Run | null | undefined, id = done?.id ?? last?.id
  const { data: r } = useLive<RunDetail>(d && id ? `/runs/${id}` : null)
  const step: Step = p.workflow.steps.find(s => s.id === view) ?? { id: view, type: 'job', kind: 'competitors', title: 'Competitors' }
  const all = useMemo(() => d && r ? {
    p, step, base: `/p/${p.id}/${view}/how`, trail: trailOf(r.output, r.events), at: r.startedAt ?? r.createdAt, busy: last?.status === 'running' || last?.status === 'queued', old: !!r.output && !r.output.leftOut,
    must: kept(p.config.rivals, chosen<string>('competitors', step.set, 'include')).map(x => x.name), findings: d.findings.filter(f => f.source === 'Competitor analysis' && f.status !== 'dismissed'),
  } : null, [p, d, r, view])
  return { all, error, none: !!d && !id }
}

/* The nodes. They use the shapes of the workflow, so one look explains both. */
function Card({ d, id, icon, title, says, foot, idle }: { d: Data; id: string; icon: IconName; title: string; says: string; foot: ReactNode; idle?: boolean }) {
  return <button className={`stop ${idle ? 'idle' : 'done'} ${d.at === id ? 'selected' : ''}`} onClick={() => go(`${d.a.base}/${id}`)}>
    <span className="stop-head"><span className="glyph" aria-hidden><Icon name={icon} size={14} /></span><b>{title}</b></span><span className="stop-body"><small title={says}>{says}</small></span><span className="figures">{foot}</span></button>
}
const From = ({ d }: { d: Data }) => { const s = d.a.trail.start; return <Card d={d} id="from" icon="analyse" title="What it started from" says={s?.category ?? 'Not recorded'} foot={<span>{s ? some(s.features.length, 'feature') : 'Older run'}</span>} idle={!s} /> }
const You = ({ d }: { d: Data }) => { const { p, must, at } = d.a, out = p.config.rivals.filter(c => c.say === 'out').length, wait = waiting(p, at).length; return <Card d={d} id="you" icon="persona" title="Your choices" says={must.length || out ? `${must.length} in, ${out} rejected` : 'None yet'} foot={<span>{wait ? `${wait} for the next run` : 'Add, keep or reject'}</span>} idle={!must.length && !out} /> }
/** A group of cards with a line to each, like the people and rivals of the workflow. */
function Fan({ d, id, title, note, on, ends, children }: { d: Data; id: string; title: string; note: string; on: boolean[]; ends?: boolean; children: ReactNode }) {
  return <div className={`people rivals-fan ${d.at === id ? 'selected' : ''}`}><Branches p={d.a.p} tones={on.map(x => x ? 'done' : 'idle')} card={RIVAL} pitch={RIVALS} ends={ends} />
    <button className="people-head" onClick={() => go(`${d.a.base}/${id}`)}><b>{title}</b><small>{note}</small></button>{children}</div>
}
function Searches({ d }: { d: Data }) {
  const { trail: t, old } = d.a, all = t.searches.slice(0, SHOWN), more = t.searches.length > SHOWN
  return <Fan d={d} id="searches" title={some(t.searches.length, 'search', 'searches')} note={more ? `First ${SHOWN}, see all` : some(t.pages.length, 'page opened', 'pages opened')} on={all.map(q => old || led(t, q).length > 0)}>
    {all.map((q, i) => { const n = led(t, q).length; return <button key={q} className={`rival hf-line ${d.at === `search-${i}` ? 'selected' : ''}`} title={q} onClick={() => go(`${d.a.base}/search-${i}`)}><span className="rival-mark"><Icon name="search" size={15} /></span><span><b>{q}</b><small>{old ? 'Searched the web' : n ? `Led to ${some(n, 'product')}` : 'Led to no product'}</small></span></button> })}</Fan>
}
function Weigh({ d }: { d: Data }) {
  const { trail: t, old } = d.a
  return <button className={`stop fork done ${d.at === 'weigh' ? 'selected' : ''}`} onClick={() => go(`${d.a.base}/weigh`)}><span className="pill"><Icon name="decide" size={14} /><b>Worth comparing?</b></span><small>{old ? 'Reasons not recorded' : `${t.compared.length + t.leftOut!.length} considered`}</small></button>
}
const tag = (a: All, r: Weighed) => { const s = sayOf(a.p.config.rivals, r); return s === 'out' ? 'Rejected' : s === 'in' ? 'Kept' : r.by === 'you' ? 'Yours' : '' }
function Products({ d, side }: { d: Data; side: 'in' | 'out' }) {
  const { trail: t, a } = { trail: d.a.trail, a: d.a }, all = side === 'in' ? t.compared : t.leftOut!
  return <Fan d={d} id={side} title={side === 'in' ? 'Compared' : 'Left out'} note={some(all.length, 'product')} on={all.map(() => side === 'in')} ends={side === 'out'}>
    {all.map((r, i) => { const name = nameFor(r.name).name, id = `${side}-${i}`, why = r.why || (r.by === 'you' && side === 'out' ? 'You rejected it' : 'Reason not recorded'); return <button key={id} className={`rival hf-line ${side} ${d.at === id ? 'selected' : ''}`} title={why} onClick={() => go(`${a.base}/${id}`)}><Mark name={name} /><span><b>{name}</b><small>{why}</small></span>{tag(a, r) && <em className="none">{tag(a, r)}</em>}</button> })}</Fan>
}
const Unknown = ({ d }: { d: Data }) => <Card d={d} id="out" icon="blocked" title="Left out" says="Not recorded" foot={<span>The next run notes it</span>} idle />
const Result = ({ d }: { d: Data }) => { const n = d.a.findings.length; return <button className={`tally ${n ? 'has' : ''} ${d.at === 'result' ? 'selected' : ''}`} onClick={() => go(`${d.a.base}/result`)}><b>Findings</b><strong>{n}</strong><small>{n ? 'from comparing' : 'None yet'}</small></button> }
const VIEW: Record<Kind, (x: { d: Data }) => ReactNode> = { from: From, you: You, searches: Searches, weigh: Weigh, in: d => <Products {...d} side="in" />, out: d => <Products {...d} side="out" />, unknown: Unknown, result: Result }

/** Which node an opened part belongs to. */
const nodeOf = (at: string) => at.startsWith('search') ? 'searches' : at.replace(/-\d+$/, '')
function graph(a: All) {
  const { trail: t } = a, fan = (id: Kind, n: number): Box & { kind: Kind } => ({ id, kind: id, w: 272 + BRANCH * 2, h: fanHeight(n, RIVAL, RIVALS), at: fanMiddle(n, RIVAL, RIVALS), open: true }), card = { w: 188, h: 98, at: 57, open: true }
  const searches = Math.min(SHOWN, t.searches.length), boxes: (Box & { kind: Kind })[] = [{ id: 'from', kind: 'from', ...card }, ...(searches ? [fan('searches', searches)] : []), { id: 'you', kind: 'you', ...card, late: true }, { id: 'weigh', kind: 'weigh', w: 160, h: 98, at: 57, open: true }]
  const lines: Line[] = [...(searches ? [{ from: 'from', to: 'searches' }, { from: 'searches', to: 'weigh' }] : [{ from: 'from', to: 'weigh' }]), { from: 'you', to: 'weigh' }]
  if (t.compared.length) { boxes.push(fan('in', t.compared.length), { id: 'result', kind: 'result', w: 148, h: 128, at: 64 }); lines.push({ from: 'weigh', to: 'in', answer: 'Yes' }, { from: 'in', to: 'result' }) }
  if (t.leftOut?.length) { boxes.push(fan('out', t.leftOut.length)); lines.push({ from: 'weigh', to: 'out', answer: 'No' }) }
  else if (a.old) { boxes.push({ id: 'out', kind: 'unknown', ...card }); lines.push({ from: 'weigh', to: 'out', answer: 'No' }) }
  return { boxes, lines, at: layout(boxes, lines, 64) }
}

const Now = createContext<Data | null>(null)
type FoundNode = Node<Record<string, never>, Kind>
const wrap = (kind: Kind) => (_: NodeProps<FoundNode>) => { const d = useContext(Now)!, View = VIEW[kind]; return <><Handle type="target" position={Position.Left} isConnectable={false} /><View d={d} /><Handle type="source" position={Position.Right} isConnectable={false} /></> }
const nodeTypes = Object.fromEntries((Object.keys(VIEW) as Kind[]).map(k => [k, wrap(k)]))

/** The canvas. A click opens the details beside it. */
export function Found({ p, view, at, panel }: { p: Overview; view: string; at?: string; panel: number }) {
  const { all, error, none } = useAll(p, view), narrow = useNarrow(), [flow, setFlow] = useState<ReactFlowInstance<FoundNode, Edge> | null>(null), wait = waiting(p, all?.at).length
  const drawn = useMemo(() => {
    if (!all) return null
    const { boxes, lines, at } = graph(all)
    return { boxes, nodes: boxes.map((b): FoundNode => ({ id: b.id, type: b.kind, position: at.boxes[b.id], data: {} })),
      edges: lines.map((l, i): Edge => ({ id: `${l.from}>${l.to}`, type: 'track', source: l.from, target: l.to, data: { p, tone: l.to === 'out' || (l.from === 'you' && !all.must.length && !p.config.rivals.length) ? 'idle' : 'done', ...at.lines[i], answer: l.answer } })) }
  }, [all])
  const shape = drawn?.boxes.map(b => `${b.id}${b.h}`).join()
  useEffect(() => {
    if (!flow || !shape) return
    const fit = () => void flow.fitView({ padding: { top: '78px', bottom: '40px', left: '36px', right: `${panel + 36}px` }, maxZoom: 1.05, minZoom: panel ? 0.62 : 0.3, duration: 300, ...(panel && at ? { nodes: [{ id: nodeOf(at) }] } : {}) })
    const t = setTimeout(fit, 60); addEventListener('resize', fit); return () => { clearTimeout(t); removeEventListener('resize', fit) }
  }, [flow, shape, panel, at && nodeOf(at)])
  const d = all && { a: all, at }
  return <div className="hf">
    <header className="hf-bar float"><button className="small" onClick={() => go(`/p/${p.id}/${view}`)}><Icon name="left" size={13} />Back</button><span><b>How the competitors were found</b><small>{all ? all.busy ? 'New research is going on. This is the last one' : `Researched ${ago(all.at)}` : ''}</small></span>
      <button className="small" onClick={() => go(`/p/${p.id}/${view}/how/you`)}><Icon name="plus" size={13} />Add competitor</button>
      {all && !all.busy && <Act className={`small ${wait ? 'primary' : ''}`} title={wait ? `${some(wait, 'choice')} not used yet` : undefined} run={() => api('POST', `/projects/${p.id}/run`, p.workflow.steps.some(s => s.id === view) ? { step: view } : { kind: 'competitors' })}><Icon name="again" size={13} />Run again</Act>}</header>
    {!d || !drawn ? <div className="hf-none">{error ? <p className="error">{error}</p> : none ? <Empty>No research has run yet. Run the workflow, or this step on its own.</Empty> : <p className="muted">Loading…</p>}</div>
      : <Now value={d}>{narrow ? <div className="stacks"><section className="stack"><div className="stack-steps">{drawn.boxes.map(b => { const V = VIEW[b.kind]; return <V key={b.id} d={d} /> })}</div></section></div>
        : <><ReactFlow<FoundNode, Edge> onInit={setFlow} nodes={drawn.nodes} edges={drawn.edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes as never} minZoom={0.3} maxZoom={1.6} nodesDraggable={false} nodesConnectable={false} nodesFocusable={false} edgesFocusable={false} elementsSelectable={false} panOnScroll proOptions={{ hideAttribution: true }}><Background variant={BackgroundVariant.Cross} gap={36} size={5} color="var(--grid)" /></ReactFlow>
          <div className="zoom float" role="group" aria-label="Zoom"><button className="icon-button" aria-label="Zoom out" onClick={() => flow?.zoomOut({ duration: 200 })}><Icon name="zoomout" /></button><button className="icon-button" aria-label="Zoom in" onClick={() => flow?.zoomIn({ duration: 200 })}><Icon name="zoomin" /></button><button className="icon-button" aria-label="Show everything" onClick={() => flow?.fitView({ padding: 0.1, duration: 300 })}><Icon name="fit" /></button></div></>}</Now>}
  </div>
}

/** Products with the reason and your choice, one under the other. */
const Lines = ({ a, side }: { a: All; side: 'in' | 'out' }) => <ul className="hf-list">{(side === 'in' ? a.trail.compared : a.trail.leftOut ?? []).map((r, i) => <li key={i}><button className="hf-open" onClick={() => go(`${a.base}/${side}-${i}`)}><Mark name={nameFor(r.name).name} /><span><b>{nameFor(r.name).name}</b><small>{r.why || (r.by === 'you' ? side === 'out' ? 'You rejected it' : 'You asked for it' : 'Reason not recorded')}</small></span><Icon name="right" size={13} /></button><RivalActs p={a.p} r={r} listed={side === 'in'} /></li>)}</ul>
const Older = () => <Note icon="clock">This run is from before the factory wrote down its reasons. It shows the searches and pages from its log. The next run also notes why each product was picked and what was left out.</Note>

function Body({ a, at }: { a: All; at: string }) {
  const { trail: t, p } = a, [, kind, n] = /^(search|in|out)-(\d+)$/.exec(at) ?? []
  if (kind === 'search') { const q = t.searches[+n]; if (!q) return <Empty>The newest research has no such search.</Empty>; const from = (side: 'in' | 'out') => (side === 'in' ? t.compared : t.leftOut ?? []).flatMap((r, i) => r.foundBy === q ? [{ r, id: `${side}-${i}`, side }] : []), all = [...from('in'), ...from('out')]
    return <><Section title="Searched for"><p className="message">{q}</p></Section>{a.old ? <Older /> : <Section title="Products it led to">{all.length ? <ul className="hf-list">{all.map(({ r, id, side }) => <li key={id}><button className="hf-open" onClick={() => go(`${a.base}/${id}`)}><Mark name={nameFor(r.name).name} /><span><b>{nameFor(r.name).name}</b><small>{side === 'in' ? 'Compared' : 'Left out'}</small></span><Icon name="right" size={13} /></button></li>)}</ul> : <Empty>The agent names this search for none of the products.</Empty>}</Section>}</> }
  if (kind) { const side = kind as 'in' | 'out', r = (side === 'in' ? t.compared : t.leftOut ?? [])[+n] as (Weighed & { sources?: string[]; summary?: string }) | undefined; if (!r) return <Empty>The newest research no longer lists this product.</Empty>; const s = t.searches.indexOf(r.foundBy ?? '')
    return <><RivalActs p={p} r={r} listed={side === 'in'} />
      <Section title={side === 'in' ? 'Why it is compared' : 'Why it was left out'}>{r.why ? <p>{r.why}</p> : r.by === 'you' ? <p>{side === 'in' ? 'You asked for it.' : 'You rejected it.'}</p> : <Older />}</Section>
      {r.summary && <Section title="What it is"><p>{r.summary}</p></Section>}
      <Section title="How it was found"><Facts rows={[['Chosen by', r.by === 'you' ? 'You' : 'The agent'], ['Search', s >= 0 && <button className="small" onClick={() => go(`${a.base}/search-${s}`)}><Icon name="search" size={13} />{r.foundBy}</button>], ['Sources', <Sites urls={[r.url, ...(r.sources ?? [])]} />]]} />{s < 0 && !a.old && r.by !== 'you' && <p className="muted">The agent did not name one of its searches for this product.</p>}</Section>
      {side === 'in' && <button onClick={() => go(`/p/${p.id}/rival-${n}`)}><Icon name="competitors" size={14} />Open the comparison</button>}</> }
  if (at === 'from') return t.start ? <><p className="lead">{t.start.oneLiner}</p><Facts rows={[['Category', t.start.category], ['Features', <Tags items={t.start.features} />]]} /><Section title="Who it is for"><Points tone="people" items={t.start.audience} /></Section><Note icon="analyse" action={<button className="small" onClick={() => go(`/p/${p.id}/${p.workflow.steps.find(s => s.kind === 'analyse')?.id ?? 'analyse'}`)}>Open Analyse</button>}>This comes from the analysis. If it is wrong, the competitors will be too.</Note></> : <Older />
  if (at === 'searches') return <><Section title={some(t.searches.length, 'search', 'searches')}>{t.searches.length ? <ul className="hf-list">{t.searches.map((q, i) => <li key={q}><button className="hf-open" onClick={() => go(`${a.base}/search-${i}`)}><span className="rival-mark"><Icon name="search" size={15} /></span><span><b>{q}</b>{!a.old && <small>{led(t, q).map(r => nameFor(r.name).name).join(', ') || 'Led to no product'}</small>}</span><Icon name="right" size={13} /></button></li>)}</ul> : <Empty>Its log holds no searches.</Empty>}</Section>
    <Section title={some(t.pages.length, 'page opened', 'pages opened')}>{t.pages.length ? <Sites urls={t.pages} /> : <Empty>It opened no pages itself.</Empty>}</Section></>
  if (at === 'weigh') return <>{a.old ? <Older /> : <dl className="stats three"><div><dt>Considered</dt><dd>{t.compared.length + t.leftOut!.length}</dd></div><div><dt>Compared</dt><dd>{t.compared.length}</dd></div><div><dt>Left out</dt><dd>{t.leftOut!.length}</dd></div></dl>}
    <Section title="Compared"><Lines a={a} side="in" /></Section>{!!t.leftOut?.length && <Section title="Left out"><Lines a={a} side="out" /></Section>}</>
  if (at === 'in') return <Lines a={a} side="in" />
  if (at === 'out') return a.old ? <Older /> : <Lines a={a} side="out" />
  if (at === 'result') return <FindingLines findings={a.findings} max={20} />
  if (at === 'you') return <You2 a={a} />
  return <Empty>There is nothing at this address.</Empty>
}
function You2({ a }: { a: All }) {
  const { p, trail: t } = a, mine = p.config.rivals, out = mine.filter(c => c.say === 'out'), own = mine.filter(c => c.say === 'in'), set = a.must.filter(n => !own.some(c => sameRival(c, { name: n }))), wait = waiting(p, a.at).length, missing = t.missing.filter(n => a.must.some(m => sameRival({ name: m }, { name: n })))
  const list = (all: typeof mine) => <ul className="hf-list">{all.map(c => <li key={c.name + c.url}><span className="hf-open"><Mark name={nameFor(c.name).name} /><span><b>{nameFor(c.name).name}</b><small>{c.at > (a.at ?? 0) ? 'From the next run' : c.say === 'out' ? 'Left out' : missing.includes(c.name) ? 'The last run did not find it' : 'Compared'}</small></span></span><RivalActs p={p} r={c} listed={t.compared.some(r => sameRival(r, c))} /></li>)}</ul>
  return <><AddRival p={p} />
    {wait > 0 && <Note icon="again">{some(wait, 'choice')} will be used in the next run.</Note>}
    <Section title="Always compared">{own.length ? list(own) : !set.length && <Empty>Add one here, or press Keep on a competitor.</Empty>}{set.length > 0 && <Note icon="edit" action={p.workflow.steps.some(s => s.id === a.step.id) && <button className="small" onClick={() => go(`/p/${p.id}/${a.step.id}/step`)}>Open Set up</button>}>Also from Set up: {set.join(', ')}</Note>}</Section>
    <Section title="Never compared">{out.length ? list(out) : <Empty>Nothing is rejected.</Empty>}</Section></>
}

const TITLES: Record<string, [string, IconName]> = { from: ['What it started from', 'analyse'], you: ['Your choices', 'persona'], searches: ['Searches', 'search'], weigh: ['Worth comparing?', 'decide'], in: ['Compared', 'competitors'], out: ['Left out', 'blocked'], result: ['Findings', 'verify'] }
/** What stands behind one node. */
export function FoundPanel({ p, view, at }: { p: Overview; view: string; at: string }) {
  const { all, error } = useAll(p, view), [, side, n] = /^(in|out)-(\d+)$/.exec(at) ?? [], r = side && (side === 'in' ? all?.trail.compared : all?.trail.leftOut)?.[+n], [title, icon] = TITLES[nodeOf(at)] ?? ['Not found', 'blocked']
  return <><header className="panel-head"><div className="panel-title">{r ? <Mark name={nameFor(r.name).name} /> : <span className="glyph"><Icon name={icon} /></span>}<span><h2>{r ? nameFor(r.name).name : at.startsWith('search-') ? 'Search' : title}</h2><small>{r ? side === 'in' ? 'Compared' : 'Left out' : 'How the competitors were found'}</small></span>
    <span className="panel-tools"><button className="icon-button" aria-label="Close panel" onClick={() => go(`/p/${p.id}/${view}/how`)}><Icon name="close" /></button></span></div></header>
    <div className="panel-body" key={at}>{all ? <Body a={all} at={at} /> : error ? <p className="error">{error}</p> : <p className="muted">Loading…</p>}</div></>
}
