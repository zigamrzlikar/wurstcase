/** One marketing step: what it does, what it needs from you, and what came out. The tree and the workflow show the same thing. */
import { useEffect, useState, type ReactNode } from 'react'
import { BACK, HOOKS, IDEA_STATES, isMarketing, LEADS, MODES, NODE_STATES, OUTCOMES, PIECE_STATES, PROOFS, stepOf, type MarketingKind, type MarketingStep, type PieceState } from '../../server/marketing.ts'
import { approved, ideaState, newest, nodeOf, outcomeOf, stateOf, unproven, type Ranked } from '../../server/marketing-rules.ts'
import type { Decision, Desk, Idea, Piece, Proposal } from '../../server/pieces-types.ts'
import type { Again, Days } from '../../server/types.ts'
import type { Row as PlanRow } from '../../server/weekly.ts'
import { addAfter, HOLDS, JOBS, lastStep } from '../../server/workflow.ts'
import { ago, api, go, useLive, type Overview, type Pain, type Run, type RunKind, type Step } from './api.ts'
import { Field } from './Fields.tsx'
import { Icon, iconOf } from './Icon.tsx'
import { Card, CopyText, Made, PageFacts, Pill, PolicyFacts, RESULT, Source } from './MarketingResults.tsx'
import { withTables } from './doc.ts'
import { Act, Badge, Empty, Facts, More, Note, Out, Points, RunLog, Section, Tags, Text, Toggle } from './ui.tsx'

export interface Marketing {
  id: string; words: Pain[]; again: Again; days: Days; plan: PlanRow[]
  decisions: Decision[]; desk: Desk; address: string; pieces: (Piece & { readingsLeft: number })[]
  ranking: { rows: Ranked[]; enough: boolean; usual: { accounts: number | null; saved: number | null }; hooks: { hook: string; pieces: number; accounts: number | null; saved: number | null }[] }
  outputs: Partial<Record<MarketingKind, (Run & { gist: string | null }) | null>>; last: Partial<Record<MarketingKind, Run | null>>; active: Run[]
}
interface Seen { p: Overview; m: Marketing; step: MarketingStep; reload: () => void }
const TONE = { runs: 'good', prepares: '', you: 'warn', partial: 'warn' } as const
const ANSWER = { yes: 'good', partly: 'warn', no: 'bad' } as const, CLAIM = { true: ['good', 'True'], wrong: ['bad', 'Wrong'], 'not checked': ['warn', 'Not checked'] } as const
export const OUTCOME: Record<string, string> = { passes: 'bad', leaves: 'bad', reads: 'warn', might: 'warn', would: 'good' }
const viewerName = (m: Marketing, id: string) => m.desk.viewers.find(v => v.id === id)?.name ?? id
/** Steps whose pieces are shown with them, and which ones. */
const SHOWS: Partial<Record<MarketingStep['id'], (p: Piece, m: Marketing) => boolean>> = {
  pieces: p => p.status === 'open' && !p.posted, 'm-drafts': p => p.kind === 'post' && p.status === 'open' && !p.posted, 'm-adverts': p => p.kind === 'ad' && p.from === null && p.status === 'open' && !p.posted, 'm-promote': p => p.kind === 'ad' && p.from !== null && p.status === 'open' && !p.posted, 'm-reuse': p => p.kind === 'post' && p.from !== null && p.status === 'open' && !p.posted,
  'm-facts': p => !!p.checked && p.status === 'open' && !p.posted, 'm-reading': p => p.readings.length > 0 && p.status === 'open' && !p.posted, 'm-doubt': p => p.readings.some(r => r.findings.some(f => f.stands !== undefined)) && p.status === 'open' && !p.posted, 'm-voice': p => !!p.voice && p.status === 'open' && !p.posted,
  'm-landing': p => !!p.landing && p.status === 'open' && !p.posted, 'm-policy': p => !!p.policy && p.status === 'open' && !p.posted, 'm-publish': p => p.status === 'open' && (approved(p) || !!p.posted), 'm-results': p => !!p.posted,
}
const ASKS: Partial<Record<MarketingStep['id'], Proposal['kind'][]>> = { 'm-strategy': ['strategy'], 'm-adverts': ['ads'], 'm-promote': ['promote'], 'm-tests': ['message', 'creators', 'openings'], 'm-moments': ['share'], pieces: ['ads', 'promote'] }

