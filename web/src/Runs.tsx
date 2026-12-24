/** Run data as you read it on an instrument: when jobs ran, how long they took and what they cost. */
import { createContext, useEffect, useState, type ReactNode } from 'react'
import { AGENT_NAMES, crewFor, crewText } from '../../server/agents/crew.ts'
import type { Step } from '../../server/types.ts'
import { OWN } from '../../server/workflow.ts'
import { ago, nameOf, placeOf, span, STATUS, took, usd, useLive, useOnline, type Doings, type Listed, type Overview, type Run, type State } from './api.ts'
import { Logo } from './brand.tsx'
import { needsYou } from './Direction.tsx'
import { Icon, type IconName } from './Icon.tsx'
import { asksOf } from './steps.ts'

export const HOUR = 3_600_000
/** The time, again and again, so running clocks move. */
export function useNow(every: number) {
  const [now, set] = useState(Date.now)
  useEffect(() => { const t = setInterval(() => set(Date.now()), every); return () => clearInterval(t) }, [every])
  return now
}
const Elapsed = ({ since }: { since: number }) => <>{span(useNow(1000) - since)}</>
/** How long a job took, or a clock while it runs. */
export const Took = ({ r }: { r: Run }) => r.status === 'running' && r.startedAt ? <Elapsed since={r.startedAt} /> : <>{took(r) || '–'}</>

/** Jobs as bars on a line of time. */
export function Track({ runs, from, to, p }: { runs: Listed[]; from: number; to: number; p?: Overview }) {
  const seen = runs.filter(r => r.startedAt && (r.finishedAt ?? to) > from && r.startedAt < to)
  return <span className="tl-track">{seen.map(r => { const a = Math.max(from, r.startedAt!), b = Math.min(to, r.finishedAt ?? to), left = (a - from) / (to - from)
    return <a key={r.id} className={`${r.status} ${left > .6 ? 'late' : ''}`} href={`#${placeOf(r, p)}`} style={{ left: `${left * 100}%`, width: `${(b - a) / (to - from) * 100}%` }} aria-label={`${nameOf(r, p)}, ${STATUS[r.status].toLowerCase()}`}>
      <span className="tip"><b><i className={`dot ${r.status}`} />{nameOf(r, p)}</b><span>{clock(r.startedAt!)}</span><span>{took(r)}</span>{r.cost > 0 && <span>{usd(r.cost)}</span>}</span></a> })}</span>
}
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })

/** Small bars, one for each hour or day. The failed part has stripes, so it does not depend on colour. */
export function Ticks({ of, bad, label }: { of: number[]; bad?: number[]; label: string }) {
  const top = Math.max(...of, 0.0001)
  return <span className="ticks" role="img" aria-label={label}>{of.map((v, i) => <i key={i} className={v ? '' : 'zero'} style={{ height: v ? `${Math.max(12, v / top * 100)}%` : undefined }}>{!!bad?.[i] && <em style={{ height: `${bad[i] / v * 100}%` }} />}</i>)}</span>
}
/** Adds up what happened in each of the last `n` stretches of time. */
export const buckets = (runs: Listed[], n: number, size: number, of: (r: Listed) => number, now = Date.now()) => { const b = Array<number>(n).fill(0); for (const r of runs) { const i = n - 1 - Math.floor((now - r.createdAt) / size); if (i >= 0 && i < n) b[i] += of(r) } return b }
/** One figure with its history. Several of them share one frame. */
export const Figure = ({ icon, label, value, unit, note, tone = '', to, children }: { icon: IconName; label: string; value: ReactNode; unit?: ReactNode; note?: ReactNode; tone?: string; to?: string; children?: ReactNode }) => {
  const body = <><span className="fig-label"><Icon name={icon} size={13} />{label}</span><span className="fig-value"><strong>{value}</strong>{unit && <small>{unit}</small>}</span>{children}{note && <span className="fig-note">{note}</span>}</>
  return to ? <a className={`fig ${tone}`} href={to}>{body}</a> : <div className={`fig ${tone}`}>{body}</div>
}
/** A scale of short strokes, filled up to the value, with a mark where scheduled jobs stop. */
const Scale = ({ v, limit }: { v: number; limit: number }) => <span className="scale" aria-hidden>{Array.from({ length: 40 }, (_, i) => <i key={i} className={`${i < Math.round(v * 40) ? 'on' : ''} ${i === Math.min(39, Math.round(limit * 40)) ? 'limit' : ''}`} />)}</span>

