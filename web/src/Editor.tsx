import { crewFor } from '../../server/agents/crew.ts'
import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { addAfter, addSource as withSource, answersOf, changeStep, connect, disconnect, FACTS, feedOf, GROUPS, holdBuilding, HOLDS, IDEAS, insertInto, isLoose, JOBS, LINEAR, OWN, reaches, removeStep, sides, sourcesIn, START, WORK } from '../../server/workflow.ts'
import { CREW, fieldsOf, type Field as Setting } from '../../server/fields.ts'
import { BRANCHES, isMarketing, isMarketingHold, MARKETING } from '../../server/marketing.ts'
import { isLevel, levelsOf, withLevel, withPreset, QUESTIONS, WISHES, type Half, type Preset } from '../../server/presets.ts'
import type { Fact, Hold } from '../../server/types.ts'
import { api, go, type Connection, type Feed, type Group, type Link, type Place, type Overview, type RunKind, type Step, type Workflow } from './api.ts'
import { glyph, Icon, iconOf, type IconName } from './Icon.tsx'
import { feedName } from './steps.ts'
import { Chips, Field, NumberPick, SetUp } from './Fields.tsx'
import { Presets } from './Presets.tsx'
import { CrewFields, SettingsNow, type Over } from './Crew.tsx'
import type { Editing, Places } from './Flow.tsx'

type New = Omit<Step, 'id'>
/** Where a new step goes: into a link, behind a step, or behind a step at the place where you let go of the line. */
export type Spot = { link: Link } | { from: string; at: Place; all: Places } | { after: string; answer?: string; inLine: boolean }
export interface Workbench { on: boolean; set: (on: boolean) => void; canvas?: Editing; move: (places: Places | null) => Promise<boolean>; /** Opens the ready-made beginnings. */ presets: (half?: Half) => void; /** Offers other places that work can come from. */ addSource: () => void; /** Adds a source right away. */ read: (feed: string) => void; /** Whether the building steps take from a source. */ take: (source: string, on: boolean) => Promise<unknown>; /** Puts a wait before anything is built. */ hold: (hold: Hold) => void; use: (x: Preset) => void; connections: Connection[]; feeds: Feed[]; save: (w: Workflow) => void; pick: (s: Spot) => void; undo?: () => void; suggest: () => Promise<unknown>; error: string; picker: ReactNode }