/** What you give a step, saved as you leave the field. */
function Yours({ p, m, step, reload }: Seen) {
  const save = (k: string) => (v: string) => { setError(''); api('POST', `/projects/${p.id}/marketing/write`, { [k]: v }).then(reload, e => setError(e.message)) }, [error, setError] = useState(''), d = m.desk
  const goal = <Field key="goal" label="Goal" hint="One sentence, with a number if you have one" value={d.goal} save={save('goal')} />, budget = <Field key="budget" label="Budget for ads" hint="Such as 100 euros for two weeks. Leave it empty if there is none. Nothing is spent by this" value={d.budget} save={save('budget')} />
  const all: Partial<Record<MarketingStep['id'], ReactNode>> = {
    'm-market': <><Field long label="Which market" hint="Who would buy, and what. Leave it empty to compare several" value={d.market} save={save('market')} /><a className="button" href={`#/marketing/${p.id}/markets`}>Open markets and ideas</a></>, 'm-brief': <Field long label="Your own rules" hint="What must or must not be said. They come before anything it finds" value={d.rules} save={save('rules')} />,
    'm-strategy': goal, 'm-formats': <>{goal}{budget}</>, 'm-adverts': budget, 'm-promote': budget, 'm-tests': budget, 'm-own': <Field long label="What it should do" hint="In a sentence. A step in a workflow can have its own" value={d.wish} save={save('wish')} />,
    'm-replies': <Field long label="Replies" hint="Paste them here, one after another" value={d.replies} save={save('replies')} />,
    'm-publish': <Field label="Public address of the product" hint={d.address || !m.address ? 'Links in your pieces lead here' : `Now taken from the project: ${m.address}`} value={d.address} save={save('address')} />, 'm-landing': <label className="check switch"><input type="checkbox" role="switch" checked={d.counted} onChange={e => { void api('POST', `/projects/${p.id}/marketing/write`, { counted: e.target.checked }).then(reload, x => setError(x.message)) }} /><span>Sign-ups are counted on the server<small>Turn it on if your product counts them where a look at the page cannot see it</small></span></label>,
  }
  return all[step.id] ? <div className="mk-yours">{all[step.id]}{error && <p className="error" role="alert">{error}</p>}</div> : null
}

function Notes({ p, m, reload }: Seen) {
  const [text, set] = useState('')
  return <><div className="field"><label>What happened this week?<small>A few sentences in your own words. Only pieces in the first person are written from them, and they are not used in web searches.</small><textarea rows={5} value={text} onChange={e => set(e.target.value)} /></label></div>
    <div className="buttons"><Act className="primary" disabled={!text.trim()} run={async () => { await api('POST', `/projects/${p.id}/marketing/note`, { text }); set(''); reload() }}>Save the note</Act></div>
    {m.desk.notes.length > 0 && <Section title="Your notes">{m.desk.notes.toReversed().map(n => <div key={n.id} className="mk-note"><p>{n.text}</p><span><small>{ago(n.at)}</small><Act className="icon-button" aria-label="Delete this note" run={async () => { await api('DELETE', `/projects/${p.id}/marketing/notes/${n.id}`); reload() }}><Icon name="close" size={14} /></Act></span></div>)}</Section>}</>
}

const IDEA_TONE: Record<string, string> = { picked: 'good', drafted: 'good', dropped: 'bad', again: 'warn', returned: 'warn', offered: '' }
export const IdeaPill = ({ i, m }: { i: Idea; m: Marketing }) => { const s = ideaState(i, m.pieces.some(p => p.idea === i.id && p.status !== 'returned')); return <Pill tone={IDEA_TONE[s]}>{IDEA_STATES[s]}</Pill> }
const IdeaText = ({ i, m }: { i: Idea; m: Marketing }) => <span><b>{i.line}</b><small>For {viewerName(m, i.viewer)} on {i.platform}. Only you can say: {i.only}</small><Tags items={[PROOFS[i.proof], ...(i.own ? ['Needs a note from you'] : []), ...(i.pattern ? [i.pattern] : [])]} /></span>
function Ideas({ p, m, reload }: Seen) {
  const asked = m.desk.ideas.filter(i => i.asked), picked = m.desk.ideas.filter(i => i.say === 'yes'), [on, set] = useState<number[]>([]), chosen = on.filter(id => asked.some(i => i.id === id))
  return <>{asked.length ? <><fieldset className="who offer mk-ideas"><legend>Which ones should be written?</legend>{asked.map(i => <label key={i.id} className="check"><input type="checkbox" checked={on.includes(i.id)} onChange={e => set(e.target.checked ? [...on, i.id] : on.filter(x => x !== i.id))} /><IdeaText i={i} m={m} />{(i.back || i.offered > 0) && <IdeaPill i={i} m={m} />}</label>)}</fieldset>
    <div className="buttons"><Act className="primary" run={async () => { await api('POST', `/projects/${p.id}/marketing/ideas`, { ids: chosen }); set([]); reload() }}>{chosen.length ? `Write ${chosen.length} of ${asked.length}` : 'Pick none of these'}</Act></div><p className="muted">An idea you leave is offered once more, and then dropped.</p></> : <Empty>No ideas wait for you.</Empty>}
    {picked.length > 0 && <Section title="Picked"><ul className="mk-list">{picked.slice(-10).toReversed().map(i => <li key={i.id}><IdeaText i={i} m={m} /><span className="mk-side"><IdeaPill i={i} m={m} /></span></li>)}</ul></Section>}</>
}

