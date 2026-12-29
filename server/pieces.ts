/** Pieces of marketing and your answers about them. Every rule about what may go on stands here, so it holds whoever asks. */
import { atomic, decisions, desks, findings, pieces, projects, runs } from './db.ts'
import { FORMATS, HOOKS, PLATFORMS, type MarketingHold } from './marketing.ts'
import { address, approved, copied, DAY, holes, isOpen, newest, pageStops, PATIENCE, readPaid, tagged, textOf, unproven } from './marketing-rules.ts'
import { askedBy } from './people.ts'
import { RESEARCHED } from './told.ts'
import type { Campaign, Decision, Desk, Fact, Handover, Market, Numbers, Opening, Piece, Proposal, Version } from './pieces-types.ts'

const text = (v: unknown, most = 4000) => String(v ?? '').replace(/\r/g, '').trim().slice(0, most)
const found = async (id: number) => { const p = await pieces.get(id); if (!p) throw new Error('This piece no longer exists'); return p }
const live = async (id: number) => { const p = await found(id); if (p.status !== 'open') throw new Error(p.status === 'dropped' ? 'This piece was dropped' : 'This piece went back to the ideas'); return p }
/** Called after each answer of yours, so a workflow that waits for it can go on. */
let moved: (projectId: string) => Promise<void> = async () => {}
export const onAnswer = (fn: (projectId: string) => Promise<void>) => { moved = fn }
const next = (d: Desk) => ++d.last
/** Writes down what a person answered. Nothing here is ever changed or taken away. */
const log = (projectId: string, what: string, about: string, more: Pick<Decision, 'piece' | 'version' | 'note'> = {}) => decisions.add({ projectId, who: askedBy()?.name ?? 'You', what, about, at: Date.now(), ...more })

export type Draft = { openings: Opening[]; body: string; facts: Fact[]; missing: string[]; why?: string }
export type NewPiece = Pick<Piece, 'kind' | 'title' | 'platform' | 'format' | 'viewer'> & Partial<Pick<Piece, 'idea' | 'from' | 'proposal' | 'pattern' | 'goal' | 'measure' | 'only' | 'production'>> & { draft: Draft }
const version = (n: number, d: Draft, by: Version['by']): Version => ({ n, openings: d.openings, body: d.body, facts: d.facts, missing: d.missing, by, why: d.why ?? '', at: Date.now() })
export async function addPiece(projectId: string, p: NewPiece): Promise<Piece> {
  const { draft, ...rest } = p, now = Date.now()
  return await pieces.insert({ projectId, status: 'open', idea: null, from: null, proposal: null, pattern: null, ...rest, versions: [version(1, draft, 'agent')], visual: null, readings: [], checked: null, voice: null, say: null, since: now, ready: null, posted: null, numbers: [], createdAt: now })
}
/** A change makes a new version. It takes back your yes and everything that was prepared from it. */
export function addVersion(id: number, d: Draft, by: Version['by'], /** The version it was made from. */ from?: number): Promise<Piece> {
  return atomic(async () => {
    const p = await live(id)
    if (p.posted) throw new Error('This piece is posted already. Reuse it to write a new one.')
    if (from !== undefined && from !== newest(p).n) throw new Error('The piece was changed meanwhile, so this change was not saved')
    if (by === 'agent' && approved(p)) throw new Error('You approved this version meanwhile, so it stays as you read it')
    p.versions.push(version(newest(p).n + 1, d, by)); p.say = null; p.ready = null
    return await pieces.save(p)
  })
}
/** Your own edit. Facts stay with it, because they are about the claims and not about the wording. */
export function edit(id: number, b: any): Promise<Piece> {
  return atomic(async () => {
    const p = await live(id), old = newest(p), openings = Array.isArray(b.openings) ? old.openings.map((o, i) => ({ ...o, text: text(b.openings[i] ?? o.text, 1000) })) : old.openings, body = text(b.body ?? old.body, 20_000)
    if (!body && !openings.some(o => o.text)) throw new Error('The piece is empty')
    if (body === old.body && openings.every((o, i) => o.text === old.openings[i].text)) return p
    const now = await addVersion(id, { openings, body, facts: old.facts, missing: old.missing, why: 'You edited it' }, 'you', Number(b.version))
    await log(p.projectId, 'Edited', p.title, { piece: id, version: newest(now).n })
    return now
  })
}
/** Part of what you approve, so an agent cannot put a new one on an approved piece. */
export const setVisual = (id: number, visual: NonNullable<Piece['visual']>, from: number): Promise<Piece> => atomic(async () => { const p = await live(id); if (p.posted || approved(p) || newest(p).n !== from) return p; return await pieces.save({ ...p, visual, say: null, ready: null }) })
/** What a check found out. It changes no text and no answer. */
export const note = (id: number, patch: (p: Piece) => Partial<Pick<Piece, 'readings' | 'checked' | 'voice' | 'landing' | 'policy'>>): Promise<Piece> => atomic(async () => { const p = await found(id); return await pieces.save({ ...p, ...patch(p) }) })

