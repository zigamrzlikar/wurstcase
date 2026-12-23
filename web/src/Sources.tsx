import { useRef, useState } from 'react'
import { WORK } from '../../server/workflow.ts'
import { ago, api, go, type Feed, type Finding, type Overview, type Settings, type State } from './api.ts'
import { Chips } from './Fields.tsx'
import { Mark, Pill, Reviewed, Stage, type Tone } from './Fixing.tsx'
import { Icon, type IconName } from './Icon.tsx'
import { ProjectPicker } from './ProjectPicker.tsx'
import { Connection } from './Connection.tsx'
import { Act, Lead, Points } from './ui.tsx'

/** The tools you added, each as a card of its own. */
export const Feeds = ({ s, types: TYPE }: { s: Settings; types: State['feedTypes'] }) => <>{s.feeds.map(f => <Connection key={f.id} icon="intake" title={f.name} light="done" say="Added" note={`${TYPE[f.type]?.label ?? f.type}, ${new URL(f.url).host}`}>
  <div className="buttons"><Act className="small" run={async () => { if (confirm(`Remove ${f.name}? What it brought in stays. Steps that read it will fail until you choose another.`)) await api('DELETE', `/sources/${f.id}`) }}>Remove</Act></div></Connection>)}</>
export function AddSource({ types: TYPE }: { types: State['feedTypes'] }) {
  const [adding, setAdding] = useState(false), [type, setType] = useState<Feed['type']>('jira'), [name, setName] = useState(''), [url, setUrl] = useState(''), [user, setUser] = useState(''), [key, setKey] = useState(''), t = TYPE[type]
  const close = () => { setAdding(false); setKey(''); setUrl(''); setName(''); setUser('') }
  if (!adding) return <div className="chs">{Object.entries(TYPE).map(([k, x]) => <button key={k} onClick={() => { setType(k as Feed['type']); setAdding(true) }}><Icon name="plus" size={12} />{x.label}</button>)}</div>
  return <>
    <Chips label="Kind" options={Object.entries(TYPE).map(([k, x]) => [k, x.label])} value={type} save={v => setType(v as Feed['type'])} />
    <label className="field">Name<input value={name} onChange={e => setName(e.target.value)} placeholder={t.label} /></label>
    <label className="field">Address<small>{t.url}</small><input value={url} onChange={e => setUrl(e.target.value)} placeholder={t.at} inputMode="url" /></label>
    {type === 'jira' && <label className="field">Email<small>The one you sign in to Jira with.</small><input type="email" autoComplete="off" value={user} onChange={e => setUser(e.target.value)} /></label>}
    <label className="field">{t.key}<small>{t.hint}</small><input type="password" autoComplete="off" value={key} onChange={e => setKey(e.target.value)} /></label>
    <div className="buttons"><Act className="primary" disabled={!url.trim() || (type !== 'list' && !key.trim()) || (type === 'jira' && !user.trim())} run={async () => { await api('POST', '/sources', { type, name, url, user, key }); close() }}>Try it and add</Act><button onClick={close}>Cancel</button></div>
  </>
}