function Hooks({ m }: Seen) {
  const all = m.desk.hooks, ideas = [...new Set(all.map(h => h.idea))].toReversed()
  return <>{ideas.map(id => <Section key={id} title={m.desk.ideas.find(i => i.id === id)?.line ?? 'An older idea'}><ul className="mk-list">{all.filter(h => h.idea === id).sort((a, b) => +b.chosen - +a.chosen).map(h => <li key={h.id} className={h.chosen ? 'on' : ''}><span><b>{h.text}</b><small>{HOOKS[h.type]}, {h.text.length} characters{h.limit ? ` of ${h.limit}` : ''}</small>{h.why && <small>{h.why}</small>}</span><span className="mk-side">{h.chosen && <Pill tone="good">Chosen</Pill>}{h.missing && <Pill tone="warn">Evidence missing</Pill>}</span></li>)}</ul></Section>)}</>
}

/** The accounts that are followed, with what is usual for each. */
const Watchlist = ({ m }: { m: Marketing }) => !m.desk.watch.length ? null : <Section title="Followed accounts"><ul className="rows">{m.desk.watch.map(w => <li key={w.platform + w.name}><span><b>{w.name}</b>, {w.platform}<small>{[w.why, w.median === null ? 'No usual yet' : `Usually ${w.median.toLocaleString('en')} views, from ${w.posts} posts${w.format ? ` (${w.format})` : ''}`, `read ${ago(w.read)}`].filter(Boolean).join('. ')}</small>{w.unreadable && <small>{w.unreadable}</small>}</span><span className="mk-side"><Out href={w.url}>Open</Out>{w.newest ? <Pill tone="good">{w.newest.times} times</Pill> : <Pill>No signal yet</Pill>}</span></li>)}</ul></Section>
/** Every answer that was given, newest first. */
export const Log = ({ m, piece, most = 30 }: { m: Marketing; piece?: number; most?: number }) => { const all = m.decisions.filter(d => piece === undefined || d.piece === piece); return !all.length ? null : <Section title="What was decided"><ul className="rows">{all.slice(0, most).map(d => <li key={d.id}><span><b>{d.what}</b>{piece === undefined && `: ${d.about}`}{d.note && <small>{d.note}</small>}</span><small className="muted">{d.who}{d.version ? `, version ${d.version}` : ''}, {ago(d.at)}</small></li>)}</ul></Section> }
/** A step that asked something back. Your answer goes to your notes, where the next run reads it. */
function Question({ p, q, reload }: { p: Overview; q: string; reload: () => void }) {
  const [text, set] = useState('')
  return <div className="asking-box"><label className="field">{q}<textarea rows={3} value={text} onChange={e => set(e.target.value)} /></label><Act className="primary" disabled={!text.trim()} run={async () => { await api('POST', `/projects/${p.id}/marketing/answer`, { question: q, text }); await api('POST', `/projects/${p.id}/run`, { kind: 'm-own' }); set(''); reload() }}>Answer and go on</Act></div>
}

