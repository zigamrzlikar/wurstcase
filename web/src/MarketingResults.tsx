/** What each marketing step found, written out. */
import type { ReactNode } from 'react'
import { FITS, HOOKS, type HookType, type MarketingKind } from '../../server/marketing.ts'
import type { Landing, Policy } from '../../server/pieces-types.ts'
import { FULLNESS, MARKET, OLD_PRICES, PART_NAMES, SCORES, throughChannel, UNITS, type ChannelPrice } from '../../server/marketing-rules.ts'
import { Bars, Facts, Lead, More, Note, Out, Points, Section, Sites, Tags } from './ui.tsx'

const web = (u: string | null) => /^https?:/.test(u ?? '')
/** Where something was read, and on which day. */
export const Source = ({ url, read }: { url: string | null; read?: string | null }) => <span className="mk-source">{web(url) ? <Sites urls={[url!]} /> : url ? <code>{url.replace(/^code:/, '')}</code> : <span>No source</span>}{read && <time>{read}</time>}</span>
export const Card = ({ title, tag, children }: { title: ReactNode; tag?: ReactNode; children?: ReactNode }) => <article className="problem"><header><h4>{title}</h4>{tag}</header>{children}</article>
export const Pill = ({ tone = '', children }: { tone?: string; children: ReactNode }) => <span className={`pill-tag ${tone}`}>{children}</span>
const Gap = ({ text }: { text?: string | null }) => text ? <Note icon="blocked">{text}</Note> : null
const plain = (n: number) => n.toLocaleString('en')
const FROM: Record<string, string> = { own: 'The platform says it', study: 'A study', vendor: 'A vendor says it', ours: 'Your own results' }
export const FIT: Record<string, string> = { good: 'good', some: 'warn', poor: 'bad', open: '' }
const LOOKED: Record<string, [string, string]> = { ads: ['good', 'Ads found'], 'no ads': ['', 'No ads'], unreadable: ['warn', 'Not readable'] }
const REPLY: Record<string, string> = { question: 'Question', praise: 'Praise', complaint: 'Complaint', request: 'Request', 'leave it': 'Leave it' }

