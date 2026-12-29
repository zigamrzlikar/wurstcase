/** Every project on one line, with the same steps in the same columns. */
import { Fragment, useState, type CSSProperties } from 'react'
import { sides } from '../../server/workflow.ts'
import { ago, span, usd, useLive, type Doings, type Listed, type Overview, type RunKind, type State, type Step } from './api.ts'
import { HOUR, Overall, Track, useNow } from './Runs.tsx'
import type { Stage as At } from '../../server/stage.ts'
import { Logo } from './brand.tsx'
import { needsYou } from './Direction.tsx'
import { Icon } from './Icon.tsx'
import { More } from './ui.tsx'
import { Mark } from './Rivals.tsx'
import { aheadOf, useField, type Field } from './rivals.ts'
import { asksOf, noteOf, standing, toneOf, visitsOf, type Tone } from './steps.ts'

const COLUMNS: { title: string; kinds: RunKind[]; found: (p: Overview) => string | null }[] = [
  { title: 'Works', kinds: ['analyse'], found: p => p.early && p.core ? `${p.core.done} of ${p.core.of}` : p.peek.features && `${p.peek.features[0]} of ${p.peek.features.reduce((a, b) => a + b)}` },
  { title: 'Complaints', kinds: ['complaints'], found: p => p.peek.complaints && `${p.peek.complaints.people}` },
  { title: 'Personas', kinds: ['persona'], found: p => { const s = p.workflow.steps.find(x => x.kind === 'persona'), went = (s ? visitsOf(p, s).map(v => v.visit) : p.personaRuns).filter(v => v?.outcome); return went.length ? `${went.filter(v => v!.outcome === 'achieved').length} of ${went.length}` : null } },
  { title: 'Rivals', kinds: ['competitors'], found: p => p.peek.rivals && `${p.peek.rivals.length}` },
  { title: 'Design', kinds: ['visual', 'ux'], found: p => p.peek.visual?.split(',')[0] ?? p.peek.ux },
  { title: 'Plan', kinds: ['plan', 'core'], found: p => p.peek.phases && `${p.peek.phases.length} phases` },
  { title: 'Proof', kinds: ['verify'], found: p => p.peek.unchecked ? `${p.peek.unchecked} to check` : 'Checked' },
]
const WORDS: Partial<Record<Tone, string>> = { asking: 'Needs you', running: 'Now', queued: 'Waiting', failed: 'Failed', cancelled: 'Cancelled', skipped: 'Not needed', idle: 'Not yet' }

interface Stage { title: string; tone: Tone | 'none'; to: string; text: string; note: string }
/** Where a project stands in each column. A step that is no longer in its workflow still counts when it ran. */
function stagesOf(p: Overview, front: Step[]): Stage[] {
  return COLUMNS.map(c => {
    const steps = c.kinds.flatMap(k => front.find(s => s.kind === k) ?? (p.stages[k] ? { id: k, type: 'job', kind: k, title: c.title } as Step : []))
    const tones = steps.map(s => toneOf(p, s)), tone = (['asking', 'running', 'queued', 'failed', 'done', 'cancelled', 'skipped', 'idle'] as Tone[]).find(t => tones.includes(t)) ?? 'none', step = steps[tones.indexOf(tone as Tone)]
    // An earlier result says more than that this run did not need the step.
    const done = tone === 'done' || tone === 'skipped' && steps.some(s => p.stages[s.kind!]?.status === 'done'), text = done ? c.found(p) : null
    return { title: c.title, tone: text ? 'done' : tone, to: step?.id ?? '', text: text ?? (done ? 'Done' : tone === 'none' ? '' : WORDS[tone]!), note: step ? noteOf(p, step) : '' }
  })
}