export function Asks({ p, x, reload }: { p: Overview; x: Proposal; reload: () => void }) {
  const [budget, set] = useState(x.budget ?? ''), [test, setTest] = useState({ go: '', stop: '', after: '' }), fixed = Object.values(test).every(v => Number(v) > 0) && Number(test.stop) >= Number(test.go), say = (say: 'yes' | 'no') => async () => { await api('POST', `/projects/${p.id}/marketing/proposals/${x.id}`, { say, ...(x.budget !== null && { budget, test }) }); reload() }
  return <Card title={x.title} tag={x.say && <Pill tone={x.say === 'yes' ? 'good' : ''}>{x.say === 'yes' ? 'You said yes' : 'You said no'}</Pill>}><p>{x.detail}</p><Facts rows={[...x.points, ...(x.say && x.budget ? [['Budget', x.budget] as [string, string]] : []), ...(x.test ? [['Fixed before the start', `One account may cost ${x.test.go}. It ends above ${x.test.stop}, judged after ${x.test.after} spent`] as [string, string]] : [])]} />
    {x.people?.map(c => <div key={c.url} className="mk-person"><b>{c.name}</b>{typeof c.followers === 'number' && <small>{c.followers.toLocaleString('en')} followers</small>} <Source url={c.url} /><p>{c.why}</p><CopyText text={c.message} /></div>)}
    {!x.say && <>{x.budget !== null && <label className="field">Budget<small>Your yes covers this amount and no more. You set it on the platform yourself.</small><input value={budget} placeholder="Such as 100 euros" onChange={e => set(e.target.value)} /></label>}{x.budget !== null && <fieldset className="mk-numbers three"><legend>When is it a success? These numbers stay as they are once you say yes.</legend>{([['go', 'One account may cost'], ['stop', 'It ends above'], ['after', 'Judged after spending']] as const).map(([k, l]) => <label key={k} className="field">{l}<input type="number" min={0} step="any" inputMode="decimal" value={test[k]} onChange={e => setTest({ ...test, [k]: e.target.value })} /></label>)}</fieldset>}<div className="buttons"><Act className="primary" disabled={x.budget !== null && (!/\d/.test(budget) || !fixed)} run={say('yes')}>{x.budget !== null ? 'Yes, with this budget' : x.kind === 'share' ? 'Yes, add it to the findings' : 'Yes'}</Act><Act run={say('no')}>No</Act></div></>}</Card>
}

/** What the checks said about the version in front of you. */
function Checks({ x, m }: { x: Piece; m: Marketing }) {
  const v = newest(x), r = x.readings.at(-1), c = x.checked, old = (n: number) => n !== v.n && <p className="muted">This was about version {n}. The text has changed since.</p>
  return <>
    {c && <Section title="Fact check">{old(c.version)}{c.claims.length ? c.claims.map((k, i) => <div key={i} className="mk-fact"><p>{k.claim}<small>{k.says}</small></p><span><Pill tone={CLAIM[k.result][0]}>{CLAIM[k.result][1]}</Pill>{k.url && <Source url={k.url} />}</span></div>) : <p className="muted">It makes no claims that need a source.</p>}</Section>}
    {r && <Section title={`Read as ${viewerName(m, x.viewer)}`}>{old(r.version)}<p><Pill tone={OUTCOME[outcomeOf(r)]}>{OUTCOMES[outcomeOf(r)]}</Pill></p><div className="mk-answers">{([['Stops', r.stop], ['Stays', r.stay], ['Believes', r.believe], ['Acts', r.act]] as const).map(([k, a]) => <span key={k}>{k}<Pill tone={ANSWER[a]}>{a[0].toUpperCase() + a.slice(1)}</Pill></span>)}</div>{r.leaves && <p>{r.leaves}</p>}{r.findings.length > 0 && <Points tone="warn" items={r.findings.filter(f => f.stands !== false).map(f => ({ title: f.what, text: f.where }))} />}{r.findings.some(f => f.stands === false) && <p className="muted">{r.findings.filter(f => f.stands === false).length} more did not hold up in the second look.</p>}</Section>}
    {x.landing && <Section title="Landing page">{old(x.landing.version)}<PageFacts l={x.landing} /></Section>}{x.policy && <Section title={`Ad rules of ${x.policy.platform}`}>{old(x.policy.version)}<PolicyFacts x={x.policy} /></Section>}
    {x.voice && x.voice.lines.length > 0 && <Section title="Does not sound like you">{old(x.voice.version)}<Points tone="warn" items={x.voice.lines.map(l => ({ title: l.line, text: l.why }))} /></Section>}
  </>
}

