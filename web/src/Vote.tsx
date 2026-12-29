import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ago, api, useLive, type Design, type Finding, type State, type VoteDetail, type Voter } from './api.ts'
import { DiscoverTabs } from './Backlog.tsx'
import { Icon } from './Icon.tsx'
import { Plain } from './Pictures.tsx'
import { Act, Empty, Note, RunLog, shotOf } from './ui.tsx'

const STATE = { making: 'Drawing', open: 'Waits for votes', stuck: 'Stuck', decided: 'Decided', stopped: 'Stopped' }
const SIZE = { desktop: [1280, 800], mobile: [390, 844] } as const

/** A drawn design as a still picture. The page inside is made by an agent, so it runs no scripts and cannot reach this one. */
function Still({ v, c }: { v: VoteDetail; c: Design }) {
  const box = useRef<HTMLSpanElement>(null), [w, setW] = useState(0), [width, height] = SIZE[v.device]
  useEffect(() => { const o = new ResizeObserver(([e]) => setW(e.contentRect.width)); o.observe(box.current!); return () => o.disconnect() }, [])
  const src = `/api/votes/${v.id}/${c.file}`
  if (!c.file) return <span ref={box} className="still words"><q>{c.idea}</q></span>
  if (c.picture) return <span ref={box} className="still"><img src={`/api/votes/${v.id}/${c.picture.file}`} alt={c.title} /></span>
  if (!c.file.endsWith('.html')) return <span ref={box} className="still"><img src={src} alt={c.title} /></span>
  return <span ref={box} className={`still ${v.device}`} style={{ aspectRatio: `${width} / ${height}` }}>{w > 0 && <iframe title={c.title} src={src} sandbox="" tabIndex={-1} loading="lazy" style={{ width, height, transform: `scale(${w / width})` }} />}</span>
}
/** One design with its idea. Opens large, because details decide. */
function Proposal({ v, c, tag, children }: { v: VoteDetail; c: Design; tag?: string; children?: ReactNode }) {
  const large = useRef<HTMLDialogElement>(null)
  return <article className="proposal">
    <button className="proposal-shot" aria-label={`See ${c.title} large`} disabled={!c.file} onClick={() => large.current!.showModal()}><Still v={v} c={c} />{c.file && <span className="enlarge"><Icon name="wide" size={14} /></span>}</button>
    <div className="proposal-text">{tag && <em className="tier">{tag}</em>}<h2>{c.title}</h2>{c.idea && c.file && <p>{c.idea}</p>}{!['Agent', 'Claude'].includes(c.by) && <small>By {c.by}</small>}</div>
    {children}
    <dialog ref={large} className={`large ${v.device}`} aria-label={c.title} onClick={e => e.target === large.current && large.current!.close()}><button className="icon-button" aria-label="Close" onClick={() => large.current!.close()}><Icon name="close" /></button><Still v={v} c={c} /></dialog>
  </article>
}

const toData = (file: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error('The picture could not be read')); r.readAsDataURL(file) })
/** Two ways to put something of your own into the vote. */
function Own({ v, who, act }: { v: VoteDetail; who: string; act: (what: string, body?: object) => Promise<void> }) {
  const [how, setHow] = useState<'wish' | 'hand-in' | null>(null), [text, setText] = useState(''), [file, setFile] = useState<File | null>(null), [said, setSaid] = useState('')
  const pick = (k: typeof how) => { setHow(how === k ? null : k); setSaid('') }
  const send = async () => {
    if (file && file.size > 8e6) throw new Error('The picture can have up to 8 MB')
    await (how === 'wish' ? act('wish', { who, text }) : act('hand-in', { who, idea: text, ...(file && { picture: await toData(file) }) }))
    setSaid(how === 'wish' ? 'The next design will follow this.' : 'Your proposal meets the winner of this round.'); setText(''); setFile(null); setHow(null)
  }
  return <section className="own">
    <div className="buttons"><button aria-expanded={how === 'wish'} onClick={() => pick('wish')}><Icon name="ask" size={14} />Ask for a new version</button><button aria-expanded={how === 'hand-in'} onClick={() => pick('hand-in')}><Icon name="plus" size={14} />Add your own proposal</button>{said && <span className="muted" role="status">{said}</span>}</div>
    {how && <div className="own-form">
      <label className="field">{how === 'wish' ? 'What should the next design do?' : 'Describe your proposal'}<textarea autoFocus value={text} onChange={e => setText(e.target.value)} placeholder={how === 'wish' ? 'Such as: keep the calm header of A, but show the price before the form' : 'What is different, and why it is better'} /></label>
      {how === 'hand-in' && <label className="field">Picture<small>PNG, JPEG or WebP. A sketch is enough.</small><input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>}
      <Act className="primary" disabled={!text.trim() && !(how === 'hand-in' && file)} run={send}>{how === 'wish' ? 'Ask for it' : 'Add it to the vote'}</Act>
    </div>}
  </section>
}

