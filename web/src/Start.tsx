/** The first page: what waits for you in every project, and what to do after that. */
import { useState, type ReactNode } from 'react'
import { Answers } from './Answers.tsx'
import { ago, api, useLive, type Change, type Idea, type Next, type Overview, type State, type Todo } from './api.ts'
import { Logo } from './brand.tsx'
import { StartFix } from './Crew.tsx'
import { Icon, type IconName } from './Icon.tsx'
import { InboxTabs } from './Backlog.tsx'
import { howMany, needsOf, type Kind, type Need } from './needs.ts'
import { listPath } from './paths.ts'
import { Act, tagOf, Toggle } from './ui.tsx'

type What = Kind | Todo['at'] | 'pull' | 'draft'
/** What each kind is called. The order is the order of the list: what holds up other work comes first. */
const KINDS: Record<What, [icon: IconName, label: string]> = {
  answer: ['ask', 'Question'], direction: ['direction', 'Direction'], review: ['fix', 'Change to review'], pull: ['out', 'Pull request'], plan: ['plan', 'Plan to approve'], vote: ['vote', 'Vote'], marketing: ['marketing', 'Marketing'], stuck: ['blocked', 'Not built'], failed: ['blocked', 'Failed'], asked: ['intake', 'Request'], draft: ['out', 'Draft'],
}
const ORDER = Object.keys(KINDS) as What[]
type Row = { key: string; kind: What; p?: Overview; title: string; why: string; to: string; /** On GitHub, not in here. */ away?: boolean; since: number | null; acts: ReactNode }

const Open = ({ to, main, children }: { to: string; main?: boolean; children: ReactNode }) => <a className={`button small ${main ? 'primary' : ''}`} href={`#${to}`}>{children}</a>
const say = (id: number, status: string) => () => api('POST', `/findings/${id}`, { status })
const ofNeed = (p: Overview, n: Need): Row => ({ ...n, p, acts: n.kind === 'answer' ? <><Answers p={p} s={n.step!} /><Open to={n.to}>Look first</Open></> : <Open to={n.to} main>{n.act ?? (n.kind === 'failed' || n.stuck ? 'See why' : n.kind === 'vote' ? 'Vote' : 'Choose')}</Open> })
function ofTodo(t: Todo, p?: Overview): Row {
  const to = `/findings/${t.projectId}/${t.id}`
  return { key: `t${t.id}`, kind: t.at, p, title: t.title, why: t.why, to, since: t.since, acts:
    t.at === 'review' ? <><Open to={to} main>Review</Open>{t.prs.map(x => <Pr key={x.url} x={x} />)}</>
    : t.at === 'plan' ? <><Open to={to} main>Read the plan</Open><Act className="small" run={() => api('POST', `/findings/${t.id}/plan`, { say: 'yes' })}>Build it</Act></>
    : t.at === 'asked' ? <><Act className="small primary" run={say(t.id, 'accepted')}>Yes, build it</Act><Act className="small" run={say(t.id, 'dismissed')}>No</Act></>
    : <Open to={to} main>See why</Open> }
}

const Pr = ({ x, main }: { x: Change['prs'][number]; main?: string }) => <a className={`button small ${main ? 'primary' : ''}`} aria-label={`${main ?? 'Open'} pull request ${x.number} of ${x.github}`} title={x.github} href={x.url} target="_blank" rel="noreferrer">{main} #{x.number}<Icon name="out" size={12} /></a>
const ofChange = (c: Change, p?: Overview): Row => ({ key: c.key, kind: c.draft ? 'draft' : 'pull', p, title: c.title, to: c.prs[0].url, away: true, since: c.since,
  why: c.fixes.length ? `Fixes: ${c.fixes.map(f => f.title).join(', ')}` : c.prs.map(x => x.github.split('/')[1]).join(', '), acts: c.prs.map((x, i) => <Pr key={x.url} x={x} main={i || c.draft ? undefined : 'Review'} />) })