const post = (x: Piece, what: string, body: object, reload: () => void) => async () => { await api('POST', `/pieces/${x.id}/${what}`, body); reload() }
/** One piece, with the answer only you can give. It holds on to the version you opened, so you never approve a text you have not read. */
const PIECE_TONE: Record<PieceState, string> = { drafted: '', read: 'warn', waiting: 'warn', changes: 'warn', approved: 'good', handed: 'good', published: 'good', dropped: 'bad', returned: '' }
export const StatePill = ({ x }: { x: Piece }) => { const s = stateOf(x); return <Pill tone={PIECE_TONE[s]}>{PIECE_STATES[s]}</Pill> }
export function PieceCard({ x, m, reload, hint = '', full = false }: { x: Marketing['pieces'][number]; m: Marketing; reload: () => void; /** What the records suggest to change. */ hint?: string; /** Open with its sources and checks. */ full?: boolean }) {
  const v = newest(x), yes = approved(x), [seen, setSeen] = useState(v.n), [opening, setOpening] = useState(x.say?.opening ?? 0), [mode, setMode] = useState<'' | 'edit' | 'change'>(''), [note, setNote] = useState(hint), [body, setBody] = useState(v.body), [heads, setHeads] = useState(v.openings.map(o => o.text)), [more, setMore] = useState(full), [url, setUrl] = useState('')
  const fresh = () => { setSeen(v.n); setOpening(0); setMode(''); setBody(v.body); setHeads(v.openings.map(o => o.text)) }
  useEffect(() => { if (!mode && seen !== v.n) fresh() }, [v.n, mode])
  const stale = seen !== v.n, gap = unproven(v), money = x.proposal === null ? undefined : m.desk.proposals.find(p => p.id === x.proposal), waits = x.say?.say === 'change' && x.say.version === v.n
  const edited = async () => { await api('POST', `/pieces/${x.id}/edit`, { version: seen, body, openings: heads }); setMode(''); reload() }
  return <article className={`mk-piece ${yes ? 'yes' : ''}`} aria-label={x.title}>
    <header><span><h4>{x.title}</h4><small>{x.kind === 'ad' ? 'Ad' : 'Post'} for {x.platform}, {x.format}. For {viewerName(m, x.viewer)}</small></span><StatePill x={x} /></header>
    {stale && <Note icon="again" action={<button className="small" onClick={fresh}>Show it</button>}>A newer version is there. What you typed here was about the old one.</Note>}
    {mode === 'edit' ? <div className="mk-edit">{heads.map((h, i) => <label key={i} className="field">Opening {i + 1}<input value={h} onChange={e => setHeads(heads.map((y, j) => j === i ? e.target.value : y))} /></label>)}<label className="field">Text<textarea rows={9} value={body} onChange={e => setBody(e.target.value)} /></label><div className="buttons"><Act className="primary" run={edited}>Save as a new version</Act><button onClick={fresh}>Cancel</button></div></div>
      : <>{v.openings.length > 0 && <div className="mk-heads" role="radiogroup" aria-label="Opening">{v.openings.map((o, i) => <button key={i} type="button" role="radio" aria-checked={opening === i} disabled={yes || !!x.posted} onClick={() => setOpening(i)}><b>{o.text}</b><small>{HOOKS[o.type]}</small></button>)}</div>}{withTables(v.body).map((b, i) => b.table ? <Text key={i}>{b.text}</Text> : <p key={i} className="mk-body">{b.text}</p>)}</>}
    {gap && <Section title="Needs from you"><Points tone="warn" items={v.missing.length ? v.missing : ['The text has a gap in square brackets.']} /></Section>}
    <div className="mk-more"><Toggle open={more} set={setMore}>{more ? 'Hide sources and checks' : `Sources and checks, ${v.facts.length + (x.checked ? 1 : 0) + x.readings.length}`}</Toggle><small className="muted">Version {v.n}, {v.by === 'you' ? 'edited by you' : x.imported ? `imported as ${x.imported.id}, written` : 'written by the agent'} {ago(v.at)}</small></div>
    {more && <>{v.facts.length > 0 ? <Section title="Sources">{v.facts.map((f, i) => <div key={i} className="mk-fact"><p>{f.claim}</p><Source url={f.url.startsWith('note:') ? 'Your own note' : f.url} read={f.read} /></div>)}</Section> : <p className="muted">No claims with a source.</p>}{(x.goal || x.only || x.production) && <Section title="What it is for"><Facts rows={[['Goal', x.goal], ['How to see it', x.measure], ['Only you can say', x.only], ['Needed to make it', x.production]]} /></Section>}{x.visual && <Section title="Picture or video"><Facts rows={[['Shows', x.visual.shows], ['Uses', x.visual.uses], ['Size', x.visual.size], ['Words on it', x.visual.words], ['Alt text', x.visual.alt]]} /></Section>}<Checks x={x} m={m} /></>}
    {waits && <Note icon="edit">You asked for a change: {x.say!.note}</Note>}
    <div className="mk-log">{more && <Log m={m} piece={x.id} />}</div>
    {money && !x.posted && (money.say !== 'yes' ? <Note icon="cost">{money.say === 'no' ? 'You said no to its budget, so it cannot be prepared.' : 'Its budget needs a yes of its own.'}</Note> : <Note icon="cost">Budget you agreed to: {money.budget}</Note>)}
    {!x.posted && mode !== 'edit' && !stale && (mode === 'change' ? <div className="mk-change"><label className="field">What should change?<textarea autoFocus rows={3} value={note} onChange={e => setNote(e.target.value)} /></label><div className="buttons"><Act className="primary" disabled={!note.trim()} run={async () => { await post(x, 'say', { say: 'change', version: seen, note }, reload)(); setMode(''); setNote('') }}>Send it back</Act><button onClick={() => setMode('')}>Cancel</button></div></div>
      : <div className="buttons mk-say">{!yes && <Act className="primary" disabled={!!gap} run={post(x, 'say', { say: 'yes', version: seen, opening }, reload)}><Icon name="check" size={14} />Approve this version</Act>}{yes && !x.ready && <Act className="primary" run={post(x, 'prepare', {}, reload)}>Prepare for posting</Act>}<button onClick={() => setMode('change')}>Ask for a change</button><button onClick={() => setMode('edit')}><Icon name="edit" size={14} />Edit</button><Act className="danger" run={post(x, 'say', { say: 'drop', version: seen }, reload)}>Drop</Act></div>)}
    {yes && !x.posted && <p className="muted">An edit or a change takes your yes back.</p>}
    {x.ready && !x.posted && <Section title="Post it yourself"><CopyText text={x.ready.text} copied={() => void post(x, 'handed', {}, reload)()} />{x.ready.link ? <CopyText text={x.ready.link} /> : <Note icon="blocked">There is no link, because the public address of the product is missing. Add it in the Publish step.</Note>}<label className="field">Address of the post<small>Once it is online, paste it here to follow its results.</small><input type="url" value={url} placeholder="https://" onChange={e => setUrl(e.target.value)} /></label><div className="buttons"><Act className="primary" disabled={!url.trim()} run={post(x, 'posted', { url }, reload)}>I posted it</Act></div></Section>}
    {x.posted && <><div className="mk-posted"><Out href={x.posted.url}>Open the post</Out><small className="muted">Posted {ago(x.posted.at)}</small></div><Numbers key={x.numbers.length} x={x} reload={reload} />{x.kind === 'ad' && <PaidDay x={x} reload={reload} />}</>}
  </article>
}
const COUNTS = [['accounts', 'Accounts started'], ['saves', 'Saves'], ['sends', 'Sends'], ['views', 'Views']] as const
function Numbers({ x, reload }: { x: Piece; reload: () => void }) {
  const last = x.numbers.at(-1), [n, set] = useState(Object.fromEntries(COUNTS.map(([k]) => [k, last?.[k]?.toString() ?? ''])))
  return <Section title="Results"><div className="mk-numbers">{COUNTS.map(([k, l]) => <label key={k} className="field">{l}<input type="number" min={0} inputMode="numeric" value={n[k]} onChange={e => set({ ...n, [k]: e.target.value })} /></label>)}</div><div className="buttons"><Act run={post(x, 'numbers', n, reload)}>Save the numbers</Act>{last && <small className="muted">Last saved {ago(last.at)}</small>}</div></Section>
}
const PAID = [['spend', 'Spent'], ['impressions', 'Views'], ['clicks', 'Clicks'], ['accounts', 'Accounts']] as const
function PaidDay({ x, reload }: { x: Piece; reload: () => void }) {
  const none = { day: new Date().toISOString().slice(0, 10), spend: '', impressions: '', clicks: '', accounts: '' }, [n, set] = useState(none)
  return <Section title="A day of this ad"><div className="mk-numbers"><label className="field">Day<input type="date" value={n.day} onChange={e => set({ ...n, day: e.target.value })} /></label>{PAID.map(([k, l]) => <label key={k} className="field">{l}<input type="number" min={0} step="any" value={n[k]} onChange={e => set({ ...n, [k]: e.target.value })} /></label>)}</div><div className="buttons"><Act run={async () => { await post(x, 'paid', n, reload)(); set(none) }}>Save the day</Act>{x.paid?.length ? <small className="muted">{x.paid.length} days so far</small> : null}</div></Section>
}
export const Ranking = ({ m }: { m: Marketing }) => !m.ranking.rows.length ? null : <Section title="Ranking"><ul className="rows">{m.ranking.rows.map(r => <li key={r.id}><span><b>{r.title}</b><small>{[r.accounts !== null && `${r.accounts} accounts`, r.saved !== null && `${r.saved} saves and sends`, r.views !== null && `${r.views.toLocaleString('en')} views`].filter(Boolean).join(', ')}</small></span>{r.times !== null ? <Pill tone={r.times >= 3 ? 'good' : ''}>{r.times} times your usual</Pill> : <Pill>Too early to say</Pill>}</li>)}</ul>{!m.ranking.enough && <p className="muted">It takes five posted pieces with results to say what is usual for you.</p>}{m.ranking.enough && m.ranking.hooks.length > 1 && <><h4>By kind of opening</h4><Facts rows={m.ranking.hooks.map(h => [HOOKS[h.hook as keyof typeof HOOKS], `${h.pieces} ${h.pieces === 1 ? 'piece' : 'pieces'}, usually ${h.accounts ?? 'no'} accounts`])} /></>}</Section>

