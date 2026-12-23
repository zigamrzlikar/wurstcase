/** The first visit as a workflow you build yourself: every node you set up offers the next ones. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Background, BackgroundVariant, Handle, Position, ReactFlow, type Edge, type Node, type ReactFlowInstance } from '@xyflow/react'
import { api, go, useLive, type Candidate, type Github, type Project, type SetupInfo, type State } from './api.ts'
import { Logo } from './brand.tsx'
import { useNarrow } from './Flow.tsx'
import { Icon, type IconName } from './Icon.tsx'
import { Act, Out } from './ui.tsx'
import { save, short, stand, works } from './Setup.tsx'

const WIDTH = 240, GAP = 66, SPACE = 12, HEAD = 34, CARD = 56, TALL = 106, FIRST = 6
/** One node: what it shows, how tall it is, and which nodes lead to it. */
interface Spot { id: string; h: number; view: ReactNode; from: string[]; on?: boolean }
interface Column { title: string; groups: { title?: string; spots: Spot[] }[] }
type SetNode = Node<{ view: ReactNode }, 'set' | 'head'>

const nodeTypes = {
  set: ({ data }: { data: SetNode['data'] }) => <><Handle type="target" position={Position.Left} isConnectable={false} />{data.view}<Handle type="source" position={Position.Right} isConnectable={false} /></>,
  head: ({ data }: { data: SetNode['data'] }) => <>{data.view}</>,
}

/** A long path keeps its end, which says more than its beginning. */
const tail = (p: string) => { const s = short(p); return s.length <= 22 ? s : `…/${s.split('/').slice(-2).join('/')}` }

function Choice({ icon, logo, name, title = name, note, tone = '', on, off, press, children }: { icon?: IconName; logo?: string; name: string; title?: string; note: string; tone?: string; on: boolean; off?: boolean; press: () => void; children?: ReactNode }) {
  return <div className={`choice ${on ? 'on' : ''} ${off ? 'off' : ''}`}>
    <button className="nopan" aria-pressed={on} disabled={off} onClick={press} title={title}>{logo ? <Logo p={{ id: logo, name, hasIcon: false }} size={28} /> : <span className="glyph"><Icon name={icon!} size={15} /></span>}
      <span><b>{name}</b><small className={tone}>{note}</small></span><i className="tick" aria-hidden>{on ? <Icon name="check" size={11} /> : <Icon name="plus" size={11} />}</i></button>{children}</div>
}
const Plain = ({ icon, name, note, act, on }: { icon: IconName; name: string; note: string; act?: ReactNode; on?: boolean }) => <div className={`choice plain ${on ? 'on' : ''}`}><div><span className="glyph"><Icon name={icon} size={15} /></span><span><b>{name}</b><small>{note}</small></span>{act ?? (on && <i className="tick" aria-hidden><Icon name="check" size={11} /></i>)}</div></div>

const Brand = () => <div className="set-brand"><img src="/logo.png" alt="" width="73" height="48" /><b>Wurstcase</b></div>

