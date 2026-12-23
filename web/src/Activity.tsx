import { useState } from 'react'
import { api, nameOf, OUTCOME, placeOf, span, STATUS, took, usd, useLive, whoOf, type Doings, type Listed, type Overview, type Progress, type State } from './api.ts'
import { Face, Logo } from './brand.tsx'
import { glyph, Icon } from './Icon.tsx'
import { Answers } from './Answers.tsx'
import { buckets, Figure, Ticks, Timeline, Took } from './Runs.tsx'
import { asksOf } from './steps.ts'
import { ProjectPicker } from './ProjectPicker.tsx'
import { Act, Empty, Toggle } from './ui.tsx'

/** Jobs that belong together: one trip through a workflow, or what was started at the same moment. */
interface Group { key: string; projectId: string; at: number; end: number | null; flow?: Progress; runs: Listed[] }
function grouped(d: Doings): Group[] {
  const out: Group[] = d.flows.map(f => ({ key: `f${f.id}`, projectId: f.projectId, at: f.createdAt, end: f.finishedAt, flow: f, runs: [] })), byFlow = new Map(out.map(g => [g.flow!.id, g]))
  let last: Group | undefined
  for (const r of [...d.runs].sort((a, b) => a.createdAt - b.createdAt)) {
    const g = r.params.flow ? byFlow.get(r.params.flow) : undefined
    if (g) { g.runs.push(r); continue }
    // Visits that were started together, and whoever was brought in during one of them.
    const same = r.params.batch || r.params.guest ? out.find(x => !x.flow && x.projectId === r.projectId && x.runs.some(y => y.id === r.params.guest?.by || (!!r.params.batch && y.params.batch === r.params.batch))) : undefined
    if (same) { same.runs.push(r); continue }
    if (last && last.projectId === r.projectId && r.createdAt - last.at < 60_000 && last.runs[0].trigger === r.trigger) last.runs.push(r)
    else out.push(last = { key: `r${r.id}`, projectId: r.projectId, at: r.createdAt, end: null, runs: [r] })
  }
  for (const g of out) g.end ??= Math.max(...g.runs.map(r => r.finishedAt ?? 0)) || null
  return out.sort((a, b) => b.at - a.at)
}
const day = (t: number) => { const d = new Date(t), n = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86_400_000); return n === 0 ? 'Today' : n === 1 ? 'Yesterday' : d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }) }
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
const money = (rs: Listed[]) => { const c = rs.reduce((n, r) => n + r.cost, 0); return c > 0 ? `$${c.toFixed(2)}` : '' }
const n = (k: number, one: string) => `${k} ${one}${k === 1 ? '' : 's'}`

/** What a job came back with, in words. */
const came = (r: Listed) => r.status === 'failed' ? r.error ?? 'Failed' : r.status !== 'done' ? STATUS[r.status] : r.gist ? OUTCOME[r.gist] ?? r.gist : 'Done'

function title(g: Group): string {
  if (g.flow) return g.flow.trigger === 'enrolment' ? 'First workflow' : 'Workflow'
  const [r] = g.runs
  return g.runs.length === 1 ? r.about ? `${nameOf(r)}: ${r.about}` : '' : g.runs.every(x => x.kind === 'persona') ? `${g.runs.length} personas went` : `${g.runs.length} jobs`
}
function Strip({ g, p }: { g: Group; p?: Overview }) {
  return <ol className="nodes">{g.runs.map(r => { const who = whoOf(r, p); return <li key={r.id}><a className={r.status} href={`#${placeOf(r, p)}${r.params.findingId ? '' : `/history/${r.id}`}`} title={`${nameOf(r, p)}: ${came(r)}`}>{who ? <Face persona={who} /> : <span className="glyph"><Icon name={r.kind === 'decide' ? 'decide' : glyph(r.kind)} size={14} /></span>}<i className={`dot ${r.status}`} /></a></li> })}</ol>
}

