/** The rules of marketing that are calculated or checked, so that no agent can talk its way around them. No side effects, because the page uses them too. */
import type { IdeaState, MarketingStep, NodeState, Outcome, PieceState } from './marketing.ts'
import type { Desk, Fact as Claim, Idea, Landing, Market, Numbers, PaidDay, TestPlan, Piece, Reading, Version, Watched } from './pieces-types.ts'

export const DAY = 86_400_000
/** Posts an account needs before its median says something. */
export const ENOUGH_POSTS = 5
/** Times the usual from which a post counts as a signal, or a piece as a winner. */
export const OUTLIER = 3
export const ROUNDS = 2
/** Days without an answer after which a piece goes back to being an idea. */
export const PATIENCE = 14
/** After this a pattern has to be seen again. */
export const STALE = 42
/** So far above the usual that the usual itself has to be read again before anybody believes it. */
export const DOUBTFUL = 20
/** After this the usual of an account is read again. */
export const FRESH = 30
/** Days without a signal after which another account takes the place of this one. */
export const QUIET = 56

export const median = (all: number[]) => { const s = all.filter(Number.isFinite).sort((a, b) => a - b), m = s.length >> 1; return !s.length ? null : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
export const round = (n: number) => Math.round(n * 10) / 10

/** An ordinary public address, or null. */
export function address(raw: unknown): string | null {
  try {
    const u = new URL(String(raw ?? '').trim())
    return /^https?:$/.test(u.protocol) && !u.username && !u.port && /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(u.hostname) && !/\.(local|internal|localhost|test)$/i.test(u.hostname) ? u.href : null
  } catch { return null }
}
/** A day that has happened, as 2026-01-31, or null. */
export function day(raw: unknown, now = Date.now()): string | null {
  const d = /^\d{4}-\d{2}-\d{2}/.exec(String(raw ?? ''))?.[0], t = d ? Date.parse(`${d}T00:00:00Z`) : NaN
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === d && t <= now + DAY ? d! : null
}
export const today = (now = Date.now()) => new Date(now).toISOString().slice(0, 10)

/** Keeps a claim only with a source and a day. The rest is listed as missing, never filled in. */
export function sorted(claims: any[] = [], missing: any[] = [], now = Date.now()): { facts: Claim[]; missing: string[] } {
  const facts: Claim[] = [], gone = missing.map(String).filter(Boolean)
  for (const c of claims) { const url = address(c?.url) ?? (/^(code|note):\S/.test(c?.url ?? '') ? String(c.url) : null), read = day(c?.read, now); if (c?.claim && url && read) facts.push({ claim: String(c.claim), url, read }); else if (c?.claim) gone.push(`${c.claim} (no source with a date)`) }
  return { facts, missing: [...new Set(gone)] }
}

const words = (s: string) => s.toLowerCase().normalize('NFKC').replace(/[’‘]/g, "'").match(/[\p{L}\p{N}']+/gu) ?? []
/** Words in a row that make a line somebody else's. */
const RUN = 7
/** The first line that was taken over from somebody else's text, or null. Structure may be borrowed, wording may not. */
export function copied(text: string, others: string[]): string | null {
  const mine = words(text), seen = new Set(mine.slice(0, Math.max(0, mine.length - RUN + 1)).map((_, i) => mine.slice(i, i + RUN).join(' ')))
  for (const o of others) { const w = words(o); for (let i = 0; i + RUN <= w.length; i++) { const k = w.slice(i, i + RUN).join(' '); if (seen.has(k)) return k } }
  return null
}

const tag = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
/** The link of one piece, so that its visits can be told apart. Null while the public address is not known. */
export function tagged(base: string, p: Pick<Piece, 'id' | 'platform' | 'kind' | 'title'>): string | null {
  const at = address(base)
  if (!at) return null
  const u = new URL(at)
  for (const [k, v] of [['utm_source', tag(p.platform) || 'other'], ['utm_medium', p.kind === 'ad' ? 'paid' : 'organic'], ['utm_campaign', tag(p.title) || 'piece'], ['utm_content', `piece-${p.id}`]]) u.searchParams.set(k, v)
  return u.href
}

export const newest = (p: Pick<Piece, 'versions'>): Version => p.versions.at(-1)!
/** What stands in a text while something is still needed from you. */
const HOLE = /\[(?:needed|needs)\b[^\]]*\]/i
export const holes = (v: Pick<Version, 'body' | 'openings'>) => HOLE.test([v.body, ...v.openings.map(o => o.text)].join('\n'))
/** Something in it waits for you: a gap in the text, or a claim of the agent nobody could prove. Once you edited it, the words are yours. */
export const unproven = (v: Pick<Version, 'body' | 'openings' | 'missing' | 'by'>) => holes(v) || v.by === 'agent' && v.missing.length > 0
export const textOf = (v: Pick<Version, 'body' | 'openings'>, opening = 0) => [v.openings[opening]?.text, v.body].filter(Boolean).join('\n\n')
/** Your yes counts for the version you read, and only while that is the newest. */
export const approved = (p: Pick<Piece, 'say' | 'versions'>) => p.say?.say === 'yes' && p.say.version === newest(p).n
/** It still waits for your answer. */
export const isOpen = (p: Pick<Piece, 'say' | 'versions' | 'status'>) => p.status === 'open' && (!p.say || p.say.say === 'change')
/** Where a piece stands, from its records. */
export function stateOf(p: Pick<Piece, 'status' | 'posted' | 'handed' | 'say' | 'versions' | 'readings'>): PieceState {
  const v = newest(p), last = p.readings.findLast(r => r.version === v.n)
  return p.status !== 'open' ? p.status : p.posted ? 'published' : approved(p) ? p.handed?.version === v.n ? 'handed' : 'approved' : p.say?.say === 'change' && p.say.version === v.n ? 'changes' : !last ? 'drafted' : last.findings.some(f => f.stands === undefined) ? 'read' : 'waiting'
}
/** Where an idea stands. `drafted` says whether a piece was written from it that is still about. */
export const ideaState = (i: Pick<Idea, 'say' | 'asked' | 'offered' | 'back'>, drafted: boolean): IdeaState => i.say === 'no' ? 'dropped' : i.say === 'yes' ? drafted ? 'drafted' : 'picked' : i.back ? 'returned' : i.offered > 0 ? 'again' : 'offered'
/** What the viewer would do. The first no decides, because nobody acts on what they scrolled past. */
export const outcomeOf = (r: Pick<Reading, 'stop' | 'stay' | 'believe' | 'act'>): Outcome => r.stop === 'no' ? 'passes' : r.stay === 'no' ? 'leaves' : r.act === 'no' || r.believe === 'no' ? 'reads' : r.act === 'yes' && r.believe === 'yes' ? 'would' : 'might'
/** Viewer readings since you last asked for a change. */
export const readingsLeft = (p: Pick<Piece, 'readings' | 'since'>) => Math.max(0, ROUNDS - p.readings.filter(r => r.at >= p.since).length)

/** Each post against the usual of its own account. */
export function outliers(accounts: any[]) {
  return accounts.flatMap(a => {
    const posts = (a.posts ?? []).filter((p: any) => Number.isFinite(p.views) && p.views >= 0)
    return posts.flatMap((p: any) => {
      // Like is compared with like: the same format, and only posts that had a week to be seen.
      const same = posts.filter((x: any) => x !== p && x.format === p.format && x.weekOld).slice(0, 20), usual = median(same.map((x: any) => x.views))
      if (same.length < ENOUGH_POSTS || !usual) return []
      const { views, ...rest } = p
      const times = round(views / usual)
      return [{ ...rest, views, account: a.name, platform: a.platform, usual, of: same.length, times, ...(times > DOUBTFUL && { doubtful: true }) }]
    })
  }).filter(p => p.times >= OUTLIER).sort((a, b) => b.times - a.times)
}

/** The accounts that are followed, after another look at them. An account without a signal for eight weeks makes room for another one. */
export function watched(before: Watched[], accounts: any[], signals: any[], now = Date.now()): Watched[] {
  const same = (x: { name: string; platform: string }, y: { name: string; platform: string }) => x.name.toLowerCase() === y.name.toLowerCase() && x.platform.toLowerCase() === y.platform.toLowerCase(), out = before.map(w => ({ ...w }))
  for (const a of accounts) {
    const ripe = (a.posts ?? []).filter((p: any) => p.weekOld && Number.isFinite(p.views)), formats: string[] = ripe.map((p: any) => p.format), format = [...new Set(formats)].sort((x, y) => formats.filter(f => f === y).length - formats.filter(f => f === x).length)[0] ?? null
    const counted = ripe.filter((p: any) => p.format === format).slice(0, 20), hit = signals.filter(s => same({ name: s.account, platform: s.platform }, a)).sort((x, y) => String(y.date).localeCompare(String(x.date)))[0], old = out.find(w => same(w, a))
    const seen = { name: a.name, platform: a.platform, url: a.url, why: a.why || old?.why || '', format, median: counted.length >= ENOUGH_POSTS ? median(counted.map((p: any) => p.views)) : null, posts: counted.length, read: now, since: old?.since ?? now, newest: hit ? { url: hit.url, title: hit.title, times: hit.times, at: now } : old?.newest ?? null, unreadable: a.unreadable ?? null }
    if (old) Object.assign(old, seen); else out.push(seen)
  }
  return out.filter(w => now - (w.newest?.at ?? w.since) <= QUIET * DAY).slice(-60)
}
/** Two looks in a row without a signal, at least six days apart: the list itself has to change. */
export const tired = (looks: { at: number; signals: number }[]) => { const [a, b] = looks; return !!a && !!b && !a.signals && !b.signals && a.at - b.at >= 6 * DAY }

const main = (n: Numbers) => n.accounts ?? null, second = (n: Numbers) => n.saves === null && n.sends === null ? null : (n.saves ?? 0) + (n.sends ?? 0)
export interface Ranked { id: number; title: string; platform: string; hook: string | null; pattern: string | null; accounts: number | null; saved: number | null; views: number | null; times: number | null; by: 'accounts' | 'saved' | null }
/** Posted pieces from best to worst: accounts started, then saves and sends. Views are shown and never decide. */
export function rank(pieces: Piece[], patternOf: (p: Piece) => string | null = () => null): { rows: Ranked[]; enough: boolean; usual: { accounts: number | null; saved: number | null } } {
  const all = pieces.filter(p => p.posted && p.numbers.length).map(p => ({ p, n: p.numbers.at(-1)! })), of = (f: (n: Numbers) => number | null) => all.map(x => f(x.n)).filter(x => x !== null)
  const accounts = of(main), saved = of(second), usual = { accounts: accounts.length >= ENOUGH_POSTS ? median(accounts) : null, saved: saved.length >= ENOUGH_POSTS ? median(saved) : null }
  const rows = all.map(({ p, n }): Ranked => {
    const by = usual.accounts && main(n) !== null ? 'accounts' : usual.saved && second(n) !== null ? 'saved' : null
    return { id: p.id, title: p.title, platform: p.platform, hook: newest(p).openings[p.say?.opening ?? 0]?.type ?? null, pattern: patternOf(p), accounts: main(n), saved: second(n), views: n.views, times: by === 'accounts' ? round(main(n)! / usual.accounts!) : by === 'saved' ? round(second(n)! / usual.saved!) : null, by }
  }).sort((a, b) => (b.accounts ?? -1) - (a.accounts ?? -1) || (b.saved ?? -1) - (a.saved ?? -1))
  return { rows, enough: usual.accounts !== null || usual.saved !== null, usual }
}
export const winners = (rows: Ranked[]) => rows.filter(r => (r.times ?? 0) >= OUTLIER)
/** Pieces that earn three variations: at three times the usual, or the one of the last month that started the most accounts. */
export function earners(rows: Ranked[], all: Pick<Piece, 'id' | 'posted'>[], now = Date.now()): (Ranked & { why: string })[] {
  const recent = new Set(all.filter(p => p.posted && now - p.posted.at <= 30 * DAY).map(p => p.id)), month = rows.filter(r => recent.has(r.id) && r.accounts), best = rows.filter(r => recent.has(r.id)).length >= 3 && month.length ? month.reduce((a, b) => b.accounts! > a.accounts! ? b : a) : null
  return [...winners(rows).map(r => ({ ...r, why: `${r.times} times your usual` })), ...(best && (best.times ?? 0) < OUTLIER ? [{ ...best, why: `The most accounts of the last month, ${best.accounts}` }] : [])]
}
/** Below half of the usual, twice. */
export const retired = (rows: Ranked[]) => { const n = new Map<string, number>(); for (const r of rows) if (r.pattern && r.times !== null && r.times < 0.5) n.set(r.pattern, (n.get(r.pattern) ?? 0) + 1); return [...n].filter(x => x[1] >= 2).map(x => x[0]) }
/** Results for each kind of hook, only from posted pieces with numbers. */
export const byHook = (rows: Ranked[]) => [...new Set(rows.flatMap(r => r.hook ?? []))].map(hook => { const mine = rows.filter(r => r.hook === hook); return { hook, pieces: mine.length, accounts: median(mine.flatMap(r => r.accounts ?? [])), saved: median(mine.flatMap(r => r.saved ?? [])) } })

export const PARTS = ['goal', 'viewer', 'evidence', 'material', 'effort', 'cost'] as const
export const PART_NAMES: Record<typeof PARTS[number], string> = { goal: 'Fits the goal', viewer: 'Fits the viewer', evidence: 'Evidence', material: 'Material at hand', effort: 'Effort for one person', cost: 'Affordable' }
/** Adds the scores up and keeps the best three. Without a way to count sign-ups the answer is no paid ads yet. */
export function chooseFormats(o: any, budget: string, now = Date.now()) {
  const score = (f: any) => PARTS.reduce((n, k) => n + Math.max(0, Math.min(2, Math.round(Number(f.scores?.[k]?.points) || 0))), 0)
  const all = (o.formats ?? []).map((f: any) => ({ ...f, total: score(f), limits: (f.limits ?? []).map((l: any) => { const url = address(l.url), read = day(l.read, now); return url && read ? { what: l.what, limit: l.limit, url, read } : { what: l.what, limit: 'not found', url: null, read: null } }) })).sort((a: any, b: any) => b.total - a.total)
  const ready = o.measure?.state === 'yes', best = all[0]
  return { ...o, budget: budget.trim() || null, formats: all.slice(0, 3), lost: [...all.slice(3).map((f: any) => ({ format: f.format, platform: f.platform, total: f.total, why: f.against })), ...(o.lost ?? [])], recommended: ready && best?.total >= 7 ? 0 : null, notYet: ready && best?.total >= 7 ? null : !ready ? `No paid ads yet: sign-ups ${o.measure?.state === 'no' ? 'cannot be counted' : 'may not be countable'}. ${o.measure?.why ?? ''}`.trim() : 'No paid ads yet: no format scored high enough.' }
}

/** Seven signs of how full a market is, each worth 0, 1 or 2, and the values from which it is 1 and 2. For the ones that fall, fewer is worse. */
const FULL: Record<string, { name: string; at: [number, number]; falls?: boolean }> = {
  rivals: { name: 'Serious rivals', at: [3, 6] }, top3: { name: 'Share of ratings held by the top three, in percent', at: [50, 80.0001] }, newcomers: { name: 'Newcomers under two years in the top 100', at: [20, 10], falls: true },
  promise: { name: 'Rivals with the same promise', at: [4, 7] }, shared: { name: 'Complaints the top five share', at: [3, 1], falls: true }, giant: { name: 'A giant does it for free (0 no, 1 partly, 2 yes)', at: [1, 2] }, ads: { name: 'Rivals that run ads', at: [3, 7] },
}
export const FULLNESS = Object.fromEntries(Object.entries(FULL).map(([k, v]) => [k, v.name]))
/** How much room is left, 0 to 5. Null when fewer than five signs could be read. */
export function room(signs: Record<string, number | null | undefined>) {
  const read = Object.entries(FULL).flatMap(([k, f]) => { const v = signs[k]; return typeof v === 'number' && Number.isFinite(v) ? [{ key: k, name: f.name, value: v, points: f.falls ? v >= f.at[0] ? 0 : v >= f.at[1] ? 1 : 2 : v >= f.at[1] ? 2 : v >= f.at[0] ? 1 : 0 }] : [] })
  if (read.length < 5) return { read, sum: null, room: null }
  const sum = Math.round(read.reduce((n, r) => n + r.points, 0) * 14 / (read.length * 2))
  return { read, sum, room: sum <= 2 ? 5 : sum <= 4 ? 4 : sum <= 7 ? 3 : sum <= 9 ? 2 : sum <= 11 ? 1 : 0 }
}
/** What one paying customer costs, and whether a year brings that back. Shares are parts of one. */
export function customerCost(x: { kind?: string; install?: number | null; click?: number | null; signup?: number | null; paying?: number | null; year?: number | null }) {
  const cost = !x.paying ? null : x.kind === 'app' ? x.install ? x.install / x.paying : null : x.click && x.signup ? x.click / (x.signup * x.paying) : null, ratio = cost && x.year ? x.year / cost : null
  return { cost: cost && round(cost), ratio: ratio && Math.round(ratio * 100) / 100, says: ratio === null ? 'Not enough numbers to say' : ratio >= 1 ? 'Pays back within a year' : ratio >= 0.3 ? 'Only worth it to learn' : 'Too expensive' }
}
/** What a price is for. */
export const UNITS = { views: 'A thousand views', click: 'A click', install: 'An install', signup: 'A sign-up', post: 'One post by a creator', place: 'One place in a newsletter', month: 'A month' } as const
export interface ChannelPrice { channel: string; unit: keyof typeof UNITS; low: number; high: number; currency: string; where: string; fact: string }
/** The prices that name a fact, tidied. A price without one is not shown. */
export const channelPrices = (all: any[], facts: Set<string>): ChannelPrice[] => (all ?? []).flatMap(p => {
  const n = [p.low, p.high].filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0), currency = String(p.currency ?? '').trim().toUpperCase()
  return n.length && Math.max(...n) > 0 && facts.has(p.fact) && /^[A-Z]{3}$/.test(currency) && p.unit in UNITS ? [{ channel: String(p.channel), unit: p.unit, low: Math.min(...n), high: Math.max(...n), currency, where: String(p.where ?? ''), fact: p.fact }] : []
})
/** What one paying customer costs through one channel, by the shares of this market. Null where a price does not lead to a customer, or is in other money than the rest. */
export function throughChannel(p: ChannelPrice, x: { currency?: string | null; signup?: number | null; paying?: number | null }): { low: number; high: number } | null {
  const share = p.unit === 'click' ? (x.signup ?? 0) * (x.paying ?? 0) : p.unit === 'install' || p.unit === 'signup' ? x.paying ?? 0 : 0
  return share > 0 && p.currency === x.currency ? { low: round(p.low / share), high: round(p.high / share) } : null
}
const WEIGHTS = { pain: 20, money: 20, room: 20, reach: 20, fit: 10, direction: 10 } as const
export const SCORES: Record<keyof typeof WEIGHTS, string> = { pain: 'Pain', money: 'Money', room: 'Room', reach: 'Reach', fit: 'Fits the owner', direction: 'Direction of the market' }
export type Verdict = 'go' | 'narrow' | 'stop' | 'unknown'
export const MARKET: Record<Verdict, string> = { go: 'Go', narrow: 'Narrow it', stop: 'Stop', unknown: 'Not enough evidence' }
/** The score and the verdict, from the parts. */
export function verdict(parts: Partial<Record<keyof typeof WEIGHTS, number | null>>, o: { room: number | null; empty: boolean; repair: boolean }) {
  const p = Object.fromEntries(Object.keys(WEIGHTS).map(k => { const v = k === 'room' ? o.room : parts[k as 'pain']; return [k, typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(5, v)) : null] })) as Record<keyof typeof WEIGHTS, number | null>
  // Few rivals and nobody who pays is an empty market, not an open one.
  if (o.empty && p.money !== null) p.money = Math.min(1, p.money)
  if (Object.values(p).some(v => v === null)) return { parts: p, score: null, verdict: 'unknown' as Verdict }
  const score = Math.round(Object.entries(WEIGHTS).reduce((n, [k, w]) => n + p[k as 'pain']! / 5 * w, 0)), key = [p.money!, p.room!, p.reach!], least = Math.min(...key)
  const v: Verdict = score < 45 || least === 0 || (least < 2 && !o.repair) ? 'stop' : score >= 65 && least >= 2 ? 'go' : 'narrow'
  return { parts: p, score, verdict: v }
}