/** Your answer about a piece. A yes names the version you read, and an older page cannot approve a newer text. */
export function say(id: number, b: any): Promise<Piece> {
  return atomic(async () => {
    const p = await live(id), v = newest(p), answer = b.say as 'yes' | 'change' | 'drop', said = text(b.note, 2000), opening = Number(b.opening ?? 0)
    if (!['yes', 'change', 'drop'].includes(answer)) throw new Error('That is not one of the answers')
    if (Number(b.version) !== v.n) throw new Error('The piece was changed since you opened it. Read the newest version first.')
    if (p.posted) throw new Error('This piece is posted already')
    if (answer === 'change' && !said) throw new Error('Say what should change')
    if (answer === 'yes' && holes(v)) throw new Error('Something in the text is still needed from you. Fill it in first.')
    if (answer === 'yes' && unproven(v)) throw new Error('It says something nobody could prove yet. Edit the text: add what is missing, or take it out.')
    if (answer === 'yes' && v.openings.length && !v.openings[opening]) throw new Error('Choose one of its openings')
    const now = Date.now()
    Object.assign(p, { say: { version: v.n, opening: v.openings[opening] ? opening : 0, say: answer, note: said, at: now }, ready: null, ...(answer === 'drop' && { status: 'dropped' }), ...(answer === 'change' && { since: now }) } satisfies Partial<Piece>)
    await pieces.save(p); await log(p.projectId, { yes: 'Approved', change: 'Asked for a change', drop: 'Dropped' }[answer], p.title, { piece: id, version: v.n, ...(said && { note: said }) }); await moved(p.projectId)
    return p
  })
}
/** The public address links lead to. */
export const addressOf = async (projectId: string) => { const own = (await desks.get(projectId)).address, p = await projects.get(projectId); return address(own) ?? address(p?.config.url) ?? '' }
/** Puts the approved text and its link together. It sends nothing: there is no code here that could. */
export function prepare(id: number): Promise<Piece> {
  return atomic(async () => {
    const p = await live(id), v = newest(p)
    if (!approved(p)) throw new Error('This version has no yes from you')
    if (p.proposal !== null) { const s = (await desks.get(p.projectId)).proposals.find(x => x.id === p.proposal); if (s?.say !== 'yes' || !s.budget) throw new Error('Its budget has no yes from you') }
    const link = tagged(await addressOf(p.projectId), p), why = pageStops(p.landing, { ad: p.kind === 'ad', counted: (await desks.get(p.projectId)).counted, version: v.n, link })
    if (why) throw new Error(why)
    return await pieces.save({ ...p, ready: { version: v.n, text: textOf(v, p.say!.opening), link, at: Date.now() } })
  })
}
/** You took the prepared text to post it. */
export function handed(id: number): Promise<Piece> {
  return atomic(async () => {
    const p = await live(id), v = newest(p)
    if (p.ready?.version !== v.n || !approved(p)) throw new Error('Prepare it first, after your yes')
    if (p.handed?.version === v.n || p.posted) return p
    await log(p.projectId, 'Took the text', p.title, { piece: id, version: v.n })
    return await pieces.save({ ...p, handed: { version: v.n, at: Date.now() } })
  })
}
/** You posted it by hand, and this is where. */
export function posted(id: number, b: any): Promise<Piece> {
  return atomic(async () => {
    const p = await live(id), url = address(b.url)
    if (!p.ready || p.ready.version !== newest(p).n || !approved(p)) throw new Error('Prepare it first, after your yes')
    if (!url) throw new Error('Paste the full address of the post')
    await log(p.projectId, 'Posted', p.title, { piece: id, version: newest(p).n, note: url })
    return await pieces.save({ ...p, posted: { url, at: p.posted?.at ?? Date.now() } })
  })
}
const count = (v: unknown) => { if (v === '' || v === null || v === undefined) return null; const n = Number(v); if (!Number.isFinite(n) || n < 0) throw new Error('Numbers only, or leave it empty'); return Math.round(n) }
export function numbers(id: number, b: any): Promise<Piece> {
  return atomic(async () => {
    const p = await found(id), n: Numbers = { accounts: count(b.accounts), saves: count(b.saves), sends: count(b.sends), views: count(b.views), at: Date.now() }
    if (!p.posted) throw new Error('Only a posted piece has results')
    if ([n.accounts, n.saves, n.sends, n.views].every(x => x === null)) throw new Error('Type at least one number')
    await log(p.projectId, 'Typed in results', p.title, { piece: id })
    return await pieces.save({ ...p, numbers: [...p.numbers, n].slice(-50) })
  })
}

