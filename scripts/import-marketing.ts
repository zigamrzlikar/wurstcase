/** Brings the marketing work of another tool into projects that are here already. It only adds, starts nothing and gives no answer for you.
 *  FACTORY_DATA=/path/to/data node scripts/import-marketing.ts work.json theirs=ours other=its-id [--write]
 *  Without --write it is a rehearsal: everything is worked out and nothing is kept. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { PLATFORMS } from '../server/marketing.ts'
import type { Desk, Piece, Viewer } from '../server/pieces-types.ts'
import type { Pain } from '../server/types.ts'

const FROM = 'the marketing factory', MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
export type Count = { source: number; added: number; there: number; held: string[] }
export type Counts = Record<string, Count>

const dayIn = (s = '') => /\d{4}-\d{2}-\d{2}/.exec(s)?.[0] ?? null
/** "17 Dec 2026", "about Dec 2025" or 2026-12-17, as a day. A month alone counts from its first day. */
export function dayOf(s = ''): string | null {
  const iso = dayIn(s); if (iso) return iso
  const m = /(?:(\d{1,2})\s+)?([A-Z][a-z]{2})[a-z]*\s+(\d{4})/.exec(s), n = m ? MONTHS.indexOf(m[2].toLowerCase()) : -1
  return m && n >= 0 ? `${m[3]}-${String(n + 1).padStart(2, '0')}-${(m[1] ?? '1').padStart(2, '0')}` : null
}
/** Only the day is known, so it is noon: that is the same day everywhere near. */
const at = (day: string) => Date.parse(`${day}T12:00:00Z`)
/** "Mon 4 Jan" has no year. It is the first such day after the plan was written. */
export function planned(when: string, after: string): string | null {
  const m = /(\d{1,2})\s+([A-Z][a-z]{2})/.exec(when), n = m ? MONTHS.indexOf(m[2].toLowerCase()) : -1
  if (!m || n < 0) return null
  const y = +after.slice(0, 4), d = (y: number) => `${y}-${String(n + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return d(y) >= after ? d(y) : d(y + 1)
}
/** The parts of a written document, by heading. */
export const sections = (text = ''): [string, string][] => text.split(/^## /m).slice(1).map(s => { const i = s.indexOf('\n'); return i < 0 ? [s.trim(), ''] : [s.slice(0, i).trim(), s.slice(i + 1).trim()] })
const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim())
export function table(text = ''): Record<string, string>[] {
  const rows = text.split('\n').filter(l => l.trim().startsWith('|')).map(cells), [head, , ...rest] = rows
  return head ? rest.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? '']))) : []
}
const linkIn = (s = '') => /\]\((https?:\/\/(?:[^()\s]|\([^()\s]*\))+)\)/.exec(s)?.[1] ?? null

const PARTS: [string, RegExp][] = [['format', /^format/i], ['hook', /^hook/i], ['structure', /^structure/i], ['tone', /^tone/i], ['language', /^language/i], ['voice', /^voice/i], ['intent', /^intent/i], ['audience', /^audience/i], ['triggers', /^triggers/i], ['proof', /^proof/i], ['look', /^visual/i], ['cta', /^(call to action|cta)/i], ['spread', /^distribution/i], ['why', /^why/i], ['notTransferable', /^not transferable/i], ['transferable', /^transferable/i]]
const PLAIN = new Set(['Format', 'Hook', 'Structure', 'Tone', 'Language', 'Voice', 'Intent', 'Audience', 'Audience and awareness', 'Triggers', 'Proof devices', 'Visual and audio', 'Call to action', 'CTA', 'Distribution mechanics', 'Why it works', 'Not transferable', 'Transferable'])
/** A label that says more than the name of its field, such as "inferred", stays behind the text. */
export function teardown(t: any) {
  const out: Record<string, string> = Object.fromEntries(PARTS.map(([k]) => [k, ''])), rest = [`${t.id} ${t.title}`]
  for (const line of String(t.body).split('\n').filter(Boolean)) {
    const m = /^- ([^:]+): (.*)$/.exec(line), key = m && PARTS.find(([, r]) => r.test(m[1]))?.[0]
    if (key) out[key] = [out[key], PLAIN.has(m![1]) ? m![2] : `${m![2]} [${m![1]}]`].filter(Boolean).join('\n'); else rest.push(line.replace(/^- /, ''))
  }
  const source = String(t.source ?? ''), named = PLATFORMS.includes(t.platform) ? source.split(' · ')[1] : ''
  return { ...out, hook: out.hook || t.title, url: t.url || null, account: named || source, platform: t.platform, times: null, of: null, read: /read (\d{4}-\d{2}-\d{2})/.exec(t.performance ?? '')?.[1] ?? null, whyChosen: rest.join('\n'), imported: { from: FROM, id: t.id, source } }
}

const SAYS: [RegExp, string][] = [[/\((own (words|code)|its own)/i, 'own'], [/\(data study/i, 'study'], [/\(vendor/i, 'vendor'], [/\(ours/i, 'ours']]
const FIT = { use: 'good', test: 'some', later: 'some', no: 'poor' } as const
const nameOf = (platform: string) => platform.startsWith('Google') ? 'Google' : platform
/** A profile that every project shares. A line without a named kind of source is shown without one. */
export function profile(p: any, fit: any) {
  const f = new Map<string, string>(p.fields), used = ['Shows a post to', 'Rewards', 'Punishes', 'Formats', 'Links', 'Pace']
  const line = (k: string) => { const says = f.get(k); return says ? { says, from: SAYS.find(([r]) => r.test(says))?.[1] ?? 'not named', url: null, read: null } : { says: '', from: null, url: null, read: null } }
  return { name: nameOf(p.name), shows: line(used[0]), rewards: line(used[1]), punishes: line(used[2]), formats: line(used[3]), links: line(used[4]), pace: line(used[5]), byHand: [...f].filter(([k]) => !used.includes(k)).map(([k, v]) => `${k}: ${v}`).join('\n'), fit, imported: { from: FROM, id: p.name } }
}

const STEPS: Record<string, string> = { 'Real words': 'm-words', Viewers: 'm-viewers', 'Platform check': 'm-platforms', 'Competitor watch': 'm-watch', Teardowns: 'm-teardown', 'Strategy check': 'm-strategy', Draft: 'm-drafts', 'Viewer reading': 'm-reading', 'Second look': 'm-doubt' }
const FILES: [string, string][] = [['brief', 'Brief'], ['market', 'Market'], ['inspiration', 'Teardowns and patterns'], ['strategy', 'Strategy'], ['audience', 'Real words and viewers'], ['platforms', 'Platforms'], ['watchlist', 'Watched accounts'], ['ideas', 'Idea list'], ['state', 'State, decisions and next steps'], ['raw', 'Raw material']]

/** Adds one project. The caller decides whether it is kept. */
export async function importProject(db: typeof import('../server/db.ts'), source: any, theirs: string, ours: string): Promise<Counts> {
  const { sql, desks, pieces, decisions, pains, runs, projects } = db, p = source.projects.find((x: any) => x.slug === theirs)
  if (!p) throw new Error(`The file has no project "${theirs}"`)
  if (!await projects.get(ours)) throw new Error(`There is no project "${ours}" here`)
  const made = dayIn(source.generated); if (!made) throw new Error('The file does not say when it was made')
  const counts: Counts = {}, before: any = await desks.get(ours), seen = new Set<string>(before.imported ?? [])
  /** Adds a record once. What was removed here since then stays removed. */
  const once = async (kind: string, id: string, taken: () => unknown, add: () => unknown) => {
    const c = counts[kind] ??= { source: 0, added: 0, there: 0, held: [] }, key = `${kind}:${id}`
    c.source++
    if (seen.has(key)) return void c.there++
    if (await taken()) return void c.held.push(id)
    await add(); seen.add(key); c.added++
  }
  const free = () => false, desk = (fn: (d: Desk) => void) => desks.change(ours, fn), next = (d: Desk) => ++d.last
  const mark = (id: string, day: string | null, more: object = {}) => ({ imported: { from: FROM, id, at: day, ...more } })
  const files: Record<string, string> = p.files, dated = (k: string) => dayIn(files[k]) ?? made
  const last = (kind: string, usual: string) => dayOf(p.workflow.steps.find((s: any) => STEPS[s.step] === kind)?.last) ?? usual
  const waiting: { kind: string; id: string; day: string; output: any }[] = []
  const report = (kind: string, id: string, day: string, output: any) => waiting.push({ kind, id, day, output })

  const brief = sections(files.brief), part = (r: RegExp) => brief.find(([h]) => r.test(h))?.[1] ?? '', named = [/^The product/, /^Audience/, /^Voice/, /^Open facts/]
  // The other tool proved its claims by hand and named no files, so none counts as proven here.
  if (brief.length) report('m-brief', 'brief', dated('brief'), { what: part(named[0]), forWhom: part(named[1]), instead: '', signups: '', voice: { tone: part(named[2]), use: [], avoid: [] }, claims: [], never: [], missing: part(named[3]).split('\n').filter(l => l.startsWith('- ')).map(l => l.slice(2)), more: Object.fromEntries(brief.filter(([h]) => !named.some(r => r.test(h)))) })

  // What people wrote. The words themselves were never kept, only where they are.
  const heard: Pain[] = p.audience.problems.map((c: any) => ({ id: c.id, title: c.title, who: c.fields.who ?? '', situation: c.fields['what happens'] ?? '', workaround: c.fields['what they do instead'] ?? '', test: c.fields['how to tell if a piece answers it'] ?? '', people: c.people,
    quotes: c.links.map((l: any) => ({ text: '(The words were not kept, only the link)', from: l.label, url: l.url, date: '', item: l.url })), ...mark(c.id, dated('audience'), { words: c.fields['words they use'], level: c.level }) }))
  for (const c of heard) await once('problems', c.id, () => pains.get(ours, c.id), () => sql.run('INSERT INTO pains (project_id, id, data) VALUES (?,?,?)', [ours, c.id, JSON.stringify(c)]))
  if (heard.length) report('m-words', 'words', last('m-words', dated('audience')), { summary: `Imported from ${FROM}. These are problems people described in public.`, read: 0, items: heard.reduce((n, c) => n + c.quotes.length, 0), refused: 0, complaints: heard, gap: null })

  const viewers: Viewer[] = p.audience.viewers.map((v: any) => ({ id: v.id, name: v.name, who: [v.label, v.fields['meets us on'] && `Meets us on: ${v.fields['meets us on']}`].filter(Boolean).join('. '), short: v.fields['in short'], platform: PLATFORMS.map(n => [n, (v.fields['meets us on'] ?? '').search(new RegExp(`\\b${n}\\b`))] as const).filter(x => x[1] >= 0).sort((a, b) => a[1] - b[1]).map(x => x[0]).join(', '), pains: v.problems, stops: v.fields['stops for'] ?? '', leaves: v.fields['leaves when'] ?? '', doubts: v.fields.doubts ?? '', acts: v.fields['acts when'] ?? '', patience: v.fields.patience, ...mark(v.id, dated('audience'), { level: v.level }) }))
  for (const v of viewers) await once('viewers', v.id, async () => (await desks.get(ours)).viewers.some(x => x.id === v.id), () => desk(d => { d.viewers.push(v) }))
  for (const [i, x] of p.audience.leftOut.entries()) await once('left out', `L${i + 1}`, async () => (await desks.get(ours)).leftOut.includes(x), () => desk(d => { d.leftOut.push(x) }))
  if (viewers.length) report('m-viewers', 'viewers', last('m-viewers', dated('audience')), { viewers, leftOut: p.audience.leftOut, care: p.audience.care, stayed: false })

  // Where to go, and what is known about each place.
  const fits = p.platformPlan.map((f: any) => ({ platform: nameOf(f.platform), fit: FIT[f.state as keyof typeof FIT] ?? 'open', viewers: f.viewers, make: f.make, pace: f.pace, signal: f.signal, why: `${f.why}${f.why ? ' ' : ''}[${f.fit}]`, read: at(dated('platforms')), ...mark(f.platform, dated('platforms'), { fit: f.fit }) }))
  for (const f of fits) await once('platform fits', f.imported.id, async () => (await desks.get(ours)).fits.some(x => x.platform === f.platform && x.fit !== 'open'), () => desk(d => { d.fits = [...d.fits.filter(x => x.platform !== f.platform), f] }))
  const known = source.platforms.map((x: any) => profile(x, fits.find((f: any) => f.platform === nameOf(x.name)) ?? null))
  if (known.length) report('m-platforms', 'platforms', last('m-platforms', dated('platforms')), { platforms: known, missing: [] })

  const rivals = table(sections(files.market).find(([h]) => h === 'Competitors')?.[1]), watchDay = last('m-watch', dated('market'))
  if (rivals.length) report('m-watch', 'rivals', watchDay, { first: true, changes: [], unreadable: [], now: rivals.map(r => { const all = Object.values(r); return { name: r.Player, price: r.Price, promise: r['Positioning line'], launched: '', url: linkIn(all.join(' ')), read: watchDay, imported: { from: FROM, ...r } } }) })

  // What others made, and what repeats in it.
  const tears = p.teardowns.map(teardown), tearDay = last('m-teardown', dated('inspiration'))
  if (tears.length) report('m-teardown', 'teardowns', tearDay, { teardowns: tears, patterns: [] })
  const nameOfPattern = new Map<string, string>()
  for (const c of p.patterns) {
    const id = c.Card.split(' ')[0], use = Object.keys(c).find(k => k.startsWith('Use for')), from: string[] = [...c['Seen in'].matchAll(/T-\d+/g)].map((m: any) => tears.find((t: any) => t.imported.id === m[0])?.account ?? m[0]), day = dayOf(c['Last seen']), n = Number(c.Score)
    nameOfPattern.set(id, c.Card)
    const accounts = from.length ? [...new Set(from)] : [c['Seen in']]
    await once('patterns', id, async () => (await desks.get(ours)).patterns.some(x => x.name === c.Card), () => desk(d => { d.patterns.push({ name: c.Card, mechanism: c.Mechanism, hook: c['Hook type'] ?? '', format: c.Format ?? '', times: c.Score && Number.isFinite(n) ? n : null, accounts, seen: accounts.length, lastSeen: at(day ?? tearDay), use: use && c[use], brand: c['Brand check'], ...mark(id, tearDay, { seenIn: c['Seen in'], lastSeen: c['Last seen'] ?? null, score: c.Score ?? null }) } as any) }))
  }

  for (const g of p.watchlist.platforms) for (const a of g.accounts) {
    const n = /^[\d,.]+/.exec(a.median)?.[0].replace(/,/g, ''), id = `${g.name}/${a.account}`
    // The file does not say how many posts the usual comes from, nor where the account is unless one of its posts was taken apart.
    await once('watched accounts', id, async () => (await desks.get(ours)).watch.some(w => w.name === a.account && w.platform === g.name), () => desk(d => { d.watch.push({ name: a.account, platform: g.name, url: tears.find((t: any) => t.platform === g.name && t.account.startsWith(a.account))?.url ?? '', why: a.why, format: a.format || null, median: n ? +n : null, posts: (n ? 'some' : 0) as number, read: a.read ? at(a.read) : 0, since: at(dated('watchlist')), newest: null, unreadable: null, ...mark(id, dated('watchlist'), { median: a.median, outlier: a.outlier }) } as any) }))
  }

  const ids = (s = '') => viewers.map(v => v.id).filter(id => new RegExp(`\\b${id}\\b`).test(s)), patternIn = (s = '') => nameOfPattern.get(/\bP\d+\b/.exec(s)?.[0] ?? '') ?? ''
  for (const [i, x] of p.ideas.seeds.entries()) await once('ideas', `S${i + 1}`, async () => (await desks.get(ours)).ideas.some(y => y.line === x.idea), () => desk(d => { d.ideas.push({ id: next(d), line: x.idea, viewer: ids(x.viewer)[0] ?? x.viewer, platform: x.platform, pattern: patternIn(x.pattern), only: x['only this project could say'], origin: x.from, proof: '' as any, own: false, links: [], say: null, asked: true, offered: 0, at: at(dated('ideas')), ...mark(`S${i + 1}`, dated('ideas'), x) } as any) }))

  // What still needs an answer. Nothing here has one, and nothing costs money.
  const planDay = dated('strategy'), plan = sections(files.strategy)
  if (p.positioning) {
    await once('strategy', 'strategy', free, () => desk(d => { d.proposals.push({ id: next(d), kind: 'strategy', title: `Marketing strategy of ${planDay}, imported`, detail: p.positioning, points: plan.filter(([h, t]) => t && h !== 'Run notes' && h !== 'Positioning'), budget: null, say: null, at: at(planDay), ...mark('strategy', planDay) } as any) }))
    report('m-strategy', 'strategy', last('m-strategy', planDay), { change: true, title: `Marketing strategy of ${planDay}`, detail: p.positioning, proposal: (await desks.get(ours)).proposals.find((x: any) => x.imported?.id === 'strategy')?.id ?? 0 })
  }
  const asked = sections(files.state).find(([h]) => h === 'Suggested decisions')?.[1], askedDay = dayIn(asked) ?? dated('state')
  for (const x of p.decisions) await once('open decisions', x.id, free, () => desk(d => { d.proposals.push({ id: next(d), kind: 'decision' as any, title: x.title, detail: x.suggestion, points: [['Why', x.why], ['Blocks', x.blocks], ['Step', x.step], ['Imported', `${x.id} from ${FROM}, written ${askedDay}`]], budget: null, say: x.status === 'yes' || x.status === 'no' ? x.status : null, at: at(askedDay), ...mark(x.id, askedDay, { status: x.status, more: x.more }) } as any) }))

  // The pieces, with everything somebody still has to confirm.
  const ofPiece = new Map<string, number>((await pieces.forProject(ours)).flatMap((x: any) => x.imported ? [[x.imported.id, x.id] as const] : []))
  for (const x of [...p.pieces].sort((a, b) => Number(a.isCampaign) - Number(b.isCampaign))) await once('pieces', x.id, () => ofPiece.has(x.id), async () => {
    const f = new Map<string, string>(x.fields), intro: string = p.batches.find((b: any) => b.batch === x.batch)?.intro ?? '', days = intro.match(/\d{4}-\d{2}-\d{2}/g) ?? [made], first = days[0], day = days[1] ?? first
    const read = p.readings.pieces[x.id], viewer = read?.meant[0] ?? f.get('Audience') ?? '', r = read?.rows.find((y: any) => y.viewer === viewer), [goal, measure] = (f.get('Goal and measure') ?? f.get('Goal') ?? '').split(/\s*Measure: /), format = f.get('Channel and format') ?? (x.isCampaign ? 'campaign brief' : '')
    const other = [...f].filter(([k]) => !['Channel and format', 'Goal and measure', 'Goal', 'Only this project could say', 'Evidence check', 'Production notes'].includes(k)).map(([k, v]) => `${k}: ${v}`)
    // Here a fact counts with a source and a day. These have neither, so they wait to be confirmed.
    const missing = [...x.needs, ...x.notes, ...(f.get('Evidence check') ? [`${f.get('Evidence check')} (no source with a date)`] : [])]
    const made_ = await pieces.insert({ projectId: ours, status: 'open', kind: 'post', title: x.title, platform: PLATFORMS.find(n => format.startsWith(n)) ?? 'its own channel', format, viewer, idea: null, from: null, proposal: null, pattern: patternIn(f.get('Built from')) || null,
      versions: [{ n: 1, openings: [], body: x.body, facts: [], missing, by: 'agent', why: `Imported from ${FROM}`, at: at(day) }], goal, measure, only: f.get('Only this project could say'), production: [f.get('Production notes'), ...other].filter(Boolean).join('\n'), visual: null,
      readings: r ? [{ version: 1, round: 1, stop: r.stops, stay: r.stays, believe: r.believes, act: r.acts, leaves: r.note, findings: [], at: at(day) }] : [], checked: null, voice: null, say: null, since: at(first), ready: null, posted: null, numbers: [], createdAt: at(first), ...mark(x.id, first, { status: x.status, batch: x.batch, fields: x.fields, readings: read ?? null, calendar: x.calendar }) } as Omit<Piece, 'id'>)
    ofPiece.set(x.id, made_.id)
    await decisions.add({ projectId: ours, who: 'Import', what: `Imported from ${FROM}, ${x.status}`, about: `${x.id} ${x.title}`, piece: made_.id, version: 1, note: `${x.id}, batch ${x.batch}. ${intro.split(/(?<=\.) /)[0]}`, at: at(day) })
  })
  for (const x of p.pieces.filter((x: any) => x.calendar.length)) await once('campaigns', x.id, free, () => desk(d => {
    const start = dayIn(p.batches.find((b: any) => b.batch === x.batch)?.intro) ?? made, days = x.calendar.map((c: any) => ({ ...c, day: planned(c.when, start) })), all = days.flatMap((c: any) => c.day ?? []).sort(), f = new Map<string, string>(x.fields)
    d.campaigns.push({ id: next(d), title: x.title, goal: f.get('Goal') ?? '', from: all[0] ?? '', to: all.at(-1) ?? '', budget: f.get('Budget') === 'none' ? '' : f.get('Budget') ?? '', pieces: days.flatMap((c: any) => ofPiece.has(c.piece) ? [{ id: ofPiece.get(c.piece)!, day: c.day ?? '' }] : []), at: at(start), ...mark(x.id, start, { calendar: x.calendar }) } as any)
  }))
  const inPieces = p.pieces.map((x: any) => ({ id: ofPiece.get(x.id), title: x.title })), batchDay = p.batches[0]?.intro.match(/\d{4}-\d{2}-\d{2}/g)?.at(-1) ?? made
  if (inPieces.length) {
    report('m-drafts', 'drafts', last('m-drafts', batchDay), { pieces: inPieces, refused: [], waits: [] })
    if (Object.keys(p.readings.pieces).length) { report('m-reading', 'readings', last('m-reading', batchDay), { pieces: inPieces.filter((x: any, i: number) => p.readings.pieces[p.pieces[i].id]) }); report('m-doubt', 'second look', last('m-doubt', batchDay), { pieces: inPieces.filter((x: any, i: number) => p.readings.pieces[p.pieces[i].id]) }) }
  }

  // What was settled before, oldest first, so the log stays in order.
  for (const [i, x] of [...p.state.decisions].reverse().entries()) await once('past decisions', `${p.state.decisions.length - i} ${x.slice(0, 10)}`, free, () => { const day = dayIn(x) ?? made; return decisions.add({ projectId: ours, who: 'Import', what: `Settled in ${FROM} on ${day}`, about: x.replace(/^\d{4}-\d{2}-\d{2}: /, ''), at: at(day) }) })

  // Every document word for word, so nothing is lost where there is no field for it.
  const doc = (id: string, title: string, day: string, text: string) => report('m-own', id, day, { wish: '', title: `${title}. Imported from ${FROM}, written ${day}`, text, points: [], missing: [] })
  for (const [k, title] of FILES) if (files[k]?.trim()) doc(`file ${k}`, title, dated(k), files[k])
  if (Object.keys(p.readings.pieces).length) doc('viewer readings', 'What every viewer said about each piece', batchDay, [...p.batches.map((b: any) => b.intro), ...Object.entries<any>(p.readings.pieces).map(([id, r]) => [`${id} ${p.pieces.find((x: any) => x.id === id)?.title ?? ''}`, `Meant for ${r.meant.join(', ')}`, ...r.rows.map((y: any) => `${y.viewer}: stops ${y.stops}, stays ${y.stays}, believes ${y.believes}, acts ${y.acts}. ${y.note}`), ...r.fixes.map((y: any) => `To fix: ${typeof y === 'string' ? y : JSON.stringify(y)}`)].join('\n')),
    ['First reading', ...p.readings.first.map((y: any) => Object.entries(y).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join('\n'))].join('\n'), ['Second look', ...p.readings.second].join('\n')].join('\n\n'))
  const stood = Object.entries<any>(p.flow ?? {}).map(([k, f]) => [`${k}: ${[f.state, f.stat, f.say].filter(Boolean).join(', ')}`, ...(f.items ?? []).map((y: any) => `- ${typeof y === 'string' ? y : JSON.stringify(y)}`)].join('\n'))
  if (stood.length) doc('stages', 'Where each stage stood', made, stood.join('\n\n'))
  // Tests were prepared and never started. They are kept with the step that plans tests, and all of them are one document as well.
  const tests: any[] = p.tests ?? []
  for (const t of tests) {
    const day = dayIn(t.text) ?? made
    await once('prepared tests', t.id, async () => (await desks.get(ours)).tests?.some(x => x.id === t.id), () => desk(d => { (d.tests ??= []).push({ id: t.id, title: t.title, waits: t.waits, text: t.text, at: at(day), imported: { from: FROM, id: t.id, at: day } }) }))
  }
  doc('contents', 'What came over', made, `Made on ${source.generated}. Every document is in the history of this step, word for word.\n\n${waiting.filter(w => w.kind === 'm-own').map(w => `${w.output.title}`).join('\n')}`)

  // The newest document is the one the page opens with, so it says where every test stands.
  if (tests.length) doc('tests', 'Prepared tests, none started', dayIn(tests.at(-1).text) ?? made, tests.map(t => [t.title, 'Prepared, not started. Waits for:', ...t.waits.map((x: string) => `- ${x}`)].join('\n')).join('\n\n') + '\n\nThe whole text of each test follows.\n\n' + tests.map(t => t.text).join('\n\n'))

  // Reports get their own days, so the plan knows when each step is due again.
  const own = new Set((await runs.forProject(ours, 100_000)).filter(r => !(r.params as any).imported).map(r => r.kind as string))
  for (const { kind, id, day, output } of waiting.map((w, i) => ({ ...w, i })).sort((a, b) => a.day.localeCompare(b.day) || a.i - b.i)) await once(kind === 'm-own' ? 'documents' : 'reports', id, () => kind !== 'm-own' && own.has(kind), async () => {
    const t = at(day), [r] = await sql.all("INSERT INTO runs (project_id, kind, status, trigger, params, created_at, started_at, finished_at, output, cost) VALUES (?,?,'done','import',?,?,?,?,?,0) RETURNING id", [ours, kind, JSON.stringify({ imported: { from: FROM, id, at: day } }), t, t, t, JSON.stringify(output)]) as any[]
    await sql.run('INSERT INTO events (run_id, ts, type, text) VALUES (?,?,?,?)', [r.id, t, 'step', `Imported from ${FROM}, written ${day}. No agent of this program worked on it.`])
  })
  await desk(d => { (d as any).imported = [...seen] })
  return counts
}

class Rehearsal extends Error {}
/** All projects or none. */
export async function importAll(source: any, pairs: [string, string][], write: boolean): Promise<Record<string, Counts>> {
  const db = await import('../server/db.ts'), out: Record<string, Counts> = {}
  try {
    await db.atomic(async () => {
      if (write && (await db.runs.active()).length) throw new Error('A job is running or waiting. Try again when it is done')
      for (const [theirs, ours] of pairs) out[ours] = await importProject(db, source, theirs, ours)
      if (!write) throw new Rehearsal()
    })
  } catch (e) { if (!(e instanceof Rehearsal)) throw e }
  return out
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), write = args.includes('--write'), [file, ...rest] = args.filter(a => a !== '--write'), pairs = rest.map(a => a.split('=') as [string, string])
  if (!file || !pairs.length || pairs.some(x => x.length !== 2 || !x[0] || !x[1]) || !process.env.FACTORY_DATA) { console.error('FACTORY_DATA=/path/to/data node scripts/import-marketing.ts work.json theirs=ours [--write]'); process.exit(1) }
  // A wrong folder would make a new, empty database.
  readFileSync(join(process.env.FACTORY_DATA, 'factory.db'))
  const out = await importAll(JSON.parse(readFileSync(file, 'utf8')), pairs, write)
  for (const [id, counts] of Object.entries(out)) { console.log(`\n${id}`); console.table(Object.fromEntries(Object.entries(counts).map(([k, c]) => [k, { 'in the file': c.source, added: c.added, 'there already': c.there, 'left alone': c.held.join(', ') }]))) }
  console.log(write ? '\nKept.' : '\nThis was a rehearsal, and nothing was kept. Add --write to keep it.')
}