/** The state of the factory above the list of projects. */
export function Overall({ s, runs }: { s: State; runs: Listed[] }) {
  const now = useNow(30_000), day = runs.filter(r => r.createdAt > now - 24 * HOUR), bad = day.filter(r => r.status === 'failed').length, running = s.active.filter(r => r.status === 'running'), queued = s.active.length - running.length
  const [high, medium, low] = [0, 1, 2].map(i => s.projects.reduce((n, p) => n + p.peek.severity[i], 0)), { usage: u, settings } = s, first = running[0], p = s.projects.find(x => x.id === first?.projectId)
  return <section className="figs" aria-label="The factory now">
    <Figure icon="play" label="Running" value={running.length} unit={`of ${settings.concurrency}`} tone={running.length ? 'busy' : ''} to="#/activity" note={first ? <>{p?.name}: {nameOf(first, p)}</> : queued ? `${queued} waiting` : 'Ready for work'}>
      <span className="lamps" aria-hidden>{Array.from({ length: settings.concurrency }, (_, i) => <i key={i} className={i < running.length ? 'on' : ''} />)}</span></Figure>
    <Figure icon="analyse" label="Jobs, 24 h" value={day.length} tone={bad ? 'bad' : ''} to="#/activity" note={bad ? `${bad} failed` : 'None failed'}><Ticks of={buckets(runs, 24, HOUR, () => 1, now)} bad={buckets(runs, 24, HOUR, r => Number(r.status === 'failed'), now)} label="Jobs in each of the last 24 hours" /></Figure>
    <Figure icon="cost" label="Cost, 24 h" value={usd(day.reduce((n, r) => n + r.cost, 0))} to="#/activity" note={day.length ? `${usd(day.reduce((n, r) => n + r.cost, 0) / day.length)} a job` : 'No jobs'}><Ticks of={buckets(runs, 24, HOUR, r => r.cost, now)} label="Cost in each of the last 24 hours" /></Figure>
    <Figure icon="verify" label="Findings to review" value={s.projects.reduce((n, x) => n + x.counts.new, 0)} to="#/findings" note={`${high} important`}><span className="severity" aria-hidden>{([['high', high], ['medium', medium], ['low', low]] as const).map(([k, n]) => n > 0 && <i key={k} className={k} style={{ flexGrow: n }} />)}</span></Figure>
    <Figure icon="fix" label="Changes to review" value={s.projects.reduce((n, x) => n + x.build.review, 0)} to="#/build" note={`${s.projects.reduce((n, x) => n + x.build.ready, 0)} ready to build, ${s.projects.reduce((n, x) => n + x.build.going, 0)} being built`} />
    <Figure icon="clock" label="Plan used this week" value={u.sevenDay === null ? '–' : `${Math.round(u.sevenDay * 100)}%`} tone={u.sevenDay !== null && u.sevenDay >= settings.weeklyUsageLimit ? 'warn' : ''} to="#/settings/limits" note={`Schedule stops at ${Math.round(settings.weeklyUsageLimit * 100)}%`}><Scale v={u.sevenDay ?? 0} limit={settings.weeklyUsageLimit} /></Figure>
  </section>
}

