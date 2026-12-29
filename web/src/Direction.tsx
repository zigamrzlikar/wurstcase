/** Whether this is the right product. The verdict, other directions to click through, how they did, and your choice. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ABOUT, CALLS, HOLDS, nextPart, PEOPLE, RESULTS, standings, SURE } from '../../server/course.ts'
import { ago, api, go, useLive, type DirectionDetail, type Directions, type Ready, type State } from './api.ts'
import type { Clue, Source, Trial, Way, Went } from '../../server/types.ts'
import { DiscoverTabs } from './Backlog.tsx'
import { Logo } from './brand.tsx'
import { Icon, type IconName } from './Icon.tsx'
import { ProjectPicker } from './ProjectPicker.tsx'
import { Plain } from './Pictures.tsx'
import { Act, EFFORT, Empty, Note, Points, RunLog, Toggle } from './ui.tsx'

const SIZE = { desktop: [1280, 800], mobile: [390, 844] } as const
const STATUS: Record<DirectionDetail['status'], string> = { working: 'Going on', held: 'Paused at the weekly limit', stuck: 'Stuck', open: 'Waits for your choice', chosen: 'Decided', stopped: 'Stopped' }
const SIGN: Record<Source['kind'], [icon: IconName, one: string, many: string]> = { request: ['intake', 'request', 'requests'], finding: ['verify', 'proven finding', 'proven findings'], complaint: ['complaints', 'complaint', 'complaints'], rival: ['competitors', 'competitor', 'competitors'], visit: ['persona', 'persona visit', 'persona visits'], review: ['ux', 'design review', 'design reviews'] }
const GOT: Record<Went['outcome'], string> = { achieved: 'Got there', partly: 'Got halfway', 'gave up': 'Gave up', 'could not test': 'Could not try it' }
const TODAY = 'Today’s product'
const nameOf = (d: { ways: Pick<Way, 'id' | 'title'>[] }, way: number) => way ? d.ways.find(w => w.id === way)?.title ?? 'A direction' : TODAY

/** A piece of evidence as a button that opens it. */
const Ref = ({ s }: { s: Source }) => <a className="button small dr-ref" href={s.href} title={s.label}><Icon name={SIGN[s.kind][0]} size={13} /><span>{s.label}</span></a>
const Refs = ({ refs, all }: { refs: string[]; all: Source[] }) => { const mine = refs.flatMap(r => all.find(s => s.ref === r) ?? []); return mine.length ? <span className="dr-refs">{mine.map(s => <Ref key={s.ref} s={s} />)}</span> : null }

/** The screens of a direction. They work like the real thing: whatever leads on can be clicked. */
function Screens({ d, w }: { d: DirectionDetail; w: Way }) {
  const [at, setAt] = useState<[screen: number, again: number]>([0, 0]), large = useRef<HTMLDialogElement>(null), [open, setOpen] = useState(false)
  const show = (big?: boolean) => <Frame d={d} w={w} screen={w.screens[at[0]]} go={n => w.screens[n - 1] && setAt([n - 1, at[1] + 1])} key={`${at.join()}${big}`} />
  return <div className="dr-screens">{show()}
    <div className="dr-pages" role="group" aria-label={`Screens of ${w.title}`}>{w.screens.map((x, i) => <button key={x.file} className="small" onClick={() => setAt([i, at[1] + 1])}>{x.name}</button>)}<button className="small dr-wide" aria-label={`See ${w.title} large`} onClick={() => { setOpen(true); large.current!.showModal() }}><Icon name="wide" size={13} /></button></div>
    <dialog ref={large} className={`large ${d.device}`} aria-label={w.title} onClose={() => setOpen(false)} onClick={e => e.target === large.current && large.current!.close()}><button className="icon-button" aria-label="Close" onClick={() => large.current!.close()}><Icon name="close" /></button>{open && show(true)}</dialog>
  </div>
}
/** A picture with buttons where the drawn page had links, or that page itself, in which no script runs. */
function Frame({ d, w, screen, go }: { d: DirectionDetail; w: Way; screen: Way['screens'][number]; go: (screen: number) => void }) {
  const box = useRef<HTMLDivElement>(null), [wide, setWide] = useState(0), [width, height] = SIZE[d.device]
  useEffect(() => { const o = new ResizeObserver(([e]) => setWide(e.contentRect.width)); o.observe(box.current!); return () => o.disconnect() }, [])
  const at = `/api/directions/${d.id}/${w.id}/`, part = (n: number) => `${n * 100}%`, p = screen.picture
  if (p) return <div ref={box} className="dr-frame dr-real" tabIndex={0} role="group" aria-label={`${w.title}, ${screen.name}`} style={{ aspectRatio: `${width} / ${height}` }}><div><img src={at + p.file} alt={`${w.title}, ${screen.name}`} />{p.spots.map((s, i) => <button key={i} aria-label={s.says || `Go to screen ${s.to}`} onClick={() => go(s.to)} style={{ left: part(s.x), top: part(s.y), width: part(s.w), height: part(s.h) }} />)}</div></div>
  return <div ref={box} className="dr-frame" style={{ aspectRatio: `${width} / ${height}` }}>{wide > 0 && <iframe title={`${w.title}, clickable`} src={at + screen.file} sandbox="" loading="lazy" style={{ width, height, transform: `scale(${wide / width})` }} />}</div>
}