/** Everything a step has to show for one project. */
function Outcome(s: Seen) {
  const { m, step, reload, p } = s, run = isMarketing(step.id) ? m.outputs[step.id] : null, o = run?.output, mine = SHOWS[step.id], pieces = mine ? m.pieces.filter(x => mine(x, m)).toReversed() : [], kinds = ASKS[step.id] ?? [], asks = m.desk.proposals.filter(x => kinds.includes(x.kind) && (step.id !== 'pieces' || !x.say)).toReversed()
  const own = step.id === 'material' ? <Notes {...s} /> : step.id === 'ideas' || step.id === 'm-ideas' ? <Ideas {...s} /> : step.id === 'm-hooks' ? <Hooks {...s} /> : null
  return <>
    {o?.nothing ? <Note>{o.nothing}</Note> : o && isMarketing(step.id) && (RESULT[step.id as MarketingKind]?.(o) ?? <Made o={o} />)}
    {asks.map(x => <Asks key={x.id} p={p} x={x} reload={reload} />)}
    {step.id === 'm-tests' && m.desk.tests?.map(t => <Card key={t.id} title={t.title} tag={<Pill>Prepared, not started</Pill>}><p className="muted">Imported from {t.imported.from}, written {t.imported.at}</p><Section title="Waits for"><Points tone="warn" items={t.waits} /></Section><Section title="The whole plan"><div className="mk-plan"><More lines={6}>{t.text}</More></div></Section></Card>)}
    {step.id === 'm-own' && o?.question && <Question p={p} q={o.question} reload={reload} />}
    {own}{step.id === 'm-signals' && <Watchlist m={m} />}{step.id === 'm-results' && <Ranking m={m} />}
    {pieces.map(x => <PieceCard key={x.id} x={x} m={m} reload={reload} />)}
    {step.id === 'pieces' && !pieces.length && !asks.length && <Empty>No piece waits for you.</Empty>}
    {step.id === 'pieces' && <Log m={m} />}{step.id === 'question' && <Section title="What you answered"><ul className="mk-list">{m.desk.notes.filter(n => n.asked).toReversed().map(n => <li key={n.id}><span><b>{n.asked}</b><small>{n.text}</small></span><small className="muted">{ago(n.at)}</small></li>)}</ul></Section>}
    {!o && !own && !pieces.length && !asks.length && !(step.id === 'm-tests' && m.desk.tests?.length) && step.id !== 'pieces' && step.id !== 'question' && <Empty>No results yet.</Empty>}
  </>
}
const About = ({ s }: { s: MarketingStep }) => <><p className="lead">{s.does}</p><Facts rows={[['Needs', s.needs.join('. ')], ['Returns', s.returns], ['What it cannot do', s.limit]]} /></>