function Card({ g, p }: { g: Group; p?: Overview }) {
  const failed = g.runs.filter(r => r.status === 'failed'), found = g.runs.reduce((k, r) => k + r.found, 0), single = g.runs.length === 1 && !g.flow ? g.runs[0] : undefined
  // Somebody who was brought in cannot come again on their own.
  const again = failed.filter(r => r.kind !== 'decide' && !r.params.findingId && !r.params.guest)
  const [open, set] = useState(false), name = title(g) || nameOf(single!, p), trigger = g.flow?.trigger ?? g.runs[0]?.trigger
  const stopped = g.flow && Object.entries(g.flow.state).find(([, s]) => s.status === 'failed'), latest = g.flow && p?.flow?.id === g.flow.id
  const state = g.flow ? { active: 'running', done: 'done', failed: 'failed', cancelled: 'cancelled' }[g.flow.status] : failed.length ? failed.length === g.runs.length ? 'failed' : 'mixed' : g.runs.some(r => r.status === 'running') ? 'running' : g.runs[0].status
  const start = g.runs.map(r => r.startedAt).filter(Boolean) as number[]
  return <li className={`event ${state}`}>
    <time>{clock(g.at)}</time>
    <div className="event-body">
      <div className="event-head">{p && <Logo p={p} size={24} />}<span className="event-name"><b>{name}</b><small>{[p?.name, trigger === 'schedule' ? 'by schedule' : trigger === 'enrolment' ? 'after enrolling' : 'started by you'].filter(Boolean).join(', ')}</small></span>
        {single ? <span className={`event-came ${single.status === 'failed' ? 'error' : ''}`}>{came(single)}</span> : <Strip g={g} p={p} />}
        <span className="event-out">{failed.length > 0 && !single && <span className="tag failed">{failed.length} failed</span>}{g.flow?.status === 'cancelled' && <span className="tag">Stopped</span>}{found > 0 && <a className="tag found-tag" href={`#/findings/${g.projectId}`}>{n(found, 'finding')}</a>}</span>
        <span className="event-num">{g.end && start.length ? span(g.end - Math.min(...start)) : '–'}</span><span className="event-num">{money(g.runs) || '–'}</span>
        {single ? single.status !== 'cancelled' ? <a className="button small" href={`#${placeOf(single, p)}${single.params.findingId ? '' : `/history/${single.id}`}`}>{single.status === 'failed' ? 'See why' : 'Report'}</a> : <span /> : g.runs.length > 0 ? <Toggle open={open} set={set}>{n(g.runs.length, 'job')}</Toggle> : <span />}</div>
      {g.flow?.status === 'failed' && stopped && <p className="event-note"><b>Stopped at {g.flow.titles[stopped[0]]}.</b> {stopped[1].why}</p>}
      {failed.filter(r => g.flow?.status !== 'failed' || r.error !== stopped?.[1].why).slice(0, 1).map(r => <p key={r.id} className="event-note">{!single && <b>{nameOf(r, p)}. </b>}{r.error}</p>)}
      <div className="event-acts">
        {latest && g.flow!.status !== 'active' && g.flow!.status !== 'done' && <Act className="small" run={() => api('POST', `/flows/${g.flow!.id}/continue`)}><Icon name="play" size={13} />Continue the workflow</Act>}
        {!g.flow && p && again.length > 0 && <Act className="small" run={() => Promise.all(again.map(r => api('POST', `/projects/${p.id}/run`, r.params.personaId ? { kind: 'persona', personaId: r.params.personaId, ...(r.params.tier && { tier: r.params.tier }) } : r.kind === 'ask' ? { step: r.params.step } : { kind: r.kind })))}><Icon name="again" size={13} />Try again</Act>}
      </div>
      {open && <ul className="jobs">{g.runs.map(r => <li key={r.id}><a href={`#${placeOf(r, p)}${r.params.findingId ? '' : `/history/${r.id}`}`}><i className={`dot ${r.status}`} /><span className="row-id">#{r.id}</span><b>{nameOf(r, p)}</b><span className={r.status === 'failed' ? 'error' : 'muted'}>{came(r)}</span><span className="event-num">{r.found ? `${r.found} found` : ''}</span><span className="event-num">{took(r)}</span><span className="event-num">{r.cost > 0 ? usd(r.cost) : '–'}</span></a></li>)}</ul>}
    </div>
  </li>
}

const SHOW = { all: 'Everything', found: 'Found something', failed: 'Failed' }
export function ActivityPage({ s }: { s: State }) {
  const { data } = useLive<Doings>('/activity'), [only, setOnly] = useState<string[]>([]), [show, setShow] = useState<keyof typeof SHOW>('all'), [count, setCount] = useState(25)
  if (!data) return <main className="page"><h1>Activity</h1><p className="muted">Loading…</p></main>
  const week = data.runs.filter(r => r.createdAt > Date.now() - 7 * 86_400_000), done = week.filter(r => r.status === 'done'), bad = week.filter(r => r.status === 'failed').length, cost = week.reduce((k, r) => k + r.cost, 0), by = (f: (r: Listed) => number) => buckets(week, 7, 86_400_000, f)
  const groups = grouped(data).filter(g => (g.flow || g.runs.length) && (!only.length || only.includes(g.projectId)) && (show === 'all' || (show === 'found' ? g.runs.some(r => r.found) : g.flow?.status === 'failed' || g.runs.some(r => r.status === 'failed'))))
  const days = new Map<string, Group[]>(); for (const g of groups.slice(0, count)) days.set(day(g.at), [...days.get(day(g.at)) ?? [], g])
  const asks = s.projects.flatMap(p => asksOf(p).map(x => ({ p, x }))), running = s.active.filter(r => r.status === 'running'), queued = s.active.filter(r => r.status === 'queued')
  return <main className="page activity">
    <h1>Activity</h1>
    <section className="figs" aria-label="The last 7 days">
      <Figure icon="analyse" label="Jobs, 7 days" value={week.length} note={`${done.length} finished`}><Ticks of={by(() => 1)} bad={by(r => Number(r.status === 'failed'))} label="Jobs on each of the last 7 days" /></Figure>
      <Figure icon="verify" label="Findings, 7 days" value={week.reduce((k, r) => k + r.found, 0)} note={done.length ? `${(week.reduce((k, r) => k + r.found, 0) / done.length).toFixed(1)} a job` : 'No jobs'}><Ticks of={by(r => r.found)} label="Findings on each of the last 7 days" /></Figure>
      <Figure icon="cost" label="Cost, 7 days" value={usd(cost)} note={done.length ? `${usd(cost / week.length)} a job` : 'No jobs'}><Ticks of={by(r => r.cost)} label="Cost on each of the last 7 days" /></Figure>
      <Figure icon="blocked" label="Failed, 7 days" value={bad} tone={bad ? 'bad' : ''} note={week.length ? `${Math.round(bad / week.length * 100)}% of jobs` : 'No jobs'}><Ticks of={by(r => Number(r.status === 'failed'))} bad={by(r => Number(r.status === 'failed'))} label="Failed jobs on each of the last 7 days" /></Figure>
    </section>
    {(asks.length > 0 || s.active.length > 0) && <section className="now-list"><h2>Now</h2>
      {asks.map(({ p, x }) => <div key={p.id + x.id} className="asking-box"><Logo p={p} size={26} /><span><b>{x.title}</b><small>{p.name} waits for your answer</small></span><Answers p={p} s={x} /></div>)}
      <ul>{running.map(r => { const p = s.projects.find(x => x.id === r.projectId), who = whoOf(r, p); return <li key={r.id}>{who ? <Face persona={who} state="running" /> : p && <Logo p={p} size={30} />}<a href={`#${placeOf(r, p)}`}><b>{nameOf(r, p)}</b><small>{p?.name}. {r.lastEvent ?? 'Starting'}</small></a><span className="num"><Took r={r} /></span><Act className="small" run={() => api('POST', `/runs/${r.id}/cancel`)}>Cancel</Act></li> })}</ul>
      {queued.length > 0 && <p className="muted">Waiting: {queued.map(r => nameOf(r, s.projects.find(x => x.id === r.projectId))).join(', ')}</p>}</section>}
    <Timeline runs={data.runs} projects={s.projects} />
    <div className="filters"><div className="filter-row"><div className="tabs" role="group" aria-label="Show">{Object.entries(SHOW).map(([k, l]) => <button key={k} aria-pressed={show === k} onClick={() => setShow(k as keyof typeof SHOW)}>{l}</button>)}</div><ProjectPicker projects={s.projects} value={only} onChange={setOnly} /></div></div>
    {[...days].map(([d, gs]) => <section key={d} className="day"><h2>{d}</h2><ol className="events">{gs.map(g => <Card key={g.key} g={g} p={s.projects.find(x => x.id === g.projectId)} />)}</ol></section>)}
    {groups.length > count && <button onClick={() => setCount(count + 25)}>Show older</button>}
    {!groups.length && <Empty>{data.runs.length ? 'Nothing matches.' : 'No jobs have run yet.'}</Empty>}
  </main>
}