/** Days an ad has been running, only when the library says when it started. */
export const running = (start: unknown, now = Date.now()) => { const d = day(start, now); return d ? Math.max(0, Math.floor((now - Date.parse(`${d}T00:00:00Z`)) / DAY)) : null }
/** The public libraries, for one rival. No sign-in, and a puzzle means it cannot be read. */
export function libraries(name: string, url = ''): { library: 'Meta' | 'Google' | 'LinkedIn'; url: string | null }[] {
  const host = address(url) ? new URL(url).hostname.replace(/^www\./, '') : '', q = encodeURIComponent(name)
  return [{ library: 'Meta', url: `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=ALL&q=${q}&search_type=keyword_unordered` }, { library: 'Google', url: host ? `https://adstransparency.google.com/?region=anywhere&domain=${host}` : null }, { library: 'LinkedIn', url: `https://www.linkedin.com/ad-library/search?accountOwner=${q}` }]
}

export interface Pattern { /** How it could be used here, and whether it suits the brand. */ use?: string; brand?: string; name: string; mechanism: string; hook: string; format: string; times: number | null; accounts: string[]; seen: number; lastSeen: number; retired?: boolean }
export const isStale = (p: Pattern, now = Date.now()) => now - p.lastSeen > STALE * DAY
/** Proven only on two different accounts at three times their usual. */
export const isProven = (p: Pattern) => (p.times ?? 0) >= OUTLIER && p.accounts.length >= 2
/** Adds what was seen now to the patterns known before. One teardown makes no pattern. */
export function patterns(before: Pattern[], found: any[], teardowns: any[], now = Date.now()): Pattern[] {
  const out = before.map(p => ({ ...p }))
  for (const f of found) {
    const from = [...new Set<number>(f.teardowns ?? [])].flatMap(i => teardowns[i] ?? [])
    if (from.length < 2) continue
    const strong = from.filter(t => (t.times ?? 0) >= OUTLIER), old = out.find(p => p.name.toLowerCase() === String(f.name).toLowerCase())
    const now_ = { name: String(f.name), mechanism: String(f.mechanism), hook: String(f.hook), format: String(f.format), ...(f.use && { use: String(f.use) }), ...(f.brand && { brand: String(f.brand) }), times: median(from.flatMap(t => t.times ?? [])), accounts: [...new Set([...old?.accounts ?? [], ...strong.map(t => String(t.account))])], seen: (old?.seen ?? 0) + from.length, lastSeen: now }
    if (old) Object.assign(old, now_, { name: old.name }); else out.push(now_)
  }
  return out.slice(-60)
}

