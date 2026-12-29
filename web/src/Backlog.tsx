/** Everything that could be built next, from every source, in one order. */
import { useEffect, useState } from 'react'
import { listPath } from './paths.ts'
import { ROUND, worth, type Worth } from '../../server/backlog.ts'
import { firstBecause } from '../../server/evidence.ts'
import { planWaits } from '../../server/plan.ts'
import { api, useLive, type Finding, type Overview, type State } from './api.ts'
import { Logo } from './brand.tsx'
import { StartFix } from './Crew.tsx'
import { Pill } from './Fixing.tsx'
import { Icon } from './Icon.tsx'
import { AddRequest } from './Sources.tsx'
import { Act, Empty, tagOf, Note, Out, Toggle } from './ui.tsx'

type Standing = 'ranked' | 'check' | 'unproven'
type Item = Finding & { asks: boolean; standing: Standing }
interface Data { findings: Item[]; pairs: [keep: number, other: number][]; /** Projects where a check is going on. */ checking: string[] }
const STANDS: Record<Standing, string> = { ranked: 'In order', check: 'Not checked yet', unproven: 'Not proven' }
const PARTS: [keyof Omit<Worth, 'score'>, string][] = [['impact', 'Impact'], ['evidence', 'Evidence'], ['effort', 'Effort']]
const FROM = { all: 'Everything', own: 'Found by the factory', asked: 'Requested' } as const
const requested = (f: Finding) => !!f.origin || f.also.some(a => a.origin)
const nameOf = (x: Pick<Finding, 'origin' | 'source'>) => x.origin ? x.origin.type === 'hand' ? 'You' : `${x.origin.name} ${x.origin.key}` : x.source.split(',')[0]

/** The tabs of the first half. */
/** On a phone the row of tabs scrolls, and the open one should be in it. */
export const inView = (nav: HTMLElement | null) => { const on = nav?.querySelector<HTMLElement>('[aria-current]'); if (nav && on) nav.scrollLeft = on.offsetLeft - nav.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2 }
/** One list of findings, seen three ways. The projects you chose stay chosen. */
export const Views = ({ at, projects }: { at: 'findings' | 'backlog' | 'tree'; /** The ids of the chosen projects, with commas. */ projects?: string }) => <nav className="tabs" aria-label="View" ref={inView}>{([['findings', 'List'], ['backlog', 'Ranked'], ['tree', 'Tree']] as const).map(([k, l]) => <a key={k} href={`#${listPath(k, projects)}`} aria-current={k === at ? 'page' : undefined}>{l}</a>)}</nav>
/** What waits for you now, and the two kinds of decisions with a history of their own. */
export const InboxTabs = ({ at }: { at: 'now' | 'votes' | 'direction' }) => <nav className="tabs" aria-label="Inbox" ref={inView}>{([['now', '', 'Needs you'], ['votes', 'votes', 'Votes'], ['direction', 'direction', 'Direction']] as const).map(([k, to, l]) => <a key={k} href={`#/${to}`} aria-current={k === at ? 'page' : undefined}>{l}</a>)}</nav>

/** What nobody has proven waits here, and a check costs only what you ask for. */
function Checks({ rows, projects, checking }: { rows: Item[]; projects: Overview[]; checking: string[] }) {
  const each = projects.map(p => ({ p, n: rows.filter(f => f.projectId === p.id).length })).filter(x => x.n).sort((a, b) => b.n - a.n)
  return <section className="bl-checks"><p>These take no place in the order until an agent has tried them. One round checks the {ROUND} that would matter most.</p><ul>{each.map(({ p, n }) => <li key={p.id}><Logo p={p} size={22} /><b>{p.name}</b><span className="muted">{n} not checked</span>{checking.includes(p.id) ? <Pill tone="is-live">Checking</Pill> : <Act className="small" run={() => api('POST', `/projects/${p.id}/check`, {})}>{n > ROUND ? `Check the top ${ROUND}` : n > 1 ? `Check all ${n}` : 'Check it'}</Act>}</li>)}</ul></section>
}

