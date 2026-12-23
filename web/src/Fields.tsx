/** The settings of a step as things to choose: chips, numbers to pick, lists with suggestions. Typing is always possible and never needed. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Field as Setting } from '../../server/fields.ts'
import { api, type Choice, type Overview, type Step } from './api.ts'
import type { Workbench } from './Editor.tsx'
import { Icon } from './Icon.tsx'

type Option = [value: string, label: string]
const Head = ({ label, hint }: { label: string; hint?: string }) => <span className="ch-head">{label}{hint && <small>{hint}</small>}</span>
/** One of a few. */
export function Chips({ label, hint, options, value, save, children }: { label: string; hint?: string; options: Option[]; value: string | undefined; save: (v: string) => void; children?: ReactNode }) {
  return <div className="ch-set" role="radiogroup" aria-label={label}><Head label={label} hint={hint} /><div className="chs">{options.map(([v, l]) => <button type="button" key={v} role="radio" aria-checked={v === value} onClick={() => v !== value && save(v)}>{l}</button>)}{children}</div></div>
}
/** Numbers most people want, and a box for any other. */
export function NumberPick({ label, hint, picks, min = 0, max = 1000, unit, value, save }: { label: string; hint?: string; picks: [number, string][]; min?: number; max?: number; unit?: string; value: number; save: (v: number) => void }) {
  const known = picks.some(x => x[0] === value), [other, setOther] = useState(!known), [v, set] = useState(String(value))
  useEffect(() => { set(String(value)); if (!picks.some(x => x[0] === value)) setOther(true) }, [value])
  const put = () => { const n = Math.max(min, Math.min(max, Number(v))); if (v.trim() && Number.isFinite(n) && n !== value) save(n); else set(String(value)) }
  return <Chips label={label} hint={hint} options={picks.map(([n, l]): Option => [String(n), l])} value={other ? undefined : String(value)} save={x => { setOther(false); if (Number(x) !== value) save(Number(x)) }}>
    {other ? <label className="ch-other"><input type="number" aria-label={`${label}, another number`} min={min} max={max} value={v} onChange={e => set(e.target.value)} onBlur={put} onKeyDown={e => e.key === 'Enter' && put()} />{unit}</label> : <button type="button" role="radio" aria-checked={false} onClick={() => setOther(true)}>Other</button>}</Chips>
}
/** Text that is saved when you leave the field, not on every key. `adds` are sentences to put in or take out with a click. */
export function Field({ label, value, save, long, hint, adds = [] }: { label: string; value: string; save: (v: string) => void; long?: boolean; hint?: string; adds?: string[] }) {
  const [v, set] = useState(value)
  useEffect(() => set(value), [value])
  const rest = { value: v, onChange: (e: { target: { value: string } }) => set(e.target.value), onBlur: () => v !== value && save(v) }, lines = v.split('\n').map(x => x.trim()).filter(Boolean)
  const turn = (a: string) => { const next = (lines.includes(a) ? lines.filter(x => x !== a) : [...lines, a]).join('\n'); set(next); save(next) }
  return <div className="field"><label>{label}{hint && <small>{hint}</small>}{long ? <textarea rows={adds.length ? 3 : 5} {...rest} /> : <input {...rest} />}</label>
    {adds.length > 0 && <div className="chs adds">{adds.map(a => <button type="button" key={a} aria-pressed={lines.includes(a)} onClick={() => turn(a)}><Icon name={lines.includes(a) ? 'check' : 'plus'} size={12} />{a}</button>)}</div>}</div>
}
/** A list of names, with those that are likely one click away. */
function Names({ label, hint, value, between, ideas, save }: { label: string; hint?: string; value: string; between: string; ideas: string[]; save: (v: string) => void }) {
  const [v, set] = useState(''), all = value.split(between === '\n' ? /\n/ : /,/).map(x => x.trim()).filter(Boolean), bare = (x: string) => x.replace(/^https?:\/\//, '').toLowerCase()
  const put = (next: string[]) => save([...new Set(next)].join(between)), add = (x: string) => { const more = x.split(/[,\n]/).map(y => y.trim()).filter(Boolean); if (more.length) put([...all, ...more]); set('') }
  const rest = ideas.filter(i => !all.some(x => bare(x) === bare(i))).slice(0, 8)
  return <div className="ch-set"><Head label={label} hint={hint} /><div className="ch-names">{all.map(x => <span key={x} className="name-chip">{x.replace(/^https?:\/\//, '')}<button type="button" className="icon-button" aria-label={`Remove ${x}`} onClick={() => put(all.filter(y => y !== x))}><Icon name="close" size={11} /></button></span>)}
    <input aria-label={`Add to ${label}`} placeholder={all.length ? 'Add another' : 'Type a name and press Enter'} value={v} onChange={e => set(e.target.value)} onBlur={() => add(v)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(v) } else if (e.key === 'Backspace' && !v && all.length) put(all.slice(0, -1)) }} /></div>
    {rest.length > 0 && <div className="chs adds">{rest.map(i => <button type="button" key={i} onClick={() => add(i)}><Icon name="plus" size={12} />{i}</button>)}</div>}</div>
}
/** Words to look for, put together from the project's own labels or from what usually helps. */
function Search({ label, hint, value, tokens, save }: { label: string; hint?: string; value: string; tokens: Option[]; save: (v: string) => void }) {
  const [v, set] = useState(value); useEffect(() => set(value), [value])
  const has = (t: string) => ` ${v} `.includes(` ${t} `), turn = (t: string) => { const next = (has(t) ? ` ${v} `.replace(` ${t} `, ' ') : `${v} ${t}`).replace(/\s+/g, ' ').trim(); set(next); save(next) }
  return <div className="ch-set"><Head label={label} hint={hint} />{tokens.length > 0 && <div className="chs">{tokens.map(([t, l]) => <button type="button" key={t} aria-pressed={has(t)} onClick={() => turn(t)}>{l}</button>)}</div>}
    <input aria-label={label} value={v} placeholder="Or type your own" onChange={e => set(e.target.value)} onBlur={() => v !== value && save(v)} /></div>
}
const PARTS: Option[] = [['{project}', 'Project'], ['{picked}', 'What was picked'], ['{pulls}', 'Pull requests'], ['{votes}', 'Votes'], ['{findings}', 'Findings'], ['{link}', 'Link']]
/** A message put together from parts, with what it will roughly look like. */
function Message({ f, p, value, save }: { f: Setting; p: Overview; value: string; save: (v: string) => void }) {
  const box = useRef<HTMLTextAreaElement>(null), [v, set] = useState(value); useEffect(() => set(value), [value])
  const say: Record<string, string> = { project: p.name, picked: 'Picked: Menu is cut off on a phone', pulls: 'Pull request 12: Menu fits again', votes: '1 vote waits for you', findings: '3 new findings', link: `localhost/#/p/${p.id}` }
  const put = (t: string) => { const at = box.current?.selectionStart ?? v.length, next = v.slice(0, at) + t + v.slice(at); set(next); save(next) }
  return <div className="ch-set"><Head label={f.label} hint={f.hint} /><textarea ref={box} aria-label={f.label} rows={4} value={v} onChange={e => set(e.target.value)} onBlur={() => v !== value && save(v)} />
    <div className="chs adds">{PARTS.map(([t, l]) => <button type="button" key={t} onMouseDown={e => e.preventDefault()} onClick={() => put(t)}><Icon name="plus" size={12} />{l}</button>)}</div>
    <div className="message-look"><small>For example</small>{v.replace(/\{(\w+)\}/g, (all, k) => say[k] ?? all)}</div></div>
}

interface Ideas { labels: string[]; states: string[] }
const asked = new Map<string, Promise<Ideas>>()
/** What the project's own tools offer. Asked once for each project while the page is open. */
function useIdeas(id: string, wanted: boolean) {
  const [got, set] = useState<Ideas>({ labels: [], states: [] })
  useEffect(() => { if (!wanted) return; let on = true; const q = asked.get(id) ?? api<Ideas>('GET', `/projects/${id}/ideas`); asked.set(id, q); q.then(x => on && set(x), () => asked.delete(id)); return () => { on = false } }, [id, wanted])
  return got
}

/** Ways to narrow down what a tool hands over. */
const narrow = (from: string, kind: string | undefined, labels: string[]): Option[] => from === 'github' ? [...labels.slice(0, 12).map((l): Option => [`label:${/\s/.test(l) ? `"${l}"` : l}`, l]), ['no:assignee', 'Nobody has it'], ['sort:reactions-+1-desc', 'Most wanted first']] : kind === 'jira' ? [['issuetype = Bug', 'Bugs'], ['priority in (High, Highest)', 'Important'], ['assignee is EMPTY', 'Nobody has it']] : []
/** The same choice outside a step, for requests brought in by hand. */
export function Narrow({ id, wanted, from, kind, value, save }: { id: string; wanted: boolean; from: string; kind?: string; value: string; save: (v: string) => void }) {
  return <Search label="Only those that match" value={value} save={save} tokens={narrow(from, kind, useIdeas(id, wanted).labels)} />
}

/** One setting of a step, drawn from the shared list. */
export function SetUp({ f, value, save, bench, p, step }: { p: Overview; step: Step; f: Setting; value: Choice; save: (v: Choice) => void; bench: Workbench }) {
  const own = useIdeas(p.id, f.key === 'filter' || f.key === 'state'), { feeds } = bench, usualFeed = feeds.length === 1 ? feeds[0].id : !feeds.length && p.canFix ? 'github' : ''
  const text = String(value ?? ''), both = { label: f.label, hint: f.hint }
  if (f.type === 'toggle') return <label className="check switch"><input type="checkbox" role="switch" checked={!!value} onChange={e => save(e.target.checked)} /><span>{f.label}{f.hint && <small>{f.hint}</small>}</span></label>
  if (f.type === 'many') { const on = value as string[]; return <div className="ch-set" role="group" aria-label={f.label}><Head {...both} /><div className="chs">{f.options!.map(([v, l]) => <button type="button" key={v} aria-pressed={on.includes(v)} disabled={on.length === 1 && on[0] === v} title={on.length === 1 && on[0] === v ? 'At least one is needed' : undefined} onClick={() => save(on.includes(v) ? on.filter(x => x !== v) : [...on, v])}>{on.includes(v) && <Icon name="check" size={12} />}{l}</button>)}</div></div> }
  if (f.type === 'number') return <NumberPick {...both} picks={f.picks ?? [[f.usual as number, String(f.usual)]]} min={f.min} max={f.max} value={Number(value)} save={save} />
  if (f.type === 'choice') return <Chips {...both} options={f.options!} value={text} save={save} />
  const settings = <a className="button small" href={`#/settings/${f.type === 'feed' ? 'connections' : 'messages'}`}><Icon name="plus" size={12} />Add</a>
  if (f.type === 'feed') { const options: Option[] = [['github', 'GitHub issues'], ['linear', 'Linear'], ...feeds.map((x): Option => [x.id, x.name])]; return <Chips {...both} options={!text || options.some(o => o[0] === text) ? options : [...options, [text, 'A removed source']]} value={text || usualFeed} save={v => save(v === usualFeed ? '' : v)}>{settings}</Chips> }
  if (f.type === 'place') { const options: Option[] = [['mac', 'This computer'], ...bench.connections.map((c): Option => [c.id, c.name])]; return <Chips {...both} options={options.some(o => o[0] === text) ? options : [...options, [text, 'A removed connection']]} value={text} save={save}>{settings}</Chips> }
  const from = step.set?.feed || usualFeed, kind = feeds.find(x => x.id === from)?.type
  if (f.key === 'message') return <Message f={f} p={p} value={text} save={save} />
  if (f.key === 'filter') return <Search {...both} value={text} save={save} tokens={narrow(String(from), kind, own.labels)} />
  if (f.key === 'product' && from === 'linear') return null
  if (f.key === 'product') return <Field label={from === 'github' ? 'Another repository' : f.label} hint={from === 'github' ? 'As owner/name. Empty: the project\'s own.' : 'For sources that hold several products: the name of this one there.'} value={text} save={save} />
  if (f.key === 'state') return <Chips {...both} options={[['', 'Any'], ...(own.states.length ? own.states : f.ideas!).map((x): Option => [x, x]), ...(text && !(own.states.length ? own.states : f.ideas!).includes(text) ? [[text, text] as Option] : [])]} value={text} save={save} />
  if (f.list) return <Names {...both} between={f.list} value={text} save={save} ideas={[...(f.key === 'sites' ? [] : p.peek.rivals ?? []), ...(f.ideas ?? [])]} />
  return <Field {...both} long={f.type === 'long'} value={text} save={save} />
}
