import { StrictMode, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/jetbrains-mono'
import '@xyflow/react/dist/style.css'
import './style.css'
import './roadmap.css'
import { Backlog } from './Backlog.tsx'
import { Build } from './Build.tsx'
import { SettingsNow } from './Crew.tsx'
import { DirectionPage, needsYou } from './Direction.tsx'
import { Flow } from './Flow.tsx'
import { Found, FoundPanel } from './Found.tsx'
import { Face, Logo } from './brand.tsx'
import { Icon, iconOf } from './Icon.tsx'
import { AskToNotify } from './Notify.tsx'
import { Palette } from './Palette.tsx'
import { ActivityPage } from './Activity.tsx'
import { lastStep } from '../../server/workflow.ts'
import { useWorkbench, type Workbench } from './Editor.tsx'
import { Findings } from './Findings.tsx'
import { MarketingPage } from './MarketingPages.tsx'
import { TreePage } from './Tree.tsx'
import { Answers } from './Answers.tsx'
import { Panel } from './Project.tsx'
import { asksOf, noteOf, toneOf } from './steps.ts'
import { StatusBar, Took } from './Runs.tsx'
import { Start } from './Start.tsx'
import { howMany } from './needs.ts'
import { Projects } from './Projects.tsx'
import { SettingsPage } from './Settings.tsx'
import { SetupPage } from './SetupFlow.tsx'
import { Act, Empty, Note, Points, Section } from './ui.tsx'
import { Votes } from './Vote.tsx'
import { isMarketing, stepOf } from '../../server/marketing.ts'
import { ago, api, go, LABEL, listen, nameOf, placeOf, useLive, useOnline, useRoute, whoOf, type Candidate, type Finding, type Linear, type Overview, type Project, type SetupInfo, type State } from './api.ts'

function Enrol({ s }: { s: State }) {
  const { data, error } = useLive<Candidate[]>('/discover')
  const [q, setQ] = useState(''), [picked, setPicked] = useState<Candidate | null>(null), [name, setName] = useState(''), [bundle, setBundle] = useState(true)
  const shown = data?.filter(c => `${c.name} ${c.repos.map(r => r.name).join(' ')}`.toLowerCase().includes(q.toLowerCase()))
  return <main className="page narrow">
    <h1>Enrol a project</h1>
    {picked ? <>
      <label className="field">Name<input autoFocus value={name} onChange={e => setName(e.target.value)} /></label>
      <p className="muted">{picked.repos.map(r => r.path).join(', ')}</p>
      {!s.knowledge ? null : picked.bundle ? <p>Its documents are added to your notes under <b>{picked.bundle}</b>. Pages you wrote are not changed.</p>
        : picked.keptOut ? <p>You keep this repository out of your notes, so its documents stay in the factory.</p>
        : <label className="check"><input type="checkbox" checked={bundle} onChange={e => setBundle(e.target.checked)} /><span>Also write its documents to your notes</span></label>}
      <Section title="What happens then"><Points items={[{ title: 'It reads the project', text: 'The code is indexed, analysed and documented.' }, { title: 'It plans and compares', text: 'You get a launch plan and a look at the competitors.' }, { title: 'The first personas try it', text: picked.hasUi ? 'They start its dev server on this computer.' : 'They read it, because no web page was found.' }]} /><Note icon="verify">It never changes your code.</Note></Section>
      <div className="buttons"><Act className="primary" run={async () => { const p = await api<Project>('POST', '/projects', { name, repos: picked.repos.map(r => r.path), createBundle: bundle }); go(`/p/${p.id}`) }}>Enrol {name}</Act><button onClick={() => setPicked(null)}>Back</button></div>
    </> : <>
      <input type="search" aria-label="Search projects" placeholder="Search your projects" value={q} onChange={e => setQ(e.target.value)} />
      {error && <p className="error">{error}</p>}
      {!data ? <p className="muted">Looking through your project folders…</p> : shown!.length ? <ul className="runs pick">{shown!.map(c => <li key={c.repos[0].path}><button onClick={() => { setPicked(c); setName(c.name) }}><span><b>{c.name}</b></span><span className="muted">{c.repos.length > 1 ? `${c.repos.length} repositories` : c.repos[0].name}</span><span className="muted">{c.lastCommit ? `Last commit ${c.lastCommit}` : 'No commits yet'}</span></button></li>)}</ul> : <Empty>No project matches. <a className="button small" href="#/settings">Change your folders</a></Empty>}
    </>}
  </main>
}

function Inbox({ s, project, id, step, tree }: { s: State; project?: string; id?: number; /** A marketing step on the tree. */ step?: string; tree?: boolean }) {
  const { data } = useLive<Finding[]>('/findings')
  const Page = tree ? TreePage : Findings
  return data ? <Page findings={data} projects={s.projects} project={project} id={id} step={step} /> : <main className="page"><p className="muted">Loading…</p></main>
}

const DOING = { index: 'Indexing', analyse: 'Analysing', core: 'Finding what is missing in', document: 'Documenting', plan: 'Planning', competitors: 'Researching rivals of', persona: 'Testing', complaints: 'Reading complaints for', verify: 'Checking findings of', visual: 'Reviewing the look of', ux: 'Reviewing the UX of', propose: 'Planning a change to', fix: 'Fixing', retest: 'Trying the fix for', intake: 'Bringing in requests for', tryout: 'Personas are trying', expect: 'Working out what is right in', critique: 'Reviewing a suggestion for', compare: 'Comparing versions of', ask: 'Working on', decide: 'Deciding for', pick: 'Picking findings of', vote: 'Drawing designs for', notify: 'Sending a message about', direction: 'Questioning the direction of' }
/** What needs you, what is happening right now, and for one project the buttons to steer it. */
function Dock({ s, p, bench }: { s: State; p?: Overview; bench?: Workbench }) {
  const mine = s.active.filter(r => !p || r.projectId === p.id), running = mine.filter(r => r.status === 'running'), waiting = mine.length - running.length
  const asks = s.projects.filter(x => !p || x.id === p.id).flatMap(x => asksOf(x).map(t => ({ x, t }))), votes = s.projects.filter(x => !p || x.id === p.id).flatMap(x => x.votes.filter(v => v.status !== 'making').map(v => ({ x, v })))
  const courses = s.projects.filter(x => (!p || x.id === p.id) && needsYou(x.course))
  const rests = p ? p.workflow.steps.filter(t => toneOf(p, t) === 'paused').map(t => ({ x: p, t })) : []
  const flow = p?.flow, going = flow?.status === 'active', stopped = flow && flow.status !== 'active' && flow.status !== 'done' ? Object.entries(flow.state).find(([, t]) => t.status === 'failed') : undefined
  if (!p && !mine.length && !asks.length && !votes.length && !courses.length) return null
  if (p && bench?.on) return <div className="live float edit-bar"><span className="say"><b>Editing the workflow</b><small className={bench.error ? 'error' : ''} role="status">{bench.error || 'Drag from a dot to connect, or to an empty spot for a new step'}</small></span>
    <span className="dock-acts"><button className="small" disabled={!bench.undo} onClick={bench.undo}><Icon name="undo" />Undo</button>{p.config.workflow && <Act className="small" run={bench.suggest}>Use the suggestion</Act>}<button className="small" onClick={() => bench.presets()}><Icon name="arrange" />Presets</button><button className="small" onClick={() => bench.pick({ after: lastStep(p.workflow), inLine: false })}><Icon name="plus" />Step</button><button className="small primary" onClick={() => bench.set(false)}>Done</button></span></div>
  return <div className="live float">
    {asks.slice(0, 1).map(({ x, t }) => <div key={x.id + t.id} className="say ask"><a href={`#/p/${x.id}/${t.id}`}>{!p && <Logo p={x} size={24} />}<span><b>{t.title}</b><small>{t.type === 'wait' ? p ? noteOf(x, t) : `${x.name}: ${noteOf(x, t)}` : p ? 'Waits for your answer' : `${x.name} waits for your answer`}</small></span></a><Answers p={x} s={t} /></div>)}
    {!asks.length && rests.slice(0, 1).map(({ x, t }) => <div key={x.id + t.id} className="say ask"><a href={`#/p/${x.id}/${t.id}`}><span className="glyph"><Icon name={iconOf(t)} size={14} /></span><span><b>{t.title}</b><small>{noteOf(x, t)}</small></span></a><Answers p={x} s={t} /></div>)}
    {!asks.length && votes.slice(0, 1).map(({ x, v }) => <a key={v.id} className="to-vote" href={`#/vote/${v.id}`}><span className="glyph asking"><Icon name="vote" size={14} /></span><span><b>{v.status === 'stuck' ? 'A vote is stuck' : votes.length > 1 ? `${votes.length} votes wait for you` : 'Two designs to compare'}</b><small>{p ? v.title : `${x.name}: ${v.title}`}</small></span></a>)}
    {!asks.length && !votes.length && courses.slice(0, 1).map(x => <a key={x.id} className="to-vote" href={`#/direction/${x.course.review!.id}`}><span className="glyph asking"><Icon name="direction" size={14} /></span><span><b>{x.course.review!.status === 'open' ? 'Choose a direction' : 'A direction review needs you'}</b><small>{p ? x.course.review!.headline ?? 'It cannot go on by itself' : `${x.name}: ${x.course.review!.headline ?? 'it cannot go on by itself'}`}</small></span></a>)}
    {!asks.length && running.slice(0, p ? 1 : votes.length ? 2 : 3).map(r => { const x = s.projects.find(y => y.id === r.projectId), who = whoOf(r, x)
      return x && <a key={r.id} href={`#${placeOf(r, x)}`}>{who ? <Face persona={who} state="running" /> : <Logo p={x} size={24} />}<span role="status"><b>{who && r.kind === 'persona' ? `${who.name} is using ${x.name}` : r.kind === 'ask' ? nameOf(r, x) : isMarketing(r.kind) ? `${LABEL[r.kind]} for ${x.name}` : `${DOING[r.kind]} ${x.name}`}</b><small>{r.lastEvent?.replace(/\/\S*\/(clones|projects)\/(\S)/, '$2') ?? 'Starting'}</small></span><span className="num"><Took r={r} /></span></a> })}
    {waiting > 0 && <a className="waiting" href="#/activity">{waiting} waiting</a>}
    {p && !mine.length && !asks.length && !votes.length && !courses.length && !rests.length && <span className="say"><b>{stopped ? `Stopped at ${flow!.titles[stopped[0]]}` : flow ? 'Workflow finished' : 'Ready to run'}</b><small>{stopped ? stopped[1].why : flow ? ago(flow.finishedAt) : p.why ? 'Suggested for this project' : 'Your own workflow'}</small></span>}
    {p && <span className="dock-acts">{!going && <button className="small edit" onClick={() => bench!.set(true)}><Icon name="edit" />Edit</button>}
      {going ? <Act className="small" run={() => api('POST', `/flows/${flow!.id}/stop`)}><Icon name="stop" />Stop</Act> : <>{stopped && <Act className="small" run={() => api('POST', `/flows/${flow!.id}/continue`)}>Continue</Act>}<Act className="small primary" run={() => api('POST', `/projects/${p.id}/flow`)}><Icon name="play" />Run workflow</Act></>}</span>}
  </div>
}

/** One project: its workflow as nodes, and beside it the step you opened. */
function ProjectPage({ s, p, view, tab, at }: { s: State; p: Overview; view?: string; tab?: string; /** A past run, or a part of how the competitors were found. */ at?: string }) {
  const past = Number(at) || undefined, how = tab === 'how' && !!view && (view === 'competitors' || p.workflow.steps.some(x => x.id === view && x.kind === 'competitors'))
  const bench = useWorkbench(p, s.settings.connections, s.settings.feeds), [wide, setWide] = useState(false), [w, setW] = useState(innerWidth)
  useEffect(() => { const f = () => setW(innerWidth); addEventListener('resize', f); return () => removeEventListener('resize', f) }, [])
  useEffect(() => { const f = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key === 'z' && bench.undo && !(e.target as HTMLElement).closest('input,textarea,select,dialog')) { e.preventDefault(); bench.undo() } }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [bench.undo])
  const width = wide ? Math.min(1080, w - 120) : Math.min(620, w * 0.46), one = useMemo(() => [p], [p])
  if (how) return <main className={`canvas ${at ? 'with-panel' : ''}`} style={{ '--panel': at ? `${width}px` : '0px' } as CSSProperties}>
    <div className="flow"><Found p={p} view={view} at={at} panel={at ? width : 0} /></div>
    {at && <aside className="panel float" style={{ width }} aria-label="Details"><FoundPanel p={p} view={view} at={at} /></aside>}
  </main>
  return <main className={`canvas ${view ? 'with-panel' : ''}`} style={{ '--panel': view ? `${width}px` : '0px' } as CSSProperties}>
    <div className="flow"><Flow key={p.id} projects={one} expanded selected={view} panel={view ? width : 0} edit={bench.canvas} move={bench.move} presets={bench.presets} addSource={bench.addSource} /></div>
    {!(view && wide) && <Dock s={s} p={p} bench={bench} />}
    {view && <aside className="panel float" style={{ width }} aria-label="Details"><Panel p={p} view={view} tab={tab} past={past} bench={bench} wide={wide} setWide={setWide} /></aside>}
    {bench.picker}
  </main>
}

