import type { Brief } from '../../server/types.ts'
import type { Detail, Run } from './api.ts'
import { Icon, type IconName } from './Icon.tsx'
import { Storyboard } from './Journey.tsx'
import { Empty, Facts, FindingLines, first, Lead, More, Out, Points, Section } from './ui.tsx'

const LOOK = { distinctive: ['Distinctive', 'yes'], solid: ['Solid', 'yes'], generic: ['Generic', 'partly'], weak: ['Needs work', 'partly'] } as Record<string, [string, string]>
const FIT = { fits: ['Gives what people need', 'yes'], 'partly fits': ['Gives part of what people need', 'partly'], 'does not fit': ['Does not give what people need', 'no'] } as Record<string, [string, string]>
const AI = { 'no signs': ['Does not look AI-made', 'yes'], 'some signs': ['Some signs of AI', 'partly'], obvious: ['Obviously AI-made', 'no'] } as Record<string, [string, string]>
const NEED = { met: ['Met', 'yes', 'check'], partly: ['Partly', 'partly', 'part'], missing: ['Missing', 'no', 'close'], 'could not tell': ['Not seen', '', 'part'] } as Record<string, [string, string, IconName]>
const shot = (s?: string) => /\b(?:ref-)?\d+\.jpg/.exec(s ?? '')?.[0]
const Shot = ({ run, file, alt }: { run: number; file?: string; alt: string }) => { const f = shot(file); return f ? <a className="thumb" href={`/api/shots/${run}/${f}`} target="_blank" rel="noreferrer"><img loading="lazy" src={`/api/shots/${run}/${f}`} alt={alt} /></a> : null }
const Changes = ({ d, run }: { d: Detail; run: Run }) => <Section title="What to change"><FindingLines findings={d.findings.filter(f => f.runId === run.id && f.status !== 'dismissed')} /></Section>
/** A need: what it is in one sentence, then the details. */
const Need = ({ need, note }: { need: string; note: string }) => { const head = first(need), rest = need.slice(head.length).trim(); return <span><b>{head}</b>{rest && <span className="need-rest">{rest}</span>}<small>{note}</small></span> }
const Judged = ({ as: [label, tone], children }: { as: [string, string]; children: string }) => <div className={`verdict judged ${tone}`}><b>{label}</b><span>{children}</span></div>

/** How it looks, and what to go for instead. */
export function Look({ d, run }: { d: Detail; run: Run }) {
  const o = run.output
  if (!o.verdict) return <Empty>{o.headline}</Empty>
  return <>
    <Judged as={LOOK[o.verdict]}>{o.headline}</Judged>
    <Section title={AI[o.madeByAi.level][0]}><More>{o.madeByAi.why}</More>
      {o.madeByAi.signs.length > 0 && <ul className="rows pics">{o.madeByAi.signs.map((s: any) => <li key={s.sign}><span><b>{s.sign}</b><small>{s.where}</small></span><Shot run={run.id} file={s.screenshot} alt={s.where} /></li>)}</ul>}</Section>
    <Section title="Area by area"><ul className="rows">{o.scores.map((s: any) => <li key={s.area}><span><b>{s.area}</b><small>{s.why}</small></span><span className={`dots s${s.score}`} role="img" aria-label={`${s.score} of 5`}>{[1, 2, 3, 4, 5].map(i => <i key={i} className={i <= s.score ? 'on' : ''} />)}</span></li>)}</ul></Section>
    <div className="win"><small>The look to go for</small><More lines={6}>{o.direction}</More></div>
    <Changes d={d} run={run} />
    <Section title="Screens it looked at"><ul className="screens">{o.screens.map((s: any, i: number) => <li key={i}><Shot run={run.id} file={s.screenshot} alt={s.page} /><b>{s.page}</b><small>{s.note}</small></li>)}</ul></Section>
    {o.keep.length > 0 && <Section title="Keep"><Points tone="good" items={o.keep} /></Section>}
  </>
}

/** Whether using it gives people what this kind of product has to give. */
export function Experience({ d, run }: { d: Detail; run: Run }) {
  const o = run.output
  if (!o.verdict) return <Empty>{o.headline}</Empty>
  const n = (k: string) => o.needs.filter((x: any) => x.result === k).length
  return <>
    <Judged as={FIT[o.verdict]}>{o.headline}</Judged>
    <Section title={`${n('met')} of ${o.needs.length} needs are met`}>
      <span className="meter" aria-hidden>{['met', 'partly', 'missing'].map(k => n(k) > 0 && <i key={k} className={NEED[k][1]} style={{ flexGrow: n(k) }} />)}</span>
      <ul className="rows pics">{o.needs.map((x: any) => <li key={x.need}><Need need={x.need} note={x.saw} /><span className={`have ${NEED[x.result][1]}`}><Icon name={NEED[x.result][2]} size={13} />{NEED[x.result][0]}</span></li>)}</ul></Section>
    <Section title="The main task, step by step"><Storyboard key={run.id} run={run} findings={d.findings.filter(f => f.runId === run.id)} device="desktop" /></Section>
    <div className="win"><small>A shorter way</small><More lines={6}>{o.shorter}</More></div>
    <Changes d={d} run={run} />
    {o.keep.length > 0 && <Section title="Keep"><Points tone="good" items={o.keep} /></Section>}
  </>
}

/** What the review measured against, and where that came from. */
export function BriefTab({ b }: { b?: Brief }) {
  if (!b) return <Empty>This run did no research.</Empty>
  return <>
    <Lead>{b.experience}</Lead>
    <Facts rows={[['Kind of product', b.productType], ['The moment', b.moment], ['The look', b.look]]} />
    <Section title="What its users need"><ul className="rows">{b.needs.map(x => <li key={x.need}><Need need={x.need} note={x.why} /></li>)}</ul></Section>
    <Section title="Learned from"><ul className="screens">{b.references.map((r, i) => <li key={i}><Shot run={b.runId} file={r.picture} alt={r.name} /><b>{r.name}</b><small className="from">{r.from}</small><small>{r.lesson}</small>{/^https?:/.test(r.url) && <Out href={r.url} icon="web">{new URL(r.url).hostname.replace(/^www\./, '')}</Out>}</li>)}</ul></Section>
  </>
}