export const PageFacts = ({ l }: { l: Landing }) => <Facts rows={[['Opens', l.status === null ? l.problem ?? 'No' : `Answers ${l.status}${l.ms === null ? '' : ` in ${(l.ms / 1000).toFixed(1)} seconds`}`], ['Keeps the tag of the link', l.status === null ? null : l.tagKept ? 'Yes' : 'No'], ['Counts visits with', l.status === null ? null : l.counts ?? 'Nothing that shows on the page'], ['Keeps the promise', l.promise && l.promise[0].toUpperCase() + l.promise.slice(1)], ['What was seen', l.says]]} />
export const PolicyFacts = ({ x }: { x: Policy }) => <>{x.unread && <Note icon="blocked">{x.unread}</Note>}{x.findings.length > 0 ? <Points tone="warn" items={x.findings.map(f => ({ title: f.what, text: f.rule }))} /> : x.pages.length > 0 && <p>Nothing in it seems to break a rule.</p>}{x.pages.map(p => <Source key={p.url} url={p.url} read={p.read} />)}</>
const range = (a: number, b: number, money: string | null | undefined) => `${a === b ? plain(a) : `${plain(a)} to ${plain(b)}`}${money ? ` ${money}` : ''}`
const NUMBERS: [key: string, name: string, share?: boolean, only?: string][] = [['install', 'An install', false, 'app'], ['click', 'A click', false, 'web'], ['signup', 'Visitors who sign up', true, 'web'], ['paying', 'Sign-ups who pay', true], ['year', 'Paid in the first year']]
/** Everything that is known about what marketing costs in this market, with where each number comes from. */
function Prices({ o }: { o: any }) {
  const p = o.price ?? {}, facts = new Map<string, any>(o.facts.map((f: any) => [f.id, f])), prices: ChannelPrice[] = o.prices ?? []
  const from = (id?: string) => { const f = facts.get(id!); return f ? <span className="mk-source"><Pill>{f.label}</Pill><Source url={f.url} read={f.read} />{Date.now() - Date.parse(f.read) > OLD_PRICES * 864e5 && <Pill tone="warn">Read it again</Pill>}</span> : 'Not found' }
  const table = (heads: string[], rows: { key: string; cells: ReactNode[] }[]) => <div className="mp-scroll mp-list"><table className="mp-grid"><thead><tr>{heads.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{rows.map(r => <tr key={r.key}><th scope="row">{r.cells[0]}</th>{r.cells.slice(1).map((c, i) => <td key={i} data-label={heads[i + 1]}>{c}</td>)}</tr>)}</tbody></table></div>
  const sum = p.kind === 'app' ? 'The price of an install, divided by the share who pay' : 'The price of a click, divided by the share who sign up and the share of those who pay'
  return <><Section title="What a customer costs">{table(['Number', 'Value', 'Source'], NUMBERS.filter(([, , , only]) => !only || !p.kind || only === p.kind).map(([k, name, share]) => ({ key: k, cells: [name, typeof p[k] !== 'number' ? 'Not found' : share ? `${plain(Math.round(p[k] * 1000) / 10)}%` : range(p[k], p[k], p.currency), from(p.from?.[k])] })))}
      <Facts rows={[['One paying customer', o.customer.cost === null ? 'Not enough numbers to say' : range(o.customer.cost, o.customer.cost, p.currency)], ['How it is worked out', sum], ['What a year brings back', o.customer.ratio === null ? null : `${plain(o.customer.ratio)} times the cost. ${o.customer.says}`]]} /></Section>
    <Section title="Prices by channel">{!prices.length ? <p>No channel had a published price that could be read.</p> : table(['Channel', 'Paid for', 'Price', 'One paying customer', 'Where', 'Source'], prices.map((x, i) => { const c = throughChannel(x, p); return { key: `${i}`, cells: [x.channel, UNITS[x.unit], range(x.low, x.high, x.currency), c ? range(c.low, c.high, x.currency) : 'Cannot be worked out', x.where || 'Not said', from(x.fact)] } }))}</Section></>
}
export const RESULT: Partial<Record<MarketingKind, (o: any) => ReactNode>> = {
  'm-market': o => o.choose ? <>
    <Section title="Markets worth a closer look">{o.choose.map((m: any) => <Card key={m.name} title={m.name}><p>{m.why}</p></Card>)}</Section>
    <Section title="All that were compared">{o.markets.map((m: any) => <Card key={m.name} title={m.name}><Facts rows={[['Who pays', m.pays], ['Sign of it', m.sign], ['Source', <Source url={m.url} />]]} /></Card>)}</Section>
  </> : <>
    <div className="mk-verdict"><Pill tone={({ go: 'good', stop: 'bad' } as any)[o.verdict] ?? 'warn'}>{MARKET[o.verdict as 'go']}</Pill><b>{o.score === null ? 'No score' : `${o.score} of 100`}</b></div><Lead>{o.question}</Lead>
    <Section title="How the score comes together"><Facts rows={Object.entries(SCORES).map(([k, name]): [string, ReactNode] => [name, <>{o.parts[k] ?? 'Not enough evidence'}{o.parts[k] !== null && ' of 5'}{o.why[k] && <small>{o.why[k]}</small>}</>])} /></Section>
    <Section title="The case against"><p>{o.against.wrong}</p><Points tone="bad" items={o.against.case} /><Note>It would change with this: {o.against.changes}</Note></Section>
    <Section title="Size"><Facts rows={[['Buyers', o.size.buyers === null ? 'Not found' : plain(o.size.buyers)], ['Worth in a year', o.size.low === null || o.size.high === null ? 'Not found' : `${plain(Math.round(o.size.low))} to ${plain(Math.round(o.size.high))}`], ['Compared with', o.size.check]]} /></Section>
    <Prices o={o} />
    <Section title="How full it is"><Facts rows={Object.entries(FULLNESS).map(([k, name]): [string, string] => [name, String(o.fullness.read.find((r: any) => r.key === k)?.value ?? 'Not found')])} /></Section>
    {o.winners.length > 0 && <Section title="Who wins">{o.winners.map((w: any) => <Card key={w.name} title={w.name}><Points items={w.signs} />{w.apart && <p>{w.apart}</p>}<Source url={w.url} /></Card>)}</Section>}
    {o.failed.length > 0 && <Section title="Who gave up"><Facts rows={o.failed.map((f: any) => [f.name, <>{f.why} <Source url={f.url} /></>])} /></Section>}
    {o.words.length > 0 && <Section title="What people say"><Facts rows={o.words.map((w: any) => [`${w.people} people`, <>{w.problem} <Source url={w.url} /></>])} /></Section>}
    <Section title="Facts">{o.facts.map((f: any) => <div key={f.id} className="mk-fact"><p>{f.what}</p><span><Pill>{f.label}</Pill><Source url={f.url} read={f.read} /></span></div>)}</Section>
    {o.missing.length > 0 && <Section title="Without a source, so not counted"><Points tone="warn" items={o.missing} /></Section>}
    {o.documents && <Section title="Documents">{([['Brief', 'brief'], ['Requirements', 'requirements'], ['Test before building', 'test'], ['Marketing', 'marketing']] as const).map(([t, k]) => <Card key={k} title={t}><More lines={6}>{o.documents[k]}</More></Card>)}<Card title="Build plan"><p>{o.documents.build.goal}</p><Facts rows={o.documents.build.phases.map((p: any) => [p.name, <>{p.outcome}<Points items={p.tasks.map((t: any) => ({ title: t.title, text: `${t.detail} Done when: ${t.done}` }))} /></>])} /></Card></Section>}
  </>,
  'm-landing': o => <>{o.pieces.map((p: any) => <Card key={p.piece} title={p.title} tag={p.stops ? <Pill tone="bad">Held</Pill> : <Pill tone="good">Good to go</Pill>}>{p.stops && <p>{p.stops}</p>}<PageFacts l={p} /></Card>)}</>,
  'm-policy': o => <>{o.pieces.map((p: any) => <Card key={p.piece} title={p.title} tag={<Pill>{p.platform}</Pill>}><PolicyFacts x={p} /></Card>)}</>,
  'm-brief': o => <>
    <Lead>{o.what}</Lead><Facts rows={[['For', o.forWhom], ['Used today instead', o.instead], ['Counting sign-ups', o.signups], ['Tone', o.voice.tone], ['Words to use', <Tags items={o.voice.use} />], ['Words to avoid', <Tags items={o.voice.avoid} />]]} />
    <Section title="What may be claimed">{o.claims.map((c: any) => <div key={c.claim} className="mk-fact"><p>{c.claim}</p><Source url={`code:${c.file}`} /></div>)}</Section>
    {o.never.length > 0 && <Section title="Never say"><Points tone="bad" items={o.never} /></Section>}{o.missing.length > 0 && <Section title="Not proven yet"><Points tone="warn" items={o.missing} /></Section>}
  </>,
  'm-words': o => <>
    <Lead>{o.summary}</Lead><Gap text={o.gap} />{o.complaints.map((p: any) => <Card key={p.id} title={p.title} tag={<Pill>{p.people} people</Pill>}><Facts rows={[['Who', p.who], ['When', p.situation], ['What they do instead', p.workaround]]} />{p.quotes.slice(0, 3).map((q: any) => <blockquote key={q.item}>{q.text}<footer><Source url={q.url} read={q.date} /></footer></blockquote>)}</Card>)}
    {o.refused > 0 && <p className="muted">{o.refused} quotes were left out, because they did not match their source.</p>}
  </>,
  'm-viewers': o => <>{o.stayed && <Note>These are the same viewers as before, so pieces can be compared. A setting of this step makes new ones.</Note>}{o.viewers.map((v: any) => <Card key={v.id} title={v.name} tag={<Pill>{v.platform}</Pill>}><p>{v.short ?? v.who}</p><Facts rows={[...(v.short ? [['Who', v.who] as [string, ReactNode]] : []), ['Gives it', v.patience], ['Stops for', v.stops], ['Leaves when', v.leaves], ['Doubts', v.doubts], ['Acts when', v.acts], ['Learned from results', v.corrected]]} /></Card>)}{o.leftOut?.length > 0 && <Section title="Not spoken to"><Points items={o.leftOut} /></Section>}</>,
  'm-platforms': o => <>{o.missing?.length > 0 && <Gap text={`Still to be researched: ${o.missing.join(', ')}`} />}{o.platforms.map((p: any) => <Card key={p.name} title={p.name} tag={p.fit && <Pill tone={FIT[p.fit.fit]}>{FITS[p.fit.fit as 'good']}</Pill>}><Facts rows={[...(p.fit ? [['Why', p.fit.why], ['Make first', p.fit.make], ['First sign', p.fit.signal]] as [string, ReactNode][] : []), ...([['Shows', 'shows'], ['Rewards', 'rewards'], ['Punishes', 'punishes'], ['Formats', 'formats'], ['Links', 'links'], ['Pace', 'pace']] as const).map(([t, k]): [string, ReactNode] => [t, p[k].from ? <>{p[k].says}<span className="mk-source"><span>{FROM[p[k].from]}</span>{p[k].url && <Source url={p[k].url} read={p[k].read} />}</span></> : <span className="muted">Not found</span>]), ['By hand', p.byHand]]} /></Card>)}</>,
  'm-watch': o => <>
    {o.first ? <Note>This was the first look, so there is nothing to compare with yet.</Note> : !o.changes.length && <Note icon="check">Nothing changed since the last look.</Note>}
    {o.changes.map((c: any, i: number) => <Card key={i} title={c.name} tag={<Pill tone="warn">{({ price: 'Price', promise: 'Promise', launch: 'Launch' } as any)[c.what]}</Pill>}><Facts rows={[['Before', c.was], ['Now', c.now], ['Source', <Source url={c.url} read={c.read} />]]} /></Card>)}
    <Section title="How they stand now">{o.now.map((c: any) => <Card key={c.name} title={c.name}><Facts rows={[['Price', c.price], ['Promise', c.promise], ['New', c.launched], ['Source', <Source url={c.url} read={c.read} />]]} /></Card>)}</Section>
    {o.unreadable.length > 0 && <Section title="Not readable"><Facts rows={o.unreadable.map((u: any) => [u.name, u.why])} /></Section>}
  </>,
  'm-ads': o => <>
    {o.gaps.length > 0 && <Section title="Gaps you can truthfully fill"><Points tone="good" items={o.gaps.map((g: any) => ({ title: g.gap, text: g.truth }))} /></Section>}
    {o.repeated.length > 0 && <Section title="Angles that repeat"><Facts rows={o.repeated.map((r: any) => [r.angle, <Tags items={r.rivals} />])} /></Section>}
    {o.formats.length > 0 && <Section title="Formats in use"><Bars rows={o.formats.map((f: any): [string, number] => [f.format, f.rivals.length])} /></Section>}
    <Section title="Where it looked"><ul className="rows">{o.looked.map((l: any, i: number) => <li key={i}><span><b>{l.rival}</b>, {l.library}{l.why && <small>{l.why}</small>}</span><span className="mk-side">{l.url && <Out href={l.url}>Open</Out>}<Pill tone={LOOKED[l.result][0]}>{LOOKED[l.result][1]}</Pill></span></li>)}</ul></Section>
    {o.ads.length > 0 && <Section title={`Ads, ${o.ads.length}`}>{o.ads.map((a: any, i: number) => <Card key={i} title={`${a.advertiser}: ${a.promise}`} tag={<Pill>{a.library}</Pill>}><Facts rows={[['Format', a.format], ['Hook', `${a.hook} (${HOOKS[a.type as HookType].toLowerCase()})`], ['Offer', a.offer], ['Proof', a.proof], ['Call to action', a.cta], ['Running', a.days === null ? 'The page shows no start' : `${a.days} days, since ${a.started}`], ['Leads to', a.landing && <Source url={a.landing} />], ['Seen', <Source url={a.url} read={a.read} />]]} />{a.note && <Note icon="clock">{a.note}. This is a guess: no library shows results.</Note>}</Card>)}</Section>}
  </>,
  'm-signals': o => <>
    {!o.signals.length && <Note>No post reached three times its account's usual.</Note>}{o.signals.map((s: any) => <Card key={s.url} title={s.title} tag={<Pill tone={s.doubtful ? 'warn' : 'good'}>{s.times} times</Pill>}><p>{s.about}</p>{s.doubtful && <Note icon="blocked">This is more than twenty times the usual, and the usual could not be read a second time. Do not lean on it.</Note>}<Facts rows={[['Account', `${s.account}, ${s.platform}`], ['Views', `${plain(s.views)}, compared with ${s.of} other posts`], ['Post', <Source url={s.url} read={s.date} />]]} /></Card>)}
    <Section title="Accounts it read"><ul className="rows">{o.accounts.map((a: any) => <li key={a.url}><span><b>{a.name}</b>, {a.platform}{a.unreadable && <small>{a.unreadable}</small>}</span><span className="mk-side"><Out href={a.url}>Open</Out><Pill tone={a.unreadable ? 'warn' : ''}>{a.posts} posts</Pill></span></li>)}</ul></Section>
  </>,
  'm-people': o => <><Section title="Ask these">{o.questions.map((q: any) => <Card key={q.question} title={q.question}><p>{q.settles}</p></Card>)}</Section><Section title="Who could answer"><Facts rows={o.who.map((w: any) => [w.who, w.where])} /></Section></>,
  'm-own': o => o.question ? null : <><Lead>{o.title}</Lead><p className="mk-body">{o.text}</p>{o.points.length > 0 && <Points items={o.points} />}{o.missing.length > 0 && <Section title="Still missing"><Points tone="warn" items={o.missing} /></Section>}</>,
  'm-teardown': o => <>
    {o.patterns.length > 0 && <Section title="Patterns">{o.patterns.map((p: any) => <Card key={p.name} title={p.name} tag={<Pill tone={p.accounts.length > 1 ? 'good' : ''}>{p.accounts.length > 1 ? 'Seen at several accounts' : 'One account so far'}</Pill>}><p>{p.mechanism}</p><Facts rows={[['Hook', HOOKS[p.hook as HookType]], ['Format', p.format], ['Strength', `${p.times} times the usual, in ${p.seen} posts`], ['Use', p.use], ['Brand', p.brand]]} /></Card>)}</Section>}
    <Section title="Teardowns">{o.teardowns.map((t: any) => <Card key={t.url} title={t.why} tag={t.times && <Pill>{t.times} times</Pill>}><Facts rows={[['Post', <Source url={t.url} read={t.read} />], ['Hook', t.hook], ['Structure', t.structure], ['For', t.audience], ['Proof', t.proof], ['Look', t.look], ['Why it spread', t.spread], ['You can use', t.transferable], ['You cannot use', t.notTransferable]]} /></Card>)}</Section>
  </>,
  'm-answers': o => <><p className="lead">Named in {o.us} of {o.questions.length} answers.</p>{o.questions.map((q: any) => <Card key={q.question} title={q.question} tag={<Pill tone={q.us ? 'good' : ''}>{q.us ? 'You are named' : 'You are not named'}</Pill>}>{q.named.length > 0 && <Tags items={[...new Set<string>(q.named)]} />}<Sites urls={q.cited} /><small className="muted">{q.read}</small></Card>)}</>,
  'm-strategy': o => o.proposal === null ? <Note icon="check">The current strategy still holds.</Note> : null,
  'm-ideas': o => <Gap text={o.gap} />,
  'm-formats': o => <>
    {o.recommended === null ? <Note icon="pause">{o.notYet}</Note> : <Note icon="check"><b>{o.formats[o.recommended].format} on {o.formats[o.recommended].platform}.</b> {o.formats[o.recommended].why}</Note>}
    <Facts rows={[['Goal', o.goal ?? 'Not written down yet'], ['Budget', o.budget ?? 'None given'], ['Counting sign-ups', o.measure.why]]} />
    {o.formats.map((f: any, i: number) => <Card key={`${f.format}${f.platform}`} title={`${f.format}, ${f.platform}`} tag={<Pill tone={i === o.recommended ? 'good' : ''}>{f.total} of 12</Pill>}><p>{f.why}</p><Bars rows={Object.entries(PART_NAMES).map(([k, name]): [string, number] => [name, f.scores[k].points])} /><Facts rows={[['Against it', f.against], ['What to make', <Points items={f.make} />]]} />
      {f.limits.length > 0 && <Section title="Limits"><Facts rows={f.limits.map((l: any) => [l.what, l.url ? <>{l.limit} <Source url={l.url} read={l.read} /></> : <span className="muted">Not found</span>])} /></Section>}{f.rules.length > 0 && <Section title="Rules">{f.rules.map((r: any) => <div key={r.rule} className="mk-fact"><p>{r.rule}</p>{r.url && <Source url={r.url} read={r.read} />}</div>)}</Section>}</Card>)}
    {o.lost.length > 0 && <Section title="Why the others lost"><Facts rows={o.lost.map((l: any) => [`${l.format}, ${l.platform}`, l.why])} /></Section>}
  </>,
  'm-visuals': o => o.briefs.map((b: any) => <Card key={b.piece} title={b.title}><Facts rows={[['Shows', b.shows], ['Uses', b.uses], ['Size', b.size], ['Words on it', b.words], ['Alt text', b.alt]]} /></Card>),
  'm-publish': o => <><Gap text={o.gap} />{o.held.length > 0 && <Section title="Not ready yet"><Facts rows={o.held.map((h: any) => [h.title, h.why])} /></Section>}</>,
  'm-results': o => <><Gap text={o.gap} />{o.summary && <Lead>{o.summary}</Lead>}{o.lessons.length > 0 && <Section title="Learned about your viewers"><Points items={o.lessons.map((l: any) => l.corrected)} /></Section>}{o.retired.length > 0 && <Section title="Patterns that failed twice"><Tags items={o.retired} /></Section>}</>,
  'm-tests': o => <Gap text={o.gap} />,
  'm-replies': o => <>{o.asked.length > 0 && <Section title="What people asked for"><Bars rows={o.asked.map((a: any): [string, number] => [a.what, a.people])} /></Section>}{o.replies.map((r: any, i: number) => <Card key={i} title={r.about} tag={<Pill>{REPLY[r.kind]}</Pill>}>{r.draft && <CopyText text={r.draft} />}</Card>)}</>,
}
/** Steps that write pieces say what they left out. The pieces themselves stand below. */
export const Made = ({ o }: { o: any }) => <>{o.waits?.length > 0 && <Section title="Waits for a note from you"><Points tone="warn" items={o.waits} /></Section>}{o.refused?.length > 0 && <Section title="Left out, because it repeated somebody else"><Points tone="warn" items={o.refused.map((r: any) => typeof r === 'string' ? r : r.title ?? '')} /></Section>}<Gap text={o.gap} /></>

/** Text to take somewhere else by hand. */
export const CopyText = ({ text, copied }: { text: string; copied?: () => void }) => <div className="mk-copy"><p>{text}</p><button className="small" onClick={e => { const b = e.currentTarget; void navigator.clipboard.writeText(text).then(() => { copied?.(); b.dataset.done = '1'; setTimeout(() => delete b.dataset.done, 1500) }) }}><span>Copy</span></button></div>