/** What a count in the building column means, the most pressing first. */
const BUILD: [At, string][] = [['review', 'To review'], ['plan', 'To approve'], ['asked', 'Requested'], ['going', 'Being built'], ['ready', 'Ready'], ['merged', 'Merged']]
/** Building in one place: what matters most now, and all of it as a bar. */
function Made({ p }: { p: Overview }) {
  const all = BUILD.filter(([k]) => p.build[k]), [at, label] = all[0] ?? [], more = all.slice(1).reduce((n, [k]) => n + p.build[k], 0)
  return <a className={`line-made ${at ? `at-${at}` : 'none'}`} href={`#/build/${p.id}`} title={all.length ? all.map(([k, l]) => `${l}: ${p.build[k]}`).join(', ') : 'Nothing decided yet'}><strong>{at ? p.build[at] : '–'}</strong><span><small>{label ?? 'Nothing yet'}{more > 0 && <em>+{more}</em>}</small>{at && <span className="severity" aria-hidden>{all.map(([k]) => <i key={k} className={`at-${k}`} style={{ flexGrow: p.build[k] }} />)}</span>}</span></a>
}
type Need = { rank: number; text: string; to: string }
/** What a project waits for, or what it is doing. The lower the rank, the sooner it needs you. */
function needOf(p: Overview, front: Step[], s: State): Need | null {
  const asking = asksOf(p)[0], votes = p.votes.filter(v => v.status !== 'making')
  if (asking) return { rank: 0, text: 'Needs your answer', to: `/p/${p.id}/${asking.id}` }
  if (votes.length) return { rank: 0, text: votes.length > 1 ? `${votes.length} votes need you` : 'A vote needs you', to: `/vote/${votes[0].id}` }
  if (needsYou(p.course)) return { rank: 0, text: p.course.review!.status === 'open' ? 'Choose a direction' : 'A direction review needs you', to: `/direction/${p.course.review!.id}` }
  if (p.build.plan) return { rank: 0, text: p.build.plan > 1 ? `${p.build.plan} plans need your yes` : 'A plan needs your yes', to: `/build/${p.id}` }
  if (p.build.review) return { rank: 0, text: p.build.review > 1 ? `${p.build.review} changes to review` : 'A change to review', to: `/build/${p.id}` }
  if (p.pulls) return { rank: 0, text: p.pulls > 1 ? `${p.pulls} changes on GitHub` : 'A change on GitHub', to: '/' }
  if (p.build.asked) return { rank: 0, text: p.build.asked > 1 ? `${p.build.asked} requests need your yes` : 'A request needs your yes', to: `/build/${p.id}` }
  if (p.stuck) return { rank: 1, text: p.stuck > 1 ? `${p.stuck} builds failed` : 'A build failed', to: `/build/${p.id}` }
  const failed = p.workflow.steps.find(t => toneOf(p, t) === 'failed')
  if (failed) return { rank: 1, text: `${COLUMNS.find(c => c.kinds.includes(failed.kind!))?.title ?? failed.title} failed`, to: `/p/${p.id}/${failed.id}` }
  const mine = s.active.filter(r => r.projectId === p.id), now = mine.find(r => r.status === 'running')
  if (now) { const at = p.workflow.steps.find(t => t.id === now.params.step) ?? front.find(t => t.kind === now.kind), name = COLUMNS.find(c => c.kinds.includes(now.kind))?.title ?? at?.title; return { rank: 2, text: name ? `${name}, running` : 'Running', to: at ? `/p/${p.id}/${at.id}` : '/activity' } }
  return mine.length ? { rank: 3, text: 'Waiting to start', to: '/activity' } : null
}
const lastOf = (p: Overview) => Math.max(0, p.flow?.finishedAt ?? 0, ...Object.values(p.stages).map(r => r?.finishedAt ?? 0), ...p.personaRuns.map(v => v.run?.finishedAt ?? 0))

