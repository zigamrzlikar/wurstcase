import { useEffect, useMemo, useRef, useState } from 'react'
import { level, LEVEL, VERDICTS } from '../../server/evidence.ts'
import { ASIDE, inPlan, isDone, milestoneOf, MILESTONES, milestoneWhy, thisWeek, timeline, usualMilestone, type MilestoneId } from '../../server/milestones.ts'
import { teamOf, TEAMS, teamWhy, usualTeam, type TeamId } from '../../server/teams.ts'
import { ago, api, go, type Finding, type Overview } from './api.ts'
import { Face, Logo } from './brand.tsx'
import { DiscoverTabs } from './Backlog.tsx'
import { Planned } from './Plan.tsx'
import { Fixing, Pill, PrState } from './Fixing.tsx'
import { useNarrow } from './Flow.tsx'
import { glyph, Icon, type IconName } from './Icon.tsx'
import { ProjectPicker } from './ProjectPicker.tsx'
import { AddRequest, Along } from './Sources.tsx'
import { Timeline } from './Timeline.tsx'
import { Voting } from './Vote.tsx'
import { Act, EFFORT, Empty, Evidence, Facts, first, inOrder, kindLabel, tagOf, Lead, LevelTag, Note, Out, Toggle, shotOf, showOf, SHOWS, WEIGHT, type Show } from './ui.tsx'

type Status = Finding['status']
/** Open: everything that still has to be decided on or built. */
type Tab = 'open' | Status
const TABS: [Tab, string][] = [['open', 'Open'], ['new', 'To review'], ['accepted', 'Kept'], ['dismissed', 'Dismissed']]
const GROUPS = { milestone: 'Milestone', team: 'Team', severity: 'Importance', project: 'Project', source: 'Who found it', kind: 'Type' }
type Group = keyof typeof GROUPS
const STONES = [...MILESTONES, ASIDE], STONE_WHAT = new Map<string, string>(STONES.map(m => [m.name, m.what]))
const put = (ids: number[], to: { team?: TeamId | null; milestone?: MilestoneId | null }) => api('POST', '/findings/place', { ids, ...to })

/** Who or what reported a finding, and the place in the workflow where they did. */
function origin(f: Finding, p?: Overview) {
  const guest = p?.guests.find(g => g.visit.run?.id === f.runId)?.who, who = guest ?? p?.config.personas.find(x => f.source.startsWith(`${x.name}, `)), [name] = f.source.split(',')
  const step = who ? undefined : p?.workflow.steps.find(s => s.title === f.source || s.kind === ({ 'Code analysis': 'analyse', 'Competitor analysis': 'competitors', 'Launch plan': 'plan', 'Core features': 'core', 'Visual design': 'visual', 'UX review': 'ux' } as Record<string, string>)[f.source])
  const view = who ? `persona-${who.id}` : step?.id ?? (f.source.includes(',') ? p?.workflow.steps.find(s => s.kind === 'persona')?.id : undefined)
  if (f.origin) return { who: undefined, name: f.origin.name, icon: 'intake' as IconName, href: f.origin.url ?? undefined }
  return { who, name, icon: glyph(step?.kind ?? (f.source.includes(',') ? 'persona' : 'ask')) as IconName, href: p && view ? `#/p/${p.id}/${view}/history/${f.runId}` : undefined }
}

/** How far a finding is, for the last column of the list. */
const stateOf = (x: Finding) => x.working ? <Pill tone="is-live">{x.working.status === 'queued' ? 'Waiting' : x.working.kind === 'fix' ? 'Fixing' : x.working.kind === 'propose' ? 'Being planned' : 'Being tried'}</Pill> : x.fix?.prs.length ? <PrState short state={x.fix.prs[0].state} /> : x.linearIdentifier ? <Pill tone="">{x.linearIdentifier}</Pill>
  : <span className="row-quiet">{x.status === 'dismissed' ? 'Dismissed' : x.proof && !['people', 'fault'].includes(level(x)) ? LEVEL[level(x)] : x.status === 'new' ? 'To decide' : 'Not started'}</span>