const NAME = 'factory-voter'
function VotePage({ v, voters, reload }: { v: VoteDetail; voters: Voter[]; reload: () => void }) {
  const [me, setMe] = useState(() => localStorage.getItem(NAME) ?? ''), who = voters.some(x => x.id === me) ? me : voters[0].id
  const [why, setWhy] = useState(''), f = v.finding, shot = f && shotOf(f), of = (id: number) => v.candidates.find(c => c.id === id)!
  const act = async (what: string, body: object = {}) => { await api('POST', `/votes/${v.id}/${what}`, body); reload() }
  const round = v.status === 'open' ? v.rounds.at(-1)! : null, mine = round?.votes.find(x => x.who === who), missing = round ? voters.filter(x => !round.votes.some(y => y.who === x.id)) : []
  useEffect(() => { setWhy(mine?.why ?? '') }, [v.rounds.length, who])
  const cast = (pick: number | 'neither') => () => act('cast', { who, pick, why })
  const over = v.rounds.filter(r => r.winner !== null), won = v.status === 'decided' && v.champion !== null ? of(v.champion) : null, lead = !round && v.champion !== null ? of(v.champion) : null
  const name = (id: string) => voters.find(x => x.id === id)?.name ?? id

  return <main className="page board vote">
    <p className="back-line"><a className="button small" href="#/votes"><Icon name="left" size={14} />All votes</a><span className="muted">{v.project}</span></p>
    <h1>{f?.title ?? 'This finding was removed'}</h1>
    <div className="vote-bar"><p>{round ? <><b>Round {v.rounds.length}.</b> {v.candidates.length - v.queue.length} of {Math.max(v.limit, v.candidates.length)} designs so far. The winner meets the next one.</> : won ? <><b>{won.title}</b> won after {over.length} {over.length === 1 ? 'round' : 'rounds'}.</> : v.status === 'making' ? <><b>{v.candidates.length ? 'Drawing the next design.' : 'Drawing two designs.'}</b> You are told when they are ready.</> : v.status === 'stuck' ? <b>The next design was not finished.</b> : <b>This vote was stopped.</b>}</p>
      {voters.length > 1 && !won && v.status !== 'stopped' && <label className="as">Voting as <select value={who} onChange={e => { setMe(e.target.value); localStorage.setItem(NAME, e.target.value) }}>{voters.map(x => <option key={x.id} value={x.id}>{x.name}{round?.votes.some(y => y.who === x.id) ? ', voted' : ''}</option>)}</select></label>}</div>

    {v.status !== 'making' && <Plain missing={v.candidates.some(c => c.file?.endsWith('.html') && !c.picture)} why={v.plain} job={v.painting} make={() => act('pictures')} />}
    {round && <>
      <div className={`duel ${v.device}`}>{round.pair.map((id, i) => <Proposal key={id} v={v} c={of(id)} tag={`${'AB'[i]}${over.length && over.at(-1)!.winner === id ? ', won the last round' : ''}`}>
        <div className="buttons"><Act className="small" run={async () => { if (confirm(`End the vote now with “${of(id).title}”?`)) await act('take', { pick: id }) }}>Use this one, stop comparing</Act></div></Proposal>)}</div>
      <div className="vote-why float"><input aria-label="Why, if you like. The next design learns from it" value={why} onChange={e => setWhy(e.target.value)} placeholder="Why? The next design learns from it" />
        <span className="buttons">{round.pair.map((id, i) => <Act key={id} className="primary" aria-pressed={mine?.pick === id} run={cast(id)}>{mine?.pick === id && <Icon name="check" />}Pick {'AB'[i]}</Act>)}<Act aria-pressed={mine?.pick === 'neither'} run={cast('neither')}>{mine?.pick === 'neither' && <Icon name="check" />}Neither</Act></span></div>
      {round.votes.length > 0 && missing.length > 0 && <Note icon="clock" action={<Act className="small" run={() => act('end')}>Close the round without them</Act>}>Waiting for {missing.map(x => x.name).join(', ')}.</Note>}
    </>}
    {v.status === 'making' && <section className="now running"><p role="status">{v.drawing?.status === 'queued' ? 'Waits for a free place' : v.drawing?.lastEvent ?? 'Starting'}</p>{v.drawing && <RunLog key={v.drawing.id} id={v.drawing.id} />}</section>}
    {v.status === 'stuck' && <section className="now failed"><p className="error">{v.error}</p><div className="buttons"><Act className="primary" run={() => act('retry')}>Try again</Act>{lead && <Act run={() => act('take', { pick: lead.id })}>Finish with “{lead.title}”</Act>}</div></section>}
    {(won ?? lead) && <div className={`duel one ${v.device}`}><Proposal v={v} c={(won ?? lead)!} tag={won ? 'The chosen design' : 'Leading'}>{won && f && <div className="buttons"><a className="button primary" href={`#/findings/${f.projectId}/${f.id}`}>{f.fix?.prs.length ? 'See the change' : f.working ? 'See it being built' : 'Open the finding'}</a></div>}</Proposal></div>}

    {!won && v.status !== 'stopped' && <><Own v={v} who={who} act={act} />
      {!v.flow && <label className="check"><input type="checkbox" checked={v.implement} onChange={e => void act('implement', { implement: e.target.checked })} /><span>Build the winner straight away<small>An agent changes the code and opens a draft pull request. Nothing is merged.</small></span></label>}</>}
    {over.length > 0 && <section className="section"><h2>Rounds</h2><ol className="rounds">{over.map((r, i) => <li key={i}><b>{r.winner === 'neither' ? 'Neither' : of(r.winner!).title}</b><span>{r.winner === 'neither' ? `of ${r.pair.map(x => of(x).title).join(' and ')}` : `over ${of(r.pair.find(x => x !== r.winner)!).title}`}</span>{r.votes.filter(x => x.why).map(x => <q key={x.who}>{x.why}{voters.length > 1 && <small> {name(x.who)}</small>}</q>)}</li>)}</ol></section>}
    {f && <details className="section about"><summary><Icon name="right" size={14} /><h2>What it is about</h2></summary><p>{f.detail}</p>{shot && <a className="big-shot" href={shot} target="_blank" rel="noreferrer"><img src={shot} alt="How it looks now" /></a>}<a className="button small" href={`#/findings/${f.projectId}/${f.id}`}>Open the finding<Icon name="right" size={13} /></a></details>}
    {!won && v.status !== 'stopped' && <Act className="small danger" run={async () => { if (confirm('Stop this vote? Nothing is built from it.')) await act('stop') }}>Stop this vote</Act>}
  </main>
}

