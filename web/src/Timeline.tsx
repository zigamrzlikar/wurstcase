/** When each project reaches what: one line per project, or one line per milestone of a project. */
import { useState } from 'react'
import { MILESTONES, PACES, type MilestoneId, type Reach } from '../../server/milestones.ts'
import { api, type Finding, type Overview } from './api.ts'
import { Logo } from './brand.tsx'
import { Pill } from './Fixing.tsx'
import { Icon } from './Icon.tsx'
import { Act, Empty } from './ui.tsx'

const DAY = 86_400_000
const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(Math.abs(t - Date.now()) > 300 * DAY && { year: 'numeric' }) })
const late = (days: number) => days < 7 ? `${days} ${days === 1 ? 'day' : 'days'} late` : `${Math.round(days / 7)} ${Math.round(days / 7) === 1 ? 'week' : 'weeks'} late`
export const PACE = (n: number) => n ? `${n} small jobs a week` : 'On hold'
const noon = (d: string) => new Date(`${d}T12:00:00`).getTime()

/** The first of each month, or each Monday when all of it is near. Not so many that they touch. */
function ticks(from: number, to: number) {
  const out: { at: number; label: string }[] = [], d = new Date(from); d.setHours(0, 0, 0, 0)
  const weeks = to - from < 75 * DAY
  if (weeks) d.setDate(d.getDate() + (8 - d.getDay()) % 7 || 7); else d.setMonth(d.getMonth() + 1, 1)
  while (d.getTime() < to) { out.push({ at: d.getTime(), label: weeks ? day(d.getTime()) : d.toLocaleDateString('en-GB', { month: 'short' }) }); if (weeks) d.setDate(d.getDate() + 7); else d.setMonth(d.getMonth() + 1) }
  const step = Math.ceil(out.length / 8)
  return out.filter((_, i) => i % step === 0)
}
const Axis = ({ from, to }: { from: number; to: number }) => <span className="rm-axis" aria-hidden><i style={{ left: 0 }}>Today</i>{ticks(from, to).filter(t => (t.at - from) / (to - from) > 0.07 && (t.at - from) / (to - from) < 0.95).map(t => <i key={t.at} style={{ left: `${(t.at - from) / (to - from) * 100}%` }}>{t.label}</i>)}</span>
const bar = (r: Reach, from: number, to: number) => ({ left: `${(r.from! - from) / (to - from) * 100}%`, width: `${(r.to! - r.from!) / (to - from) * 100}%` })
const now = (rs: Reach[]) => rs.find(r => r.open)

/** The day you want it by. Without one the plan only says when it is likely. */
function Target({ r, p }: { r: Reach; p: Overview }) {
  const [open, setOpen] = useState(false), save = (d: string | null) => { const { [r.id]: _, ...rest } = p.config.targets; return api('PATCH', `/projects/${p.id}`, { config: { targets: d ? { ...rest, [r.id]: d } : rest } }) }
  if (open) return <form className="rm-set" onSubmit={async e => { e.preventDefault(); const d = String(new FormData(e.currentTarget).get('day') ?? ''); await save(d || null); setOpen(false) }}><input type="date" name="day" aria-label={`${r.name} by`} defaultValue={r.target ?? (r.to ? new Date(r.to).toLocaleDateString('sv') : '')} autoFocus /><button className="small primary">Set</button>{r.target && <Act className="small" run={async () => { await save(null); setOpen(false) }}>Remove</Act>}<button type="button" className="icon-button" aria-label="Close" onClick={() => setOpen(false)}><Icon name="close" size={13} /></button></form>
  return <span className="rm-when">{r.to ? <span>{r.late ? <Pill tone="bad">{late(r.late)}</Pill> : r.late === 0 ? <Pill tone="good" icon="check">On time</Pill> : null}<small>Likely {day(r.to)}</small></span> : <small>{r.open ? 'On hold' : r.done ? 'Reached' : 'Nothing to do'}</small>}{(r.open > 0 || r.target) && <button className="small" onClick={() => setOpen(true)}><Icon name="clock" size={13} />{r.target ? `By ${day(noon(r.target))}` : 'Set a date'}</button>}</span>
}

