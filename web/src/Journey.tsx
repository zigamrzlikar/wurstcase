import { useState } from 'react'
import { ARRIVAL, HOW, REASONS } from '../../server/guests.ts'
import { Face } from './brand.tsx'
import { OUTCOME, placeOf, STATUS, type Detail, type Finding, type Guest, type Run } from './api.ts'
import { Icon } from './Icon.tsx'
import { Facts, FindingLines, Note, Points, Section } from './ui.tsx'

/** The step of a visit where a finding was seen: the same picture, or else the same page. */
export function stepOf(f: Finding, steps: any[]): number {
  const shots = f.evidence.match(/\b\d+\.jpg\b/g) ?? [], pic = steps.findIndex(s => shots.some(x => s.screenshot?.includes(x)))
  if (pic >= 0) return pic
  const pages = (f.evidence.match(/\/[a-z][\w/-]*/g) ?? []).sort((a, b) => b.length - a.length)
  for (const p of pages) { const i = steps.findIndex(s => `${s.did} ${s.saw}`.includes(p)); if (i >= 0) return i }
  return -1
}

/** A visit as you would watch it over somebody's shoulder: one screen at a time, with what was found there. */
export function Storyboard({ run, findings, device }: { run: Run; findings: Finding[]; device: string }) {
  const steps = run.output.steps as { did: string; saw: string; screenshot?: string }[], found = steps.map((_, i) => findings.filter(f => stepOf(f, steps) === i))
  const [at, set] = useState(0), s = steps[at], file = (x?: string) => /\d+\.jpg/.exec(x ?? '')?.[0], pic = file(s?.screenshot)
  if (!s) return <p className="muted">No steps were written down.</p>
  // A step without its own picture keeps the last one, faded.
  const before = steps.slice(0, at).reverse().map(x => file(x.screenshot)).find(Boolean), show = pic ?? before
  return <div className={`story ${device}`} role="group" aria-label="Visit, step by step" tabIndex={0} onKeyDown={e => { const m = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (m && steps[at + m]) { e.preventDefault(); set(at + m) } }}>
    <div className="story-screen">{show ? <a href={`/api/shots/${run.id}/${show}`} target="_blank" rel="noreferrer"><img className={pic ? '' : 'old'} src={`/api/shots/${run.id}/${show}`} alt={s.saw} /></a> : <span className="muted">No picture of this step</span>}
      <button className="icon-button float prev" aria-label="Step before" disabled={!at} onClick={() => set(at - 1)}><Icon name="left" /></button><button className="icon-button float next" aria-label="Next step" disabled={at === steps.length - 1} onClick={() => set(at + 1)}><Icon name="right" /></button></div>
    <div className="story-text" aria-live="polite"><small>Step {at + 1} of {steps.length}</small><b>{s.did}</b><p>{s.saw}</p>{found[at].map(f => <a key={f.id} className="found" href={`#/findings/${f.projectId}/${f.id}`}><i className={`sev-dot ${f.severity}`} />{f.title}</a>)}</div>
    <ol className="strip">{steps.map((x, i) => { const p = file(x.screenshot); return <li key={i}><button aria-current={i === at ? 'step' : undefined} aria-label={`Step ${i + 1}: ${x.did}`} onClick={() => set(i)}>{p ? <img loading="lazy" src={`/api/shots/${run.id}/${p}`} alt="" /> : <span>{i + 1}</span>}{found[i].length > 0 && <em className={found[i].some(f => f.severity === 'high') ? 'high' : found[i].some(f => f.severity === 'medium') ? 'medium' : 'low'}>{found[i].length}</em>}</button></li> })}</ol>
  </div>
}

/** Opens the report of one visit, also when a newer one has replaced it. */
const visitAt = (d: Detail, r: Run) => `#${placeOf(r, d)}${d.guests.some(g => g.who.id === r.params.personaId) || d.personaRuns.some(v => v.run?.id === r.id) ? '' : `/history/${r.id}`}`