/** Everybody else's wording that the factory saw, so that no text takes it over. */
export const refuseCopy = (draft: Pick<Draft, 'openings' | 'body'>, others: string[]) => copied([...draft.openings.map(o => o.text), draft.body].join('\n'), others)

/** New ideas, together with the ones that were left once. */
export const addIdeas = (projectId: string, all: Omit<Desk['ideas'][number], 'id' | 'say' | 'asked' | 'offered' | 'at'>[]) => desks.change(projectId, d => {
  const have = new Set(d.ideas.map(i => i.line.toLowerCase()))
  for (const i of d.ideas) if (!i.say && !i.asked && i.offered === 1) i.asked = true
  for (const i of all) if (!have.has(i.line.toLowerCase())) d.ideas.push({ ...i, id: next(d), say: null, asked: true, offered: 0, at: Date.now() })
  d.ideas = trimmed(d.ideas, i => i.say === null || i.asked || i.say === 'yes', 150)
})
/** The oldest go first, and what is still needed stays. */
const trimmed = <T,>(all: T[], keep: (x: T) => boolean, most: number) => { let over = all.length - most; return over <= 0 ? all : all.filter(x => keep(x) || over-- <= 0) }
/** You pick from what is in front of you. What you leave is offered once more, and then dropped. */
export function pickIdeas(projectId: string, ids: number[]): Promise<Desk> {
  return atomic(async () => {
    const said: [string, string][] = [], d = await desks.change(projectId, d => { for (const i of d.ideas) if (i.asked) { i.asked = false; i.back = false; i.offered++; if (ids.includes(i.id)) i.say = 'yes'; else if (i.offered > 1) i.say = 'no'; said.push([i.say === 'yes' ? 'Picked an idea' : i.say === 'no' ? 'Dropped an idea' : 'Left an idea', i.line]) } })
    for (const [what, line] of said) await log(projectId, what, line)
    await moved(projectId)
    return d
  })
}
/** Picked, and nothing written from it yet. */
export const toWrite = async (projectId: string) => { const used = new Set((await pieces.forProject(projectId)).filter(p => p.kind === 'post' && p.status !== 'returned').map(p => p.idea)); return (await desks.get(projectId)).ideas.filter(i => i.say === 'yes' && !used.has(i.id)) }
export const addHooks = (projectId: string, all: Omit<Desk['hooks'][number], 'id' | 'at'>[]) => desks.change(projectId, d => { d.hooks.push(...all.map(h => ({ ...h, id: next(d), at: Date.now() }))); d.hooks = d.hooks.slice(-400) })
export async function propose(projectId: string, all: Omit<Proposal, 'id' | 'say' | 'at'>[], /** Leaves those of its kind that still wait. */ beside = false): Promise<number[]> {
  const ids: number[] = []
  await desks.change(projectId, async d => {
    // A new proposal takes the place of one of its kind that nobody answered, unless pieces hang on it.
    const held = new Set((await pieces.forProject(projectId)).filter(p => p.status === 'open').map(p => p.proposal)), kinds = new Set(all.map(a => a.kind))
    if (!beside) d.proposals = d.proposals.filter(p => p.say || !kinds.has(p.kind) || held.has(p.id))
    for (const a of all) { const id = next(d); ids.push(id); d.proposals.push({ ...a, id, say: null, at: Date.now() }) }
    d.proposals = trimmed(d.proposals, p => !p.say || held.has(p.id), 100)
  })
  return ids
}
/** A yes to spending names the amount. Nothing is spent by it: you set the budget on the platform yourself. */
export function answerProposal(projectId: string, id: number, b: any): Promise<Desk> {
  return atomic(async () => {
    if (b.say !== 'yes' && b.say !== 'no') throw new Error('That is not one of the answers')
    const old = (await desks.get(projectId)).proposals.find(x => x.id === id)
    if (!old) throw new Error('This proposal no longer exists')
    if (old.say) throw new Error('You answered this already')
    const budget = old.budget === null ? null : text(b.budget ?? old.budget, 80)
    if (b.say === 'yes' && budget !== null && !/\d/.test(budget)) throw new Error('Type the budget first')
    // What counts as a success is settled before any money is spent, and stays as it was.
    const [go, stop, after] = ['go', 'stop', 'after'].map(k => Number(b.test?.[k])), measured = b.say === 'yes' && budget !== null
    if (measured && !([go, stop, after].every(x => Number.isFinite(x) && x > 0) && stop >= go)) throw new Error('Fix the numbers first: what one account may cost, from which cost it ends, and after how much spending that is judged')
    const d = await desks.change(projectId, d => { Object.assign(d.proposals.find(x => x.id === id)!, { say: b.say, budget, saidAt: Date.now(), ...(measured && { test: { go, stop, after } }) }) })
    await log(projectId, b.say === 'yes' ? 'Said yes' : 'Said no', old.title, budget && b.say === 'yes' ? { note: `Budget: ${budget}. One account may cost ${go}, and it ends above ${stop}, judged after ${after}` } : {})
    // A change to the product is work like any other from here on.
    if (old.kind === 'share' && b.say === 'yes') await findings.add(projectId, 0, [{ source: 'Share moments', kind: 'feature', title: old.title, detail: old.detail, evidence: 'Proposed by the share moments step. You said yes to it.', suggestion: old.points.map(([k, v]) => `${k}: ${v}`).join('\n'), severity: 'medium', effort: 'M' }])
    return d
  })
}