type Row = { p: Overview; stages: Stage[]; need: Need | null; last: number }
const SORTS: Record<string, [label: string, by: (a: Row, b: Row) => number]> = {
  need: ['Needs you first', (a, b) => (a.need?.rank ?? 9) - (b.need?.rank ?? 9) || b.p.peek.severity[0] - a.p.peek.severity[0]],
  important: ['Most important findings', (a, b) => b.p.peek.severity[0] - a.p.peek.severity[0]],
  ready: ['Closest to launch', (a, b) => (b.p.readiness ?? -1) - (a.p.readiness ?? -1)],
  recent: ['Last run', (a, b) => b.last - a.last],
  name: ['Name', (a, b) => a.p.name.localeCompare(b.p.name)],
}
const SHOW = { all: 'All', you: 'Needs you', running: 'Running' } as const
const showing = (r: Row, v: keyof typeof SHOW) => v === 'all' || (v === 'you' ? !!r.need && r.need.rank < 2 : r.need?.rank === 2 || r.need?.rank === 3)

/** Who the rivals are, what they have that this product does not, and where it can win. */
function Breakdown({ p, f, to }: { p: Overview; f: Field; to: string }) {
  return <li className="breakdown" id={`rivals-${p.id}`}>
    {f.expected > 0 && <section className="basics"><h2>{p.name} has {f.yes} of the {f.expected} basics customers expect</h2>
      <span className="meter" aria-hidden>{(['yes', 'partly', 'no'] as const).map(k => f[k] > 0 && <i key={k} className={k} style={{ flexGrow: f[k] }} />)}</span>
      <ul>{f.lacking.slice(0, 6).map(t => <li key={t.feature}><Icon name={t.have === 'no' ? 'close' : 'part'} size={13} /><span>{t.feature}</span>{f.known && <small>{t.by} of {f.rivals.length} have it</small>}</li>)}</ul>
      {f.lacking.length > 6 && <small>and {f.lacking.length - 6} more</small>}</section>}
    <ul className="rival-cards">{f.rivals.map(r => <li key={r.i}><a href={`#/p/${p.id}/rival-${r.i}`}>
      <span className="rival-top"><Mark name={r.name} /><span><b title={r.name}>{r.name}</b><small>{r.workaround ? 'The usual workaround' : r.price}</small></span></span>
      {f.known && <span className="ahead"><small>{aheadOf(f, r)}</small><span aria-hidden>{f.lacking.map((_, i) => <i key={i} className={i < r.ahead.length ? 'on' : ''} />)}</span></span>}
      {r.weak && <p><span className="sr">Weak at: </span>{r.weak}</p>}</a></li>)}</ul>
    <footer>{f.advantage && <div><small>Where {p.name} can win</small><More lines={2}>{f.advantage}</More></div>}<a className="button" href={`#/p/${p.id}/${to}`}>Full comparison</a></footer>
  </li>
}
function Line({ r, open, toggle, runs, now }: { r: Row; open: boolean; toggle: () => void; runs: Listed[]; now: number }) {
  const f = useField(r.p), { p, stages, need } = r, [high, medium, low] = p.peek.severity
  return <Fragment><li className={`line-row ${need && need.rank < 2 ? 'needs' : ''} ${open ? 'open' : ''}`}>
    <a className="line-name" href={`#/p/${p.id}`}><Logo p={p} size={30} /><span><b>{p.name}</b><small>{p.paused ? 'Schedule paused' : standing(p)}</small></span></a>
    <div className="line-steps">{stages.map(s => {
      // "5 of 10" also fills half of its part.
      const of = s.tone === 'done' ? /^(\d+) of (\d+)$/.exec(s.text) : null, style = (of && +of[2] ? { '--part': `${+of[1] / +of[2] * 100}%` } : {}) as CSSProperties, name = `bit ${s.tone} ${of ? 'share' : ''}`, text = <><span className="sr">{s.title}: </span><span className="bit-text">{s.text}</span></>
      if (s.tone === 'none') return <span key={s.title} className="bit none" aria-hidden>–</span>
      if (s.title === 'Rivals' && f) return <button key={s.title} className={name} aria-expanded={open} aria-controls={`rivals-${p.id}`} title={f.rivals.map(x => x.name).join(', ')} onClick={toggle}>{text}<Icon name="right" size={12} /></button>
      return <a key={s.title} className={name} style={style} href={`#/p/${p.id}/${s.to}`} title={`${s.title}: ${s.note}`}>{text}</a>
    })}</div>
    <a className="line-findings" href={`#/findings/${p.id}`} title={`${high} important, ${medium} medium, ${low} small`}><strong>{p.counts.new}</strong><span><small>{high ? `${high} important` : p.counts.new ? 'None important' : 'No findings'}</small><span className="severity" aria-hidden>{([['high', high], ['medium', medium], ['low', low]] as const).map(([k, n]) => n > 0 && <i key={k} className={k} style={{ flexGrow: n }} />)}</span></span></a>
    <Made p={p} />
    <div className="line-day"><Track runs={runs} from={now - 24 * HOUR} to={now} p={p} />{need ? <a className={`line-now ${['asking', 'failed', 'running', 'queued'][need.rank]}`} href={`#${need.to}`}><i className={`dot ${['queued', 'failed', 'running', ''][need.rank]}`} aria-hidden /><span>{need.text}</span></a> : <span className="line-now"><span>{r.last ? `Ran ${ago(r.last)}` : 'Not run yet'}</span></span>}</div>
  </li>{open && f && <Breakdown p={p} f={f} to={stages.find(s => s.title === 'Rivals')!.to} />}</Fragment>
}