/** How the score is made up. Each colour fills up to its own share of the bar. */
const Score = ({ w }: { w: Worth }) => <span className="bl-score" role="img" aria-label={`${w.score} of 100. ${PARTS.map(([k, l]) => `${l} ${w[k].points} of ${w[k].most}`).join(', ')}`}><b>{w.score}</b><span className="bl-bar">{PARTS.map(([k]) => <i key={k} className={`bl-${k}`} style={{ flexGrow: w[k].most }}><em style={{ width: `${w[k].points / w[k].most * 100}%` }} /></i>)}</span></span>

function Row({ f, rank, p, picked, pick, checking }: { f: Item; rank: number; checking: boolean; p?: Overview; picked: boolean; pick: (on: boolean) => void }) {
  const [open, setOpen] = useState(false), w = worth(f), set = (status: string) => () => api('POST', `/findings/${f.id}`, { status }), waits = planWaits(f) && !f.asks
  return <li className={`bl-row ${picked ? 'picked' : ''}`}>
    <div className="bl-line"><input type="checkbox" aria-label={`Select ${f.title}`} checked={picked} onChange={e => pick(e.target.checked)} /><span className="bl-rank">{f.standing === 'ranked' ? rank : ''}</span>
      <a className="bl-title" href={`#/findings/${f.projectId}/${f.id}`}><b>{f.title}</b><span>{p && <><Logo p={p} size={16} />{p.name}</>}<span className="tag">{tagOf(f)}</span><span className="bl-from"><Icon name={f.origin ? 'intake' : 'search'} size={12} />{nameOf(f)}</span>{f.also.length > 0 && <span className="tag">{f.also.length + 1} reports</span>}</span></a>
      <button className="bl-why" aria-expanded={open} title="Why it stands here" onClick={() => setOpen(!open)}><Score w={w} /><Icon name="right" size={13} /></button>
      <span className="bl-acts">{f.working ? <Pill tone="is-live">{f.working.status === 'queued' ? 'Waiting' : f.working.kind === 'propose' ? 'Being planned' : 'At work'}</Pill> : waits ? <a className="button small primary" href={`#/findings/${f.projectId}/${f.id}`}>Read the plan</a>
        : f.asks ? <Act className="small primary" run={set('accepted')}>Yes, build it</Act> : f.status === 'new' ? <Act className="small" run={set('accepted')}>Keep</Act> : p?.canFix ? <StartFix id={f.id}>Build</StartFix> : <Pill tone="good" icon="check">Kept</Pill>}
        {!f.working && f.standing === 'check' && <Act className="small" disabled={checking} run={() => api('POST', `/projects/${f.projectId}/check`, { ids: [f.id] })}>Check</Act>}
        {!f.working && f.status === 'new' && <Act className="small quiet" run={set('dismissed')}>Dismiss</Act>}</span></div>
    {open && <div className="bl-open">{firstBecause(f) && <p className="bl-first">{firstBecause(f)}.</p>}<dl>{PARTS.map(([k, l]) => <div key={k}><dt><i className={`bl-dot bl-${k}`} />{l}<b>{w[k].points} of {w[k].most}</b></dt><dd>{w[k].says}</dd></div>)}</dl>
      {f.also.length > 0 && <ul className="bl-also" aria-label="Merged into this one">{f.also.map(a => <li key={a.id}><Icon name={a.origin ? 'intake' : 'search'} size={13} /><span><b>{a.title}</b><small>{nameOf(a)}</small></span>{a.origin?.url && <Out href={a.origin.url} icon="intake">Open</Out>}<Act className="small" run={() => api('POST', `/findings/${a.id}/apart`, { from: f.id })}>Take apart</Act></li>)}</ul>}</div>}
  </li>
}

