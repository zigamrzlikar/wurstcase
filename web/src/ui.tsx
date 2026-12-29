import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import { byWorth, firstBecause, isProven, level, LEVEL, topFive, VERDICTS, type Level } from '../../server/evidence.ts'
import { api, STATUS, took, useLive, type Finding, type Overview, type Pain, type Run, type RunDetail } from './api.ts'
import { Icon, type IconName } from './Icon.tsx'
import { numbered } from './numbered.ts'

/** A button that shows its own progress and its own error. */
export function Act({ run, children, ...rest }: { run: () => Promise<unknown> | unknown; children: ReactNode } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'>) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  return <>
    <button {...rest} disabled={busy || rest.disabled} onClick={async () => { setBusy(true); setError(''); try { await run() } catch (e) { if (alive.current) setError((e as Error).message) } finally { if (alive.current) setBusy(false) } }}>{children}</button>
    {error && <span className="error" role="alert">{error}</span>}
  </>
}

/** A page outside the factory. */
export const Out = ({ href, children, icon }: { href: string; children: ReactNode; icon?: IconName }) => <a className="chip-out" href={href} target="_blank" rel="noreferrer" title={href}>{icon && <Icon name={icon} size={13} />}<span>{children}</span><Icon name="out" size={12} /></a>
const anchor = { a: ({ href, children }: { href?: string; children?: ReactNode }) => /^https?:/.test(href ?? '') ? <Out href={href!}>{children}</Out> : <span>{children}</span> }
export const Text = ({ children }: { children: string }) => <div className="prose"><Markdown remarkPlugins={[gfm]} components={anchor}>{children}</Markdown></div>
/** One line of written text, with its code and bold words. */
export const Inline = ({ children }: { children: string }) => <span className="prose"><Markdown remarkPlugins={[gfm]} components={{ ...anchor, p: ({ children }) => <>{children}</> }}>{children}</Markdown></span>
/** Web pages something is based on, by site. */
export const Sites = ({ urls }: { urls: string[] }) => <span className="sites">{[...new Set(urls)].filter(u => /^https?:/.test(u)).map(u => <Out key={u} href={u} icon="web">{new URL(u).hostname.replace(/^www\./, '')}</Out>)}</span>
/** Opens and closes what stands above or below it. */
export const Toggle = ({ open, set, children }: { open: boolean; set: (open: boolean) => void; children: ReactNode }) => <button className="small toggle" aria-expanded={open} onClick={() => set(!open)}>{children}<Icon name="right" size={13} /></button>
/** Something to know, with the button that acts on it. */
export const Note = ({ icon = 'note', children, action }: { icon?: IconName; children: ReactNode; action?: ReactNode }) => <div className="callout"><span className="glyph"><Icon name={icon} size={14} /></span><div>{children}</div>{action}</div>
export type Point = string | { title: string; text?: string }
/** Statements of one kind, each with a mark that says which kind. */
export const Points = ({ items, tone = 'plain' }: { items: Point[]; tone?: 'good' | 'bad' | 'warn' | 'plain' | 'people' }) => items.length ? <ul className={`points ${tone}`}>{items.map((x, i) => { const { title, text } = typeof x === 'string' ? { title: x, text: '' } : x; return <li key={i}><i className="point-mark"><Icon name={({ good: 'check', bad: 'close', warn: 'blocked', plain: 'dot', people: 'persona' } as const)[tone]} size={12} /></i><span>{text ? <b>{title}</b> : title}{text && <small>{text}</small>}</span></li> })}</ul> : <p className="muted">None.</p>
export const first = (s: string) => /^.+?[.!?](?=\s|$)/.exec(s)?.[0] ?? s
/** The first sentence says it, the rest follows smaller. */
export const Lead = ({ children }: { children: string }) => { const head = first(children), rest = children.slice(head.length).trim(); return <div className="lead-in"><p className="lead">{head}</p>{rest && <More>{rest}</More>}</div> }
export const Facts = ({ rows }: { rows: [label: string, value: ReactNode][] }) => <dl className="facts">{rows.filter(r => r[1]).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{typeof v === 'string' && v.length > 340 ? <More lines={4}>{v}</More> : v}</dd></div>)}</dl>
export const Tags = ({ items }: { items: string[] }) => <span className="tags">{items.map(x => <span key={x} className="tag">{x}</span>)}</span>
/** How much of something there is, against the most of its kind. */
export const Bars = ({ rows }: { rows: [label: string, n: number, tone?: string][] }) => { const most = Math.max(1, ...rows.map(r => r[1])); return <dl className="bars">{rows.map(([k, n, tone = '']) => <div key={k}><dt>{k}</dt><dd><i className={tone} style={{ width: `${n / most * 100}%` }} /></dd><dd>{n}</dd></div>)}</dl> }
export const Badge = ({ status }: { status: Run['status'] }) => <span className={`badge ${status}`}><i className={`dot ${status}`} aria-hidden />{STATUS[status]}</span>
export const Empty = ({ children }: { children: ReactNode }) => <div className="empty">{children}</div>
export const Section = ({ title, children }: { title: string; children: ReactNode }) => <section className="section"><h3>{title}</h3>{children}</section>
/** Long text that opens in place. */
export function More({ children, lines = 3 }: { children: string; lines?: number }) {
  const text = useRef<HTMLParagraphElement>(null), [open, set] = useState(false), [fits, setFits] = useState(false), long = children.length > lines * 85 && !fits
  // A wide place may show all of it. Then there is nothing to open.
  useLayoutEffect(() => { const p = text.current; if (p?.clientHeight && p.classList.contains('clamp')) setFits(p.scrollHeight <= p.clientHeight + 1) }, [children])
  return <div className="more"><p ref={text} className={open || !long ? '' : 'clamp'} style={{ WebkitLineClamp: lines }}>{children}</p>{long && <Toggle open={open} set={set}>{open ? 'Less' : 'More'}</Toggle>}</div>
}