type Was = { workflow: Workflow | null; places: Places | null }
/** Changes to a workflow are saved as you make them, and can be taken back. */
export function useWorkbench(p: Overview | undefined, connections: Connection[], feeds: Feed[]): Workbench {
  const [on, set] = useState(false), [past, setPast] = useState<Was[]>([]), [spot, setSpot] = useState<Spot | null>(null), [error, setError] = useState('')
  const now = useRef(p); now.current = p
  useEffect(() => { set(false); setPast([]); setError('') }, [p?.id])
  const was = (): Was => ({ workflow: now.current!.config.workflow, places: now.current!.config.places })
  const put = useCallback(async (body: Partial<Was>) => { setError(''); try { await api('PUT', `/projects/${now.current!.id}/${'workflow' in body ? 'workflow' : 'places'}`, body); return true } catch (e) { setError((e as Error).message); return false } }, [])
  const change = useCallback(async (body: Partial<Was>) => { const old = was(), ok = await put(body); if (ok) setPast(h => [...h.slice(-29), old]); return ok }, [put])
  const save = useCallback((w: Workflow, places?: Places) => void change({ workflow: w, ...(places && { places }) }), [change]), move = useCallback((places: Places | null) => change({ places }), [change])
  const [half, setHalf] = useState<Half | 'both' | null>(null), presets = useCallback((h?: Half) => setHalf(h ?? 'both'), []), [sourcing, setSourcing] = useState(false), addSource = useCallback(() => setSourcing(true), []), follow = useCallback(() => presets('build'), [presets])
  // Nodes go back to their usual places, because most of them are new.
  const use = useCallback((x: Preset) => { const o = now.current!; void change({ workflow: withPreset(o.workflow, x, o.suits), places: null }).then(ok => ok && set(true)) }, [change])
  const take = useCallback(async (source: string, yes: boolean) => { const o = now.current!; setError(''); try { await api('PATCH', `/projects/${o.id}`, { config: { skips: yes ? o.config.skips.filter(x => x !== source) : [...o.config.skips, source] } }) } catch (e) { setError((e as Error).message) } }, [])
  const read = (feed: string) => save(withSource(p!.workflow, feed, feedName(feed, feeds)).workflow)
  const hold = (h: Hold) => { const r = holdBuilding(p!.workflow, { type: 'wait', hold: h, title: HOLDS[h].title }); save(r.workflow); go(`/p/${p!.id}/${r.id}`) }
  const canvas = useMemo<Editing>(() => ({
    use: (source, yes) => void take(source, yes),
    insert: link => setSpot({ link }), drop: (from, at, all) => setSpot({ from, at, all }), remove: l => save(disconnect(now.current!.workflow, l)), followUp: follow,
    connect: (from, to) => {
      const w = now.current!.workflow, s = w.steps.find(x => x.id === from), a = s ? answersOf(s) : []
      const next = connect(w, { from, to, ...(a.length && { answer: a.find(x => !w.links.some(l => l.from === from && l.answer === x)) ?? a[0] }) })
      if (next.links.length === w.links.length) setError(reaches(w, to, from) ? 'Only a decision can lead back to an earlier step.' : 'These two are connected already.')
      else save(next)
    },
  }), [save, follow, take])
  const add = (s: New) => {
    if (!p || !spot) return
    const open = 'at' in spot ? answersOf(p.workflow.steps.find(x => x.id === spot.from) ?? { type: 'ask' } as Step) : []
    const r = 'link' in spot ? insertInto(p.workflow, spot.link, s) : 'at' in spot ? addAfter(p.workflow, spot.from, s, false, open.find(a => !p.workflow.links.some(l => l.from === spot.from && l.answer === a)) ?? open[0]) : addAfter(p.workflow, spot.after, s, spot.inLine, spot.answer)
    save(r.workflow, 'at' in spot ? { ...spot.all, [r.id]: spot.at } : undefined); setSpot(null); set(true); go(`/p/${p.id}/${r.id}`)
  }
  return {
    on, set, save, move, presets, addSource, read, take, hold, use, connections, feeds, error, suggest: () => change({ workflow: null, places: null }), canvas: on ? canvas : undefined, pick: setSpot,
    undo: past.length ? () => { const last = past.at(-1)!; void put(last).then(ok => ok && setPast(h => h.slice(0, -1))) } : undefined,
    picker: <>{p && <Presets p={p} half={half} close={() => setHalf(null)} use={use} undo={past.length ? () => { const last = past.at(-1)!; void put(last).then(ok => ok && setPast(h => h.slice(0, -1))) } : undefined} error={error} />}{p && <SourcePicker open={sourcing} close={() => setSourcing(false)} p={p} feeds={feeds} add={(feed, title) => { const r = withSource(p.workflow, feed, title); save(r.workflow); setSourcing(false); go(`/p/${p.id}/${feed === 'linear' ? 'linear' : r.id}`) }} />}<Picker open={!!spot} close={() => setSpot(null)} add={add} p={p} late={!!p && !!spot && [('link' in spot ? spot.link.from : 'at' in spot ? spot.from : spot.after)].some(x => x === LINEAR || sides(p.workflow).behind.has(x))} /></>,
  }
}