export function Votes({ s, id }: { s: State; id?: number }) {
  const { data: v, error, reload } = useLive<VoteDetail>(id ? `/votes/${id}` : null), { data: all } = useLive<VoteDetail[]>(id ? null : '/votes')
  if (id) return v ? <VotePage key={v.id} v={v} voters={s.settings.voters} reload={reload} /> : <main className="page">{error ? <p className="error">{error}</p> : <p className="muted">Loading…</p>}</main>
  const going = all?.filter(x => x.status !== 'decided') ?? [], done = all?.filter(x => x.status === 'decided') ?? []
  const list = (xs: VoteDetail[]) => <ul className="lines vote-list">{xs.map(x => <li key={x.id}><a href={`#/vote/${x.id}`}><span className={`glyph ${x.status === 'open' || x.status === 'stuck' ? 'asking' : ''}`}><Icon name={x.status === 'decided' ? 'check' : 'vote'} size={14} /></span><span><b>{x.finding?.title ?? 'A removed finding'}</b><small>{[x.project, x.status === 'decided' ? `${x.candidates.find(c => c.id === x.champion)?.title}, ${ago(x.finishedAt)}` : `${STATE[x.status]}, round ${Math.max(1, x.rounds.length)}`].join(' · ')}</small></span><Icon name="right" size={14} /></a></li>)}</ul>
  return <main className="page board"><header className="board-head"><span className="head-side"><h1>Discover</h1><DiscoverTabs at="votes" /></span></header>
    {!all ? <p className="muted">Loading…</p> : !all.length ? <Empty><p>Open a UI or UX finding and choose “Compare designs”, or add “Vote on the design” to a workflow. You then see two designs at a time until one wins.</p><a className="button" href="#/findings">Go to the findings</a></Empty> : <>{going.length > 0 && <section className="section"><h2>Going on</h2>{list(going)}</section>}{done.length > 0 && <section className="section"><h2>Decided</h2>{list(done)}</section>}</>}
  </main>
}

/** On a finding about looks: starts a vote, or says where it stands. */
export function Voting({ f, can }: { f: Finding; can?: boolean }) {
  const [wish, setWish] = useState(''), b = f.ballot
  if (!['ui', 'ux', 'feature'].includes(f.kind) || (!b && (f.status === 'dismissed' || f.linearDone || f.fix?.prs.some(p => p.state === 'open')))) return null
  const start = () => api<{ id: number }>('POST', `/findings/${f.id}/vote`, { note: wish, implement: !!can }).then(r => { location.hash = `/vote/${r.id}` })
  return <section className="fixing"><h3>How it should look</h3>
    {b ? <><p>{b.status === 'decided' ? <>You chose <b>{b.title}</b>.</> : b.status === 'making' ? 'Designs are being drawn.' : b.status === 'stuck' ? 'The next design was not finished.' : 'Two designs wait for your choice.'}</p><div className="buttons"><a className={`button ${b.status === 'open' ? 'primary' : ''}`} href={`#/vote/${b.id}`}><Icon name="vote" />{b.status === 'decided' ? 'See the design' : 'Open the vote'}</a></div></>
      : <><p>Get two designs, pick the better one, and it meets the next until one wins.{can ? ' The winner is then built as a draft pull request.' : ''}</p><label className="field">Anything it should do<input value={wish} onChange={e => setWish(e.target.value)} placeholder="Leave it empty to be surprised" /></label><div className="buttons"><Act run={start}><Icon name="vote" />Compare designs</Act></div></>}
  </section>
}