/** What you wrote yourself: your rules, the address, the goal, the budget, the market and pasted replies. */
export function write(projectId: string, b: any): Promise<Desk> {
  return atomic(async () => {
    if (typeof b.address === 'string' && b.address.trim() && !address(b.address)) throw new Error('This is not a public web address. It starts with https://')
    const was = (await desks.get(projectId)).address, d = await desks.change(projectId, d => {
      for (const [k, most] of [['address', 300], ['rules', 8000], ['budget', 80], ['goal', 300], ['market', 600], ['replies', 20_000], ['wish', 2000]] as const) if (typeof b[k] === 'string') d[k] = text(b[k], most)
      if (typeof b.counted === 'boolean') d.counted = b.counted
    })
    // A prepared link leads to the old address. The new page of an ad was not checked yet, so an ad has to be prepared again.
    if (d.address !== was) for (const p of await pieces.forProject(projectId)) if (p.ready && !p.posted) await pieces.save({ ...p, ready: p.kind === 'ad' ? null : { ...p.ready, link: tagged(await addressOf(projectId), p) } })
    return d
  })
}
export function addNote(projectId: string, raw: unknown): Promise<Desk> {
  return atomic(async () => {
    const said = text(raw, 8000)
    if (!said) throw new Error('Write a few words first')
    const d = await desks.change(projectId, d => { d.notes.push({ id: next(d), text: said, at: Date.now() }); d.notes = d.notes.slice(-60) })
    await moved(projectId)
    return d
  })
}
/** You answered a question. Later steps read it with your notes. */
export function answerQuestion(projectId: string, question: unknown, raw: unknown): Promise<Desk> {
  return atomic(async () => {
    const said = text(raw, 4000), q = text(question, 600)
    if (!said) throw new Error('Write your answer first')
    await log(projectId, 'Answered a question', q, { note: said })
    return await desks.change(projectId, d => { d.notes.push({ id: next(d), text: said, asked: q, at: Date.now() }); d.notes = d.notes.slice(-60) })
  })
}
/** Pieces that belong together, with days. It is a plan: nothing starts on its day. */
export function campaign(projectId: string, b: any): Promise<Desk> {
  return atomic(async () => {
    const id = Number(b.id) || 0, old = (await desks.get(projectId)).campaigns.find(c => c.id === id)
    if (id && !old) throw new Error('This campaign no longer exists')
    if (b.remove) { await log(projectId, 'Removed a campaign', old!.title); return await desks.change(projectId, d => { d.campaigns = d.campaigns.filter(c => c.id !== id) }) }
    const title = text(b.title, 120), days = (v: unknown) => { const s = text(v, 40), t = Date.parse(`${s}T00:00:00Z`); if (s && (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== s)) throw new Error('A day looks like 2026-01-31'); return s }
    const from = days(b.from), to = days(b.to), mine = new Set((await pieces.forProject(projectId)).map(p => p.id))
    if (!title) throw new Error('Give the campaign a name')
    if (from && to && to < from) throw new Error('It ends before it begins')
    const all = (Array.isArray(b.pieces) ? b.pieces : []).map((p: any) => ({ id: Number(p.id), day: days(p.day) })).filter((p: any) => mine.has(p.id)), c: Omit<Campaign, 'id'> = { title, goal: text(b.goal, 300), from, to, budget: text(b.budget, 80), pieces: all.slice(0, 60), at: old?.at ?? Date.now() }
    await log(projectId, old ? 'Changed a campaign' : 'Planned a campaign', title)
    return await desks.change(projectId, d => { if (old) d.campaigns = d.campaigns.map(x => x.id === id ? { ...c, id } : x); else d.campaigns = [...d.campaigns, { ...c, id: next(d) }].slice(-60) })
  })
}
const amount = (v: unknown) => { if (v === '' || v === null || v === undefined) return null; const n = Number(v); if (!Number.isFinite(n) || n < 0) throw new Error('Numbers only, or leave it empty'); return Math.round(n * 100) / 100 }
type Day = NonNullable<Piece['paid']>[number]
/** The same day again takes the place of the old one, and a number that is not there now leaves the one that was. */
const over = (was: Piece['paid'], days: Day[]): Day[] => { const all = new Map((was ?? []).map(d => [d.day, d])); for (const d of days) { const o = all.get(d.day); all.set(d.day, { day: d.day, spend: d.spend ?? o?.spend ?? null, impressions: d.impressions ?? o?.impressions ?? null, clicks: d.clicks ?? o?.clicks ?? null, accounts: d.accounts ?? o?.accounts ?? null }) } return [...all.values()].sort((x, y) => x.day.localeCompare(y.day)).slice(-400) }
/** One day of an ad, typed in. */
export function paid(id: number, b: any): Promise<Piece> {
  return atomic(async () => {
    const p = await found(id), day = String(b.day ?? ''), t = Date.parse(`${day}T00:00:00Z`)
    if (p.kind !== 'ad') throw new Error('Only an ad has paid results')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== day || t > Date.now() + DAY) throw new Error('Choose a day that has happened')
    const row = { day, spend: amount(b.spend), impressions: amount(b.impressions), clicks: amount(b.clicks), accounts: amount(b.accounts) }
    if ([row.spend, row.impressions, row.clicks, row.accounts].every(x => x === null)) throw new Error('Type at least one number')
    await log(p.projectId, 'Typed in ad results', p.title, { piece: id, note: day })
    return await pieces.save({ ...p, paid: over(p.paid, [row]) })
  })
}
/** An export of an ad account, pasted in. Rows of the same ad and day are added up. */
export function importPaid(projectId: string, csv: unknown): Promise<{ read: number; unread: { line: number; why: string }[] }> {
  return atomic(async () => {
    const all = await pieces.forProject(projectId), { rows, unread } = readPaid(String(csv ?? '').slice(0, 2_000_000), all), by = new Map<number, Map<string, NonNullable<Piece['paid']>[number]>>(), plus = (a: number | null, b: number | null) => a === null ? b : b === null ? a : Math.round((a + b) * 100) / 100
    for (const r of rows) { const days = by.get(r.piece) ?? by.set(r.piece, new Map()).get(r.piece)!, old = days.get(r.day.day); days.set(r.day.day, old ? { day: old.day, spend: plus(old.spend, r.day.spend), impressions: plus(old.impressions, r.day.impressions), clicks: plus(old.clicks, r.day.clicks), accounts: plus(old.accounts, r.day.accounts) } : r.day) }
    for (const [id, days] of by) { const p = all.find(x => x.id === id)!; await pieces.save({ ...p, paid: over(p.paid, [...days.values()]) }) }
    if (rows.length) await log(projectId, 'Brought in ad results', `${rows.length} ${rows.length === 1 ? 'row' : 'rows'} for ${by.size} ${by.size === 1 ? 'ad' : 'ads'}`)
    return { read: rows.length, unread }
  })
}