/** What ran for a step, the newest last. */
export const RunsNow = createContext<Listed[]>([])
export const runsOf = (runs: Listed[], p: Overview, s: Step) => runs.filter(r => r.projectId === p.id && r.kind !== 'decide' && (r.params.step === s.id || (s.type === 'job' && !OWN.has(s.kind!) && r.kind === s.kind))).sort((a, b) => a.createdAt - b.createdAt)
const lasted = (r: Run) => r.startedAt ? (r.finishedAt ?? Date.now()) - r.startedAt : 0
export function Beat({ runs, n = 8 }: { runs: Listed[]; n?: number }) {
  const last = runs.slice(-n), top = Math.max(...last.map(lasted), 1)
  return last.length < 2 ? null : <span className="beat" title={`The last ${last.length} runs`} aria-hidden>{last.map(r => <i key={r.id} className={r.status} style={{ height: `${Math.max(18, lasted(r) / top * 100)}%` }} />)}</span>
}
/** The runs of a step side by side: how long each took, and what is usual. */
export function Past({ runs, base }: { runs: Listed[]; base: string }) {
  const last = runs.filter(r => r.startedAt).slice(-24), done = last.filter(r => r.status === 'done'), top = Math.max(...last.map(lasted), 1), mean = (f: (r: Listed) => number) => done.length ? done.reduce((n, r) => n + f(r), 0) / done.length : 0
  if (last.length < 2) return null
  return <section className="past-runs" aria-label="Runs so far"><div className="past-bars">{last.map(r => <a key={r.id} className={r.status} href={`#${base}/history/${r.id}`} aria-label={`Run ${r.id}, ${STATUS[r.status].toLowerCase()}, ${took(r)}`} title={`#${r.id}, ${took(r)}, ${usd(r.cost)}, ${ago(r.finishedAt ?? r.createdAt)}`}><i style={{ height: `${Math.max(8, lasted(r) / top * 100)}%` }} /></a>)}</div>
    <dl><div><dt>Runs</dt><dd>{last.length}</dd></div><div><dt>Usually</dt><dd>{done.length ? span(mean(lasted)) : '–'}</dd></div><div><dt>Average cost</dt><dd>{done.length ? usd(mean(r => r.cost)) : '–'}</dd></div><div className={last.some(r => r.status === 'failed') ? 'bad' : ''}><dt>Failed</dt><dd>{last.filter(r => r.status === 'failed').length}</dd></div></dl></section>
}

const WINDOWS = { 6: '6 h', 24: '24 h', 168: '7 days' } as const
/** Every project's jobs under one clock. */
export function Timeline({ runs, projects }: { runs: Listed[]; projects: Overview[] }) {
  const now = useNow(30_000), [hours, setHours] = useState<keyof typeof WINDOWS>(24), from = now - hours * HOUR
  const lanes = projects.map(p => ({ p, mine: runs.filter(r => r.projectId === p.id && r.startedAt && (r.finishedAt ?? now) > from) })).filter(l => l.mine.length).sort((a, b) => b.mine.length - a.mine.length)
  const step = { 6: 1, 24: 4, 168: 24 }[hours] * HOUR, first = new Date(from); first.setMinutes(0, 0, 0); if (hours > 6) first.setHours(hours > 24 ? 0 : Math.floor(first.getHours() / 4) * 4)
  const marks: number[] = []; for (let t = first.getTime(); t < now; t += step) if (t > from) marks.push(t)
  const at = (t: number) => ({ left: `${(t - from) / (now - from) * 100}%` })
  return <section className="timeline" aria-label="When jobs ran">
    <header><h2>Timeline</h2><div className="tabs" role="group" aria-label="How far back">{([6, 24, 168] as const).map(h => <button key={h} aria-pressed={hours === h} onClick={() => setHours(h)}>{WINDOWS[h]}</button>)}</div></header>
    <div className="tl-scale" aria-hidden><span />
      <span>{marks.map(t => <i key={t} style={at(t)}>{new Date(t).toLocaleString([], hours > 24 ? { weekday: 'short', day: 'numeric' } : { hour: '2-digit', minute: '2-digit', hour12: false })}</i>)}<b>Now</b></span><span>Jobs</span><span>Time</span><span>Cost</span></div>
    {lanes.map(({ p, mine }) => <div key={p.id} className="tl-lane"><a className="tl-name" href={`#/p/${p.id}`}><Logo p={p} size={18} /><b>{p.name}</b></a>
      <span className="tl-field">{marks.map(t => <i key={t} className="tl-grid" style={at(t)} />)}<Track runs={mine} from={from} to={now} p={p} /><i className="tl-now" /></span>
      <span>{mine.length}</span><span>{span(mine.reduce((n, r) => n + (r.finishedAt ?? now) - r.startedAt!, 0))}</span><span>{usd(mine.reduce((n, r) => n + r.cost, 0))}</span></div>)}
    {!lanes.length && <p className="muted">No jobs ran in the last {WINDOWS[hours]}.</p>}
  </section>
}