const DECISIONS: { icon: IconName; title: string; hint: string; step: New }[] = [
  { icon: 'decide', title: 'Decide by a number', hint: 'Yes or No, from something the factory measures', step: { type: 'decide', title: 'Good enough?', by: 'rule', rule: { fact: 'readiness', op: 'atLeast', value: 70 } } },
  { icon: 'ask', title: 'Let the agent decide', hint: 'Your question and your answers, settled from the reports', step: { type: 'decide', title: 'What does it need most?', by: 'claude', answers: ['More users', 'More polish'] } },
  { icon: 'decide', title: 'Sort by type', hint: 'Bugs go one way, features another. Uses no agent', step: { type: 'decide', title: 'What is it?', by: 'type', groups: GROUPS } },
  { icon: 'persona', title: 'Ask me', hint: 'The workflow waits here for your answer', step: { type: 'decide', title: 'Go on?', by: 'me', answers: ['Go on', 'Stop here'] } },
]
/** Steps that stop the workflow until something is so. */
const WAITS = (Object.keys(HOLDS) as Hold[]).map(hold => ({ hold, ...HOLDS[hold] }))
/** Another tool whose requests go into the backlog, next to what the factory finds by itself. */
function SourcePicker({ open, close, add, p, feeds }: { open: boolean; close: () => void; add: (feed: string, title: string) => void; p: Overview; feeds: Feed[] }) {
  const dialog = useRef<HTMLDialogElement>(null), had = sourcesIn(p.workflow).map(s => feedOf(s, feeds))
  useEffect(() => { const d = dialog.current!; if (open && !d.open) d.showModal(); if (!open && d.open) d.close() }, [open])
  const all = [{ id: 'github', hint: p.canFix ? 'Open issues of this project' : 'This project is not on GitHub', off: !p.canFix }, { id: 'linear', hint: p.config.linearTeamId ? 'Open issues of the team you chose' : 'Choose a team in its node first', off: !p.config.linearTeamId }, ...feeds.map(f => ({ id: f.id, hint: 'Connected in Settings', off: false }))]
  return <dialog ref={dialog} className="palette picker one" aria-label="Add a source" onClose={close} onClick={e => e.target === dialog.current && close()}>
    <header className="picker-head"><span><h2>Add a source</h2><small>It is asked each time the workflow runs. What it brings waits in the backlog for your yes.</small></span><button className="icon-button" aria-label="Close" onClick={close}><Icon name="close" /></button></header>
    <div className="picker-body"><section><ul>{all.map(x => { const has = had.includes(x.id); return <li key={x.id}><button disabled={has || x.off} onClick={() => add(x.id, feedName(x.id, feeds))}><span className="glyph"><Icon name={x.id === 'linear' ? 'open' : 'intake'} /></span><span><b>{feedName(x.id, feeds)}</b><small>{has ? 'In this workflow already' : x.hint}</small></span></button></li> })}</ul></section></div>
    <footer className="preset-foot"><small className="muted">Jira, a feedback desk or a list of your own</small><a className="button small" href="#/settings/connections"><Icon name="plus" size={13} />Connect a tool</a></footer>
  </dialog>
}
function Picker({ open, close, add, p, late }: { open: boolean; close: () => void; add: (s: New) => void; p?: Overview; /** It goes behind the backlog, where findings are worked on. */ late: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = dialog.current!; if (open && !d.open) d.showModal(); if (!open && d.open) d.close() }, [open])
  const row = (key: string, icon: IconName, title: string, hint: string, s: New) => <li key={key}><button onClick={() => add(s)}><span className="glyph"><Icon name={icon} /></span><span><b>{title}</b><small>{hint}</small></span></button></li>
  const has = (k: string) => p?.workflow.steps.some(s => s.kind === k)
  const jobs = (own: boolean) => <ul>{(Object.entries(JOBS) as [RunKind, { label: string; hint: string }][]).filter(([k]) => OWN.has(k) === own && !isMarketing(k)).map(([k, j]) => row(k, glyph(k), j.label, `${j.hint.replace(/\.$/, '')}${has(k) ? '. Already in this workflow' : ''}`, { type: 'job', kind: k, title: has(k) ? `${j.label} again` : j.label, ...(['fix', 'retest', 'tryout', 'expect', 'critique', 'compare'].includes(k) && { carryOn: true }) }))}</ul>
  const marketing = BRANCHES.map(b => <section key={b.id}><h4>{b.name}</h4><ul>{MARKETING.filter(m => m.branch === b.id).map(m => isMarketing(m.id) ? row(m.id, glyph(m.id), m.label, `${m.hint}${has(m.id) ? '. Already in this workflow' : ''}`, { type: 'job', kind: m.id, title: has(m.id) ? `${m.label} again` : m.label }) : row(m.id, iconOf({ type: 'wait', hold: m.id }), m.label, `${m.hint}. The workflow waits for you`, { type: 'wait', hold: m.id, title: HOLDS[m.id].title }))}</ul></section>)
  const work = <><h3>Work on findings</h3>{jobs(true)}</>, waits = <><h3>Wait before going on</h3><ul>{WAITS.filter(x => !isMarketingHold(x.hold)).map(x => row(x.hold, iconOf({ type: 'wait', hold: x.hold }), x.title, x.hint, { type: 'wait', hold: x.hold, title: x.title }))}</ul></>
  return <dialog ref={dialog} className="palette picker" aria-label="Add a step" onClose={close} onClick={e => e.target === dialog.current && close()}>
    <header className="picker-head"><h2>Add a step</h2><button className="small to-marketing" onClick={() => dialog.current!.querySelector('.picker-marketing')!.scrollIntoView({ block: 'start' })}><Icon name="marketing" size={14} />Marketing and ads</button><button className="icon-button" aria-label="Close" onClick={close}><Icon name="close" /></button></header>
    <div className="picker-body">
      <section>{late && waits}{late && work}<h3>Decisions</h3><ul>{DECISIONS.map(d => row(d.title, d.icon, d.title, d.hint, d.step))}</ul>
        {!late && waits}{!late && work}<h3>Your own step</h3><ul>{row('own', 'edit', 'Write your own', 'Tell the agent what to look at and report', { type: 'ask', title: 'My step', looks: 'code' })}{IDEAS.map(i => row(i.title, i.looks === 'web' ? 'web' : 'ask', i.title, i.looks === 'web' ? 'Web research' : 'Reads the code', { type: 'ask', ...i }))}</ul></section>
      <section><h3>Look and learn</h3>{jobs(false)}</section>
      <section className="picker-marketing"><h3>Marketing and ads</h3><div>{marketing}</div></section>
    </div>
  </dialog>
}