const KINDS: Record<string, [icon: IconName, hint: string, example: string]> = { bug: ['blocked', 'Something is broken', 'Saving a draft loses the picture'], feature: ['plus', 'Something new', 'Let me export the report'], ux: ['ux', 'Hard to use', 'Make it clear what happens after saving'], ui: ['visual', 'Looks wrong', 'Line up the buttons on the pricing page'], improvement: ['core', 'Could be better', 'Make the first list load faster'] }
/** A request in your own words. It counts as kept, because you wrote it. */
export function AddRequest({ projects, here }: { projects: Overview[]; here?: string }) {
  const box = useRef<HTMLDialogElement>(null), [to, setTo] = useState(''), [kind, setKind] = useState('bug'), [title, setTitle] = useState(''), [text, setText] = useState(''), id = to || here || projects[0]?.id
  if (!projects.length) return null
  const close = () => box.current!.close()
  return <>
    <button className="primary" onClick={() => { setTo(''); box.current!.showModal() }}><Icon name="plus" size={14} />Add a request</button>
    <dialog ref={box} className="palette ask-box" aria-label="Add a request" onClick={e => e.target === box.current && close()}><form method="dialog" onSubmit={e => e.preventDefault()}>
      <header><span><h2>Add a request</h2><small>It goes straight to Kept, because you wrote it.</small></span><button type="button" className="icon-button" aria-label="Close" onClick={close}><Icon name="close" /></button></header>
      <div className="field">Project<ProjectPicker one label="Project" projects={projects} value={id ? [id] : []} onChange={([x]) => setTo(x)} /></div>
      <fieldset className="kinds"><legend>What is it?</legend>{WORK.filter(k => k[0] !== 'gap').map(([k, l]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}><Icon name={KINDS[k]?.[0] ?? 'ask'} /><b>{{ bug: 'Bug', feature: 'Feature', improvement: 'Improvement' }[k] ?? l}</b>{KINDS[k] && <small>{KINDS[k][1]}</small>}</button>)}</fieldset>
      <label className="field">In one line<input value={title} onChange={e => setTitle(e.target.value)} placeholder={KINDS[kind]?.[2]} /></label>
      <label className="field">Anything else to know<textarea rows={4} value={text} onChange={e => setText(e.target.value)} placeholder="Optional" /></label>
      <footer><button type="button" onClick={close}>Cancel</button><Act type="submit" className="primary" disabled={!title.trim()} run={async () => { const r = await api<{ items: { id: number }[] }>('POST', `/projects/${id}/items`, { title, text, kind }); close(); setTitle(''); setText(''); go(`/findings/${id}/${r.items[0].id}`) }}>Add request</Act></footer>
    </form></dialog>
  </>
}

const SAID: Record<string, [string, Tone, IconName]> = { good: ['Good as it is', 'good', 'check'], change: ['Good, with changes', 'warn', 'note'], drop: ['Would not build it', 'bad', 'close'] }
const BETTER: Record<string, [string, Tone, IconName]> = { better: ['Better than before', 'good', 'check'], same: ['No better than before', 'warn', 'dot'], worse: ['Worse than before', 'bad', 'close'], could_not_tell: ['Could not tell', 'warn', 'ask'] }
const Verdict = ({ of: [label, tone, icon] }: { of: [string, Tone, IconName] }) => <Pill tone={tone} icon={icon}>{label}</Pill>
const Shot = ({ run, file, alt }: { run: number; file: string | null; alt: string }) => file ? <a href={`/api/shots/${run}/${file}`} target="_blank" rel="noreferrer"><img loading="lazy" src={`/api/shots/${run}/${file}`} alt={alt} /></a> : null
/** What the steps on the way found out about a finding. */
export function Along({ f, p }: { f: Finding; p?: Overview }) {
  const w = f.work
  if (!w) return null
  return <>
    {w.tries.map(t => <Reviewed key={t.personaId} p={p} title="A persona tried it" who={t.who} result={t.result} at={t.at} saw={t.saw} steps={t.steps} wish={t.wish} shot={t.shot} run={t.runId} />)}
    {w.spec && <Stage mark={<Mark icon="pick" />} title={f.kind === 'bug' ? 'The right behaviour' : 'The suggested experience'} sub={ago(w.spec.at)}><Lead>{w.spec.behaviour}</Lead>{w.spec.why && <div className="part"><h4>Why</h4><p>{w.spec.why}</p></div>}{w.spec.accept.length > 0 && <div className="part"><h4>Done when</h4><Points tone="good" items={w.spec.accept} /></div>}{w.spec.question && <div className="part"><h4>For you to decide</h4><p>{w.spec.question}</p></div>}</Stage>}
    {w.review && <Stage mark={<Mark icon="verify" />} title="Independent review" sub={`${w.review.who}, ${ago(w.review.at)}`} state={<Verdict of={SAID[w.review.verdict]} />}><Lead>{w.review.says}</Lead>{w.review.changes.length > 0 && <div className="part"><h4>What to change</h4><Points items={w.review.changes} /></div>}</Stage>}
    {w.compare && <Stage mark={<Mark icon="visual" />} title="Before and after" sub={`${w.compare.who}, ${ago(w.compare.at)}`} state={<Verdict of={BETTER[w.compare.verdict]} />}><div className="pair">{w.compare.before && <figure><Shot run={w.compare.runId} file={w.compare.shotBefore} alt="Before the change" /><figcaption><b>Before</b> {w.compare.before}</figcaption></figure>}<figure><Shot run={w.compare.runId} file={w.compare.shotAfter} alt="After the change" /><figcaption><b>After</b> {w.compare.after}</figcaption></figure></div></Stage>}
  </>
}