/** The report of a step in a workflow. */
export function MarketingPanel({ p, id, about = true }: { p: Overview; id: string; about?: boolean }) {
  const { data: m, error, reload } = useLive<Marketing>(`/projects/${p.id}/marketing`), step = stepOf(id)
  return !step ? null : !m ? error ? <p className="error">{error}</p> : <p className="muted">Loading…</p> : <div className="mk">{about && <><Pill tone={TONE[step.mode]}>{MODES[step.mode]}</Pill><About s={step} /></>}<Yours p={p} m={m} step={step} reload={reload} /><Outcome key={`${p.id}${id}`} p={p} m={m} step={step} reload={reload} /></div>
}

/** What a step builds on, what reads it, and what comes back. */
function Ways({ id, m, at }: { id: MarketingStep['id']; m: Marketing | null; at: string }) {
  const go = (x: MarketingStep['id']) => { const s = stepOf(x)!, now = m && nodeOf(x, m); return <a key={x} className="button small" href={`#/tree/${at}/${x}`} title={now ? NODE_STATES[now.state] : s.hint}><i className={`mk-dot at-${now?.state ?? 'none'}`} />{s.label}</a> }, before = (Object.keys(LEADS) as MarketingStep['id'][]).filter(k => LEADS[k]!.includes(id)), back = BACK.filter(b => b.from === id || b.to === id), now = m && nodeOf(id, m)
  return <Facts rows={[['Where it stands', now && <><Pill tone={({ done: 'good', going: 'is-live', yours: 'warn', none: '', failed: 'bad' })[now.state]}>{NODE_STATES[now.state]}</Pill> {now.n}</>], ['Builds on', before.length > 0 && <span className="mk-ways">{before.map(go)}</span>], ['Leads to', !!LEADS[id]?.length && <span className="mk-ways">{LEADS[id]!.map(go)}</span>], ['Goes back', back.length > 0 && <>{back.map(b => <span key={b.what} className="mk-back">{b.what}, {b.from === id ? `to ${stepOf(b.to)!.label}` : `from ${stepOf(b.from)!.label}`}</span>)}</>]]} />
}

