/** Every finding on one tree: the part of the product it is about, the topic, and the finding itself. */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Background, BackgroundVariant, ReactFlow, type Node, type NodeProps, type ReactFlowInstance, type Viewport } from '@xyflow/react'
import { nodeOf } from '../../server/marketing-rules.ts'
import { BRANCHES, MARKETING, NODE_STATES, stepOf, type MarketingStep, type NodeState } from '../../server/marketing.ts'
import { placeOf, TREE } from '../../server/topics.ts'
import { api, go, useLive, type Finding, type Overview } from './api.ts'
import { DiscoverTabs } from './Backlog.tsx'
import { Opened } from './Findings.tsx'
import { useNarrow } from './Flow.tsx'
import { Icon, type IconName } from './Icon.tsx'
import { MapOverview } from './MapOverview.tsx'
import { StepPage, type Marketing } from './Marketing.tsx'
import { ProjectPicker } from './ProjectPicker.tsx'
import { AddRequest } from './Sources.tsx'
import { aim, grow, LEAF, sizedFor, unfold, type Bough, type Print, type Rect, type Tree as Grown } from './tree.ts'
import { Empty, inOrder, showOf, SHOWS, WEIGHT, type Show } from './ui.tsx'

const ICONS: Record<string, IconName> = { core: 'core', money: 'cost', trust: 'verify', ai: 'ask', work: 'pick', look: 'visual', words: 'document', reach: 'web', code: 'fix', other: 'arrange', marketing: 'marketing' }
type Status = 'open' | Finding['status']
const STATUS: [Status, string][] = [['open', 'All open'], ['new', 'To review'], ['accepted', 'Kept'], ['dismissed', 'Dismissed']]
const done = (f: Finding) => f.linearDone || !!f.fix?.prs.some(p => p.state === 'merged')
/** From this zoom on, the titles of findings can be read. */
const READ = 0.55
const PRINT: Print = { name: 12.5, area: 14, wide: 154 }, SMALL: Print = { name: 11, area: 12, wide: 158 }

/** Marketing steps stand on the tree like findings do, and also before anything was found. */
interface StepLeaf { id: string; title: string; step: MarketingStep; /** Where it stands for the one project that is chosen, and its number. */ state?: NodeState; at?: string }
type Leaf = Finding | StepLeaf
const isStep = (x: Leaf): x is StepLeaf => 'step' in x
const STEPS = { id: 'marketing', name: 'Marketing and ads', topics: BRANCHES.map(b => ({ id: `marketing-${b.id}`, name: b.name, items: MARKETING.filter(s => s.branch === b.id).map((s): StepLeaf => ({ id: s.id, title: s.label, step: s })) })) }
type Pick = { area: string; topic?: string } | null
interface TopicData { id: string; area: string; name: string; items: Leaf[]; cols: number; /** Both inside the node. */ label: Rect; list: Rect; pad: number; stacked: boolean; back: boolean; faded: boolean; focus: boolean; at?: number | string; names?: Map<string, string>; pick: (p: Pick, leaf?: Leaf) => void; [k: string]: unknown }
interface AreaData { id: string; name: string; n: number; sev: number[]; back: boolean; stacked: boolean; faded: boolean; focus: boolean; pick: (p: Pick) => void; [k: string]: unknown }
type TreeNode = Node<TopicData, 'topic'> | Node<AreaData, 'area'> | Node<{ n: number; all: () => void }, 'root'> | Node<{ t: Grown; on: Pick }, 'lines'>

const Weights = ({ sev }: { sev: number[] }) => <span className="severity" aria-hidden>{(['high', 'medium', 'low'] as const).map((s, i) => sev[i] > 0 && <i key={s} className={s} style={{ flexGrow: sev[i] }} />)}</span>