/** Where good markets are found. A wide look has to use at least three of them. */
export const DOORS = { young: 'Young winners', loud: 'Loud complaints', hand: 'Paid by hand today', change: 'A dated change', have: 'What you already have' } as const
export const ENOUGH_DOORS = 3
/** Days after which prices, and a yes to a market, have to be read again. */
export const OLD_PRICES = 90, OLD_MARKET = 60
export const aged = (m: Pick<Market, 'read' | 'verdict'>, now = Date.now()): string | null => !m.read ? null : now - m.read > OLD_PRICES * DAY ? `Its prices were read ${Math.floor((now - m.read) / DAY)} days ago. Read them again` : (m.verdict === 'go' || m.verdict === 'narrow') && now - m.read > OLD_MARKET * DAY ? `The verdict is ${Math.floor((now - m.read) / DAY)} days old. Look again before you build` : null

/** Scripts that count visits or sign-ups. A page with none of these may still count on its server, which only its owner knows. */
const COUNTERS: [string, RegExp][] = [['Plausible', /plausible\.io|data-domain=/i], ['Umami', /umami(\.is|\.js)|data-website-id=/i], ['PostHog', /posthog/i], ['Google tag', /googletagmanager\.com|gtag\(/i], ['Matomo', /matomo|_paq\b/i], ['Fathom', /usefathom/i], ['Simple Analytics', /simpleanalytics/i], ['Mixpanel', /mixpanel/i], ['Amplitude', /amplitude/i], ['Meta pixel', /connect\.facebook\.net|fbq\(/i], ['Cloudflare', /cloudflareinsights/i], ['Vercel', /_vercel\/insights/i], ['Segment', /cdn\.segment/i]]
export const counter = (html: string) => COUNTERS.find(([, re]) => re.test(html))?.[0] ?? null
/** What a visitor would read. */
export const readable = (html: string) => html.replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 12_000)
/** Why a piece cannot be got ready because of its page, or null. An ad needs the check; a post is only held when a check found something. */
export function pageStops(l: Landing | null | undefined, o: { ad: boolean; counted: boolean; version: number; link: string | null }): string | null {
  const now = l && l.version === o.version && l.link === o.link ? l : null
  if (!now) return o.ad ? 'Its page was not checked for this version. Run the Landing page check first' : null
  return now.status === null || now.status >= 400 ? `Its page does not open: ${now.problem ?? `it answers ${now.status}`}` : !now.tagKept ? 'The page drops the tag of the link, so its visits cannot be told apart' : !now.counts && !o.counted ? 'Nothing on the page counts sign-ups' : null
}

const sum = (all: (number | null)[]) => { const n = all.filter(x => x !== null); return n.length ? n.reduce((a, b) => a + b, 0) : null }
/** Days of one ad added up, with what one account cost. */
export function paidOf(days: PaidDay[]) { const t = { spend: sum(days.map(d => d.spend)), impressions: sum(days.map(d => d.impressions)), clicks: sum(days.map(d => d.clicks)), accounts: sum(days.map(d => d.accounts)) }; return { ...t, each: t.spend !== null && t.accounts ? Math.round(t.spend / t.accounts * 100) / 100 : null, rate: t.clicks !== null && t.impressions ? t.clicks / t.impressions : null } }
/** What the numbers fixed before the start say now. */
export function testSays(days: PaidDay[], t: TestPlan | undefined): { says: 'go' | 'stop' | 'between' | 'early'; why: string } | null {
  if (!t) return null
  const p = paidOf(days), spent = p.spend ?? 0
  // Money that brought nobody is judged by what the first account would cost at least.
  const each = p.each ?? (p.accounts === 0 ? spent : null)
  if (spent < t.after) return { says: 'early', why: `${spent} of ${t.after} spent` }
  if (each === null) return { says: 'early', why: 'No accounts were typed in' }
  return each <= t.go ? { says: 'go', why: `One account costs ${each}, and ${t.go} was the limit` } : each > t.stop || !p.accounts ? { says: 'stop', why: p.accounts ? `One account costs ${each}, above ${t.stop}` : `${spent} spent and no account` } : { says: 'between', why: `One account costs ${each}, between ${t.go} and ${t.stop}` }
}
/** People have seen it too often: clicks for each view fell by a third against its first days, with enough views in both to say so. */
export const ENOUGH_VIEWS = 1000
export function worn(days: PaidDay[]): { from: number; to: number } | null {
  const all = [...days].filter(d => d.impressions !== null && d.clicks !== null).sort((a, b) => a.day.localeCompare(b.day))
  if (all.length < 6) return null
  const a = paidOf(all.slice(0, 3)), b = paidOf(all.slice(-3))
  return a.impressions! >= ENOUGH_VIEWS && b.impressions! >= ENOUGH_VIEWS && a.rate && b.rate !== null && b.rate <= a.rate * 2 / 3 ? { from: a.rate, to: b.rate } : null
}
const HEADS: Record<string, RegExp> = { day: /^(day|date|reporting starts|datum)$/i, ad: /^(ad|ad name|piece|name|creative)$/i, spend: /^(spend|cost|amount spent.*|spent)$/i, impressions: /^(impressions|impr\.?)$/i, clicks: /^(clicks|link clicks)$/i, accounts: /^(accounts|sign-?ups?|conversions|results|registrations)$/i }
const cells = (line: string, by: string) => { const out: string[] = []; let now = '', q = false; for (let i = 0; i < line.length; i++) { const c = line[i]; if (c === '"') { if (q && line[i + 1] === '"') { now += '"'; i++ } else q = !q } else if (c === by && !q) { out.push(now); now = '' } else now += c } return [...out, now].map(x => x.trim()) }
/** Reads an export of an ad account. What it cannot read is listed, never guessed. */
export function readPaid(csv: string, all: Pick<Piece, 'id' | 'title' | 'kind'>[]): { rows: { piece: number; day: PaidDay }[]; unread: { line: number; why: string }[] } {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/), at = lines.findIndex(l => l.trim()), head = lines[at] ?? '', by = [';', '\t', ','].sort((x, y) => head.split(y).length - head.split(x).length)[0], names = cells(head, by), col = Object.fromEntries(Object.entries(HEADS).map(([k, re]) => [k, names.findIndex(n => re.test(n))]))
  if (col.day < 0 || col.ad < 0 || col.spend < 0) throw new Error('The first line needs the columns day, ad and spend. Impressions, clicks and accounts are read when they are there.')
  const rows: { piece: number; day: PaidDay }[] = [], unread: { line: number; why: string }[] = []
  lines.forEach((l, i) => {
    if (i <= at || !l.trim()) return
    const c = cells(l, by), get = (k: string) => col[k] < 0 ? '' : c[col[k]] ?? '', name = get('ad'), ads = all.filter(p => p.kind === 'ad'), called = ads.filter(p => p.title.toLowerCase() === name.toLowerCase()), piece = ads.find(p => String(p.id) === name || new RegExp(`\\bpiece-${p.id}\\b`).test(name)) ?? (called.length === 1 ? called[0] : undefined), when = day(get('day'))
    let bad = ''
    const n = (k: string) => { const raw = get(k).replace(/[^\d.,-]/g, ''); if (!/\d/.test(raw)) { if (/[^\s–—-]/.test(get(k))) bad = `"${get(k)}" is not a number`; return null } const cut = Math.max(raw.lastIndexOf('.'), raw.lastIndexOf(',')), seps = raw.replace(/[^.,]/g, ''), three = /^-?[1-9]\d{0,2}([.,])\d{3}(\1\d{3})*$/.test(raw); if (three && seps.length === 1 && k === 'spend') { bad = `"${get(k)}" can be read in two ways. Write it with two decimals`; return null } const part = cut >= 0 && !three, v = Number(part ? `${raw.slice(0, cut).replace(/[.,]/g, '')}.${raw.slice(cut + 1)}` : raw.replace(/[.,]/g, '')); if (!Number.isFinite(v) || v < 0) { bad = `"${get(k)}" is not a number`; return null } return v }
    const row = { day: when ?? '', spend: n('spend'), impressions: n('impressions'), clicks: n('clicks'), accounts: n('accounts') }
    const why = !when ? `"${get('day')}" is not a day like 2026-01-31` : !piece ? called.length > 1 ? `${called.length} ads are called "${name}". Use piece-${called[0].id} or the number of the right one` : `No ad here is called "${name}"` : bad
    if (why) unread.push({ line: i + 1, why }); else rows.push({ piece: piece!.id, day: row })
  })
  return { rows, unread }
}