/** What one direction keeps, changes and removes. */
const Lists = ({ w }: { w: Pick<Way, 'keep' | 'change' | 'remove'> }) => <dl className="dr-lists">{([['Keep', 'check', w.keep], ['Change', 'edit', w.change], ['Remove', 'close', w.remove]] as const).map(([k, icon, xs]) => <div key={k}><dt><Icon name={icon} size={13} />{k}</dt><dd>{xs.length ? <ul>{xs.map(x => <li key={x}>{x}</li>)}</ul> : 'Nothing'}</dd></div>)}</dl>

const Clues = ({ list, all, title }: { list: Clue[]; all: Source[]; title: string }) => list.length ? <div><h4>{title}</h4><ul className="dr-clues">{list.map(c => <li key={c.ref}><span>{c.says}</span><Refs refs={[c.ref]} all={all} /></li>)}</ul></div> : null

/** The parts of a review in one line, the present one marked. */
function Strip({ d }: { d: DirectionDetail }) {
  const plain = d.view && ['keep', 'unknown'].includes(d.view.call) && !d.anyway && !d.ways.length, next = nextPart(d)?.do
  const all: [string, boolean, boolean][] = [['Verdict', !!d.view, next === 'judge'], ...(plain ? [] : [['Directions', d.ways.length > 0 && d.ways.every(w => w.screens.length), next === 'ways' || next === 'draw'], ['Trials', d.ways.length > 0 && !!d.view && !['judge', 'ways', 'draw', 'try'].includes(next ?? ''), next === 'try'], ['Case against', !!d.doubt, next === 'argue']] as [string, boolean, boolean][]), ['Your choice', d.chosen !== null, d.status === 'open'], ...(plain || d.chosen === 0 ? [] : [['Steps', !!d.steps, next === 'split']] as [string, boolean, boolean][])]
  return <ol className="dr-strip" aria-label="Where the review is">{all.map(([l, done, now]) => <li key={l} className={now ? 'dr-at' : done ? 'dr-past' : ''} aria-current={now ? 'step' : undefined}>{done && !now && <Icon name="check" size={12} />}{l}</li>)}</ol>
}
const saying = (d: DirectionDetail) => {
  const p = d.job?.part ?? nextPart(d)
  return !p ? '' : p.do === 'judge' ? 'Weighing what is known for and against the product' : p.do === 'ways' ? 'Thinking of other directions' : p.do === 'draw' ? `Drawing “${nameOf(d, p.way)}”` : p.do === 'try' ? p.on === 'today' ? 'A persona tries the task in today’s product' : 'A persona tries the same task in the new directions' : p.do === 'argue' ? 'Another agent argues against the favourite' : 'Splitting the way there into steps'
}