function One({ p, reach, at, pick }: { p: Overview; reach: Reach[]; at: MilestoneId | null; pick: (m: MilestoneId | null) => void }) {
  const from = Date.now(), to = Math.max(from + 28 * DAY, ...reach.flatMap(r => [r.to ?? 0, r.target ? noon(r.target) : 0])) + 3 * DAY, first = now(reach)
  return <><div className="rm-row rm-top"><span>Milestone</span><Axis from={from} to={to} /><span>When</span></div>
    <ul>{reach.map(r => { const all = r.open + r.done; return <li key={r.id} className={`rm-row ${at === r.id ? 'on' : ''}`}>
      <button className="rm-name" aria-pressed={at === r.id} title={r.what} onClick={() => pick(at === r.id ? null : r.id)}><b>{r.name}</b><small>{r.open} open{r.done ? `, ${r.done} done` : ''}</small></button>
      <span className="rm-track">{r.from && r.to && <i className={`rm-bar ${r === first ? 'rm-next' : ''}`} style={bar(r, from, to)}>{r.done > 0 && <em style={{ width: `${r.done / all * 100}%` }} />}</i>}{r.target && noon(r.target) >= from && <i className={`rm-goal ${r.late ? 'late' : ''}`} title={`Wanted by ${day(noon(r.target))}`} style={{ left: `${(noon(r.target) - from) / (to - from) * 100}%` }} />}</span>
      <Target r={r} p={p} /></li> })}</ul></>
}

function Many({ rows, open }: { rows: { p: Overview; reach: Reach[] }[]; open: (id: string) => void }) {
  const from = Date.now(), end = (r: Reach[]) => Math.max(0, ...r.map(x => x.to ?? 0)), to = Math.max(from + 28 * DAY, ...rows.map(x => end(x.reach))) + 3 * DAY
  return <><div className="rm-row rm-top"><span>Project</span><Axis from={from} to={to} /><span>Now working towards</span></div>
    <ul>{rows.map(({ p, reach }) => { const n = now(reach); return <li key={p.id} className="rm-row">
      <button className="rm-name with-logo" onClick={() => open(p.id)}><Logo p={p} size={22} /><span><b>{p.name}</b><small>{reach.reduce((n, r) => n + r.open, 0)} planned</small></span></button>
      <span className="rm-track">{reach.filter(r => r.from && r.to).map(r => <i key={r.id} className={`rm-bar ${r === n ? 'rm-next' : ''}`} title={`${r.name}: ${r.open} open, likely ${day(r.to!)}`} style={bar(r, from, to)} />)}</span>
      <span className="rm-when"><span><b>{n?.name ?? 'All done'}</b><small>{!n ? 'Nothing is planned' : n.to ? `Likely ${day(n.to)}` : 'On hold'}</small></span>{reach.some(r => r.late) && <Pill tone="bad">{late(Math.max(...reach.map(r => r.late ?? 0)))}</Pill>}</span></li> })}</ul></>
}

export function Timeline({ rows, at, pick, open }: { rows: { p: Overview; reach: Reach[]; mine: Finding[] }[]; at: MilestoneId | null; pick: (m: MilestoneId | null) => void; open: (id: string) => void }) {
  const one = rows.length === 1 ? rows[0] : undefined
  if (!rows.length) return null
  return <section className="rm" aria-label="Timeline"><header><h2>Timeline</h2>{one ? <label className="with-name"><span>Pace</span><select value={one.p.config.pace} title="A medium job counts as two small ones, a large job as four" onChange={e => void api('PATCH', `/projects/${one.p.id}`, { config: { pace: Number(e.target.value) } })}>{PACES.map(n => <option key={n} value={n}>{PACE(n)}</option>)}</select></label> : <ul className="rm-order" aria-label="Order of the milestones">{MILESTONES.map((m, i) => <li key={m.id} title={m.what}><span>{i + 1}</span>{m.name}</li>)}</ul>}</header>
    {one ? <One p={one.p} reach={one.reach} at={at} pick={pick} /> : rows.some(r => r.reach.some(x => x.open)) ? <Many rows={rows} open={open} /> : <Empty>Nothing is planned yet.</Empty>}</section>
}