const KEPT = 'wurstcase.marketing'
/** A step opened on the tree: for one project you choose, with the buttons to run it or to put it in the workflow. */
export function StepPage({ id, projects, chosen }: { id: string; projects: Overview[]; chosen: Overview[] }) {
  const [own, setOwn] = useState(() => localStorage.getItem(KEPT) ?? ''), pool = chosen.length ? chosen : projects, p = pool.find(x => x.id === own) ?? pool[0], step = stepOf(id)
  const { data: m } = useLive<Marketing>(p ? `/projects/${p.id}/marketing` : null)
  if (!step) return <Empty>There is no such step.</Empty>
  if (!p) return <div className="mk"><About s={step} /><Empty>Enrol a project to run it.</Empty></div>
  const kind = isMarketing(step.id) ? step.id : null, last = kind && m?.last[kind], busy = last?.status === 'running' || last?.status === 'queued', has = p.workflow.steps.find(s => kind ? s.kind === kind : s.hold === step.id)
  const add = async () => {
    const wait = (hold: 'ideas'): Omit<Step, 'id'> => ({ type: 'wait', hold, title: HOLDS[hold].title }), one: Omit<Step, 'id'> = kind ? { type: 'job', kind: kind as RunKind, title: step.label } : { type: 'wait', hold: step.id as Step['hold'], title: step.label }
    let r = addAfter(p.workflow, lastStep(p.workflow), one, false); const at = r.id
    // Ideas without somebody who picks them lead nowhere.
    if (kind === 'm-ideas' && !p.workflow.steps.some(s => s.hold === 'ideas')) r = addAfter(r.workflow, at, wait('ideas'), false)
    await api('PUT', `/projects/${p.id}/workflow`, { workflow: r.workflow }); go(`/p/${p.id}/${at}`)
  }
  return <div className="mk">
    <header className="mk-head"><span className="glyph"><Icon name={iconOf(kind ? { type: 'job', kind } : { type: 'wait', hold: step.id as Step['hold'] })} /></span><h2>{step.label}</h2><Pill tone={TONE[step.mode]}>{MODES[step.mode]}</Pill></header>
    <About s={step} />
    <Ways id={step.id} m={m} at={p.id} />
    <div className="mk-for"><label className="field">Project<select value={p.id} onChange={e => { localStorage.setItem(KEPT, e.target.value); setOwn(e.target.value) }}>{pool.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <div className="buttons">{kind && <Act className="primary" disabled={busy || !m} run={() => api('POST', `/projects/${p.id}/run`, { kind })}><Icon name={last ? 'again' : 'play'} size={14} />{busy ? 'Running' : last ? 'Run again' : 'Run now'}</Act>}{has ? <a className="button" href={`#/p/${p.id}/${has.id}`}>Open in the workflow</a> : <Act run={add}><Icon name="plus" size={14} />Add to the workflow</Act>}</div></div>
    {last && <div className="mk-last"><Badge status={last.status} /><span>{last.finishedAt ? ago(last.finishedAt) : last.status === 'running' ? 'Working on it' : 'Waiting for its turn'}</span>{last.error && <p className="error">{last.error}</p>}{busy && <RunLog id={last.id} />}</div>}
    <Section title={`For ${p.name}`}><MarketingPanel p={p} id={id} about={false} /></Section>
  </div>
}
