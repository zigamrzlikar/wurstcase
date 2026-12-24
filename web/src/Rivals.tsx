import { go, type Detail } from './api.ts'
import { AddRival, RivalActs } from './Choice.tsx'
import { Icon } from './Icon.tsx'
import { nameFor, same, type Field } from './rivals.ts'
import { Facts, FindingLines, Lead, More, Note, Points, Section, Sites } from './ui.tsx'

const HAVE = { yes: ['Have it', 'check'], partly: ['Partly', 'part'], no: ['Missing', 'close'] } as const
export const Mark = ({ name }: { name: string }) => <span className="rival-mark" aria-hidden>{name[0]}</span>

/** Where this product stands: what customers expect, against who already has it. */
export function Standing({ o, d }: { o: any; d: Detail }) {
  const order = { no: 0, partly: 1, yes: 2 } as Record<string, number>, stakes = [...o.tableStakes].sort((a: any, b: any) => order[a.have] - order[b.have])
  const n = (k: string) => stakes.filter((t: any) => t.have === k).length, known = stakes.some((t: any) => t.rivals)
  return <>
    <div className="win"><small>Where {d.name} can win</small><More lines={4}>{o.advantage}</More></div>
    <Section title={`Customers expect ${stakes.length} things. ${d.name} has ${n('yes')}`}>
      <span className="meter" aria-hidden>{(['yes', 'partly', 'no'] as const).map(k => n(k) > 0 && <i key={k} className={k} style={{ flexGrow: n(k) }} />)}</span>
      <p className="meter-key">{(['yes', 'partly', 'no'] as const).map(k => <span key={k} className={`have ${k}`}><Icon name={HAVE[k][1]} size={13} />{n(k)} {HAVE[k][0].toLowerCase()}</span>)}</p>
      <div className="scroll-x"><table className="stakes"><thead><tr><th scope="col">Feature</th><th scope="col">{d.name}</th>{known && o.competitors.map((c: any) => <th key={c.name} scope="col" title={c.name}><Mark name={c.name} /><span className="wide-only">{c.name}</span></th>)}</tr></thead>
        <tbody>{stakes.map((t: any) => <tr key={t.feature}><th scope="row">{t.feature}</th><td><span className={`have ${t.have}`}><Icon name={HAVE[t.have as keyof typeof HAVE][1]} size={13} />{HAVE[t.have as keyof typeof HAVE][0]}</span></td>{known && o.competitors.map((c: any) => { const has = t.rivals?.some((r: string) => same(r, c.name)); return <td key={c.name} className="tick">{has ? <Icon name="check" size={14} /> : <span className="muted">–</span>}<span className="hidden">{has ? 'Has it' : 'Not seen'}</span></td> })}</tr>)}</tbody></table></div>
      {!known && <p className="muted">The next run also notes which rivals have each one.</p>}
    </Section>
    <Section title="Gaps nobody fills well"><ol className="gaps">{o.gaps.map((g: string) => { const [, head, rest] = /^([^:.]{3,48})[:.]\s+(.+)$/.exec(g) ?? [null, null, g]; return <li key={g}>{head && <b>{head}. </b>}{rest}</li> })}</ol></Section>
    <Section title="The market today"><More>{o.market}</More></Section>
    <Section title="What to do about it"><FindingLines findings={d.findings.filter(f => f.source === 'Competitor analysis' && f.status !== 'dismissed')} /></Section>
  </>
}

/** The rivals next to each other. Every row lines up, so you read across. */
export function Rivals({ o, d, how }: { o: any; d: Detail; /** Where the way they were found is drawn. Only for the newest report. */ how?: string }) {
  return <>{how && <><Note icon="decide" action={<button className="small" onClick={() => go(how)}>Show how</button>}>See the searches, the products considered and why each was picked.</Note><AddRival p={d} /></>}<div className="rivals">{o.competitors.map((c: any) => <article key={c.name}>
    <header><Mark name={c.name} /><div><h3>{c.name}</h3><p>{c.summary}</p></div></header>
    <div><small>For</small><p>{c.audience}</p></div>
    <div><small>Price</small><p>{c.pricing}</p></div>
    <div className="good"><small>Good at</small><ul>{c.strengths.map((s: string) => <li key={s}>{s}</li>)}</ul></div>
    <div className="weak"><small>Weak at</small><ul>{c.weaknesses.map((s: string) => <li key={s}>{s}</li>)}</ul></div>
    <div><small>Sources</small><Sites urls={[c.url, ...c.sources]} /></div>
    <div><small>Your choice</small><RivalActs p={d} r={c} /></div>
  </article>)}</div></>
}

/** One rival against this product. */
export function RivalPage({ o, d, i, field }: { o: any; d: Detail; i: number; field: Field }) {
  const c = o.competitors[i], r = field.rivals.find(x => x.i === i)
  if (!c || !r) return <p className="muted">The newest research no longer lists this rival.</p>
  const rows = [...o.tableStakes].filter((t: any) => t.rivals?.some((x: string) => same(x, c.name))).sort((a: any, b: any) => ['no', 'partly', 'yes'].indexOf(a.have) - ['no', 'partly', 'yes'].indexOf(b.have))
  return <>
    <RivalActs p={d} r={c} />
    <Lead>{c.summary}</Lead>
    <Facts rows={[['For', c.audience], ['Price', c.pricing]]} />
    {rows.length > 0 && <Section title={r.ahead.length ? `Ahead of ${d.name} on ${r.ahead.length}` : `Not ahead of ${d.name}`}><ul className="rows">{rows.map((t: any) => <li key={t.feature}><span>{t.feature}</span><span className={`have ${t.have}`}><Icon name={HAVE[t.have as keyof typeof HAVE][1]} size={13} />{{ yes: 'You have it too', partly: 'You have it partly', no: 'You lack it' }[t.have as 'yes']}</span></li>)}</ul></Section>}
    {!field.known && <p className="muted">This research did not note what each rival has. The next run does.</p>}
    <div className="halves"><Section title={`Where ${nameFor(c.name).name} is weak`}><Points tone="bad" items={c.weaknesses} /></Section>
      <Section title="What it does well"><Points tone="good" items={c.strengths} /></Section></div>
    <Section title="Sources"><Sites urls={[c.url, ...c.sources]} /></Section>
  </>
}