/** Everything a step looked at and could not use, so that nothing disappears without a word. */
export function unreadOf(o: any): string[] {
  if (!o) return []
  return [
    ...(o.accounts ?? []).filter((a: any) => a.unreadable).map((a: any) => `${a.name}, ${a.platform}: ${a.unreadable}`), ...(o.looked ?? []).filter((l: any) => l.result === 'unreadable').map((l: any) => `${l.rival} in the ad library of ${l.library}: ${l.why ?? 'not readable'}`),
    ...(typeof o.refused === 'number' && o.refused ? [`${o.refused} left out, because they did not match their source or repeated somebody else`] : Array.isArray(o.refused) ? o.refused.map((r: any) => `${r.title}: repeats "${r.line}"`) : []),
    ...(Array.isArray(o.unread) ? o.unread : []), ...(Array.isArray(o.missing) ? o.missing.map((m: string) => `Without a source: ${m}`) : []), ...(o.gap ? [o.gap] : []),
  ].map(String)
}

/** What the records suggest you answer, and why. It is never more than a suggestion: nothing acts on it. */
export function suggest(p: Pick<Piece, 'versions' | 'readings' | 'checked' | 'since'>): { say: 'yes' | 'change' | 'drop'; why: string } | null {
  const v = newest(p), r = p.readings.findLast(r => r.version === v.n), wrong = p.checked?.version === v.n ? p.checked.claims.filter(c => c.result === 'wrong') : [], stood = r?.findings.filter(f => f.stands) ?? []
  if (wrong.length) return { say: 'change', why: `Wrong: ${wrong.map(c => c.claim).join('; ')}` }
  if (unproven(v)) return { say: 'change', why: 'Something is still needed from you' }
  if (!r) return null
  const o = outcomeOf(r)
  if (o === 'passes' || o === 'leaves') return readingsLeft(p) ? { say: 'change', why: r.leaves || 'The viewer does not stay' } : { say: 'drop', why: 'The viewer did not stay in two rounds' }
  if (stood.length) return { say: 'change', why: stood.map(f => f.what).join('; ') }
  return r.findings.some(f => f.stands === undefined) ? null : { say: 'yes', why: o === 'would' ? 'The viewer would act, and no fault stood' : o === 'might' ? 'The viewer might act, and no fault stood' : 'The viewer reads it to the end, and no fault stood' }
}