const Went1 = ({ r, title, liked }: { r: Went; title: string; liked: boolean }) => <li><span className="dr-went"><b>{title}</b><span className={`tag ${r.outcome === 'achieved' ? 'dr-good' : r.outcome === 'gave up' ? 'dr-bad' : ''}`}>{GOT[r.outcome]}</span>{r.outcome !== 'could not test' && r.actions > 0 && <small>{r.actions} actions</small>}{liked && <span className="tag live-tag">Would use this</span>}</span><small>{r.says}{r.stuck && ` Got stuck: ${r.stuck}`}</small></li>
function Trials({ d }: { d: DirectionDetail }) {
  const people = [...new Set(d.trials.map(t => t.personaId))].map(id => d.trials.filter(t => t.personaId === id)), drawn = (ts: Trial[]) => ts.find(t => t.on === 'drawn')
  return <section className="section"><h2>How they did</h2><div className="dr-task"><b>The task</b><span>{d.task}</span></div>
    <div className="dr-people">{people.map(ts => <article key={ts[0].personaId}><h3>{ts[0].who}</h3><ul>{ts.flatMap(t => t.skipped ? [<li key={t.on}><span className="dr-went"><b>{t.on === 'today' ? TODAY : 'New directions'}</b><span className="tag">Left out</span></span><small>{t.skipped}</small></li>] : [...t.results].sort((a, b) => a.way - b.way).map(r => <Went1 key={r.way} r={r} title={nameOf(d, r.way)} liked={drawn(ts)?.prefers === r.way} />))}</ul>{drawn(ts)?.why && <blockquote>{drawn(ts)!.why}</blockquote>}</article>)}</div>
    <Note icon="persona">An agent played these people, and drawn pages never load slowly or fail. Read this as a hint, not as proof that people want it.</Note></section>
}

function Doubted({ d }: { d: DirectionDetail }) {
  const x = d.doubt!, t = x.test
  return <><section className="section"><h2>The case against {d.favourite === null ? 'it' : `“${nameOf(d, d.favourite)}”`}</h2>
    <div className="verdict"><b>{RESULTS[x.result]}</b><span>{x.says}</span></div>
    <ul className="dr-points">{x.points.map(p => <li key={p.title}><b>{p.title}</b><span>{p.text}</span><Refs refs={p.refs} all={d.sources} /></li>)}</ul>
    <Note icon="ask"><b>What it rests on:</b> {x.weakest}</Note></section>
    <section className="section"><h2>Ask real people first</h2><dl className="dr-test"><div><dt>To find out</dt><dd>{t.question}</dd></div><div><dt>Who</dt><dd>{t.people} people. {t.who}</dd></div><div><dt>Takes</dt><dd>{t.days} {t.days === 1 ? 'day' : 'days'}</dd></div><div><dt>Show them</dt><dd>{t.show}</dd></div><div className="full"><dt>Ask or watch for</dt><dd><ul>{t.ask.map(q => <li key={q}>{q}</li>)}</ul></dd></div><div><dt>Go on if</dt><dd>{t.goOn}</dd></div><div><dt>Stop if</dt><dd>{t.stop}</dd></div></dl></section></>
}

function StepsThere({ d, act }: { d: DirectionDetail; act: (what: string, body?: object) => Promise<void> }) {
  return <section className="section"><h2>The way there</h2>{d.moved && <Note icon="arrange" action={<a className="button small" href={`#/backlog/${d.projectId}`}>Open the backlog</a>}>{d.moved.serves} findings moved up because the direction needs them. {d.moved.off} were set aside and can be brought back.</Note>}
    <ol className="dr-steps">{d.steps!.map((s, i) => <li key={i} className={s.say === 'no' ? 'no' : ''}><span className="bl-rank">{i + 1}</span><div><b>{s.title}</b><p>{s.detail}</p><small>Done when: {s.done}</small></div><span className="tag">{EFFORT[s.effort]}</span>
      <span className="buttons">{s.say === 'yes' ? <a className="button small" href={s.findingId ? `#/findings/${d.projectId}/${s.findingId}` : `#/backlog/${d.projectId}`}><Icon name="check" size={13} />In the backlog</a> : s.say === 'no' ? <span className="muted">Left out</span> : !d.dropped && <><Act className="small primary" run={() => act('step', { at: i, yes: true })}>Yes, do it</Act><Act className="small quiet" run={() => act('step', { at: i, yes: false })}>Leave it out</Act></>}</span></li>)}</ol></section>
}