const KEY = 'projects-sort'
export function Projects({ s }: { s: State }) {
  const { data } = useLive<Doings>('/activity'), now = useNow(30_000)
  const [q, setQ] = useState(''), [show, setShow] = useState<keyof typeof SHOW>('all'), [open, setOpen] = useState<string | null>(null), [sort, setSort] = useState(() => { const v = localStorage.getItem(KEY); return v && v in SORTS ? v : 'need' })
  const all: Row[] = s.projects.map(p => { const f = sides(p.workflow).front, front = p.workflow.steps.filter(x => f.has(x.id)); return { p, stages: stagesOf(p, front), need: needOf(p, front, s), last: lastOf(p) } })
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), found = all.filter(r => words.every(w => `${r.p.name} ${r.p.repos.map(x => x.name).join(' ')}`.toLowerCase().includes(w)))
  const rows = found.filter(r => showing(r, show)).sort((a, b) => SORTS[sort][1](a, b) || a.p.name.localeCompare(b.p.name))
  return <div className="page projects"><h1 className="sr">Projects</h1><Overall s={s} runs={data?.runs ?? []} />
    <div className="board-bar"><div className="tabs" role="group" aria-label="Show">{(Object.keys(SHOW) as (keyof typeof SHOW)[]).map(k => <button key={k} aria-pressed={show === k} onClick={() => setShow(k)}>{SHOW[k]} <span>{found.filter(r => showing(r, k)).length}</span></button>)}</div>
      <div className="board-tools"><label className="search"><Icon name="search" /><input type="search" aria-label="Find a project" placeholder="Find a project" value={q} onChange={e => setQ(e.target.value)} /></label>
        <select aria-label="Order" value={sort} onChange={e => { setSort(e.target.value); localStorage.setItem(KEY, e.target.value) }}>{Object.entries(SORTS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
        <a className="button to-map" href="#/map"><Icon name="ux" />Full map</a></div></div>
    {rows.length ? <div className="lines-board"><div className="lines-head" aria-hidden><span>Project</span><div className="line-steps">{COLUMNS.map(c => <span key={c.title}>{c.title}</span>)}</div><span>Findings</span><span>Build</span><span>Last 24 h</span></div>
      <ul>{rows.map(r => <Line key={r.p.id} r={r} now={now} runs={data?.runs.filter(x => x.projectId === r.p.id) ?? []} open={open === r.p.id} toggle={() => setOpen(open === r.p.id ? null : r.p.id)} />)}</ul></div>
      : <p className="none">{words.length ? <>No project matches “{q}”. <button className="small" onClick={() => { setQ(''); setShow('all') }}>Show all projects</button></> : show === 'you' ? 'Nothing waits for you.' : 'Nothing is running.'}</p>}
  </div>
}