/** Which types of work go which way. */
function Groups({ groups, save }: { groups: Group[]; save: (g: Group[]) => void }) {
  const rest = groups.findIndex(g => !g.kinds.length), put = (kind: string, to: number) => save(groups.map((g, i) => ({ ...g, kinds: i === to ? [...g.kinds.filter(k => k !== kind), kind] : g.kinds.filter(k => k !== kind) })))
  return <div className="field">Ways<small>Each one can lead to its own steps. A way without a type takes everything that is left.</small>
    <div className="answers">{groups.map((g, i) => <span key={i}><Field label={`Way ${i + 1}`} value={g.answer} save={v => v.trim() && save(groups.map((x, j) => j === i ? { ...x, answer: v.trim() } : x))} />{groups.length > 2 && <button className="icon-button" aria-label={`Remove ${g.answer}`} onClick={() => save(groups.filter((_, j) => j !== i))}><Icon name="close" size={14} /></button>}</span>)}{groups.length < 8 && <button className="small" onClick={() => save([...groups, { answer: `Way ${groups.length + 1}`, kinds: [] }])}><Icon name="plus" size={14} />Way</button>}</div>
    {WORK.map(([k, l]) => { const at = groups.findIndex(g => g.kinds.includes(k)); return <Chips key={k} label={l} options={groups.map((g, i): [string, string] => [String(i), g.answer])} value={String(at < 0 ? rest : at)} save={v => put(k, Number(v))} /> })}
  </div>
}
const TIMES = [1, 2, 3, 4, 5].map((n): [string, string] => [String(n), n === 1 ? 'Once' : `${n} times`])
const LOOK: [Step['looks'], string][] = [['code', 'The code'], ['web', 'The web'], ['both', 'The code and the web'], ['product', 'The product, in a browser']]