/** Everybody this person brought in: why, by which way, and how it went for them. */
function BroughtIn({ d, guests }: { d: Detail; guests: Guest[] }) {
  return <Section title="Brought in"><ul className="guests">{guests.map(g => { const r = d.runs.find(x => x.params.personaId === g.who.id), t = r?.status ?? 'idle'; return <li key={g.who.id}>
    <header><Face persona={g.who} state={r?.status} /><span><b>{g.who.name}</b><small>{g.who.role}</small></span><span className={`state ${r?.gist === 'achieved' ? 'working' : r?.gist === 'partly' ? 'partial' : r?.gist === 'gave up' || t === 'failed' ? 'stub' : ''}`}>{!r ? 'Did not come' : r.status === 'done' ? OUTCOME[r.gist ?? ''] ?? 'Done' : STATUS[r.status]}</span></header>
    <Facts rows={[['Why', <span className="with-icon"><Icon name={g.reason} size={14} />{REASONS[g.reason].label}</span>], ['Way in', <span className={`state ${g.how === 'none' ? 'stub' : 'working'}`}>{HOW[g.how]}</span>], ['Where', g.way], ['Said', g.said]]} />
    {r && <div className="buttons"><a className="button small" href={visitAt(d, r)}><Icon name="persona" size={14} />Open the visit</a></div>}
  </li> })}</ul></Section>
}
/** Who sent this person, and whether the product knew what to do with that. */
function SentBy({ d, g, arrival }: { d: Detail; g: Guest; arrival?: { result: keyof typeof ARRIVAL; saw: string } }) {
  const host = d.runs.find(r => r.id === g.by)
  return <><Note icon={g.reason} action={host && <a className="button small" href={visitAt(d, host)}>Open {g.host.split(' ')[0]}'s visit</a>}><b>{REASONS[g.reason].by} {g.host}</b>{g.said && <><br />{g.said}</>}</Note>
    <Facts rows={[['Way in', <span className={`state ${g.how === 'none' ? 'stub' : 'working'}`}>{HOW[g.how]}</span>], ['On arrival', arrival && <span className={`state ${arrival.result === 'worked' ? 'working' : arrival.result === 'trouble' ? 'partial' : arrival.result === 'broken' ? 'stub' : ''}`}>{ARRIVAL[arrival.result] ?? arrival.result}</span>], ['What they saw', arrival?.saw]]} /></>
}

export function Visit({ d, run }: { d: Detail; run: Run }) {
  const o = run.output, mine = d.findings.filter(f => f.runId === run.id), elsewhere = mine.filter(f => stepOf(f, o.steps) < 0)
  return <>
    <div className={`verdict ${o.outcome.replace(/ /g, '-')}`}><b>{OUTCOME[o.outcome] ?? o.outcome}</b><span>{o.persona.goal}</span></div>
    {run.params.guest && <SentBy d={d} g={run.params.guest} arrival={o.arrival} />}
    <Storyboard key={run.id} run={run} findings={mine} device={o.persona.device} />
    {o.mode === 'read' && <Note>There was no web page to open, so this is from reading the project, not using it.</Note>}
    <Section title={`In ${o.persona.name.split(' ')[0]}'s words`}><blockquote>{o.story}</blockquote></Section>
    <Facts rows={[['Would come back', <span className={`state ${o.wouldReturn ? 'working' : 'stub'}`}>{o.wouldReturn ? 'Yes' : 'No'}</span>], ['Would pay', o.wouldPay]]} />
    {o.guests?.length > 0 && <BroughtIn d={d} guests={o.guests} />}
    {o.complaints?.length > 0 && <Section title="Same problems as in similar products?"><ul className="rows">{o.complaints.map((c: any) => <li key={c.id}><span><b>{d.complaints.find(p => p.id === c.id)?.title ?? c.id}</b><small>{c.saw}</small></span><span className={`state ${c.result === 'handled well' ? 'working' : c.result === 'same problem' ? 'stub' : ''}`}>{c.result}</span></li>)}</ul></Section>}
    <Section title={mine.length ? `Found ${mine.length} thing${mine.length === 1 ? '' : 's'}${elsewhere.length && elsewhere.length < mine.length ? `, ${mine.length - elsewhere.length} at a step above` : ''}` : 'Found nothing new'}><FindingLines findings={mine} /></Section>
    <Section title="Liked"><Points tone="good" items={o.liked} /></Section>
  </>
}