const TopicNode = memo(({ data: d }: NodeProps<Node<TopicData, 'topic'>>) => <section className={`tr-topic ${d.back ? 'back' : ''} ${d.stacked ? 'stacked' : ''} ${d.faded ? 'faded' : ''}`} aria-label={d.name}>
  <span className="tr-name" style={{ left: d.label.x, top: d.label.y, width: d.label.w, height: d.label.h }}><button aria-pressed={d.focus} onClick={() => d.pick({ area: d.area, topic: d.id })}><b>{d.name}</b><span>{d.items.length}</span></button></span>
  <ul className={d.focus ? 'card' : ''} style={{ left: d.list.x, top: d.list.y, width: d.list.w, height: d.list.h, padding: d.pad, gridTemplateColumns: `repeat(${d.cols}, ${LEAF.w}px)` }}>{d.items.map(f => <li key={f.id}><button className={`tr-leaf ${isStep(f) ? 'step' : f.severity}`} tabIndex={d.focus ? 0 : -1} aria-current={f.id === d.at || undefined} title={isStep(f) ? [f.at, f.step.hint].filter(Boolean).join('. ') : d.names ? `${d.names.get(f.projectId)}: ${f.title}` : f.title} onClick={() => d.pick({ area: d.area, topic: d.id }, f)}><span>{f.title}</span>{isStep(f) && f.state && f.state !== 'none' && <em className={`at-${f.state}`}>{f.at}</em>}</button></li>)}</ul>
</section>)
const AreaNode = memo(({ data: d }: NodeProps<Node<AreaData, 'area'>>) => <button className={`tr-area ${d.back ? 'back' : ''} ${d.stacked ? 'stacked' : ''} ${d.faded ? 'faded' : ''}`} aria-pressed={d.focus} onClick={() => d.pick({ area: d.id })}><span className="tr-area-name"><Icon name={ICONS[d.id]} /><b>{d.name}</b></span><span className="tr-sum">{d.sev.some(Boolean) && <Weights sev={d.sev} />}<small>{d.id === STEPS.id ? `${d.n} steps` : d.n}</small></span></button>)
const RootNode = ({ data: d }: NodeProps<Node<{ n: number; all: () => void }, 'root'>>) => <button className="tr-root" onClick={d.all}><b>{d.n}</b> {d.n === 1 ? 'finding' : 'findings'}</button>
const LinesNode = memo(({ data: { t, on } }: NodeProps<Node<{ t: Grown; on: Pick }, 'lines'>>) => {
  const lit = (l: Grown['lines'][number]) => !!on && !l.leaf && l.area === on.area && (!on.topic || !l.twig || l.twig === on.topic)
  return <svg className="tr-lines" width={t.w} height={t.h} aria-hidden><path d={t.lines.filter(l => !lit(l) && !(l.leaf && on?.topic === l.twig)).map(l => l.path).join('')} /><path className="lit" d={t.lines.filter(l => lit(l) && !(l.leaf && on?.topic === l.twig)).map(l => l.path).join('')} /></svg>
})
const nodeTypes = { topic: TopicNode, area: AreaNode, root: RootNode, lines: LinesNode }