/** Everything about one step that you can change, and where it leads. */
export function StepEditor({ p, step: s, bench }: { p: Overview; step: Step; bench: Workbench }) {
  const w = p.workflow, change = (patch: Partial<Step>) => bench.save(changeStep(w, s.id, patch)), answers = answersOf(s)
  const name = (id: string) => w.steps.find(x => x.id === id)?.title ?? id
  const into = w.links.filter(l => l.to === s.id && !l.back), ways = answers.length ? answers : [undefined]
  const all = fieldsOf(s), value = (f: Setting) => s.set?.[f.key] ?? f.usual, own = OWN.has(s.kind!), loose = isLoose(w, s.id)
  const settings = (claude: boolean) => all.filter(f => CREW.includes(f.key) === claude && (!f.when || value(all.find(x => x.key === f.when![0])!) === f.when[1]) && !(claude && s.kind === 'pick' && s.set?.by !== 'claude')).filter(f => !['agent', 'model', 'effort'].includes(f.key)).map(f => <SetUp key={f.key} f={f} p={p} step={s} value={value(f)} bench={bench} save={v => change({ set: { ...s.set, [f.key]: v } })} />)
  // Who does it: shown together, because a model belongs to an agent and allows certain efforts.
  const now = useContext(SettingsNow), local = all.find(f => f.key === 'agent'), who = !!now && !!local && (!local.when || value(all.find(x => x.key === local.when![0])!) === local.when[1]) && !(s.kind === 'pick' && s.set?.by !== 'claude')
  const crew = who && <><h3>Who does it</h3><CrewFields value={{ agent: '', model: '', effort: '', ...s.set } as Over} base={crewFor(now, OWN.has(s.kind!))} inherit="As in Settings" save={v => change({ set: { ...s.set, ...v } })} /></>
  const levels = levelsOf(s), level = levels.findIndex(l => isLevel(s, l)), wishes = WISHES[s.kind ?? ''] ?? []
  const goesBack = w.links.some(l => l.from === s.id && l.back)
  const targets = (answer?: string) => w.steps.filter(x => x.id !== s.id && !w.links.some(l => l.from === s.id && l.to === x.id && l.answer === answer) && ((s.type === 'decide' && s.by !== 'type') || !reaches(w, x.id, s.id)))
  return <div className="editor">
    {!p.config.workflow && <p className="hint">This is the workflow the factory suggests for {p.name}. Your first change makes it your own.</p>}
    {bench.error && <p className="error" role="alert">{bench.error}</p>}
    {loose && <div className="hint"><p>Nothing leads to this step, so it does not run. Drag a line to it on the canvas, or choose what it follows.</p><select aria-label="Follows" value="" onChange={e => { const from = w.steps.find(x => x.id === e.target.value), a = from && answersOf(from)[0]; bench.save(connect(w, { from: e.target.value, to: s.id, ...(a && { answer: a }) })) }}><option value="" disabled>Follows…</option><option value={START}>The start</option><option value={LINEAR}>The backlog</option>{w.steps.filter(x => x.id !== s.id && !isLoose(w, x.id)).map(x => <option key={x.id} value={x.id}>{x.title}</option>)}</select></div>}
    <Field label="Name" value={s.title} save={v => v.trim() && change({ title: v.trim() })} />
    {s.type === 'ask' && <>
      <Field long label="What to do" hint="Say what to look at and what is worth reporting. Its findings join the others." value={s.note ?? ''} save={v => change({ note: v })} />
      <Chips label="Start from" options={IDEAS.map((i): [string, string] => [i.title, i.title])} value={IDEAS.find(i => i.note === s.note)?.title} save={v => { const i = IDEAS.find(x => x.title === v)!; change({ title: i.title, note: i.note, looks: i.looks }) }} />
      <Chips label="Looks at" options={LOOK as [string, string][]} value={s.looks ?? 'code'} save={v => change({ looks: v as Step['looks'] })} />
      {s.looks === 'both' && <p className="hint">It reads your code and searches the web in one job. It is told to keep your product's name and code out of its searches.</p>}
    </>}
    {s.type === 'job' && !['index', 'notify', 'intake'].includes(s.kind!) && !(s.kind === 'pick' && s.set?.by !== 'claude') && <Field long label="Ask for something in particular" hint="Added to what this job already does. Leave it empty for the usual." value={s.note ?? ''} save={v => change({ note: v })} adds={wishes} />}
    {s.kind === 'persona' && p.config.personas.length > 0 && <fieldset className="who"><legend>Who goes</legend>{p.config.personas.map(x => { const all = !s.personas?.length, on = all || s.personas!.includes(x.id); return <label key={x.id} className="check"><input type="checkbox" checked={on} onChange={() => { const now = all ? p.config.personas.map(y => y.id) : s.personas!, next = on ? now.filter(i => i !== x.id) : [...now, x.id]; change({ personas: next.length === p.config.personas.length ? [] : next }) }} /><span>{x.name}<small>{x.role}</small></span></label> })}</fieldset>}
    {s.type === 'wait' && <Chips label="Waits for" hint={HOLDS[s.hold!].hint} options={WAITS.filter(x => isMarketingHold(x.hold) === isMarketingHold(s.hold)).map((x): [string, string] => [x.hold, x.label])} value={s.hold} save={v => { const hold = v as Hold; change({ hold, set: undefined, ...(s.title === HOLDS[s.hold!].title && { title: HOLDS[hold].title }) }) }} />}
    {s.type === 'decide' && <>
      <Chips label="Who decides" options={[['rule', 'A number'], ['claude', 'The agent'], ['me', 'Me'], ['type', 'The type of work']]} value={s.by} save={v => { const by = v as Step['by']; change(by === 'type' ? { by, groups: s.groups ?? GROUPS, answers: undefined } : by === 'rule' ? { by, rule: s.rule ?? { fact: 'readiness', op: 'atLeast', value: 70 }, answers: undefined } : { by, answers: s.answers ?? ['Yes', 'No'] }) }} />
      {s.by === 'type' && <Groups groups={s.groups ?? []} save={groups => change({ groups })} />}
      {s.by === 'rule' && s.rule && <div className="rule">
        <label className="field">Yes when<select value={s.rule.fact} onChange={e => { const fact = e.target.value as Fact; change({ rule: { fact, op: 'atLeast', value: FACTS[fact].suggest } }) }}>{Object.entries(FACTS).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}</select></label>
        {!FACTS[s.rule.fact].yes && <><Chips label="Compare" options={[['atLeast', 'Is at least'], ['below', 'Is below']]} value={s.rule.op} save={v => change({ rule: { ...s.rule!, op: v as 'atLeast' | 'below' } })} />
          <NumberPick label={FACTS[s.rule.fact].unit ? 'Percent' : 'Number'} picks={(FACTS[s.rule.fact].unit ? [25, 50, 70, 80, 100] : [1, 3, 5, 10, 20]).map((x): [number, string] => [x, `${x}${FACTS[s.rule!.fact].unit ?? ''}`])} max={FACTS[s.rule.fact].unit ? 100 : 100000} value={s.rule.value} save={value => change({ rule: { ...s.rule!, value } })} /></>}
      </div>}
      {(s.by === 'me' || s.by === 'claude') && <Chips label="Often asked" options={QUESTIONS[s.by].map(([q]): [string, string] => [q, q])} value={s.title} save={v => { const [title, are] = QUESTIONS[s.by as 'me'].find(q => q[0] === v)!; change({ title, answers: are }) }} />}
      {s.by !== 'rule' && s.by !== 'type' && <div className="field">Answers<div className="answers">{answers.map((a, i) => <span key={i}><Field label={`Answer ${i + 1}`} value={a} save={v => v.trim() && change({ answers: answers.map((x, j) => j === i ? v.trim() : x) })} />{answers.length > 2 && <button className="icon-button" aria-label={`Remove ${a}`} onClick={() => change({ answers: answers.filter((_, j) => j !== i) })}><Icon name="close" size={14} /></button>}</span>)}{answers.length < 5 && <button className="small" onClick={() => change({ answers: [...answers, `Answer ${answers.length + 1}`] })}><Icon name="plus" size={14} />Answer</button>}</div></div>}
    </>}

    {levels.length > 0 && <div className="levels" role="radiogroup" aria-label="Preset">{levels.map((l, i) => <button key={l.label} type="button" role="radio" aria-checked={i === level} onClick={() => change({ set: withLevel(s, l) })}><b>{l.label}</b><small>{l.hint}</small></button>)}{level < 0 && <span className="levels-own"><Icon name="edit" size={13} />Your own mix</span>}</div>}
    {settings(false)}
    {crew}

    <h3>What comes next</h3>
    <div className="ways">{ways.map(a => <div key={a ?? ''} className="way">{a && <b>{a}</b>}
      {w.links.filter(l => l.from === s.id && l.answer === a).map(l => <span key={l.to} className="chip">{l.back && <Icon name="again" size={13} />}<a href={`#/p/${p.id}/${l.to}`}>{l.back ? `Back to ${name(l.to)}` : name(l.to)}</a><button className="icon-button" aria-label={`Disconnect ${name(l.to)}`} onClick={() => bench.save(disconnect(w, l))}><Icon name="close" size={12} /></button></span>)}
      {!w.links.some(l => l.from === s.id && l.answer === a) && <span className="muted">Ends here</span>}
      <select aria-label={a ? `If ${a}, go to` : 'Go to'} value="" onChange={e => { const v = e.target.value; if (v === '+line') bench.pick({ after: s.id, answer: a, inLine: true }); else if (v === '+side') bench.pick({ after: s.id, answer: a, inLine: false }); else bench.save(connect(w, { from: s.id, to: v, ...(a && { answer: a }) })) }}>
        <option value="" disabled>Add…</option><option value="+line">New step, before what follows</option><option value="+side">New step, alongside what follows</option>
        <optgroup label="Go to a step that exists">{targets(a).map(x => <option key={x.id} value={x.id}>{reaches(w, x.id, s.id) ? `Back to ${x.title}` : x.title}</option>)}</optgroup></select>
    </div>)}</div>
    {goesBack && <Chips label="Go back at most" hint="Then it goes on, whatever the answer is" options={TIMES} value={String(s.max ?? 1)} save={v => change({ max: Number(v) })} />}

    {s.type !== 'decide' && s.type !== 'wait' && <><h3>How it runs</h3>
      {settings(true)}
      {s.kind !== 'verify' && s.kind !== 'index' && !own && <Chips label="Repeat" hint="One round after another" options={TIMES} value={String(s.times ?? 1)} save={v => change({ times: Number(v) })} />}
      {!own && <NumberPick label="Skip if it ran in the last" max={365} unit="days" picks={[[0, 'Never skip'], [1, 'Day'], [7, 'Week'], [30, 'Month'], [90, 'Three months']]} value={s.skipDays ?? 0} save={v => change({ skipDays: v })} />}
      <label className="check"><input type="checkbox" checked={!!s.carryOn} onChange={e => change({ carryOn: e.target.checked })} /><span>Go on even if it fails<small>Otherwise what follows waits until you continue the workflow</small></span></label></>}
    {s.type === 'decide' && s.by === 'claude' && settings(true)}
    {s.set && <button className="small" onClick={() => change({ set: undefined })}><Icon name="undo" size={14} />Put the settings back to the usual</button>}

    <div className="editor-foot"><span className="muted">After {into.map(l => l.from === START ? 'the start' : l.from === LINEAR ? 'the backlog' : `${name(l.from)}${l.answer ? `, ${l.answer}` : ''}`).join(' and ') || 'nothing yet'}</span>
      {w.steps.length > 1 && <button className="danger small" onClick={() => { bench.save(removeStep(w, s.id)); go(`/p/${p.id}`) }}>Remove step</button>}</div>
  </div>
}