function Review({ d, reload }: { d: DirectionDetail; reload: () => void }) {
  const act = async (what: string, body: object = {}) => { await api('POST', `/directions/${d.id}/${what}`, body); reload() }, v = d.view, done = standings(d), [more, setMore] = useState(false)
  const pick = (way: number) => async () => { if (confirm(way ? `Take “${nameOf(d, way)}” as the direction of ${d.project}? The backlog is ranked again to fit it. No code changes.` : 'Keep the product as it is? Nothing changes then.')) await act('choose', { way }) }
  const did = (way: number) => { const x = done.find(y => y.way === way), n = d.trials.filter(t => t.on === 'drawn' && !t.skipped).length; return x ? `${x.got} of ${x.tried} got there${n ? `, ${x.liked} of ${n} would use it` : ''}` : '' }
  const mark = (way: number) => d.chosen === way ? <span className="tag live-tag">Your choice</span> : d.favourite === way && d.ways.length > 0 ? <span className="tag live-tag">Did best</span> : null
  return <main className="page board dr">
    <p className="back-line"><a className="button small" href="#/direction"><Icon name="left" size={14} />All reviews</a><span className="muted">{d.project}, {ago(d.createdAt)}</span></p>
    <h1>{v?.headline ?? 'Is this the right product?'}</h1><Strip d={d} />
    {d.status === 'working' && <section className="now running"><p role="status"><b>{saying(d)}</b><br /><span className="muted">{d.job?.status === 'queued' ? 'Waits for a free place' : d.job?.lastEvent ?? 'Starting'}</span></p>{d.job && <RunLog key={d.job.id} id={d.job.id} />}</section>}
    {d.status === 'held' && <Note icon="pause" action={<Act className="small primary" run={() => act('go')}>Go on anyway</Act>}>{d.error} Next: {saying(d)}.</Note>}
    {d.status === 'stuck' && <section className="now failed"><p><b>{saying(d)}</b></p><p className="error">{d.error}</p><div className="buttons"><Act className="primary" run={() => act('go')}>Try again</Act>{d.canSkip && <Act run={() => act('skip')}>Go on without it</Act>}</div></section>}
    {v && <section className="dr-verdict"><div className="win"><small>The verdict</small><h2>{CALLS[v.call]}</h2><p>{v.why}</p>{v.cause && <p className="dr-cause"><small>What most findings share</small>{v.cause}</p>}</div>
      <dl>{(v.call !== 'unknown' || v.corrected) && <div><dt>How sure</dt><dd><b>{SURE[v.sure]}</b>{v.corrected && <small>{v.corrected}</small>}</dd></div>}{v.call === 'unknown' && v.missing.length > 0 && <div><dt>What to find out first</dt><dd><Points items={v.missing} /></dd></div>}<div><dt>It rests on</dt><dd><span className="tags">{(Object.keys(SIGN) as Source['kind'][]).map(k => [k, d.sources.filter(s => s.kind === k).length] as const).filter(x => x[1]).map(([k, n]) => <span key={k} className="tag">{n} {SIGN[k][n === 1 ? 1 : 2]}</span>)}</span>{d.unproven > 0 && <small>{d.unproven} unproven findings were left out. Usage data is not connected.</small>}</dd></div>{!!d.code?.length && <div><dt>Code it read</dt><dd><span className="tags">{d.code.map(x => <span key={x.name} className="tag" title={x.commit}>{x.name}, {new Date(x.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>)}</span></dd></div>}</dl></section>}

    {d.chosen !== null && d.chosen > 0 && <Note icon="direction" action={d.current ? <Act className="small" run={async () => { if (confirm('Take this direction back? The backlog goes back to how it was. Steps you said yes to stay.')) await act('drop') }}>Take it back</Act> : undefined}>{d.current ? <><b>{nameOf(d, d.chosen)}</b> is the direction of {d.project} now. Every agent gets to know it.</> : <><b>{nameOf(d, d.chosen)}</b> was chosen and is no longer the direction.</>}</Note>}
    {d.chosen === 0 && <Note icon="check">You kept the product as it is.</Note>}
    {d.steps && <StepsThere d={d} act={act} />}

    {v && <section className="section"><h2>What the product claims</h2><ul className="dr-claims">{v.claims.map((c, i) => <li key={i}><header><small>{ABOUT[c.about]}</small><span className={`tag ${c.holds === 'yes' ? 'dr-good' : c.holds === 'no' ? 'dr-bad' : ''}`}>{HOLDS[c.holds]}</span></header><h3>{c.claim}</h3><div className="dr-sides"><Clues title="Speaks for it" list={c.for} all={d.sources} /><Clues title="Speaks against it" list={c.against} all={d.sources} /></div></li>)}</ul>
      <Toggle open={more} set={setMore}>What would change this verdict</Toggle>{more && <div className="dr-sides dr-change"><div><h4>Another verdict if</h4><Points items={v.wouldChange} /></div>{v.call !== 'unknown' && v.missing.length > 0 && <div><h4>Nobody knows yet</h4><Points items={v.missing} /></div>}</div>}</section>}

    {d.ways.length > 0 && <section className="section"><h2>Other directions</h2><p className="muted dr-hint">Click through the screens as if they were real.</p>{d.status !== 'working' && <Plain missing={d.ways.some(w => w.screens.some(x => !x.picture))} why={d.plain} job={d.painting} make={() => act('pictures')} />}<div className={`dr-ways ${d.device}`}>{d.ways.map(w => <article key={w.id} className={d.favourite === w.id || d.chosen === w.id ? 'best' : ''}>{w.screens.length ? <Screens d={d} w={w} /> : <div className="dr-frame dr-none" style={{ aspectRatio: SIZE[d.device].join(' / ') }}>Not drawn yet</div>}
        <div className="dr-way"><span className="tags">{mark(w.id)}<span className="tag">{EFFORT[w.size]}</span></span><h3>{w.title}</h3><p>{w.idea}</p><small>For {w.who.replace(/^For /i, '').replace(/^(People|Hobby|Adults|Users|Anyone|Someone|Those) /, x => x.toLowerCase())}</small>{did(w.id) && <b className="dr-did">{did(w.id)}</b>}<Lists w={w} /><Note icon="ask">{w.risk}</Note><Refs refs={w.refs} all={d.sources} />
          {d.status === 'open' && <div className="buttons"><Act className={d.favourite === w.id ? 'primary' : ''} run={pick(w.id)}>Choose this direction</Act></div>}</div></article>)}</div></section>}
    {d.status === 'open' && <section className="dr-today"><div><b>{TODAY}</b>{mark(0)}<small>{did(0) || 'Go on with it as it is'}</small></div><span className="buttons">{!d.ways.length && <Act run={() => act('anyway')}>Show other directions anyway</Act>}<Act className={d.favourite === 0 || !d.ways.length ? 'primary' : ''} run={pick(0)}>Keep it as it is</Act></span></section>}
    {d.trials.length > 0 && <Trials d={d} />}
    {d.doubt && <Doubted d={d} />}
    {!['chosen', 'stopped'].includes(d.status) && <Act className="small danger dr-stop" run={async () => { if (confirm('Stop this review? Nothing changes in the product.')) await act('stop') }}>Stop this review</Act>}
  </main>
}

/** What a review of this project would go on, and the button that starts it. */
function Start({ s, ready, here }: { s: State; ready: Ready[]; here?: string }) {
  const best = [...ready].sort((a, b) => Number(!!b.hint) - Number(!!a.hint) || sum(b) - sum(a))[0], [id, setId] = useState(here ?? best?.projectId ?? ''), [people, setPeople] = useState(PEOPLE[0]), r = ready.find(x => x.projectId === id), p = s.projects.find(x => x.id === id)
  if (!r || !p) return null
  const kinds = (Object.keys(SIGN) as Source['kind'][]).filter(k => r.has[k]), thin = kinds.length < 3
  return <section className="dr-start"><header><div><h2>Is this the right product?</h2><p className="muted">A review questions who it is for, what it solves and why somebody would choose it. If the evidence speaks against it, you see other directions to click through. You choose.</p></div><ProjectPicker one label="Project" projects={s.projects} value={[id]} onChange={x => setId(x[0])} /></header>
    <dl><div><dt>What is known</dt><dd>{kinds.length ? <span className="tags">{kinds.map(k => <span key={k} className="tag"><Icon name={SIGN[k][0]} size={12} />&nbsp;{r.has[k]} {SIGN[k][r.has[k] === 1 ? 1 : 2]}</span>)}</span> : 'Nothing yet'}{r.unproven > 0 && <small>{r.unproven} findings are not proven, so they stay out.</small>}</dd></div>
      <div><dt>Who tries the directions</dt><dd><div className="seg" role="radiogroup" aria-label="Who tries the directions">{PEOPLE.map(n => <button key={n} type="button" role="radio" aria-checked={people === n} disabled={n > Math.max(r.people, PEOPLE[0])} onClick={() => setPeople(n)}>{n} personas</button>)}</div></dd></div></dl>
    {!r.analysed ? <Note icon="analyse" action={<a className="button small" href={`#/p/${id}`}>Open {p.name}</a>}>The analysis has to finish first.</Note> : thin && <Note icon="search">There is little to go on, so the answer will probably be “Not enough evidence”. Complaints, competitors and persona visits help most.</Note>}
    <div className="buttons"><Act className="primary" disabled={!r.analysed} run={async () => { const d = await api<{ id: number }>('POST', `/projects/${id}/direction`, { people }); go(`/direction/${d.id}`) }}><Icon name="direction" />Review the direction</Act></div></section>
}
const sum = (r: Ready) => Object.values(r.has).reduce((a, b) => a + b, 0)

/** A suggested review, with the reason. */
export const Hint = ({ id, name, hint }: { id: string; name?: ReactNode; hint: string }) => <Note icon="direction" action={<span className="buttons"><Act className="small primary" run={async () => { const d = await api<{ id: number }>('POST', `/projects/${id}/direction`); go(`/direction/${d.id}`) }}>Review the direction</Act><Act className="small quiet" run={() => api('POST', `/projects/${id}/direction`, { later: true })}>Not now</Act></span>}>{name && <b>{name}: </b>}{hint} That may be about the product itself.</Note>

export const needsYou = (c: { review: { status: string } | null }) => !!c.review && ['open', 'stuck', 'held'].includes(c.review.status)

export function DirectionPage({ s, id }: { s: State; id?: string }) {
  const n = /^\d+$/.test(id ?? '') ? Number(id) : null, { data: d, error, reload } = useLive<DirectionDetail>(n ? `/directions/${n}` : null), { data: all } = useLive<Directions>(n ? null : '/directions')
  if (n) return d ? <Review key={d.id} d={d} reload={reload} /> : <main className="page">{error ? <p className="error">{error}</p> : <p className="muted">Loading…</p>}</main>
  const hints = all?.ready.filter(r => r.hint) ?? [], now = s.projects.filter(p => p.config.direction)
  return <main className="page board dr"><header className="board-head"><span className="head-side"><h1>Discover</h1><DiscoverTabs at="direction" /></span></header>
    {!all ? <p className="muted">Loading…</p> : !s.projects.length ? <Empty>Enrol a project first.</Empty> : <>
      {hints.map(r => <Hint key={r.projectId} id={r.projectId} name={s.projects.find(p => p.id === r.projectId)?.name} hint={r.hint!} />)}
      <Start key={id} s={s} ready={all.ready} here={s.projects.some(p => p.id === id) ? id : undefined} />
      {now.length > 0 && <section className="section"><h2>Chosen directions</h2><ul className="lines vote-list">{now.map(p => <li key={p.id}><a href={`#/direction/${p.config.direction!.id}`}><Logo p={p} size={30} /><span><b>{p.config.direction!.title}</b><small>{p.name}, {ago(p.config.direction!.at)}</small></span><Icon name="right" size={14} /></a></li>)}</ul></section>}
      {all.reviews.length > 0 && <section className="section"><h2>Reviews</h2><ul className="lines vote-list">{all.reviews.map(x => <li key={x.id}><a href={`#/direction/${x.id}`}><span className={`glyph ${['open', 'stuck', 'held'].includes(x.status) ? 'asking' : ''}`}><Icon name={x.status === 'chosen' ? 'check' : 'direction'} size={14} /></span><span><b>{x.view ? `${CALLS[x.view.call]}: ${x.view.headline}` : 'No verdict yet'}</b><small>{[x.project, x.status === 'chosen' ? x.chosen ? `You chose ${nameOf(x, x.chosen)}` : 'You kept it as it is' : STATUS[x.status], ago(x.createdAt)].join(', ')}</small></span><Icon name="right" size={14} /></a></li>)}</ul></section>}
    </>}
  </main>
}