const blank = { door: null, pays: '', sign: '', url: null, kept: null, run: null, verdict: null, score: null, read: null, ideas: [] }
/** Markets keep their place, and the oldest that nobody researched goes first. */
export const addMarkets = (projectId: string, all: Partial<Market>[]): Promise<number[]> => { const ids: number[] = []; return desks.change(projectId, d => { for (const m of all) { const old = d.markets.find(x => !x.run && x.start === (m.start ?? 'nothing') && x.name.toLowerCase() === m.name!.toLowerCase()); if (old) { Object.assign(old, m); ids.push(old.id) } else { const id = next(d); ids.push(id); d.markets.push({ ...blank, start: 'nothing', idea: '', name: '', ...m, id, at: Date.now() }) } } d.markets = trimmed(d.markets, m => !!m.run || ids.includes(m.id), 80) }).then(() => ids) }
/** Begins with nothing, with a market or with an idea. Says which market to look at, or null for a wide look. */
export async function beginMarket(projectId: string, b: any): Promise<number | null> {
  if (b.market) { const m = (await desks.get(projectId)).markets.find(x => x.id === Number(b.market)); if (!m) throw new Error('This market is no longer here'); await log(projectId, m.run ? 'Had a market read again' : 'Picked a market', m.name); return m.id }
  if (b.start === 'nothing') { await log(projectId, 'Started a wide look at markets', ''); return null }
  const said = text(b.text, 600)
  if (b.start !== 'market' && b.start !== 'idea') throw new Error('That is not one of the ways to start')
  if (!said) throw new Error(b.start === 'idea' ? 'Write the idea in a sentence' : 'Write who would buy, and what')
  const [id] = await addMarkets(projectId, [{ name: said.slice(0, 160), start: b.start, idea: b.start === 'idea' ? said : '' }]); await log(projectId, b.start === 'idea' ? 'Had an idea researched' : 'Picked a market', said); return id
}
const ideaOf = (d: Desk, market: number, n: number) => { const m = d.markets.find(x => x.id === market), i = m?.ideas.find(x => x.n === n); if (!m || !i) throw new Error('This idea is no longer here'); return { m, i } }
export const sayIdea = (projectId: string, b: any): Promise<Desk> => atomic(async () => {
  if (b.say !== 'yes' && b.say !== 'no') throw new Error('That is not one of the answers')
  const { m, i } = ideaOf(await desks.get(projectId), Number(b.market), Number(b.n))
  if (i.handed) throw new Error('This idea was handed over already')
  if (b.say === 'yes' && i.verdict !== 'go' && i.verdict !== 'narrow') throw new Error('The verdict does not support this idea')
  await log(projectId, b.say === 'yes' ? 'Said yes to an idea' : 'Said no to an idea', i.title, { note: m.name })
  return await desks.change(projectId, d => { ideaOf(d, m.id, i.n).i.say = b.say })
})
/** Gives the five documents to a project that exists. Its own text is never replaced, and the marketing plan still waits for a yes there. */
export const handOver = (projectId: string, b: any): Promise<Desk> => atomic(async () => {
  const { m, i } = ideaOf(await desks.get(projectId), Number(b.market), Number(b.n)), to = await projects.get(String(b.project ?? '')), docs = m.run ? (await runs.get(m.run))?.output?.documents as Handover['documents'] | null : null
  if (i.say !== 'yes') throw new Error('Say yes to this idea first')
  if (i.handed) throw new Error('This idea was handed over already')
  if (!to) throw new Error('Choose the project that takes it over')
  if (i.best && !docs) throw new Error('This research wrote no documents. Turn them on in the step and have the market researched again')
  if (!i.best || !docs) throw new Error('The documents were written for another idea. Have this one researched by itself first')
  const now = Date.now()
  await desks.change(to.id, d => { if (d.handover) throw new Error(`${to.name} took over another idea already`); d.handover = { market: m.name, idea: i.title, from: projectId, at: now, documents: docs } })
  if (!to.config.idea.trim()) await projects.update(to.id, { config: { idea: `${RESEARCHED}\n${docs.brief}`.slice(0, 4000) } })
  await propose(to.id, [{ kind: 'strategy', title: `Marketing plan for ${i.title}`, detail: docs.marketing, points: [['From', `Market research about ${m.name}`]], budget: null }], true)
  await findings.add(to.id, 0, docs.build.phases.flatMap(p => p.tasks.map(t => ({ source: 'Market research', kind: 'feature' as const, title: t.title, detail: t.detail, evidence: `Phase "${p.name}" of the build plan for ${i.title}`, suggestion: `Done when: ${t.done}`, severity: t.priority as 'high', effort: t.effort as 'S' }))))
  await log(projectId, 'Handed an idea over', i.title, { note: to.name }); await log(to.id, 'Took over an idea', i.title, { note: m.name })
  return await desks.change(projectId, d => { ideaOf(d, m.id, i.n).i.handed = { project: to.id, name: to.name, at: now } })
})
export const dropNote = (projectId: string, id: number) => desks.change(projectId, d => { d.notes = d.notes.filter(n => n.id !== id) })