export function TreePage({ findings, projects, project, id: finding, step }: { findings: Finding[]; projects: Overview[]; project?: string; id?: number; step?: string }) {
  const id = step ?? finding, narrow = useNarrow(), asked = project?.split(',') ?? [], chosen = projects.filter(p => asked.includes(p.id)), at = chosen.map(p => p.id).join(',') || 'all'
  const [status, setStatus] = useState<Status>('open'), [show, setShow] = useState<Show | 'any'>('any'), [q, setQ] = useState(''), [on, setOn] = useState<Pick>(null), [error, setError] = useState(''), [more, setMore] = useState(false)
  const [flow, setFlow] = useState<ReactFlowInstance<TreeNode> | null>(null), [size, setSize] = useState({ w: 0, h: 0 }), box = useRef<HTMLDivElement>(null), zoom = useRef(1), held = useRef(false)
  const checks = (f: Finding) => !!projects.find(p => p.id === f.projectId)?.config.evidence
  const mine = findings.filter(f => !chosen.length || asked.includes(f.projectId)), f = finding ? findings.find(x => x.id === finding) ?? findings.find(x => x.also.some(a => a.id === finding)) : undefined
  const is = (x: Finding, s: Status) => s === 'open' ? x.status !== 'dismissed' && !done(x) && (show === 'dropped' || showOf(x, checks(x)) !== 'dropped') : x.status === s
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), found = mine.filter(x => is(x, status) && (show === 'any' || showOf(x, checks(x)) === show) && words.every(w => `${x.title} ${x.detail}`.toLowerCase().includes(w)))
  const { data: desk } = useLive<Marketing>(chosen.length === 1 ? `/projects/${chosen[0].id}/marketing` : null)
  const steps = STEPS.topics.map(t => ({ ...t, items: t.items.map((l): StepLeaf => { const n = desk && chosen.length === 1 && desk.id === chosen[0].id ? nodeOf(l.step.id, desk) : null; return n ? { ...l, state: n.state, at: n.n ?? NODE_STATES[n.state] } : l }).filter(l => words.every(w => `${l.title} ${l.step.hint} ${STEPS.name}`.toLowerCase().includes(w))) })).filter(t => t.items.length)
  const key = [...found.map(x => `${x.id}${x.severity}`), ...steps.flatMap(t => t.items.map(l => l.id))].join(), states = steps.flatMap(t => t.items.map(l => `${l.state}${l.at}`)).join()

  const branches = useMemo(() => {
    const by = new Map<string, Finding[]>()
    for (const x of [...found].sort(inOrder)) { const k = placeOf(x).topic.id; by.set(k, [...by.get(k) ?? [], x]) }
    const all: { id: string; name: string; topics: { id: string; name: string; items: Leaf[] }[] }[] = TREE.map(a => ({ ...a, topics: a.topics.map(t => ({ ...t, items: by.get(t.id) ?? [] })).filter(t => t.items.length).sort((x, y) => y.items.length - x.items.length) })).filter(a => a.topics.length)
    return steps.length ? [...all, { ...STEPS, topics: steps }] : all
  }, [key, states])
  const tree = useMemo(() => size.w ? grow(branches.map((a): Bough => ({ id: a.id, name: a.name, twigs: a.topics.map(t => ({ id: t.id, name: t.name, n: t.items.length })) })), { w: size.w - (narrow ? 20 : 48), h: size.h - (narrow ? 64 : 70) }, narrow ? SMALL : PRINT) : null, [branches, size, narrow])

  useEffect(() => { const el = box.current; if (!el) return; const seen = new ResizeObserver(() => setSize(s => el.clientWidth && (s.w !== el.clientWidth || s.h !== el.clientHeight) ? { w: el.clientWidth, h: el.clientHeight } : s)); seen.observe(el); return () => seen.disconnect() }, [])
  // Names keep their size on the screen while the tree comes closer. Further away than where all of it fits there is no room for that, so there they shrink with it.
  // Steps save the browser from restyling everything on every frame.
  const fit = useRef(1), sized = useRef(1); if (tree) fit.current = tree.zoom
  const onZoom = useCallback((v: { zoom: number }) => {
    zoom.current = v.zoom
    const step = sizedFor(v.zoom, fit.current), el = box.current
    if (el && step !== sized.current) { sized.current = step; el.style.setProperty('--z', String(step)) }
    el?.classList.toggle('read', v.zoom >= READ); el?.classList.toggle('near', v.zoom >= fit.current * 1.6)
  }, [])
  // Another tree needs other sizes, also when the view stays where somebody moved it.
  useLayoutEffect(() => { if (flow && tree) onZoom({ zoom: flow.getZoom() }) }, [flow, tree])
  const pad = narrow ? 10 : 24, side = id && !narrow ? Math.min(560, innerWidth * 0.44) : 0, free = { x: pad, y: pad, w: size.w - pad * 2 - side, h: size.h - pad * 2 - 52 }, count = (t: string) => branches.flatMap(a => a.topics).find(x => x.id === t)?.items.length ?? 0
  const look = (to: Pick, still = false) => {
    if (!flow || !tree?.areas.length) return
    const i = tree.areas.findIndex(a => a.id === to?.area), a = tree.areas[i], topic = a?.twigs.find(t => t.id === to?.topic), back = tree.left[i]
    // An area is shown by its topics. Its own name is on the bar at the bottom.
    const near = a && a.twigs.map(t => t.leaves), x0 = near && Math.min(...near.map(r => r.x)), x1 = near && Math.max(...near.map(r => r.x + r.w)), names = tree.stacked ? 0 : Math.min(a?.twigs[0].name.w ?? 0, (a?.twigs[0].name.w ?? 0) * 0.6)
    const part: Rect = topic ? unfold(topic, count(topic.id), free, tree.stacked, back, READ + 0.1).all : a ? { x: x0! - (back ? 0 : names), y: a.twigs[0].y, w: x1! - x0! + names, h: a.h - (a.twigs[0].y - a.y) } : { x: 0, y: 0, w: tree.w, h: tree.h }
    void flow.setViewport(aim(part, a ? free : { ...free, h: size.h - (narrow ? 64 : 70) }, topic ? READ + 0.1 : a ? 0 : tree.zoom * 0.995, 1.1, back), { duration: still || matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 480 })
  }
  // The view follows what is on the tree and how big the screen is, until somebody moves it.
  const last = useRef(''), shape = `${key}|${size.w}x${size.h}`
  useEffect(() => {
    if (!flow || !tree) return
    const first = !last.current, changed = last.current.split('|')[0] !== key; last.current = shape
    if (on && !tree.areas.some(a => a.id === on.area && (!on.topic || a.twigs.some(t => t.id === on.topic)))) { setOn(null); held.current = false; look(null) }
    else if (first || changed || !held.current) look(on, first)
  }, [flow, tree])
  // An opened finding covers a part of the tree, so its branch moves to what is left.
  const branch = step && `marketing-${stepOf(step)!.branch}`, spot = f ? placeOf(f) : branch ? { area: { id: STEPS.id }, topic: { id: branch } } : undefined, was = useRef<number | string>(undefined)
  useEffect(() => {
    if (!flow || !tree || was.current === id) return
    const first = was.current === undefined; was.current = id
    if (first && spot && branches.some(a => a.topics.some(t => t.id === spot.topic.id && t.items.some(x => x.id === (step ?? f!.id))))) { const p = { area: spot.area.id, topic: spot.topic.id }; setOn(p); look(p) } else if (!narrow && !held.current) look(on)
  }, [flow, tree, id])

  const latest = useRef({ look, at, on }); latest.current = { look, at, on }
  const pick = useCallback((p: Pick, leaf?: Leaf) => {
    if (leaf && zoom.current >= READ * 0.9) return go(`/tree/${latest.current.at}/${leaf.id}`)
    setOn(p); held.current = false; latest.current.look(p)
  }, [])
  const all = useCallback(() => pick(null), [pick])
  useEffect(() => { setError('') }, [id])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('input,select,textarea,dialog,.pp')) return; if (e.key === 'e' && f?.status === 'new') return void act('accepted'); if (e.key === 'x' && f && f.status !== 'dismissed' && !f.linearIdentifier) return void act('dismissed'); if (e.key !== 'Escape') return; if (id) go(`/tree/${at}`); else if (on) pick(on.topic ? { area: on.area } : null) }
    addEventListener('keydown', key); return () => removeEventListener('keydown', key)
  })
  const act = async (to: Finding['status'] | 'linear') => { if (!f) return; setError(''); try { await (to === 'linear' ? api('POST', `/findings/${f.id}/linear`) : api('POST', `/findings/${f.id}`, { status: to })); if (to !== 'linear') go(`/tree/${at}`) } catch (e) { setError((e as Error).message) } }

  const nodes = useMemo((): TreeNode[] => {
    if (!tree?.areas.length) return []
    const names = chosen.length === 1 ? undefined : new Map(projects.map(p => [p.id, p.name])), still = { draggable: false, selectable: false }, put = (r: Rect) => ({ position: { x: r.x, y: r.y }, width: r.w, height: r.h, style: { width: r.w, height: r.h } })
    return [{ id: 'lines', type: 'lines', ...put({ x: 0, y: 0, w: tree.w, h: tree.h }), data: { t: tree, on }, ...still, zIndex: 0, className: 'tr-under' },
      { id: 'root', type: 'root', ...put(tree.root), data: { n: found.length, all }, ...still, zIndex: 1 },
      ...tree.areas.flatMap((s, i): TreeNode[] => {
        const a = branches.find(b => b.id === s.id)!, items = a.topics.flatMap(t => t.items), away = !!on && on.area !== a.id
        return [{ id: `area-${a.id}`, type: 'area', ...put(s.label), ...still, zIndex: 1, data: { id: a.id, name: a.name, n: items.length, sev: (['high', 'medium', 'low'] as const).map(w => items.filter(x => !isStep(x) && x.severity === w).length), back: tree.left[i], stacked: tree.stacked, faded: away, focus: on?.area === a.id && !on.topic, pick } },
          ...s.twigs.map((t): TreeNode => {
            const topic = a.topics.find(x => x.id === t.id)!, focus = on?.topic === t.id, open = focus ? unfold(t, topic.items.length, free, tree.stacked, tree.left[i], READ + 0.1) : null, inside = (r: Rect) => ({ ...r, x: r.x - t.x, y: r.y - t.y })
            return { id: `topic-${t.id}`, type: 'topic', ...put(t), ...still, zIndex: focus ? 5 : 1, data: { id: t.id, area: a.id, name: topic.name, items: topic.items, cols: open?.cols ?? t.cols, label: inside(t.name), list: inside(open?.card ?? t.leaves), pad: open?.pad ?? 0, stacked: tree.stacked, back: tree.left[i], faded: away || (!!on?.topic && !focus), focus, at: id, names, pick } }
          })]
      })]
  }, [tree, on, id, at])

  const n = (s: Status) => mine.filter(x => is(x, s)).length, area = branches.find(a => a.id === on?.area), topic = area?.topics.find(t => t.id === on?.topic), nothing = !branches.length
  return <main className={`tr ${id ? 'open' : ''}`}>
    <div className="tr-head">
      <header className="board-head"><span className="head-side"><h1>Discover</h1><DiscoverTabs at="tree" /></span><AddRequest projects={projects} here={chosen.length === 1 ? chosen[0].id : undefined} /></header>
      <div className={`tr-tools ${more ? 'more' : ''}`}>
        <ProjectPicker projects={projects} value={chosen.map(p => p.id)} onChange={ids => go(`/tree/${ids.join(',') || 'all'}`)} count={p => findings.filter(x => x.projectId === p.id && is(x, status)).length} />
        <select aria-label="Status" value={status} onChange={e => setStatus(e.target.value as Status)}>{STATUS.map(([k, l]) => <option key={k} value={k}>{l} ({n(k)})</option>)}</select>
        <button className={`tr-more ${show !== 'any' || q ? 'on' : ''}`} aria-label="Search and evidence" aria-expanded={more} onClick={() => setMore(!more)}><Icon name="search" /></button>
        <select aria-label="Evidence" value={show} onChange={e => setShow(e.target.value as Show | 'any')}><option value="any">Any evidence</option>{SHOWS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <label className="search"><Icon name="search" /><input type="search" aria-label="Search findings" placeholder="Search" value={q} onChange={e => setQ(e.target.value)} /></label>
        <ul className="tr-key" aria-label="Colours">{(['high', 'medium', 'low'] as const).map(s => <li key={s}><i className={`sev-dot ${s}`} />{WEIGHT[s]}</li>)}</ul>
      </div>
    </div>
    <div className="tr-map" data-quiet={tree?.quiet || undefined} ref={box} style={{ '--name': `${(narrow ? SMALL : PRINT).name}px`, '--area': `${(narrow ? SMALL : PRINT).area}px` } as CSSProperties}>
      {nothing ? <div className="tr-none"><Empty>{mine.length ? 'No finding matches these filters.' : 'No findings yet. They show up here as soon as a job finds something.'}</Empty></div> : <ReactFlow<TreeNode> onInit={setFlow} nodes={nodes} edges={[]} nodeTypes={nodeTypes} onMove={(_, v) => onZoom(v)} onMoveStart={e => { if (e) held.current = true }} minZoom={Math.min(0.3, (tree?.zoom ?? 1) * 0.7)} maxZoom={1.8} nodesDraggable={false} nodesConnectable={false} nodesFocusable={false} elementsSelectable={false} panOnScroll proOptions={{ hideAttribution: true }}><Background variant={BackgroundVariant.Cross} gap={36} size={5} color="var(--grid)" />{!narrow && <MapOverview<TreeNode> look={n => n.type === 'lines' ? 'none' : n.type === 'topic' ? '' : 'name'} cover={side} moved={() => { held.current = true }} />}</ReactFlow>}
      {!nothing && <div className="zoom float" role="group" aria-label="Zoom"><button className="icon-button" aria-label="Zoom out" onClick={() => { held.current = true; void flow?.zoomOut({ duration: 200 }) }}><Icon name="zoomout" /></button><button className="icon-button" aria-label="Zoom in" onClick={() => { held.current = true; void flow?.zoomIn({ duration: 200 }) }}><Icon name="zoomin" /></button><button className="icon-button" aria-label="Show everything" onClick={all}><Icon name="fit" /></button></div>}
      {area && !nothing && <nav className="tr-path float" aria-label="Branch"><button className="icon-button" aria-label={topic ? `Back to ${area.name}` : 'Show everything'} onClick={() => pick(topic ? { area: area.id } : null)}><Icon name="left" size={14} /></button><button className="small" aria-current={!topic || undefined} onClick={() => pick({ area: area.id })}>{area.name}</button>{topic && <><Icon name="right" size={12} /><button className="small" aria-current onClick={() => pick({ area: area.id, topic: topic.id })}>{topic.name}</button></>}</nav>}
    </div>
    {id && <aside className="tr-open float" aria-label={step ? 'Open step' : 'Open finding'}><header><span className="tr-where">{step ? `${STEPS.name}, ${BRANCHES.find(b => b.id === stepOf(step)!.branch)!.name.toLowerCase()}` : f ? `${placeOf(f).area.name}, ${placeOf(f).topic.name.toLowerCase()}` : 'Finding'}</span>{f && <a className="button small" href={`#/findings/${at}/${f.id}`}>Open in the list</a>}<button className="icon-button" aria-label="Close" onClick={() => go(`/tree/${at}`)}><Icon name="close" /></button></header><section className="triage-open">{step ? <StepPage key={step} id={step} projects={projects} chosen={chosen} /> : f ? <Opened key={f.id} f={f} p={projects.find(p => p.id === f.projectId)} act={act} error={error} /> : <Empty>This finding no longer exists.</Empty>}</section></aside>}
  </main>
}
