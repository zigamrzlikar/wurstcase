/** The second half of the factory: everything that may be built, from a request to a merged change. */
import { useRef, useState, type ReactNode } from 'react'
import { ranked } from '../../server/backlog.ts'
import { stageOf, STAGE_NAMES, type Stage } from '../../server/stage.ts'
import { ago, api, usd, useLive, type Building, type Overview, type RunDetail, type Seat, type State } from './api.ts'
import { ProjectPicker } from './ProjectPicker.tsx'
import { Logo } from './brand.tsx'
import { AgentMark, StartFix } from './Crew.tsx'
import { Pill, PrState } from './Fixing.tsx'
import { Narrow } from './Fields.tsx'
import { Icon, type IconName } from './Icon.tsx'
import { AddRequest } from './Sources.tsx'
import { Took } from './Runs.tsx'
import { Act, Empty, tagOf, Note, Toggle, WEIGHT } from './ui.tsx'

type Item = Building['findings'][number]
const ORDER = Object.keys(STAGE_NAMES) as Stage[]
/** The word for each stage in a row, and which rows need you. What needs you comes first, what is finished last. */
const SAYS: Record<Stage, string> = { asked: 'Requested', ready: 'Ready to build', plan: 'Plan to approve', going: 'Being built', review: 'To review', merged: 'Merged' }
const SHOW: Record<string, [label: string, stages: Stage[], empty: string]> = {
  all: ['Everything', ['review', 'plan', 'asked', 'going', 'ready', 'merged'], 'Nothing to build yet. Keep a finding or bring in a request, and it shows up here.'],
  you: ['Needs you', ['review', 'plan', 'asked'], 'Nothing waits for you. Drafts to review, larger plans and new requests show up here.'],
  going: ['Being built', ['going'], 'No agent is at work.'],
  ready: ['Ready', ['ready'], 'Keep a finding, and it is ready to build.'],
  merged: ['Merged', ['merged'], 'Nothing merged yet.'],
}
/** How far something is, as one short bar with a part for each stage. */
const Way = ({ at, say = SAYS[at], children }: { at: Stage; say?: string; children?: ReactNode }) => <span className={`mk-way at-${at}`}><span><b>{say}</b>{children}</span><span className="mk-bar" aria-hidden>{ORDER.map((k, i) => <i key={k} className={i <= ORDER.indexOf(at) ? 'on' : ''} />)}</span></span>

/** Reads requests from another tool now, without a step in a workflow. */
function BringIn({ s, here, started }: { s: State; here?: string; started: (run: number) => void }) {
  const box = useRef<HTMLDialogElement>(null), [to, setTo] = useState(''), id = to || here || s.projects.find(p => p.canFix)?.id || s.projects[0]?.id, p = s.projects.find(x => x.id === id)
  const [feed, setFeed] = useState(''), [filter, setFilter] = useState(''), [product, setProduct] = useState(''), [open, setOpen] = useState(false)
  const sources: [string, string, string, IconName][] = [['github', 'GitHub issues', p?.canFix || product ? 'Open issues, newest first' : 'This project is not on GitHub', 'intake'], ['linear', 'Linear', p?.config.linearTeamId ? 'Open issues of its team' : 'Choose a team in its Linear step first', 'open'], ...s.settings.feeds.map((f): [string, string, string, IconName] => [f.id, f.name, s.feedTypes[f.type]?.label ?? f.type, 'intake'])], now = feed || 'github'
  const close = () => box.current!.close()
  if (!p) return null
  return <><button onClick={() => { setTo(''); setOpen(true); box.current!.showModal() }}><Icon name="intake" size={14} />Bring in requests</button>
    <dialog ref={box} className="palette ask-box" aria-label="Bring in requests" onClick={e => e.target === box.current && close()}><form method="dialog" onSubmit={e => e.preventDefault()}>
      <header><span><h2>Bring in requests</h2><small>Nothing is built before you say yes, and nothing is changed there.</small></span><button type="button" className="icon-button" aria-label="Close" onClick={close}><Icon name="close" /></button></header>
      <div className="field">Project<ProjectPicker one label="Project" projects={s.projects} value={[p.id]} onChange={([x]) => { setTo(x); setFilter('') }} /></div>
      <fieldset className="kinds sources"><legend>From</legend>{sources.map(([k, l, hint, icon]) => <button key={k} type="button" aria-pressed={now === k} onClick={() => { setFeed(k); setFilter('') }}><Icon name={icon} /><b>{l}</b><small>{hint}</small></button>)}</fieldset>
      <Narrow id={p.id} wanted={open && now === 'github'} from={now} kind={s.settings.feeds.find(f => f.id === now)?.type} value={filter} save={setFilter} />
      {now === 'github' && <label className="field">Another repository<input value={product} onChange={e => setProduct(e.target.value)} placeholder="Optional, as owner/name" /></label>}
      <footer><button type="button" onClick={close}>Cancel</button><Act type="submit" className="primary" disabled={(now === 'github' && !p.canFix && !product.trim()) || (now === 'linear' && !p.config.linearTeamId)} run={async () => { const r = await api<{ id: number }>('POST', `/projects/${p.id}/intake`, { feed: now, filter: filter.trim(), ...(now === 'github' && product.trim() && { product: product.trim() }) }); close(); started(r.id) }}>Bring in</Act></footer>
    </form></dialog></>
}
function Brought({ id, close }: { id: number; close: () => void }) {
  const { data: r } = useLive<RunDetail>(`/runs/${id}`), o = r?.output as { from: string; added: unknown[]; known: number } | null
  return r && <Note icon={r.status === 'failed' ? 'blocked' : 'intake'} action={<button className="small" onClick={close}>Close</button>}>{r.status === 'failed' ? <span className="error">{r.error}</span> : r.status === 'done' ? o?.added.length ? `${o.added.length} new from ${o.from}. ${o.added.length === 1 ? 'It waits' : 'They wait'} for your yes under Needs you.` : o?.known ? `Nothing new from ${o.from}. ${o.known} ${o.known === 1 ? 'was' : 'were'} here already.` : `${o?.from ?? 'That tool'} has nothing that matches.` : 'Reading requests…'}</Note>
}