/** The figures of one job, in the same order everywhere. */
export function RunData({ r }: { r: Run }) {
  const t = r.startedAt ?? r.createdAt, today = new Date(t).toDateString() === new Date().toDateString()
  return <dl className="run-data">
    <div className={r.status}><dt>Status</dt><dd><i className={`dot ${r.status}`} aria-hidden />{STATUS[r.status]}</dd></div>
    <div><dt>Run</dt><dd>#{r.id}</dd></div>
    <div title={new Date(t).toLocaleString()}><dt>{r.startedAt ? 'Started' : 'Asked for'}</dt><dd>{new Date(t).toLocaleString([], { ...(!today && { day: 'numeric', month: 'short' }), hour: '2-digit', minute: '2-digit', hour12: false })}</dd></div>
    <div><dt>Took</dt><dd><Took r={r} /></dd></div>
    <div><dt>Cost</dt><dd>{r.cost > 0 ? usd(r.cost) : '–'}</dd></div>
    <div><dt>Started by</dt><dd>{{ schedule: 'Schedule', enrolment: 'Enrolling' }[r.trigger as string] ?? 'You'}</dd></div>
  </dl>
}

const Gauge = ({ v, limit }: { v: number; limit?: number }) => <span className="gauge" aria-hidden><i className={limit !== undefined && v >= limit ? 'over' : ''} style={{ width: `${Math.min(1, v) * 100}%` }} />{limit !== undefined && limit < 1 && <em style={{ left: `${limit * 100}%` }} />}</span>
const Clock = () => <time>{new Date(useNow(1000)).toLocaleTimeString([], { hour12: false })}</time>
/** What the whole factory is doing, on every page. */
export function StatusBar({ s, brief }: { s: State; /** The page already shows these figures. */ brief?: boolean }) {
  const online = useOnline(), { data } = useLive<Doings>('/activity'), since = Date.now() - 24 * HOUR, day = data?.runs.filter(r => r.createdAt > since) ?? []
  const running = s.active.filter(r => r.status === 'running'), queued = s.active.length - running.length, bad = day.filter(r => r.status === 'failed').length, { settings } = s, crews = [crewFor(settings, false), crewFor(settings, true)]
  const you = s.projects.reduce((n, p) => n + p.votes.filter(v => v.status !== 'making').length + asksOf(p).length + p.build.plan + Number(needsYou(p.course)), 0)
  const pct = (v: number | null) => v === null ? '–' : `${Math.round(v * 100)}%`
  return <footer className="status" aria-label="Factory status">
    <span className={online ? 'ok' : 'bad'}><i className={`dot ${online ? 'done' : 'failed'}`} aria-hidden />{online ? 'Online' : 'Offline'}</span>
    <a href="#/activity" className={running.length ? 'busy' : ''}>Running <b>{running.length}/{settings.concurrency}</b><span className="slots" aria-hidden>{Array.from({ length: settings.concurrency }, (_, i) => <i key={i} className={i < running.length ? 'on' : ''} />)}</span></a>
    <a href="#/activity">Queue <b>{queued}</b></a>
    {you > 0 && <a href="#/" className="warn">Needs you <b>{you}</b></a>}
    {data && !brief && <><a href="#/activity" title="Jobs and cost of the last 24 hours">24 h <b>{day.length} jobs</b><b>{usd(day.reduce((n, r) => n + r.cost, 0))}</b></a>{bad > 0 && <a href="#/activity" className="bad">Failed <b>{bad}</b></a>}</>}
    {running.slice(0, 1).map(r => { const p = s.projects.find(x => x.id === r.projectId); return <a key={r.id} className="now-run" href={`#${placeOf(r, p)}`}><i className="dot running" aria-hidden /><b>{p?.name}</b>{nameOf(r, p)} <Took r={r} /></a> })}
    <span className="gap" />
    {s.usages.map(u => <a key={u.id} href="#/settings/limits" title={`${u.at ? `Seen ${ago(u.at)}` : 'Not known yet'}. Scheduled jobs wait above ${pct(settings.weeklyUsageLimit)} of the week`}>{AGENT_NAMES[u.id].split(' ')[0]} 5 h <b>{pct(u.fiveHour)}</b>{u.fiveHour !== null && <Gauge v={u.fiveHour} />} Week <b>{pct(u.sevenDay)}</b>{u.sevenDay !== null && <Gauge v={u.sevenDay} limit={settings.weeklyUsageLimit} />}</a>)}
    <a href="#/settings/limits" className={s.hold ? 'warn' : ''}><Icon name="clock" size={12} />Schedule <b>{!settings.schedulerOn ? 'off' : s.hold ? 'on hold' : 'on'}</b></a>
    {crews.map((c, i) => <a key={i} className="model" href="#/settings/agents" title={`${AGENT_NAMES[c.agent]}, ${crewText(c)}`}>{i ? 'Build' : 'Discover'} <b>{crewText(c)}</b></a>)}<Clock />
  </footer>
}