/** The way of one finding through the workflow, as a small line of nodes. */
function Trail({ f, p }: { f: Finding; p?: Overview }) {
  const o = origin(f, p), pr = f.fix?.prs[0], l = level(f)
  const stops: { key: string; icon: IconName; label: string; sub: string; href?: string; on: boolean; out?: boolean }[] = [
    { key: 'found', icon: o.icon, label: o.name, sub: f.origin ? `${f.origin.type === 'hand' ? 'asked for it' : 'came in'} ${ago(f.createdAt)}` : `found it ${ago(f.createdAt)}`, href: o.href, on: true },
    ...((p?.config.evidence && !f.core) || f.proof ? [{ key: 'proof', icon: 'verify' as const, label: f.proof ? VERDICTS[f.proof.verdict] : 'Proof', sub: f.proof ? 'checked again' : 'not checked yet', href: f.proof ? `#/p/${f.projectId}/verify/history/${f.proof.runId}` : undefined, on: !!f.proof, out: l === 'dropped' }] : []),
    { key: 'you', icon: f.status === 'dismissed' ? 'close' : 'check', label: 'You', sub: f.status === 'new' ? 'to decide' : f.status === 'accepted' ? 'kept it' : 'dismissed it', on: f.status !== 'new', out: f.status === 'dismissed' },
    ...(f.ballot ? [{ key: 'vote', icon: 'vote' as const, label: 'Vote', sub: f.ballot.status === 'decided' ? f.ballot.title ?? 'decided' : f.ballot.status === 'making' ? 'being drawn' : 'waits for you', href: `#/vote/${f.ballot.id}`, on: f.ballot.status === 'decided' }] : []),
    ...(f.fix || f.working ? [{ key: 'fix', icon: 'fix' as const, label: 'Fix', sub: f.working ? 'being worked on' : f.fix?.retest?.verdict === 'fixed' ? 'tried and fixed' : pr ? `pull request ${pr.state}` : f.fix?.cloud?.state === 'working' ? 'in the cloud' : 'no change made', href: pr?.url, on: !!pr }] : []),
    ...(f.linearIdentifier ? [{ key: 'linear', icon: 'open' as const, label: f.linearIdentifier, sub: f.linearState ?? 'in Linear', href: f.linearUrl ?? undefined, on: true }] : []),
  ]
  return <ol className="trail" aria-label="Where it came from">{stops.map(s => { const body = <><span className="mark"><Icon name={s.icon} size={14} /></span><span><b>{s.label}</b><small>{s.sub}</small></span></>; return <li key={s.key} className={`${s.on ? 'on' : ''} ${s.out ? 'out' : ''}`}>{s.href ? <a href={s.href} {...(s.href.startsWith('http') && { target: '_blank', rel: 'noreferrer' })}>{body}</a> : <span>{body}</span>}</li> })}</ol>
}

const set = (f: Finding, status: Status) => api('POST', `/findings/${f.id}`, { status })