export function SetupPage({ s }: { s: State }) {
  const { data: info, error, reload } = useLive<SetupInfo>('/setup'), narrow = useNarrow()
  const { data: hub, reload: askHub } = useLive<Github>('/github')
  const [found, setFound] = useState<Candidate[] | null>(null), [asked, setAsked] = useState(false), [picked, setPicked] = useState<string[]>([]), [when, setWhen] = useState<'now' | 'later' | null>(null)
  const [path, setPath] = useState(''), [find, setFind] = useState<Record<string, string>>({}), [more, setMore] = useState<Record<string, number>>({}), [wrong, setWrong] = useState('')
  const [flow, setFlow] = useState<ReactFlowInstance<SetNode, Edge> | null>(null)
  const chosen = info?.folders.filter(f => f.chosen).map(f => f.path) ?? [], places = chosen.join('\n')
  // Only the newest answer counts when folders change quickly.
  const turn = useRef(0)
  useEffect(() => { const n = ++turn.current; setFound(null); if (places) api<Candidate[]>('GET', '/discover').then(r => { if (n === turn.current) setFound(r) }, e => { if (n === turn.current) { setFound([]); setWrong((e as Error).message) } }) }, [places])

  const key = (c: Candidate) => c.repos[0].path, folderOf = (c: Candidate) => chosen.filter(f => key(c) === f || key(c).startsWith(`${f}/`)).sort((a, b) => b.length - a.length)[0]
  const change = async (patch: object) => { setWrong(''); try { await save(patch); reload(); return true } catch (e) { setWrong((e as Error).message); return false } }
  const agent = info?.agents.find(a => a.id === info.agent), able = !!info && works(agent, info.apiBilling), nobody = !!info && info.agents.every(a => a.state === 'missing')
  const hired = asked || nobody || chosen.length > 0, mine = (found ?? []).filter(c => picked.includes(key(c)))

  const columns = useMemo<Column[]>(() => {
    if (!info) return []
    const out: Column[] = [{ title: 'Who does the work?', groups: [{ spots: info.agents.map(a => {
      const [, tone, text] = stand(a), on = hired && !nobody && a.id === info.agent, help = a.state === 'missing' ? a.install : a.state === 'signed-out' ? a.signIn : '', asks = on && a.billing === 'api'
      return { id: `agent-${a.id}`, from: [], on, h: help || asks ? TALL : CARD, view: <Choice icon="persona" name={a.label} note={text} tone={tone} on={on} off={a.state === 'missing'} press={() => { setAsked(true); void change({ agent: a.id }) }}>
        {asks ? <label className="choice-more nopan"><input type="checkbox" checked={info.apiBilling} onChange={e => void change({ apiBilling: e.target.checked })} />Allow API billing. Until then no job starts.</label> : help ? <p className="choice-more">{help}</p> : null}</Choice> }
    }) }] }]
    if (!hired) return out
    const boss = nobody ? [] : [`agent-${info.agent}`]
    out.push({ title: 'Where are your projects?', groups: [{ spots: [
      ...(info.tools.git ? [] : [{ id: 'git', h: CARD, from: boss, view: <Plain icon="blocked" name="Git is missing" note="Install it, then check again" /> }]),
      ...info.folders.map(f => ({ id: `folder-${f.path}`, h: CARD, from: boss, on: f.chosen, view: <Choice icon="index" name={tail(f.path)} title={short(f.path)} note={f.repos === 1 ? '1 repository' : `${f.repos} repositories`} on={f.chosen}
        press={() => { if (f.chosen) setPicked(picked.filter(k => k !== f.path && !k.startsWith(`${f.path}/`))); void change({ folders: f.chosen ? chosen.filter(x => x !== f.path) : [...chosen, f.path] }) }} /> })),
      { id: 'folder-other', h: CARD, from: boss, view: <form className="choice entry nopan" onSubmit={async e => { e.preventDefault(); if (path.trim() && await change({ folders: [...chosen, path] })) setPath('') }}><input aria-label="Another folder" placeholder="Another folder, ~/code" value={path} onChange={e => setPath(e.target.value)} /><button className="icon-button" aria-label="Add this folder" disabled={!path.trim()}><Icon name="plus" size={14} /></button></form> },
    ] }] })
    if (!chosen.length) return out
    out.push({ title: 'Which ones go in?', groups: chosen.map(f => {
      const all = (found ?? []).filter(c => folderOf(c) === f), q = (find[f] ?? '').toLowerCase(), room = more[f] ?? FIRST
      const fits = all.filter(c => `${c.name} ${c.repos.map(r => r.name).join(' ')}`.toLowerCase().includes(q)), list = fits.slice(0, room), show = all.filter(c => list.includes(c) || picked.includes(key(c))), left = fits.length - list.length, from = [`folder-${f}`]
      const spots: Spot[] = show.map(c => { const on = picked.includes(key(c)); return { id: `project-${key(c)}`, h: CARD, from, on, view: <Choice logo={c.name} name={c.name} note={[c.repos.length > 1 ? `${c.repos.length} repositories` : '', c.hasUi ? 'Web page' : '', c.lastCommit || 'No commits yet'].filter(Boolean).join(', ')} on={on} press={() => { if (on && picked.length === 1) setWhen(null); setPicked(on ? picked.filter(k => k !== key(c)) : [...picked, key(c)]) }} /> } })
      if (!found) spots.push({ id: `look-${f}`, h: CARD, from, view: <Plain icon="search" name="Looking…" note="Reading the folder" /> })
      else if (!all.length) spots.push({ id: `none-${f}`, h: CARD, from, view: <Plain icon="note" name="Nothing to add" note="No other Git repositories here" /> })
      if (all.length > FIRST) spots.push({ id: `find-${f}`, h: CARD, from, view: <div className="choice entry nopan"><Icon name="search" size={14} /><input type="search" aria-label={`Find a project in ${short(f)}`} placeholder={`Find one of ${all.length}`} value={find[f] ?? ''} onChange={e => setFind({ ...find, [f]: e.target.value })} />{left > 0 && <button className="small" onClick={() => setMore({ ...more, [f]: room + 8 })}>+{Math.min(8, left)}</button>}</div> })
      return { title: tail(f), spots }
    }) })
    if (!mine.length) return out
    const from = mine.map(c => `project-${key(c)}`)
    out.push({ title: 'When do they start?', groups: [{ spots: [
      { id: 'now', h: CARD, from, on: when === 'now', view: <Choice icon="play" name="Start now" note={able ? 'Uses your plan’s allowance' : `${agent?.label} cannot start yet`} on={when === 'now'} off={!able} press={() => setWhen('now')} /> },
      { id: 'later', h: CARD, from, on: when === 'later', view: <Choice icon="clock" name="Only enrol" note="Nothing runs yet" on={when === 'later'} press={() => setWhen('later')} /> },
    ] }] })
    if (!when) return out
    const { browser, github } = info.tools
    out.push({ title: 'What else helps?', groups: [{ spots: [
      { id: 'browser', h: CARD, from: [when], on: browser, view: <Plain icon="web" name="Persona browser" note={browser ? 'Ready' : 'About 100 MB'} on={browser} act={browser ? undefined : <Act className="small nopan" run={async () => { await api('POST', '/browser'); reload() }}>Get it</Act>} /> },
      { id: 'github', h: CARD, from: [when], on: github === 'ready', view: <Plain icon="fix" name="Pull requests" note={github === 'ready' ? 'GitHub is ready' : github === 'missing' ? 'Optional, needs gh' : hub?.code ? `Your code: ${hub.code}` : 'Optional'} on={github === 'ready'} act={github === 'missing' ? <Out href="https://cli.github.com">Get gh</Out> : github === 'ready' ? undefined : hub?.code ? <Out href={hub.url!}>Enter it</Out> : <Act className="small nopan" run={async () => { await api('POST', '/github/sign-in'); askHub() }}>Sign in</Act>} /> },
    ] }] })
    return out
  }, [info, hired, places, found, picked, when, path, find, more, able, hub])

  const { nodes, edges } = useMemo(() => {
    const nodes: SetNode[] = [], edges: Edge[] = [], lit = new Set(columns.flatMap(c => c.groups.flatMap(g => g.spots.filter(x => x.on).map(x => x.id))))
    columns.forEach((c, i) => {
      const x = i * (WIDTH + GAP), named = c.groups.length > 1, high = c.groups.reduce((n, g) => n + (named ? HEAD : 0) + g.spots.reduce((m, p) => m + p.h + SPACE, 0), 0) - SPACE
      let y = -high / 2
      const head = (id: string, at: number, view: ReactNode) => nodes.push({ id, type: 'head', position: { x, y: at }, width: WIDTH, height: 24, data: { view } })
      head(`head-${i}`, y - HEAD - (named ? 8 : 0), <h2 className="set-head">{c.title}</h2>)
      if (!i) nodes.push({ id: 'brand', type: 'head', position: { x, y: y - HEAD - 72 }, width: WIDTH, height: 48, data: { view: <Brand /> } })
      for (const g of c.groups) {
        if (named) { head(`name-${g.title}`, y + 4, <small className="set-head">{g.title}</small>); y += HEAD }
        for (const p of g.spots) {
          nodes.push({ id: p.id, type: 'set', position: { x, y }, width: WIDTH, height: p.h, data: { view: p.view } }); y += p.h + SPACE
          for (const f of p.from) edges.push({ id: `${f}>${p.id}`, source: f, target: p.id, type: 'smoothstep', pathOptions: { borderRadius: 8 }, className: lit.has(p.id) ? 'lit' : 'offer', zIndex: lit.has(p.id) ? 1 : 0 } as Edge)
        }
      }
    })
    return { nodes, edges }
  }, [columns])

  // The view follows the newest nodes. Typing in a search does not move it.
  const shape = `${columns.length} ${places} ${!!found} ${JSON.stringify(more)}`, now = useRef(nodes); now.current = nodes
  const aim = () => {
    if (!flow || !now.current.length) return
    const b = flow.getNodesBounds(now.current), box = document.querySelector('.set-canvas')!.getBoundingClientRect(), w = box.width - 80, h = box.height - 150, zoom = Math.max(0.6, Math.min(1.1, w / b.width, h / b.height))
    const wide = b.width * zoom, tall = b.height * zoom
    void flow.setViewport({ zoom, x: wide <= w ? 40 + (w - wide) / 2 - b.x * zoom : box.width - 40 - (b.x + b.width) * zoom, y: tall <= h ? 40 + (h - tall) / 2 - b.y * zoom : 40 - b.y * zoom }, { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 420 })
  }
  useEffect(() => { const t = setTimeout(aim, 50); addEventListener('resize', aim); return () => { clearTimeout(t); removeEventListener('resize', aim) } }, [flow, shape])

  if (!info) return <main className="page">{error ? <p className="error">{error}</p> : <p className="muted">Looking at what is on this computer…</p>}</main>
  const finish = async () => {
    for (const c of mine) await api<Project>('POST', '/projects', { name: c.name, repos: c.repos.map(r => r.path), createBundle: !!s.knowledge, start: when === 'now' && able })
    await save({ ready: true }); go('/')
  }
  const names = mine.length === 1 ? mine[0].name : `${mine.length} projects`
  const [title, note] = !hired ? ['Build your factory', 'Pick the agent that does the work'] : !chosen.length ? ['Now a folder', 'Its projects show up as new nodes'] : !mine.length ? ['Pick your projects', 'As many as you like'] : !when ? [names, 'Choose when to start'] : [names, when === 'now' ? 'The first run starts at once' : 'Ready to enrol']
  return <main className="canvas set-canvas"><h1 className="sr">Set up your factory</h1>
    {narrow ? <div className="stacks set-stack">{columns.map(c => <section key={c.title}><h2 className="set-head">{c.title}</h2>{c.groups.map((g, i) => <div key={i}>{c.groups.length > 1 && <small className="set-head">{g.title}</small>}{g.spots.map(p => <div key={p.id} style={{ minHeight: p.h }}>{p.view}</div>)}</div>)}</section>)}</div>
      : <div className="flow"><ReactFlow<SetNode, Edge> onInit={setFlow} nodes={nodes} edges={edges} nodeTypes={nodeTypes} minZoom={0.3} maxZoom={1.6} nodesDraggable={false} nodesConnectable={false} nodesFocusable={false} edgesFocusable={false} elementsSelectable={false} deleteKeyCode={null} panOnScroll proOptions={{ hideAttribution: true }}>
        <Background variant={BackgroundVariant.Cross} gap={36} size={5} color="var(--grid)" /></ReactFlow>
        <div className="zoom float" role="group" aria-label="Zoom"><button className="icon-button" aria-label="Zoom out" onClick={() => flow?.zoomOut({ duration: 200 })}><Icon name="zoomout" /></button><button className="icon-button" aria-label="Zoom in" onClick={() => flow?.zoomIn({ duration: 200 })}><Icon name="zoomin" /></button><button className="icon-button" aria-label="Show everything" onClick={aim}><Icon name="fit" /></button></div></div>}
    <div className="set-bar float"><span className="say" role="status"><b>{title}</b><small className={wrong ? 'error' : ''}>{wrong || note}</small></span>
      {(!able || !info.tools.git) && <button className="small" onClick={reload}><Icon name="again" />Check again</button>}
      {mine.length ? <Act className="primary" disabled={!when} run={finish}><Icon name="play" size={14} />{when === 'now' ? 'Start the factory' : 'Enrol'}</Act> : <Act className="small" run={finish}>Skip for now</Act>}</div>
    {info.broken.length > 0 && <p className="notice float" role="status">These add-ons could not be loaded: {info.broken.join('; ')}</p>}
  </main>
}