export function Backlog({ s, project, show }: { s: State; project?: string; /** Which part to open. */ show?: string }) {
  const { data } = useLive<Data>('/backlog'), ids = project?.split(',') ?? [], chosen = s.projects.filter(p => ids.includes(p.id)), at = chosen.map(p => p.id).join(',')
  const [stands, setStands] = useState<Standing>(show && show in STANDS ? show as Standing : 'ranked'), [from, setFrom] = useState<keyof typeof FROM>('all'), [all, setAll] = useState(false), [more, setMore] = useState(false), [picked, setPicked] = useState<number[]>([]), [error, setError] = useState('')
  useEffect(() => { setPicked([]); setError('') }, [at, from, stands])
  const near = data?.findings.filter(f => !chosen.length || chosen.some(p => p.id === f.projectId)) ?? [], here = near.filter(f => f.standing === stands), count = (k: Standing) => near.filter(f => f.standing === k).length, fits = (f: Item, k: keyof typeof FROM) => k === 'all' || (k === 'asked') === requested(f), mine = here.filter(f => fits(f, from)), byId = new Map(near.map(f => [f.id, f]))
  const pairs = data?.pairs.flatMap(([a, b]) => { const x = byId.get(a), y = byId.get(b); return x && y ? [[x, y]] : [] }) ?? [], chosenRows = picked.filter(i => byId.has(i))
  const merge = async () => { setError(''); try { await api('POST', '/backlog/merge', { ids: chosenRows }); setPicked([]) } catch (e) { setError((e as Error).message) } }
  return <main className="page board">
    <header className="board-head"><span className="head-side"><h1>Findings</h1><Views at="backlog" projects={at} /></span><AddRequest projects={s.projects} here={chosen.length === 1 ? chosen[0].id : undefined} /></header>
    <section className="filters" aria-label="Filters"><div className="filter-row picks">
      <div className="tabs" role="group" aria-label="Proof">{(Object.keys(STANDS) as Standing[]).map(k => <button key={k} aria-pressed={stands === k} onClick={() => setStands(k)}>{STANDS[k]} <span>{count(k)}</span></button>)}</div>
    </div><div className="filter-row picks">
      <div className="tabs" role="group" aria-label="From">{(Object.keys(FROM) as (keyof typeof FROM)[]).map(k => <button key={k} aria-pressed={from === k} onClick={() => setFrom(k)}>{FROM[k]} <span>{here.filter(f => fits(f, k)).length}</span></button>)}</div>
      <span className="bl-key" aria-hidden>{PARTS.map(([k, l]) => <span key={k}><i className={`bl-dot bl-${k}`} />{l}</span>)}</span></div></section>
    {stands === 'check' && here.length > 0 && <Checks rows={here} projects={s.projects} checking={data!.checking} />}
    {stands === 'unproven' && here.length > 0 && <Note icon="opinion">An agent tried these and could not prove them, or they are a matter of taste. They stay out of the order unless you keep them.</Note>}
    {stands === 'ranked' && pairs.length > 0 && <section className="bl-same"><h2>The same thing? <span className="muted">{pairs.length}</span></h2><ul>{pairs.slice(0, more ? undefined : 3).map(([a, b]) => <li key={`${a.id}-${b.id}`}><span><b>{a.title}</b><small>{nameOf(a)}</small></span><span><b>{b.title}</b><small>{nameOf(b)}</small></span><span className="buttons"><Act className="small primary" run={() => api('POST', '/backlog/merge', { ids: [a.id, b.id] })}>Merge</Act><Act className="small" run={() => api('POST', `/findings/${b.id}/apart`, { from: a.id })}>Keep both</Act></span></li>)}</ul>{pairs.length > 3 && <Toggle open={more} set={setMore}>{more ? 'Show fewer' : `Show all ${pairs.length}`}</Toggle>}</section>}
    {error && <p className="error" role="alert">{error}</p>}
    {!data ? <p className="muted">Loading…</p> : mine.length ? <><ol className="bl-list">{mine.slice(0, all ? undefined : 40).map((f, i) => <Row key={f.id} f={f} rank={i + 1} p={s.projects.find(p => p.id === f.projectId)} checking={data.checking.includes(f.projectId)} picked={picked.includes(f.id)} pick={on => setPicked(on ? [...picked, f.id] : picked.filter(x => x !== f.id))} />)}</ol>{mine.length > 40 && <Toggle open={all} set={setAll}>{all ? 'Show fewer' : `Show all ${mine.length}`}</Toggle>}</> : <Empty>{stands !== 'ranked' ? <p>Nothing here.</p> : count('check') ? <><p>Nothing is proven here yet. {count('check')} findings wait for a check.</p><button onClick={() => setStands('check')}>See what to check</button></> : <p>Nothing waits here. Findings and requests show up once something is found or brought in.</p>}</Empty>}
    {chosenRows.length > 0 && <div className="bulk float" role="toolbar" aria-label="Selected items"><b>{chosenRows.length} selected</b><button className="small primary" disabled={chosenRows.length < 2} onClick={() => void merge()}>Merge into one</button><button className="small quiet" onClick={() => setPicked([])}>Clear</button></div>}
  </main>
}