/** The team and the milestone, filled in by themselves until you choose others. */
const Put = ({ f }: { f: Finding }) => <div className="put">
  <label><span>Team</span><select value={f.team ?? ''} onChange={e => void put([f.id], { team: (e.target.value || null) as TeamId | null })}><option value="">{f.team ? `Back to ${usualTeam(f).name}` : usualTeam(f).name}</option>{TEAMS.filter(t => f.team || t !== usualTeam(f)).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select><small>{teamWhy(f)}</small></label>
  <label><span>Milestone</span><select value={f.milestone ?? ''} onChange={e => void put([f.id], { milestone: (e.target.value || null) as MilestoneId | null })}><option value="">{f.milestone ? `Back to ${stoneName(usualMilestone(f).id)}` : milestoneOf(f).name}</option>{STONES.filter(m => f.milestone || m.id !== usualMilestone(f).id).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select><small>{milestoneWhy(f)}</small></label>
</div>
const stoneName = (id: MilestoneId) => STONES.find(m => m.id === id)!.name

export function Opened({ f, p, act, error }: { f: Finding; p?: Overview; act: (to: Status | 'linear') => Promise<void>; error: string }) {
  const shot = shotOf(f)
  return <article key={f.id}>
    <Trail f={f} p={p} />
    <h1>{f.title}</h1>
    <p className="tags"><span className={`tag ${f.severity}`}><i className={`sev-dot ${f.severity}`} />{WEIGHT[f.severity]}</span><span className="tag">{tagOf(f)}</span><span className="tag">{EFFORT[f.effort]}</span>{f.seen > 1 && <span className="tag">Seen {f.seen} times</span>}{f.proof && <LevelTag f={f} />}</p>
    <Put f={f} />
    {f.detail !== f.title && <Lead>{f.detail}</Lead>}
    {shot && <a className="big-shot" href={shot} target="_blank" rel="noreferrer"><img src={shot} alt="What the persona saw" /></a>}
    {f.suggestion && <div className="change"><h3>{f.kind === 'launch' ? 'Finished when' : 'What to change'}</h3><p>{f.suggestion.replace(/^Done when: /, '')}</p></div>}
    <Along f={f} p={p} />
    <Voting f={f} can={p?.canFix} />
    <Planned f={f} />
    <Fixing f={f} p={p} can={p?.canFix} />
    <Evidence f={f} />
    <h3>What it is based on</h3><Facts rows={[['Evidence', f.origin?.url ? <Out href={f.origin.url} icon="intake">{f.origin.key} in {f.origin.name}</Out> : f.evidence], ['State there', f.origin?.state], ['Also reported as', f.also.length > 0 && <ul className="also-list">{f.also.map(a => <li key={a.id}>{a.origin?.url ? <Out href={a.origin.url} icon="intake">{a.title}</Out> : a.title}</li>)}</ul>], ['Heard from', f.origin?.people ? `${f.origin.people} pieces of feedback` : ''], ['Found by', f.origin?.type !== 'hand' && f.source]]} />
    {f.later && <Note icon="clock" action={<Act className="small" run={() => api('POST', `/findings/${f.id}`, { later: false })}>Do it now</Act>}>{f.course === 'off' ? <>Set aside, because it does not fit the direction you chose for {p?.name ?? 'the product'}.</> : <>Set aside until the core of {p?.name ?? 'the product'} works.</>}</Note>}
    <div className="triage-actions">
      {f.linearIdentifier ? <a className="button" href={f.linearUrl ?? '#'} target="_blank" rel="noreferrer">{f.linearIdentifier}, {f.linearState}</a> : <>
        {f.status === 'new' && <button className="primary" onClick={() => act('accepted')}>Keep <kbd>E</kbd></button>}
        {f.status === 'dismissed' ? <button onClick={() => act('new')}>Bring back</button> : <button onClick={() => act('dismissed')}>Dismiss <kbd>X</kbd></button>}
        {f.status !== 'dismissed' && <Act run={() => act('linear')}>Send to Linear</Act>}
      </>}
      {error && <span className="error" role="alert">{error}</span>}
    </div>
  </article>
}

export function Findings({ findings, projects, project, id }: { findings: Finding[]; projects: Overview[]; project?: string; id?: number }) {
  const narrow = useNarrow(), asked = project?.split(',') ?? [], chosen = projects.filter(p => asked.includes(p.id)), here = chosen.length === 1 ? chosen[0] : undefined, at = chosen.map(p => p.id).join(',') || 'all'
  const [status, setStatus] = useState<Tab>('open'), [team, setTeam] = useState<TeamId | null>(null), [stone, setStone] = useState<MilestoneId | null>(null), [show, setShow] = useState<Show>('proven'), [q, setQ] = useState(''), [by, setBy] = useState<Group>('milestone'), [picked, setPicked] = useState<Set<number>>(new Set()), [more, setMore] = useState<Set<string>>(new Set()), [error, setError] = useState('')
  const list = useRef<HTMLUListElement>(null)
  const of = (f: Finding) => projects.find(p => p.id === f.projectId), checks = (f: Finding) => !!of(f)?.config.evidence
  const mine = findings.filter(f => !chosen.length || chosen.some(p => p.id === f.projectId)), any = mine.some(checks), aside = mine.some(x => x.later), f = id ? findings.find(x => x.id === id) ?? findings.find(x => x.also.some(a => a.id === id)) : undefined
  const fits = (x: Finding, s: Tab) => s === 'open' ? x.status !== 'dismissed' && !isDone(x) && level(x) !== 'dropped' : x.status === s && (s !== 'new' || showOf(x, checks(x)) === show)
  // A finding opened by its address shows up in the list it belongs to.
  useEffect(() => { if (f && !fits(f, status) && !shown.length) { setStatus(f.status); if (f.status === 'new') setShow(showOf(f, checks(f))) } }, [id])
  useEffect(() => { setPicked(new Set()) }, [at, status, show, team, stone])
  useEffect(() => setStone(null), [at])
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  // The order of the plan, so the list, the week and the timeline agree.
  const order = useMemo(() => new Map(inPlan(findings).map((f, i) => [f.id, i])), [findings]), planned = (a: Finding, b: Finding) => order.get(a.id)! - order.get(b.id)!
  const near = mine.filter(x => fits(x, status) && (!stone || milestoneOf(x).id === stone) && words.every(w => `${x.title} ${x.detail} ${x.source} ${kindLabel(x.kind)}`.toLowerCase().includes(w))), shown = near.filter(x => !team || teamOf(x).id === team).sort(by === 'milestone' || by === 'team' ? planned : inOrder)
  const rows = useMemo(() => (chosen.length ? chosen : projects).map(p => { const own = findings.filter(f => f.projectId === p.id); return { p, mine: own, reach: timeline(own, p.config, Date.now()) } }), [findings, projects, at])
  const where = shown.findIndex(x => x.id === id), href = (x: Finding) => `/findings/${at}/${x.id}`

  const act = async (to: Status | 'linear') => {
    if (!f) return
    const next = shown[where + 1] ?? shown[where - 1]
    setError('')
    try { await (to === 'linear' ? api('POST', `/findings/${f.id}/linear`) : set(f, to)); go(next && next.id !== f.id ? href(next) : `/findings/${at}`) } catch (e) { setError((e as Error).message) }
  }
  const bulk = async (to: Status) => { setError(''); try { await Promise.all(findings.filter(x => picked.has(x.id)).map(x => set(x, to))); setPicked(new Set()) } catch (e) { setError((e as Error).message) } }
  const place = async (to: Parameters<typeof put>[1]) => { setError(''); try { await put([...picked], to); setPicked(new Set()) } catch (e) { setError((e as Error).message) } }
  useEffect(() => { setError(''); list.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' }) }, [id])
  useEffect(() => {
    if (narrow || !f) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('input,select,textarea,dialog')) return
      const move = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 }[e.key], n = move && shown[where + move]
      if (move) { e.preventDefault(); if (n) go(href(n)) }
      else if (e.key === 'e' && f.status === 'new') void act('accepted')
      else if (e.key === 'x' && f.status !== 'dismissed' && !f.linearIdentifier) void act('dismissed')
      else if (e.key === 'Escape') go(`/findings/${at}`)
    }
    addEventListener('keydown', onKey); return () => removeEventListener('keydown', onKey)
  })

  const tabs = <div className="tabs" role="group" aria-label="Status">{TABS.map(([k, l]) => <button key={k} aria-pressed={status === k} onClick={() => setStatus(k)}>{l} <span>{mine.filter(x => fits(x, k)).length}</span></button>)}</div>
  const evidence = (any || aside || show === 'later') && status === 'new' && <select aria-label="Evidence" value={show} onChange={e => setShow(e.target.value as Show)}>{SHOWS.filter(([k]) => any || k === 'proven' || k === 'later').map(([k, l]) => <option key={k} value={k}>{k === 'proven' && !mine.every(checks) ? 'Main list' : l} ({mine.filter(x => x.status === 'new' && showOf(x, checks(x)) === k).length})</option>)}</select>
  const search = <label className="search"><Icon name="search" /><input type="search" aria-label="Search findings" placeholder="Search" value={q} onChange={e => setQ(e.target.value)} /></label>

  if (id) return <main className={`triage ${narrow ? 'one' : ''}`}>
    {!narrow && <section className="triage-list" aria-label="Findings">
      <div className="triage-filters"><p className="back-line"><a className="button small" href={`#/findings/${at}`}><Icon name="left" size={14} />{here ? here.name : chosen.length ? `${chosen.length} projects` : 'All findings'}</a><span className="muted">{where >= 0 ? `${where + 1} of ${shown.length}` : `${shown.length}`}</span></p>{tabs}<div className="triage-selects">{search}{evidence}</div></div>
      <ul ref={list}>{shown.map(x => { const p = of(x); return <li key={x.id}><a aria-current={x.id === id} href={`#${href(x)}`}><i className={`sev-dot ${x.severity}`} /><span><b>{x.title}</b><small><span className="row-id">#{x.id}</span> {[!here && p?.name, kindLabel(x.kind), origin(x, p).name].filter(Boolean).join(', ')}</small></span></a></li> })}</ul>
    </section>}
    <section className="triage-open" aria-label="Open finding">{narrow && <p className="back-line"><a className="button small" href={`#/findings/${at}`}><Icon name="left" size={14} />All findings</a></p>}{f ? <Opened key={f.id} f={f} p={of(f)} act={act} error={error} /> : <Empty>This finding no longer exists.</Empty>}</section>
  </main>

  // What fits into this week, one project after the other so that none fills all the places.
  const weeks = status === 'open' && !stone && !words.length ? rows.map(({ p, mine }) => thisWeek(mine, p.paused ? 0 : p.config.pace)) : [], week = weeks.flatMap(l => l.map((x, i) => ({ x, i }))).sort((a, b) => a.i - b.i).map(y => y.x).filter(x => !team || teamOf(x).id === team), start = week.slice(0, more.has('week') ? undefined : 4)
  const name = (x: Finding) => by === 'milestone' ? milestoneOf(x).name : by === 'team' ? teamOf(x).name : by === 'severity' ? WEIGHT[x.severity] : by === 'project' ? of(x)?.name ?? x.projectId : by === 'kind' ? kindLabel(x.kind) : origin(x, of(x)).name
  const groups = new Map<string, Finding[]>(); for (const x of shown) groups.set(name(x), [...groups.get(name(x)) ?? [], x])
  const ordered = [...groups].sort((a, b) => b[1].length - a[1].length)
  if (by === 'severity' || by === 'milestone') { const o: string[] = by === 'severity' ? Object.values(WEIGHT) : STONES.map(m => m.name); ordered.sort((a, b) => o.indexOf(a[0]) - o.indexOf(b[0])) }
  const toggle = (ids: number[], on: boolean) => setPicked(s => { const n = new Set(s); for (const i of ids) on ? n.add(i) : n.delete(i); return n })
  const waiting = (p: Overview) => findings.filter(x => x.projectId === p.id && fits(x, status)).length

  return <main className="page board">
    <header className="board-head"><span className="head-side"><h1>Discover</h1><DiscoverTabs at="findings" /></span><AddRequest projects={projects} here={here?.id} /></header>
    <section className="filters" aria-label="Filters">
      <div className="filter-row">{tabs}{search}</div>
      <div className="filter-row picks"><ProjectPicker projects={projects} value={chosen.map(p => p.id)} onChange={ids => go(`/findings${ids.length ? `/${ids.join(',')}` : ''}`)} count={waiting} />
        {evidence && <label className="with-name"><span>Show</span>{evidence}</label>}
        <label className="with-name"><span>Group by</span><select value={by === 'project' && here ? 'milestone' : by} onChange={e => setBy(e.target.value as Group)}>{Object.entries(GROUPS).filter(([k]) => !here || k !== 'project').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        {(chosen.length > 0 || q || team || stone || by !== 'milestone' || show !== 'proven') && <button className="small quiet reset" onClick={() => { setQ(''); setTeam(null); setStone(null); setBy('milestone'); setShow('proven'); go('/findings') }}><Icon name="close" size={13} />Clear filters</button>}</div>
      <div className="filter-row teams-row"><div className="tabs" role="group" aria-label="Team"><button aria-pressed={!team} onClick={() => setTeam(null)}>All teams <span>{near.length}</span></button>{TEAMS.map(t => <button key={t.id} aria-pressed={team === t.id} title={t.does} onClick={() => setTeam(team === t.id ? null : t.id)}>{t.name} <span>{near.filter(x => teamOf(x).id === t.id).length}</span></button>)}</div></div>
    </section>
    {error && <p className="error" role="alert">{error}</p>}
    {status === 'open' && !words.length && <Timeline rows={rows} at={stone} pick={setStone} open={id => go(`/findings/${id}`)} />}
    {start.length > 0 && <section className="start"><header className="week-head"><h2>This week</h2><small>{week.length} {week.length === 1 ? 'fits' : 'fit'} at the pace {here ? 'you set' : 'of each project'}</small></header><div className="cards">{start.map(x => { const p = of(x), shot = shotOf(x), o = origin(x, p); return <a key={x.id} className="card" href={`#${href(x)}`}>
      <span className="card-top"><i className={`sev-dot ${x.severity}`} title={WEIGHT[x.severity]} /><span className="row-id">#{x.id}</span>{p && !here && <><Logo p={p} size={16} /><span className="card-name">{p.name}</span></>}<span className="tag">{teamOf(x).name}</span></span>
      <span className="card-main"><span><b>{x.title}</b><small>{first(x.detail)}</small></span>{shot && <img loading="lazy" src={shot} alt="" />}</span>
      <span className="card-from">{o.who ? <Face persona={o.who} /> : <span className="glyph"><Icon name={o.icon} size={13} /></span>}<span>{o.name}{x.pain ? `, and ${x.pain.people} people elsewhere` : ''}</span><em>{EFFORT[x.effort]}</em></span></a> })}</div>{week.length > 4 && <Toggle open={more.has('week')} set={on => setMore(s => { const n = new Set(s); on ? n.add('week') : n.delete('week'); return n })}>{more.has('week') ? 'Show fewer' : `Show all ${week.length}`}</Toggle>}</section>}
    {ordered.map(([k, xs]) => { const all = more.has(k), ids = xs.map(x => x.id), chosen = ids.filter(i => picked.has(i)).length; return <details key={`${by}${k}`} className="group" open>
      <summary><Icon name="right" size={14} /><h2>{k}</h2><span className="muted">{xs.length}</span>{by === 'milestone' && <span className="group-what">{STONE_WHAT.get(k)}</span>}</summary>
      <div className={`board-table ${here ? 'one' : ''}`}><div className="board-top"><label><input type="checkbox" aria-label={`Select all in ${k}`} checked={chosen === ids.length} ref={e => { if (e) e.indeterminate = chosen > 0 && chosen < ids.length }} onChange={e => toggle(ids, e.target.checked)} />Select all</label><span className="row-meta">{!here && <span />}<span>Team</span><span>Type</span><span>Size</span><span>Status</span></span></div>
      <ul className="board-rows">{xs.slice(0, all ? undefined : 10).map(x => { const p = of(x), o = origin(x, p); return <li key={x.id} className={picked.has(x.id) ? 'picked' : ''}>
        <input type="checkbox" aria-label={`Select ${x.title}`} checked={picked.has(x.id)} onChange={e => toggle([x.id], e.target.checked)} />
        <a href={`#${href(x)}`}><i className={`sev-dot ${x.severity}`} title={WEIGHT[x.severity]} /><span className="row-id">#{x.id}</span><span className="row-text"><b>{x.title}</b><small>{first(x.detail)}</small></span>
          <span className="row-meta">{!here && <span title={p?.name}>{p && <Logo p={p} size={20} />}</span>}<span className="row-who" title={`${teamWhy(x)}. Found by ${o.name}.`}><span>{teamOf(x).name}</span></span><span><span className="tag">{tagOf(x)}</span></span><span className="row-size">{EFFORT[x.effort].replace(' job', '')}</span><span className="row-state">{stateOf(x)}</span></span></a>
        <span className="row-acts">{x.status === 'new' && <Act className="small" run={() => set(x, 'accepted')}>Keep</Act>}{x.status === 'dismissed' ? <Act className="small" run={() => set(x, 'new')}>Bring back</Act> : !x.linearIdentifier && <Act className="small" run={() => set(x, 'dismissed')}>Dismiss</Act>}</span></li> })}</ul></div>
      {xs.length > 10 && <Toggle open={all} set={on => setMore(s => { const n = new Set(s); on ? n.add(k) : n.delete(k); return n })}>{all ? 'Show fewer' : `Show all ${xs.length}`}</Toggle>}
    </details> })}
    {!shown.length && <Empty>{words.length ? `Nothing matches “${q}”.` : !findings.length ? 'Findings show up here once a project is enrolled.' : status === 'open' ? 'Nothing is open here.' : status === 'new' ? 'Everything here has been reviewed.' : status === 'accepted' ? 'Findings you keep are listed here.' : 'Nothing was dismissed.'}</Empty>}
    {picked.size > 0 && <div className="bulk float" role="toolbar" aria-label="Selected findings"><b>{picked.size} selected</b>{status !== 'accepted' && <Act className="small primary" run={() => bulk('accepted')}>Keep</Act>}{status === 'dismissed' ? <Act className="small" run={() => bulk('new')}>Bring back</Act> : <Act className="small" run={() => bulk('dismissed')}>Dismiss</Act>}<select aria-label="Give to a team" value="" onChange={e => void place({ team: e.target.value === 'auto' ? null : e.target.value as TeamId })}><option value="" disabled>Team</option>{TEAMS.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}<option value="auto">Automatic</option></select><select aria-label="Move to a milestone" value="" onChange={e => void place({ milestone: e.target.value === 'auto' ? null : e.target.value as MilestoneId })}><option value="" disabled>Milestone</option>{STONES.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}<option value="auto">Automatic</option></select><button className="small quiet" onClick={() => setPicked(new Set())}>Clear</button></div>}
  </main>
}