/** One thing marketing cannot go on with until you answer. */
export interface Waiting { what: 'pieces' | 'ideas' | 'proposals' | 'note' | 'question'; n: number; /** The first of them, in words. */ first: string | null }
/** What the marketing of one project waits for from you. A piece you asked to change waits for the factory, not for you. */
export function waitingFor(m: { desk: Pick<Desk, 'ideas' | 'proposals' | 'notes'>; pieces: Pick<Piece, 'say' | 'versions' | 'status' | 'posted' | 'idea'>[]; /** What your own step asks. */ question?: string | null }): Waiting[] {
  const pieces = m.pieces.filter(p => isOpen(p) && !p.posted && p.say?.say !== 'change'), ideas = m.desk.ideas.filter(i => i.asked), asks = m.desk.proposals.filter(p => !p.say)
  const note = !m.desk.notes.length && m.desk.ideas.some(i => i.say === 'yes' && i.own && !m.pieces.some(p => p.idea === i.id))
  return [
    ...pieces.length ? [{ what: 'pieces' as const, n: pieces.length, first: null }] : [],
    ...ideas.length ? [{ what: 'ideas' as const, n: ideas.length, first: null }] : [],
    ...asks.length ? [{ what: 'proposals' as const, n: asks.length, first: asks[0].title }] : [],
    ...note ? [{ what: 'note' as const, n: 1, first: null }] : [],
    ...m.question ? [{ what: 'question' as const, n: 1, first: m.question }] : [],
  ]
}
interface Around { words?: unknown[]; desk: Desk; pieces: Piece[]; last: Partial<Record<string, { status: string; finishedAt: number | null } | null>>; outputs: Partial<Record<string, { gist: string | null } | null>> }
/** Where a step stands for one project, and its number. Both come from what is recorded, so nobody can set them. */
export function nodeOf(id: MarketingStep['id'], m: Around): { state: NodeState; n: string | null } {
  const live = m.pieces.filter(p => p.status === 'open'), waits = live.filter(p => isOpen(p) && !p.posted), offered = m.desk.ideas.filter(i => i.asked).length, posted = m.pieces.filter(p => p.posted), asks = m.desk.proposals.filter(p => !p.say)
  const of = (n: number, one: string, more = `${one}s`) => n ? `${n} ${n === 1 ? one : more}` : null
  if (id === 'ideas') return { state: offered ? 'yours' : m.desk.ideas.some(i => i.say) ? 'done' : 'none', n: offered ? `${offered} to choose from` : of(m.desk.ideas.filter(i => i.say === 'yes').length, 'picked', 'picked') }
  if (id === 'pieces') return { state: waits.length ? 'yours' : m.pieces.some(p => p.say) ? 'done' : 'none', n: waits.length ? `${waits.length} waiting` : of(m.pieces.filter(p => p.say?.say === 'yes').length, 'approved', 'approved') }
  if (id === 'material') { const own = m.desk.ideas.some(i => i.say === 'yes' && i.own && !m.pieces.some(p => p.idea === i.id)); return { state: own && !m.desk.notes.length ? 'yours' : m.desk.notes.length ? 'done' : 'none', n: of(m.desk.notes.length, 'note') } }
  if (id === 'question') { const n = m.desk.notes.filter(n => n.asked).length; return { state: n ? 'done' : 'none', n: of(n, 'answer') } }
  const kinds: Partial<Record<string, string[]>> = { 'm-strategy': ['strategy'], 'm-adverts': ['ads'], 'm-promote': ['promote'], 'm-tests': ['message', 'creators', 'openings'], 'm-moments': ['share'] }, open = asks.filter(p => kinds[id]?.includes(p.kind)).length, r = m.last[id]
  const own: Partial<Record<string, string | null>> = { 'm-viewers': of(m.desk.viewers.length, 'viewer'), 'm-signals': of(m.desk.watch.length, 'account'), 'm-teardown': of(m.desk.patterns.filter(p => !p.retired).length, 'pattern'), 'm-publish': of(posted.length, 'posted', 'posted'), 'm-results': of(posted.filter(p => p.numbers.length || p.paid?.length).length, 'measured', 'measured'), 'm-market': of(m.desk.markets.filter(x => x.run).length, 'market'), 'm-hooks': of(m.desk.hooks.length, 'hook'), 'm-words': of(m.words?.length ?? 0, 'problem'),
    'm-platforms': of(m.desk.fits.filter(f => f.fit !== 'open').length, 'platform'), 'm-drafts': of(m.pieces.filter(p => p.kind === 'post').length, 'piece'), 'm-adverts': of(m.pieces.filter(p => p.kind === 'ad').length, 'ad'), 'm-visuals': of(m.pieces.filter(p => p.visual).length, 'brief'), 'm-reading': of(m.pieces.filter(p => p.readings.length).length, 'read', 'read'), 'm-facts': of(m.pieces.filter(p => p.checked).length, 'checked', 'checked'),
    'm-doubt': of(m.pieces.filter(p => p.readings.some(r => r.findings.some(f => f.stands !== undefined))).length, 'judged', 'judged'), 'm-voice': of(m.pieces.filter(p => p.voice).length, 'checked', 'checked'), 'm-landing': of(m.pieces.filter(p => p.landing).length, 'checked', 'checked'), 'm-policy': of(m.pieces.filter(p => p.policy).length, 'checked', 'checked') }
  // Prepared is not started, so it never counts as done.
  if (id === 'm-tests' && m.desk.tests?.length && !open && !['queued', 'running'].includes(r?.status ?? '')) return { state: 'yours', n: `${m.desk.tests.length} prepared, not started` }
  const n = open ? `${open} to answer` : own[id] ?? m.outputs[id]?.gist ?? null
  return { state: r && ['queued', 'running'].includes(r.status) ? 'going' : open ? 'yours' : m.outputs[id] || own[id] ? 'done' : r ? 'failed' : 'none', n }
}