function App() {
  const [page = '', id, view, part, past] = useRoute()
  const { data: s, error } = useLive<State>('/state')
  const online = useOnline()
  useEffect(listen, [])
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && page === 'p' && view && !(e.target as HTMLElement).closest('input,textarea,select,dialog')) go(part === 'how' ? `/p/${id}/${view}${past ? '/how' : ''}` : `/p/${id}`) }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [page, id, view, part, past])
  const project = page === 'p' ? s?.projects.find(p => p.id === id) : undefined
  const fresh = s?.projects.reduce((n, p) => n + p.counts.new, 0) ?? 0, running = s?.active.filter(r => r.status === 'running').length ?? 0, votes = s?.projects.reduce((n, p) => n + p.votes.filter(v => v.status !== 'making').length, 0) ?? 0
  const courses = s?.projects.filter(p => needsYou(p.course)).length ?? 0
  const toBuild = s?.projects.reduce((n, p) => n + p.build.asked + p.build.plan + p.build.review, 0) ?? 0
  const [search, setSearch] = useState(false)
  useEffect(() => { const f = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearch(v => !v) } }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [])
  const tab = (href: string, label: string, on: boolean, n = 0) => <a href={href} aria-current={on ? 'page' : undefined}>{label}{n > 0 && <span>{n}</span>}</a>
  const canvas = page === 'projects' || page === 'p' || page === 'map'
  return <SettingsNow value={s?.settings ?? null}>
    <header className={`top ${page === 'p' || page === 'map' ? '' : 'solid'}`}>
      <div className="where float">{project ? <><a className="icon-button back" href="#/projects" aria-label="All projects"><Icon name="right" /></a><button className="switch" onClick={() => setSearch(true)}><Logo p={project} size={24} /><b>{project.name}</b></button></> : page === 'map' ? <><a className="icon-button back" href="#/projects" aria-label="All projects"><Icon name="right" /></a><b className="name">Full map</b></> : <a className="brand" href="#/"><img src="/logo.png" alt="" width="34" height="22" /><b className="name">Wurstcase</b></a>}</div>
      <nav className="float" aria-label="Main">{tab('#/', 'Overview', page === '', s ? howMany(s) : 0)}{tab('#/projects', 'Projects', canvas)}{tab('#/findings', 'Discover', ['findings', 'tree', 'backlog', 'votes', 'vote', 'direction', 'marketing'].includes(page), fresh + votes + courses)}{tab('#/build', 'Build', page === 'build', toBuild)}{tab('#/activity', 'Activity', page === 'activity', running)}{tab('#/settings', 'Settings', page === 'settings')}</nav>
      <div className="tools"><button className="find float" onClick={() => setSearch(true)} aria-label="Search"><Icon name="search" /><kbd>⌘K</kbd></button><a className="button primary" href="#/enrol"><Icon name="plus" />Enrol</a></div>
    </header>
    {s && <StatusBar s={s} brief={page === 'projects'} />}
    <Palette projects={s?.projects ?? []} open={search} close={() => setSearch(false)} />
    {s && page !== 'setup' && page !== 'settings' && s.projects.length > 0 && <AskToNotify s={s.settings} />}
    {(!online || s?.hold) && <p className="notice float" role="status">{!online ? 'The factory has stopped. Start it with npm start and this page reconnects.' : <>{s!.hold}<a className="button small" href="#/settings/limits">Change the limit</a></>}</p>}
    {!s ? <main className="page">{error ? <p className="error">{error}</p> : <p className="muted">Loading…</p>}</main>
      : page === 'setup' || (page === '' && !s.settings.ready && !s.projects.length) ? <SetupPage s={s} /> : page === 'enrol' ? <Enrol s={s} /> : page === 'settings' ? <SettingsPage s={s} at={id} /> : page === 'findings' ? <Inbox s={s} project={id} id={Number(view) || undefined} /> : page === 'tree' ? <Inbox s={s} project={id} id={Number(view) || undefined} step={stepOf(view)?.id} tree /> : page === 'backlog' ? <Backlog key={view} s={s} project={id} show={view} /> : page === 'direction' ? <DirectionPage s={s} id={id} /> : page === 'marketing' ? <MarketingPage s={s} project={id} tab={view} at={part} /> : page === 'build' ? <Build s={s} project={id} /> : page === 'activity' ? <ActivityPage s={s} /> : page === 'votes' || page === 'vote' ? <Votes s={s} id={page === 'vote' ? Number(id) || undefined : undefined} />
      : page === 'p' ? project ? <ProjectPage key={project.id} s={s} p={project} view={view} tab={part} at={past} /> : <main className="page"><Empty><p>This project is not enrolled.</p><a className="button" href="#/projects">See all projects</a></Empty></main>
      : s.projects.length && page !== 'projects' && page !== 'map' ? <Start s={s} />
      : s.projects.length ? <main className="canvas">{page === 'map' ? <div className="flow"><Flow key={s.projects.length} projects={s.projects} /></div> : <Projects s={s} />}{(page === 'map' || s.projects.some(p => asksOf(p).length > 0)) && <Dock s={s} />}</main>
      : <main className="page narrow"><Empty><h1>No projects yet</h1><p>Enrol one and the factory indexes, analyses and documents it, writes a launch plan and sends the first personas.</p><a className="button primary" href="#/enrol">Enrol a project</a></Empty></main>}
  </SettingsNow>
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