/** What somebody did, one step under the other. */
export function Steps({ children, max = 4 }: { children: string; max?: number }) {
  const [open, set] = useState(false), steps = numbered(children), long = steps.length > max + 1
  if (!steps.length) return <More lines={4}>{children}</More>
  return <><ol className="did">{steps.slice(0, open || !long ? undefined : max).map((s, i) => <li key={i}><p>{s}</p></li>)}</ol>{long && <Toggle open={open} set={set}>{open ? 'Show fewer' : `Show all ${steps.length} steps`}</Toggle>}</>
}

/* What an agent did, in words. Steps of the same kind that follow each other become one line. */
type Beat = { key: number; icon: IconName; text: string; items: string[]; at: number; shots: number[]; type: string }
const VERBS: [RegExp, IconName, (n: number) => string, boolean?][] = [
  [/^Read\b/, 'document', n => n === 1 ? 'Read' : `Read ${n} files`, true], [/^(Grep|Glob)\b/, 'search', n => n === 1 ? 'Searched the code for' : `Searched the code ${n} times`, true],
  [/^WebSearch\b/, 'web', n => n === 1 ? 'Searched the web for' : `Searched the web ${n} times`, true], [/^WebFetch\b/, 'web', n => n === 1 ? 'Opened' : `Opened ${n} pages`, true],
  [/^run\b/, 'search', n => n === 1 ? 'Looked with' : `Looked through the code ${n} times`, true], [/^Edit\b/, 'edit', n => n === 1 ? 'Changed' : `Changed ${n} files`, true],
  [/^open\b/, 'open', () => 'Went to'], [/^click\b/, 'click', () => 'Clicked'], [/^type\b/, 'type', () => 'Typed'], [/^screenshot\b/, 'camera', () => 'Looked at the screen'], [/^wait\b/, 'clock', () => 'Waited'],
]
function beats(events: RunDetail['events']): Beat[] {
  const out: Beat[] = []; let shot = 0, verb: unknown
  for (const e of events) {
    const v = e.type === 'step' ? VERBS.find(([re]) => re.test(e.text)) : undefined, arg = v ? e.text.replace(v[0], '').trim().replace(/^\/\S*\/(?:clones|projects|work)\/(?:\d+\/)?/, '') : ''
    const shots = v?.[1] === 'camera' ? [++shot] : [], last = out.at(-1)
    if (v && last && verb === v && (v[3] || v[1] === 'camera' || v[1] === 'clock')) { last.items.push(...(arg ? [arg] : [])); last.shots.push(...shots); last.text = v[2](Math.max(last.items.length, 1)); continue }
    out.push({ key: e.id, icon: v?.[1] ?? (e.type === 'blocked' ? 'blocked' : e.type === 'note' ? 'note' : 'dot'), text: v ? v[2](1) : e.text, items: arg ? [arg] : [], at: e.ts, shots, type: e.type }); verb = v
  }
  return out
}
export function Events({ id }: { id: number }) {
  const { data } = useLive<RunDetail>(`/runs/${id}`), end = useRef<HTMLDivElement>(null)
  const n = data?.events.length ?? 0, from = data?.startedAt ?? data?.createdAt ?? 0
  useEffect(() => { if (data?.status === 'running') end.current?.scrollIntoView({ block: 'nearest' }) }, [n, data?.status])
  if (!data) return <p className="muted">Loading…</p>
  if (!n) return <p className="muted">No steps were recorded.</p>
  const clock = (t: number) => { const s = Math.max(0, Math.round((t - from) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
  return <ol className="beats">{beats(data.events).map(b => <li key={b.key} className={b.type}>
    <time>{clock(b.at)}</time><span className="glyph"><Icon name={b.icon} size={13} /></span>
    <div>{b.items.length > 1 ? <details><summary>{b.text}</summary><ul>{b.items.map((x, i) => <li key={i}>{x}</li>)}</ul></details> : <p>{b.text} {b.items[0] && <b>{b.items[0]}</b>}</p>}
      {b.shots.length > 0 && <span className="beat-shots">{b.shots.map(s => <a key={s} href={`/api/shots/${id}/${s}.jpg`} target="_blank" rel="noreferrer"><img loading="lazy" src={`/api/shots/${id}/${s}.jpg`} alt={`Screen ${s}`} onError={e => { e.currentTarget.parentElement!.hidden = true }} /></a>)}</span>}</div>
  </li>)}<div ref={end} /></ol>
}

export function RunLine({ run }: { run: Run }) {
  return <><Badge status={run.status} /><span className="muted">{[run.status === 'done' || run.status === 'failed' ? took(run) : '', run.cost > 0 ? `$${run.cost.toFixed(2)}` : ''].filter(Boolean).join(', ')}</span>
    {(run.status === 'running' || run.status === 'queued') && <Act className="small" run={() => api('POST', `/runs/${run.id}/cancel`)}>Cancel</Act>}</>
}

const KIND: Record<string, string> = { gap: 'Gap', improvement: 'Improvement', ui: 'UI', ux: 'UX', bug: 'Bug', feature: 'Feature', pivot: 'Pivot', launch: 'Launch task' }
export const RANK = { high: 0, medium: 1, low: 2 }
export const kindLabel = (k: string) => KIND[k] ?? k
export const WEIGHT = { high: 'Important', medium: 'Worth doing', low: 'Small things' }
export const EFFORT = { S: 'Small job', M: 'Medium job', L: 'Large job' }
/** The picture a finding points at. */
export const shotOf = (f: Finding) => { const s = /\b(\d+\.jpg)\b/.exec(f.evidence)?.[1]; return s ? `/api/shots/${f.runId}/${s}` : null }

/** Findings of a project that checks them are proven, or filed under why not. Other projects list everything. */
export type Show = 'proven' | Exclude<Level, 'people' | 'fault' | 'core'> | 'later'
export const SHOWS: [Show, string][] = [['proven', 'Proven'], ['guess', 'Guesses'], ['chore', 'Housekeeping'], ['dropped', 'Did not hold up'], ['unchecked', 'Not checked yet'], ['later', 'Set aside']]
export const showOf = (f: Finding, checks: boolean): Show => f.later ? 'later' : !checks || level(f) === 'core' || isProven(f) ? 'proven' : level(f) as Show
const effort = { S: 0, M: 1, L: 2 }
/** What the idea cannot do without comes first. Then proof where there is some, then harm, then how often it was met, then the smaller job. */
/** What a finding is called in lists: what comes first says so. */
export const tagOf = (f: Pick<Finding, 'core' | 'promised' | 'kind'>) => f.promised ? 'Already offered' : f.core ? 'Core feature' : kindLabel(f.kind)
export const inOrder = (a: Finding, b: Finding) => Number(!!firstBecause(b)) - Number(!!firstBecause(a)) || (a.proof || b.proof ? byWorth(a, b) : 0) || RANK[a.severity] - RANK[b.severity] || b.seen - a.seen || effort[a.effort] - effort[b.effort] || b.id - a.id
/** The five to read first in each project that checks its findings. */
export const topIds = (all: Finding[], projects: Overview[]) => new Set(projects.filter(p => p.config.evidence).flatMap(p => topFive(all.filter(f => f.projectId === p.id)).map(f => f.id)))
export const LevelTag = ({ f }: { f: Finding }) => { const l = level(f); return <span className={`level ${l}`}>{l === 'people' ? `Proven, and ${f.pain!.people} people complain about it elsewhere` : LEVEL[l]}</span> }

export const Quotes = ({ pain, max = 3 }: { pain: Pain; max?: number }) => {
  const [all, setAll] = useState(false)
  return <><ul className="quotes">{pain.quotes.slice(0, all ? undefined : max).map(q => <li key={q.item}><q>{q.text}</q><Out href={q.url} icon="web">{q.from}</Out>{q.date && <span>{new Date(q.date).toLocaleDateString([], { month: 'short', year: 'numeric' })}</span>}</li>)}</ul>
    {pain.quotes.length > max && <Toggle open={all} set={setAll}>{all ? 'Show fewer' : `Show all ${pain.quotes.length} quotes`}</Toggle>}</>
}
/** Why this finding may be believed: what people wrote, and how it was repeated. */
export function Evidence({ f }: { f: Finding }) {
  const shot = f.proof && /\b(\d+\.jpg)\b/.exec(`${f.proof.steps} ${f.proof.saw}`)?.[1]
  return <>
    {f.proof && <><h3>{f.proof.verdict === 'confirmed' ? 'How it was checked' : VERDICTS[f.proof.verdict]}</h3>
      <Facts rows={[['Did', f.proof.steps && <Steps>{f.proof.steps}</Steps>], ['Saw', f.proof.saw], ['In the code', f.proof.code && <code>{f.proof.code}</code>], ['First called', f.proof.was]]} />
      {shot && <a className="big-shot" href={`/api/shots/${f.proof.runId}/${shot}`} target="_blank" rel="noreferrer"><img src={`/api/shots/${f.proof.runId}/${shot}`} alt="What the check showed" /></a>}</>}
    {f.pain && <><h3>What {f.pain.people} people wrote about similar products</h3><p>{f.pain.title}</p><Quotes pain={f.pain} /></>}
  </>
}

/** Findings as short lines that open in the findings page. */
export function FindingLines({ findings, max = 8 }: { findings: Finding[]; max?: number }) {
  const [all, setAll] = useState(false), sorted = [...findings].sort(inOrder)
  if (!findings.length) return <p className="muted">None.</p>
  return <><ul className="lines">{sorted.slice(0, all ? undefined : max).map(f => <li key={f.id}><a className={f.status} href={`#/findings/${f.projectId}/${f.id}`}><i className={`sev-dot ${f.severity}`} /><span><b>{f.title}</b><small>{[tagOf(f), EFFORT[f.effort].toLowerCase(), f.status === 'accepted' ? 'kept' : f.status === 'dismissed' ? 'dismissed' : '', f.proof ? LEVEL[level(f)].toLowerCase() : ''].filter(Boolean).join(', ')}</small></span><Icon name="right" size={14} /></a></li>)}</ul>
    {sorted.length > max && <Toggle open={all} set={setAll}>{all ? 'Show fewer' : `Show all ${sorted.length}`}</Toggle>}</>
}

/** What an agent did, folded away until you ask for it. */
export function RunLog({ id, open = false }: { id: number; open?: boolean }) {
  const [show, set] = useState(open)
  return <div className="log"><Toggle open={show} set={set}>{show ? 'Hide steps' : 'Show steps'}</Toggle>{show && <Events id={id} />}</div>
}