/** What a waiting step still needs from you. Nothing left means that it can go on. */
export async function openFor(projectId: string, hold: MarketingHold, now = Date.now()): Promise<number> {
  if (hold === 'ideas') return (await desks.get(projectId)).ideas.filter(i => i.asked).length
  // Only your answer ends a question.
  if (hold === 'question') return 1
  if (hold === 'pieces') return (await pieces.forProject(projectId)).filter(isOpen).length
  return (await desks.get(projectId)).notes.some(n => now - n.at < 7 * DAY) ? 0 : 1
}
/** Pieces nobody answered for two weeks go back to the ideas, where they can be picked once more. An imported piece has no idea to go back to, so it keeps waiting. */
export async function returnOld(now = Date.now()): Promise<string[]> {
  const touched: string[] = []
  for (const p of await projects.all()) await atomic(async () => {
    const old = (await pieces.forProject(p.id)).filter(x => x.status === 'open' && !x.imported && !x.say && !x.posted && now - newest(x).at >= PATIENCE * DAY)
    if (!old.length) return
    for (const x of old) {
      await pieces.save({ ...x, status: 'returned' })
      if (x.idea) await desks.change(p.id, d => { const i = d.ideas.find(i => i.id === x.idea); if (i) Object.assign(i, { say: null, asked: true, offered: 1, back: true }) })
    }
    touched.push(p.id)
    await moved(p.id)
  })
  return touched
}
/** Names an agent may only choose from. */
export const known = { hook: Object.keys(HOOKS), platform: PLATFORMS, format: Object.keys(FORMATS) }