const Whose = ({ p }: { p?: Overview }) => p ? <span className="st-who"><Logo p={p} size={16} />{p.name}</span> : null
function Waiting({ r }: { r: Row }) {
  const [icon, label] = KINDS[r.kind]
  return <li className={`st-row at-${r.kind}`}><span className="glyph"><Icon name={icon} size={14} /></span>
    <a className="st-title" {...r.away ? { href: r.to, target: '_blank', rel: 'noreferrer' } : { href: `#${r.to}` }}><b>{r.title}</b><span><Whose p={r.p} /><em>{label}</em><span className="st-why" title={r.why}>{r.why}</span></span></a>
    <span className="st-ago">{ago(r.since)}</span><span className="st-acts">{r.acts}</span></li>
}
function Suggestion({ n, f, p }: { n: number; f: Idea; p?: Overview }) {
  return <li className="st-row"><span className="st-rank">{n}</span>
    <a className="st-title" href={`#/findings/${f.projectId}/${f.id}`}><b>{f.title}</b><span><Whose p={p} /><span className="tag">{tagOf(f)}</span><span>{f.why}</span><span>{f.size}</span></span></a>
    <span className="st-acts">{f.kept ? p?.canFix ? <StartFix id={f.id}>Build</StartFix> : <Open to={`/findings/${f.projectId}/${f.id}`}>Open</Open> : <><Act className="small" run={say(f.id, 'accepted')}>Keep</Act><Act className="small" run={say(f.id, 'dismissed')}>Dismiss</Act></>}</span>
    {f.named.length > 0 && <span className="st-named"><small>Named in</small>{f.named.map(n => <a key={n.url} className="button small" href={n.url} target="_blank" rel="noreferrer">#{n.number}, {n.state}<Icon name="out" size={12} /></a>)}</span>}</li>
}
function List({ title, count, says, children }: { title: string; count: number; says: string; children: ReactNode }) {
  return <section className="st-list" aria-label={title}><header><h2>{title} <span className="num">{count}</span></h2><small>{says}</small></header>{children}</section>
}

const FEW = 8
export function Start({ s, only, all: showAll }: { s: State; /** Show what waits in this project alone. */ only?: Overview; /** Leaves the one project again. */ all?: () => void }) {
  const { data, error } = useLive<Next>('/next'), [all, setAll] = useState(false), [drafts, setDrafts] = useState(false), by = (id: string) => s.projects.find(p => p.id === id)
  const every: Row[] = [...s.projects.flatMap(p => needsOf(p).map(n => ofNeed(p, n))), ...data?.todo.map(t => ofTodo(t, by(t.projectId))) ?? [], ...data?.changes.filter(c => !c.draft).map(c => ofChange(c, by(c.projectId))) ?? [],
    ...(s.linearError ? [{ key: 'linear', kind: 'failed' as const, title: 'Linear does not answer', why: s.linearError, to: '/settings/connections', since: null, acts: <Open to="/settings/connections" main>See why</Open> }] : [])]
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || (a.since ?? 0) - (b.since ?? 0))
  const rows = every.filter(r => !only || r.p?.id === only.id), mine = (f: { projectId: string }) => !only || f.projectId === only.id, product = data?.product.filter(mine) ?? [], rest = data?.rest.filter(mine) ?? []
  const waiting = data?.changes.filter(c => c.draft).map(c => ofChange(c, by(c.projectId))) ?? []
  // A review of the whole direction comes before single features.
  const hints = s.projects.filter(p => p.course.hint && (!only || p === only)), unchecked = s.projects.filter(p => data?.unchecked[p.id]).sort((a, b) => data!.unchecked[b.id] - data!.unchecked[a.id])
  return <main className="page board start"><header className="board-head"><span className="head-side"><h1>Inbox</h1><InboxTabs at="now" /></span></header>
    {error && <p className="error">{error}</p>}
    <List title="Needs you" count={only ? rows.length : howMany(s)} says={only ? `Cannot go on without you, in ${only.name}` : 'Cannot go on without you'}>
      {!data ? <p className="st-none">Loading…</p> : rows.length ? <ul>{rows.slice(0, all ? undefined : FEW).map(r => <Waiting key={r.key} r={r} />)}</ul> : <p className="st-none"><Icon name="check" size={14} />Nothing waits for you.</p>}
      {rows.length > FEW && <footer><Toggle open={all} set={setAll}>{all ? 'Show fewer' : `Show all ${rows.length}`}</Toggle></footer>}
    </List>
    {only && every.length > rows.length && <p className="st-else"><span>{every.length - rows.length} more {every.length - rows.length === 1 ? 'waits' : 'wait'} in other projects</span><button className="small" onClick={showAll}>Show all projects</button></p>}
    {data?.pullsError && <p className="error">{data.pullsError}</p>}
    {waiting.length > 0 && <List title="Drafts on GitHub" count={waiting.length} says="Not marked ready for review"><footer><Toggle open={drafts} set={setDrafts}>{drafts ? 'Hide drafts' : 'Show drafts'}</Toggle></footer>{drafts && <ul>{waiting.map(r => <Waiting key={r.key} r={r} />)}</ul>}</List>}
    {data && <div className="st-next">
      <List title="Next for the product" count={(only ? product.length : data.of.product) + hints.length} says="Direction, core features and what is already offered">
        {hints.length + product.length ? <ol>{hints.map(p => <li key={p.id} className="st-row"><span className="glyph"><Icon name="direction" size={14} /></span>
          <a className="st-title" href="#/direction"><b>Question the direction of {p.name}</b><span><Whose p={p} /><span>{p.course.hint}</span></span></a>
          <span className="st-acts"><Open to="/direction">Open</Open><Act className="small" run={() => api('POST', `/projects/${p.id}/direction`, { later: true })}>Not now</Act></span></li>)}
          {product.map((f, i) => <Suggestion key={f.id} n={i + 1} f={f} p={by(f.projectId)} />)}</ol> : <p className="st-none">No open features.</p>}
      </List>
      <List title="Then these findings" count={only ? rest.length : data.of.rest} says="Proven, requested or kept by you">
        {rest.length ? <ol>{rest.map((f, i) => <Suggestion key={f.id} n={i + 1} f={f} p={by(f.projectId)} />)}</ol> : <p className="st-none">No proven findings are open.</p>}
      </List>
    </div>}
    {data && <div className="st-more"><a className="button" href={`#${listPath('backlog', only?.id)}`}><Icon name="plan" size={14} />All findings in order</a>
      {unchecked.some(p => !only || p === only) && <section aria-label="Not in the order yet"><small>Not checked, so not ranked</small>{unchecked.filter(p => !only || p === only).map(p => <a key={p.id} className="button small" href={`#/backlog/${p.id}/check`}><Logo p={p} size={16} />{p.name}<span className="num">{data.unchecked[p.id]}</span></a>)}</section>}</div>}
  </main>
}