type Line = { key: string; at: Stage; f?: Item; seat?: Seat }
function Row({ x, p }: { x: Line; p?: Overview }) {
  const { f, seat, at } = x, open = seat ? `#/p/${seat.projectId}/job-${seat.run}` : `#/findings/${f!.projectId}/${f!.id}`, set = (status: string) => () => api('POST', `/findings/${f!.id}`, { status }), tried = f?.fix?.retest?.verdict
  return <li className={`mk-row at-${at}`}>
    <a className="bl-title" href={open}><b>{f?.title ?? seat!.title}</b><span>{p && <><Logo p={p} size={16} />{p.name}</>}{f && <><span className="tag">{tagOf(f)}</span><span className="mk-weight"><i className={`sev-dot ${f.severity}`} />{WEIGHT[f.severity]}</span></>}{f?.origin && f.origin.type !== 'hand' && <span className="bl-from"><Icon name="intake" size={12} />{f.origin.name} {f.origin.key}</span>}</span>
      {at === 'plan' && <small>{f!.work!.plan!.why}.</small>}{at === 'ready' && f!.fix?.error && <small className="error" title={f!.fix.error}>{f!.fix.error}</small>}{seat?.status === 'running' && <small>{seat.says ?? 'Starting'}</small>}</a>
    <Way at={at} say={seat?.status === 'queued' ? 'Waits for its turn' : undefined}>{(at === 'review' || at === 'merged') && <small>{ago(f!.fix!.at)}</small>}{seat?.startedAt && seat.status === 'running' && <small><Took r={seat as never} /></small>}</Way>
    <span className="bl-acts">
      {at === 'review' && <>{tried && <Pill tone={tried === 'fixed' ? 'good' : tried === 'still_there' ? 'bad' : 'warn'}>{tried === 'fixed' ? 'Tried, works' : tried === 'still_there' ? 'Still there' : 'Could not tell'}</Pill>}{f!.fix!.checks.some(c => c.result === 'failed') && <Pill tone="bad" icon="close">Checks failed</Pill>}<a className="button small primary" href={open}>Review</a></>}
      {(at === 'review' || at === 'merged') && f!.fix!.prs.map(x => <a key={x.url} className="button small quiet" aria-label={`Pull request ${x.number}`} href={x.url} target="_blank" rel="noreferrer">#{x.number}<Icon name="out" size={12} /></a>)}
      {at === 'going' && (seat ? <>{seat.cost > 0 && <small className="num">{usd(seat.cost)}</small>}<AgentMark id={seat.agent} state={seat.status} /></> : <Pill tone="is-live">{f?.fix?.cloud?.state === 'working' ? 'In the cloud' : 'Starting'}</Pill>)}
      {at === 'asked' && <><Act className="small primary" run={set('accepted')}>Yes, build it</Act><Act className="small quiet" run={set('dismissed')}>No</Act></>}
      {at === 'plan' && <><Act className="small primary" run={() => api('POST', `/findings/${f!.id}/plan`, { say: 'yes' })}>Build it</Act><a className="button small quiet" href={open}>Read the plan</a></>}
      {at === 'ready' && (p?.canFix ? <StartFix id={f!.id}>Build</StartFix> : <Pill tone="">Needs GitHub</Pill>)}
    </span>
  </li>
}

export function Build({ s, project }: { s: State; project?: string }) {
  const { data } = useLive<Building>('/build'), asked = project?.split(',') ?? [], chosen = s.projects.filter(p => asked.includes(p.id)), here = chosen.length === 1 ? chosen[0].id : undefined
  const [show, setShow] = useState('all'), [all, setAll] = useState(false), [run, setRun] = useState(0)
  const fits = (id: string) => !chosen.length || chosen.some(p => p.id === id), mine = ranked(data?.findings.filter(f => fits(f.projectId)) ?? []), seats = data?.seats.filter(x => fits(x.projectId)) ?? []
  const lines: Line[] = mine.flatMap(f => {
    const own = seats.filter(x => x.findingId === f.id).sort((a, b) => Number(b.status === 'running') - Number(a.status === 'running')), at = stageOf(f, own.length > 0, f.asks)
    return at ? [{ key: `f${f.id}`, at, f, ...(at === 'going' && { seat: own[0] }) }] : []
  })
  // An agent may also work on something you have not kept, such as a persona who tries it.
  for (const x of seats) if (!mine.some(f => f.id === x.findingId)) lines.push({ key: `r${x.run}`, at: 'going', seat: x })
  const of = (stages: Stage[]) => stages.flatMap(at => { const x = lines.filter(l => l.at === at); return at === 'merged' || at === 'review' ? x.sort((a, b) => (b.f!.fix?.at ?? 0) - (a.f!.fix?.at ?? 0)) : x })
  // One line for a project that cannot be built, instead of the same words on each of its rows.
  const away = s.projects.filter(p => !p.canFix).map(p => ({ p, n: of(SHOW[show][1]).filter(x => x.at === 'ready' && x.f?.projectId === p.id).length })).filter(x => x.n)
  // Finished work stays short in the full list, so what is open leads.
  const rows = of(SHOW[show][1]), done = show === 'all' ? rows.filter(x => x.at === 'merged') : [], open = rows.length - done.length, few = [...rows.slice(0, open).slice(0, 40), ...done.slice(0, done.length > 7 ? 5 : 7)]
  return <main className="page board build-page">
    <header className="board-head"><h1>Build</h1><span className="buttons"><BringIn s={s} here={here} started={setRun} /><AddRequest projects={s.projects} here={here} /></span></header>
    <section className="filters" aria-label="Filters"><div className="filter-row picks">
      <div className="tabs" role="group" aria-label="Show">{Object.entries(SHOW).map(([k, [l, stages]]) => <button key={k} aria-pressed={show === k} onClick={() => { setShow(k); setAll(false) }}>{l} <span>{of(stages).length}</span></button>)}</div></div></section>
    {run > 0 && <Brought id={run} close={() => setRun(0)} />}
    {away.map(({ p, n }) => <Note key={p.id} icon="blocked" action={<a className="button small" href={`#/p/${p.id}/project`}>Open {p.name}</a>}><b>{p.name} is not on GitHub.</b> No agent can build its {n} ready {n === 1 ? 'item' : 'items'} until its code is there.</Note>)}
    {!data ? <p className="muted">Loading…</p> : rows.length ? <><ul className="bl-list">{(all ? rows : few).map(x => <Row key={x.key} x={x} p={s.projects.find(p => p.id === (x.f ?? x.seat!).projectId)} />)}</ul>{rows.length > few.length && <Toggle open={all} set={setAll}>{all ? 'Show fewer' : `Show all ${rows.length}`}</Toggle>}</> : <Empty>{SHOW[show][2]}</Empty>}
  </main>
}
