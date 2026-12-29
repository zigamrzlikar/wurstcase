/**
 * The marketing jobs. Agents here read pages and return text. None of them gets a way to publish, send, schedule or pay,
 * and whatever a rule decides is decided in marketing-rules.ts and pieces.ts after the agent has answered.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runAgent, type AgentJob } from './agents/index.ts'
import { DATA_DIR, program } from './config.ts'
import { desks, pains, pieces, projects, runs } from './db.ts'
import { ENOUGH_PEOPLE } from './evidence.ts'
import { FITS, HOOKS, PLATFORMS, PROFILES, PROOFS, type HookType, type MarketingKind } from './marketing.ts'
import { fill, PROMPTS, type PromptName } from './marketing-prompts.ts'
import { address, approved, byHook, channelPrices, chooseFormats, counter, customerCost, day, DAY, DOORS, earners, ENOUGH_DOORS, FULLNESS, isProven, isStale, libraries, newest, outliers, OUTLIER, pageStops, patterns, rank, readable, readingsLeft, retired, room, running, sorted, tagged, textOf, tired, today, UNITS, verdict, watched, winners } from './marketing-rules.ts'
import { land } from './landing.ts'
import { onThisComputer } from './scope.ts'
import { addHooks, addIdeas, addMarkets, addPiece, addressOf, addVersion, note, prepare, propose, refuseCopy, setVisual, toWrite, type Draft } from './pieces.ts'
import type { Fit, Idea, Landing, Market, Opening, Piece, Policy, Viewer } from './pieces-types.ts'
import { kept, sayOf, type Named } from './rivals.ts'
import { checkQuotes, emptyDir, latest, list, need, obj, oneOf, reader, setting, str, VOICE, type Ctx, type StageResult } from './stages.ts'
import { slug } from './knowledge.ts'
import { web } from './told.ts'
import type { Item } from './complaints-mcp.ts'
import { mapEach } from './each.ts'

type Stage = (c: Ctx) => Promise<StageResult>
const say = (description: string) => ({ type: 'string', description }), some = (items: object, max: number, min = 1) => ({ ...list(items, max), minItems: min })
const num = (description = '') => ({ type: ['number', 'null'], ...(description && { description }) }), maybe = (description: string) => ({ type: ['string', 'null'], description })
const WEB: AgentJob['tools'] = ['WebSearch', 'WebFetch'], hookType = oneOf(...Object.keys(HOOKS)), json = (x: unknown) => JSON.stringify(x, null, 1)

/** One question to one agent. Every call is a new one that knows nothing of the others. */
async function ask(c: Ctx, name: PromptName, x: Record<string, string>, schema: object, more: Partial<AgentJob> = {}): Promise<{ output: any; cost: number }> {
  const { system, text } = fill(PROMPTS[name], { today: today(), ...x })
  return await runAgent<any>({ cwd: emptyDir(), tools: [], signal: c.signal, onEvent: c.log, ...more, system: `${system}\n${VOICE}`, schema, prompt: text })
}

/* What the steps know from each other. Anything that began on a public page is marked as data. */
const deskOf = (c: Ctx) => desks.get(c.project.id)
const briefOf = async (c: Ctx) => { const b = await latest(c.project, 'm-brief'), a = await latest(c.project, 'analyse'); return b ? json(b) : a ? `No brief yet. From the code analysis:\n${json({ what: a.oneLiner, audience: a.audience, features: a.features })}` : '' }
const viewersOf = async (c: Ctx) => json((await deskOf(c)).viewers)
const viewerOf = async (c: Ctx, p: { viewer: string }) => { const v = (await deskOf(c)).viewers.find(v => v.id === p.viewer || v.name === p.viewer); return v ? json(v) : p.viewer }
const painsOf = async (c: Ctx) => (await pains.forProject(c.project.id)).filter(p => p.people >= ENOUGH_PEOPLE)
const wordsOf = async (c: Ctx) => web('reviews, comments and replies', [...(await painsOf(c)).map(p => `[${p.id}] ${p.title} (${p.people} people). ${p.situation}`), ...((await latest(c.project, 'm-replies'))?.asked ?? []).filter((a: any) => a.people >= ENOUGH_PEOPLE).map((a: any) => `(${a.people} people who replied to a post of ours) ${a.what}`)].join('\n'))
const platformsOf = async (c: Ctx) => { const o = await latest(c.project, 'm-platforms'); return o ? web('pages about platforms', json(o.platforms)) : '' }
const adsOf = async (c: Ctx) => { const o = await latest(c.project, 'm-ads'); return o ? web('public ad libraries', json({ repeated: o.repeated, formats: o.formats, gaps: o.gaps, ads: o.ads.slice(0, 40).map((a: any) => ({ advertiser: a.advertiser, format: a.format, hook: a.hook, promise: a.promise, days: a.days })) })) : '' }
const signalsOf = async (c: Ctx) => { const o = await latest(c.project, 'm-signals'); return o?.signals.length ? web('public posts', json(o.signals.map(({ url, title, account, platform, format, times, about }: any) => ({ url, title, account, platform, format, times, about })))) : '' }
const patternsOf = async (c: Ctx) => { const all = (await deskOf(c)).patterns.filter(p => !p.retired && !isStale(p)); return all.length ? web('patterns seen in public posts', json(all.map(p => ({ ...p, lastSeen: today(p.lastSeen), proven: isProven(p) })))) : '' }
const strategyOf = async (c: Ctx) => { const s = (await deskOf(c)).proposals.filter(p => p.kind === 'strategy' && p.say === 'yes').at(-1); return s ? json({ title: s.title, detail: s.detail, points: s.points }) : '' }
const notesOf = async (c: Ctx) => (await deskOf(c)).notes.slice(-12).map(n => `[note:${n.id}] ${today(n.at)}: ${n.asked ? `Asked "${n.asked}", the owner said: ` : ''}${n.text}`).join('\n\n')
const ranking = async (c: Ctx) => rank(await pieces.forProject(c.project.id), p => p.pattern)
const resultsOf = async (c: Ctx) => { const r = await ranking(c); return r.rows.length ? json({ enoughToCompare: r.enough, pieces: r.rows, kindsOfHook: byHook(r.rows) }) : '' }
const picked = (ideas: Idea[]) => web('ideas, some of them from public pages', ideas.map(i => json({ idea: i.id, line: i.line, viewer: i.viewer, platform: i.platform, pattern: i.pattern, onlyWeCanSay: i.only, origin: i.origin, own: i.own })).join('\n'))
/** Competitors you kept and those that were found, without the ones you rejected. */
async function rivalsOf(c: Ctx, include = '', most = 8): Promise<Named[]> {
  const mine = kept(c.project.config.rivals, include), out: Named[] = [...mine]
  for (const r of (await latest(c.project, 'competitors'))?.competitors ?? []) if (sayOf(c.project.config.rivals, r) !== 'out' && !out.some(x => x.name.toLowerCase() === r.name.toLowerCase())) out.push({ name: r.name, url: r.url })
  if (!out.length) throw new Error('There are no competitors yet. Run the Competitors step, or name them in the settings of this step.')
  return out.slice(0, Math.max(most, mine.length))
}
const rivalsText = (all: Named[]) => web('competitor research', all.map(r => `${r.name}${r.url ? ` (${r.url})` : ''}`).join('\n'))

/** Facts a text may lean on, each under a key. An agent names a key and never an address, so no source can be made up. */
async function refs(c: Ctx): Promise<Map<string, { says: string; url: string; read: string; outside: boolean }>> {
  const out = new Map<string, { says: string; url: string; read: string; outside: boolean }>()
  for (const p of await painsOf(c)) { const q = p.quotes[0]; if (address(q?.url)) out.set(`words:${p.id}`, { says: `${p.people} people wrote about this: ${p.title}. ${p.situation}`, url: q.url, read: day(q.date) ?? today(), outside: true }) }
  const b = await runs.latest(c.project.id, 'm-brief', { status: 'done' })
  b?.output.claims.forEach((x: any, i: number) => out.set(`claim:${i + 1}`, { says: x.claim, url: `code:${x.file}`, read: today(b.finishedAt ?? b.createdAt), outside: false }))
  for (const n of (await deskOf(c)).notes) out.set(`note:${n.id}`, { says: n.text.slice(0, 300), url: `note:${n.id}`, read: today(n.at), outside: false })
  for (const r of (await latest(c.project, 'm-watch'))?.now ?? []) out.set(`rival:${slug(r.name)}`, { says: `${r.name}. Price: ${r.price}. Promise: ${r.promise}`, url: r.url, read: r.read, outside: true })
  return out
}
const refsText = (all: Awaited<ReturnType<typeof refs>>) => web('facts, some of them from public pages', [...all].map(([k, r]) => `[${k}] ${r.says} (${r.read})`).join('\n'))
const key = (s: unknown) => String(s ?? '').replace(/[[\]\s]/g, '')

const DRAFT = { openings: some(obj({ type: hookType, text: str }), 3, 1), body: say('Everything after the opening'), claims: list(obj({ claim: say('The claim as it stands in the text'), key: say('The key of the fact, or empty') }), 14), missing: list(str, 8) }
/** Turns what an agent wrote into a version: sources looked up from their keys, and openings that differ in kind. */
async function draftOf(c: Ctx, o: any, why = ''): Promise<Draft> {
  const known = await refs(c), seen = new Set<string>()
  const { facts, missing } = sorted(o.claims.map((x: any) => { const r = known.get(key(x.key)); return { claim: x.claim, url: r?.url, read: r?.read } }), o.missing)
  // Keys are for the factory. A reader never sees them.
  const clean = (s: string) => s.replace(/\s*\[(?:words|claim|note|rival):[^\]]*\]/g, '').trim()
  return { openings: o.openings.filter((x: Opening) => !seen.has(x.type) && seen.add(x.type)).map((x: Opening) => ({ type: x.type, text: clean(x.text) })), body: clean(o.body), facts, missing, why }
}
/** Texts of others that a piece must not repeat. */
const others = async (c: Ctx) => [...(await pains.forProject(c.project.id)).flatMap(p => p.quotes.map(q => q.text)), ...((await latest(c.project, 'm-signals'))?.signals ?? []).map((s: any) => String(s.title)), ...((await latest(c.project, 'm-ads'))?.ads ?? []).flatMap((a: any) => [a.hook, a.promise, a.offer].filter(Boolean).map(String))]
/** Keeps the pieces that are written in our own words. */
async function ours<T extends { draft: Draft; title: string }>(c: Ctx, all: T[]) {
  const theirs = await others(c), refused: { title: string; line: string }[] = []
  const good = all.filter(p => { const line = refuseCopy(p.draft, theirs); if (line) { refused.push({ title: p.title, line }); c.log('blocked', `Left out "${p.title}": it repeats somebody else's words`) } return !line })
  return { good, refused }
}
const open = async (c: Ctx) => (await pieces.forProject(c.project.id)).filter(p => p.status === 'open' && !p.posted), whole = (p: Piece) => `For ${p.platform}, as ${p.format}.\n\nOpenings:\n${newest(p).openings.map((o, i) => `${i + 1}. ${o.text}`).join('\n')}\n\nText:\n${newest(p).body}`
const withFacts = (p: Piece) => `${whole(p)}\n\nFacts in it:\n${newest(p).facts.map(f => `- ${f.claim} (${f.url}, ${f.read})`).join('\n') || 'None.'}`
const nothing = (text: string): StageResult => ({ output: { nothing: text }, cost: 0 })

/* Discovery */
const brief: Stage = async c => {
  const a = await need(c.project, 'analyse', 'The analysis')
  const { output, cost } = await ask(c, 'brief', { rules: (await deskOf(c)).rules, product: json(a) }, obj({
    what: str, forWhom: str, instead: say('What people use today'), claims: list(obj({ claim: str, file: say('Path of the file that proves it') }), 14), missing: list(str, 8),
    voice: obj({ tone: str, use: list(str, 12), avoid: list(str, 12) }), never: list(str, 8), signups: say('How sign-ups can be counted today, from the code, or "cannot be counted"'),
  }), { ...reader(c), tools: ['Read', 'Grep', 'Glob'] })
  return { output, cost }
}

const words: Stage = async c => {
  const a = await need(c.project, 'analyse', 'The analysis'), file = join(DATA_DIR, 'sources', `${c.run.id}.jsonl`), also = setting<string>(c, 'products'), found = (await latest(c.project, 'competitors'))?.competitors.map((r: any) => r.name).join(', ')
  const look = async (more: string) => await ask(c, 'words', { category: a.category, oneLiner: a.oneLiner, rivals: web('competitor research', found ?? '') || 'none yet, find them first', also: [also && `Read what people say about these too: ${also}`, more].filter(Boolean).join('\n'), before: web('reviews and comments', (await pains.forProject(c.project.id)).map(p => `- ${p.id}: ${p.title}`).join('\n')) }, obj({
    summary: str, read: list(obj({ name: str, why: str }), 8), gap: maybe('What could not be found, if it stayed thin'),
    complaints: list(obj({ id: say('short lowercase slug'), title: say('The problem in one short sentence, in your words'), who: str, situation: str, workaround: str, test: say('How to find out whether a product has this problem'), quotes: list(obj({ item: say('The id in brackets, such as r123'), text: say('Copied exactly, 1 or 2 sentences') }), 12) }), 8),
  }), { tools: ['WebSearch'], mcp: { name: 'complaints', command: process.execPath, args: [program('complaints-mcp')], env: { FACTORY_ITEMS: file } } })
  let { output, cost } = await look('')
  const collect = () => new Map<string, Item>((existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : []).map(l => { const i = JSON.parse(l) as Item; return [i.id, i] }))
  let { kept, refused } = checkQuotes(output.complaints, collect()), heard = await pains.add(c.project.id, kept)
  // Too thin: one more place is read, and only then is the gap written down.
  if (heard.length < 3) {
    c.log('step', `Only ${heard.length} problems so far, so it reads one more place`)
    const more = await look(`This was read already, so read another place: ${output.read.map((r: any) => r.name).join(', ') || 'nothing'}`), again = checkQuotes(more.output.complaints, collect()), added = await pains.add(c.project.id, again.kept)
    cost += more.cost; refused += again.refused; heard = [...new Map([...heard, ...added].map(h => [h.id, h])).values()]; output = { ...output, summary: more.output.summary || output.summary, gap: more.output.gap ?? output.gap, read: [...output.read, ...more.output.read] }
  }
  const items = collect()
  c.log('step', `${heard.length} problems from two or more people, ${refused} quotes refused because they do not match their source`)
  if (!heard.length) throw new Error('No problem had two quotes that match their source')
  return { output: { summary: output.summary, read: output.read, items: items.size, refused, complaints: heard, gap: heard.length < 3 ? output.gap ?? `Only ${heard.length} of three problems could be shown` : output.gap }, cost }
}

const viewers: Stage = async c => {
  const have = (await deskOf(c)).viewers, real = await painsOf(c)
  // The first set stays, so that pieces can be compared over time.
  if (have.length && !setting<boolean>(c, 'again')) return { output: { viewers: have, leftOut: (await deskOf(c)).leftOut, stayed: true }, cost: 0 }
  if (!real.length) throw new Error('Viewers rest on real problems. Run Real words first.')
  const { output, cost } = await ask(c, 'viewers', { words: await wordsOf(c), brief: await briefOf(c) }, obj({ viewers: some(obj({ id: say('short lowercase slug'), name: say('A role in two or three words, not a first name'), who: str, platform: oneOf(...PLATFORMS), pains: some(str, 3), stops: str, leaves: str, doubts: str, acts: str, short: say('This person in one sentence'), patience: say('How long they give a piece, such as three seconds') }), 4, 3), leftOut: list(str, 6) }))
  const ids = new Set(real.map(p => p.id)), all: Viewer[] = output.viewers.map((v: any) => ({ ...v, id: slug(v.id), pains: v.pains.map(slug).filter((x: string) => ids.has(x)) })).filter((v: Viewer) => v.pains.length)
  if (!all.length) throw new Error('No viewer rests on one of the real problems')
  await desks.change(c.project.id, d => { d.viewers = all; d.leftOut = output.leftOut })
  return { output: { viewers: all, leftOut: output.leftOut, stayed: false }, cost }
}

const LINE = obj({ says: say('In one or two sentences, or "not found"'), from: oneOf('own', 'study', 'vendor', 'ours'), url: maybe('Where you read it'), read: maybe('The day of it, as 2026-01-31') })
const platforms: Stage = async c => {
  const who = (await deskOf(c)).viewers.map(v => v.id)
  const { output, cost } = await ask(c, 'platforms', { platforms: setting<string[]>(c, 'platforms').join(', '), viewers: await viewersOf(c) }, obj({ platforms: list(obj({ name: str, shows: LINE, rewards: LINE, punishes: LINE, formats: LINE, links: LINE, pace: LINE, byHand: say('What somebody has to do by hand there'), fit: obj({ fit: oneOf(...Object.keys(FITS)), viewers: list(str, 4), make: say('What to make there first'), signal: say('The first sign that it works'), why: str }) }), PROFILES.length) }), { tools: WEB })
  const line = (l: any) => { const url = address(l.url), read = day(l.read); return l.from === 'ours' ? { ...l, url, read } : url && read ? { ...l, url, read } : { says: 'not found', from: null, url: null, read: null } }
  const asked = setting<string[]>(c, 'platforms'), all = output.platforms.map((p: any) => ({ ...p, ...Object.fromEntries(['shows', 'rewards', 'punishes', 'formats', 'links', 'pace'].map(k => [k, line(p[k])])) }))
  // Without one line that has a source nobody knows whether a platform fits.
  const fits: Fit[] = all.map((p: any) => ({ platform: asked.find(a => a.toLowerCase() === p.name.toLowerCase()) ?? p.name, fit: ['shows', 'rewards', 'punishes', 'formats', 'links', 'pace'].some(k => p[k].from) ? p.fit.fit : 'open', viewers: p.fit.viewers.filter((v: string) => who.includes(v)), make: p.fit.make, pace: p.pace.says, signal: p.fit.signal, why: p.fit.why, read: Date.now() }))
  await desks.change(c.project.id, d => { d.fits = [...d.fits.filter(f => !fits.some(x => x.platform === f.platform)), ...fits] })
  return { output: { platforms: all, missing: asked.filter(a => !fits.some(f => f.platform === a)) }, cost }
}

const watch: Stage = async c => {
  const all = await rivalsOf(c, setting<string>(c, 'include'), setting<number>(c, 'most')), before = (await latest(c.project, 'm-watch'))?.now
  const { output, cost } = await ask(c, 'watch', { rivals: rivalsText(all), watch: before ? web('competitor pages, read earlier', json(before)) : '' }, obj({
    now: list(obj({ name: str, price: say('As published, or "not found"'), promise: say('In your words'), launched: say('What is new, or "nothing found"'), url: str, read: str }), 12),
    changes: list(obj({ name: str, what: oneOf('price', 'promise', 'launch'), was: str, now: str, url: str, read: str }), 20), unreadable: list(obj({ name: str, why: str }), 12),
  }), { tools: WEB })
  const good = (x: any) => address(x.url) && day(x.read)
  return { output: { now: output.now.filter(good), changes: before ? output.changes.filter(good) : [], first: !before, unreadable: output.unreadable }, cost }
}

const ads: Stage = async c => {
  const all = await rivalsOf(c, setting<string>(c, 'include'), setting<number>(c, 'most')), which = setting<string[]>(c, 'libraries')
  const pages = all.flatMap(r => libraries(r.name, r.url).filter(l => which.includes(l.library)).map(l => ({ rival: r.name, ...l }))), can = pages.filter(p => p.url)
  const { output, cost } = await ask(c, 'ads', { libraries: web('competitor research', can.map(p => `${p.rival}, ${p.library}: ${p.url}`).join('\n')) }, obj({
    ads: list(obj({ advertiser: str, rival: oneOf(...new Set(all.map(r => r.name))), library: oneOf('Meta', 'Google', 'LinkedIn'), format: str, started: maybe('Only if the page shows it'), lastShown: maybe('Only if the page shows it'), hook: say('What the hook does, in your words'), type: hookType, promise: str, offer: maybe('The offer, if there is one'), proof: maybe('The proof it gives'), cta: maybe('Call to action'), landing: maybe('Landing page'), url: maybe('Address of the ad') }), 60),
    looked: list(obj({ rival: str, library: oneOf('Meta', 'Google', 'LinkedIn'), result: oneOf('ads', 'no ads', 'unreadable'), why: maybe('Why it could not be read') }), 40),
    repeated: list(obj({ angle: str, rivals: list(str, 8) }), 6), formats: list(obj({ format: str, rivals: list(str, 8) }), 8),
  }), { mcp: { name: 'references', command: process.execPath, args: [program('references-mcp')], env: { FACTORY_SHOTS: join(DATA_DIR, 'shots', String(c.run.id)), FACTORY_LOOKS: '40', FACTORY_SITES: 'https://www.facebook.com https://adstransparency.google.com https://www.linkedin.com' } } })
  const read = today(), found = output.ads.map((a: any) => { const started = day(a.started), days = running(started); return { ...a, started, lastShown: day(a.lastShown), days, landing: address(a.landing), url: address(a.url), read, proofLabel: 'guess', ...(days !== null && days > 30 && { note: 'Probably paying for itself, because it has been running for more than 30 days' }) } })
  // Whatever nobody looked at is said to be unread, not left out.
  const looked = pages.map(p => { const l = output.looked.find((x: any) => x.rival === p.rival && x.library === p.library), has = found.some((a: any) => a.rival === p.rival && a.library === p.library); return { rival: p.rival, library: p.library, url: p.url, read, result: has ? 'ads' : p.url && l ? l.result === 'ads' ? 'unreadable' : l.result : 'unreadable', why: has ? null : !p.url ? 'Its web address is not known' : l ? l.result === 'no ads' ? null : l.why ?? 'It gave nothing that could be read' : 'It was not opened' } })
  // What we could say ourselves is worked out by somebody who has the brief and no web.
  const gaps = found.length ? await ask(c, 'gaps', { ads: web('public ad libraries', json({ repeated: output.repeated, ads: found.map((a: any) => ({ rival: a.rival, hook: a.hook, promise: a.promise, offer: a.offer, proof: a.proof })) })), brief: await briefOf(c) }, obj({ gaps: list(obj({ gap: str, truth: say('The claim from the brief that makes it true') }), 5) })) : null
  return { output: { ads: found, looked, repeated: output.repeated.filter((r: any) => r.rivals.length > 1), formats: output.formats, gaps: gaps?.output.gaps ?? [] }, cost: cost + (gaps?.cost ?? 0) }
}

const signals: Stage = async c => {
  const a = await latest(c.project, 'analyse'), said = setting<string>(c, 'accounts')
  if (!a && !(await deskOf(c)).viewers.length) throw new Error('It needs the viewers or a finished analysis to know whom to look for')
  const have = (await deskOf(c)).watch, looks = (await runs.forProject(c.project.id, 200)).filter(r => r.kind === 'm-signals' && r.status === 'done' && r.output?.signals).map(r => ({ at: r.finishedAt ?? r.createdAt, signals: r.output.signals.length })), fresh = tired(looks)
  const follow = have.length ? web('accounts followed so far', have.map(w => `${w.name}, ${w.platform}: ${w.url}`).join('\n')) : ''
  const SEEN = obj({
    accounts: list(obj({ name: str, platform: str, url: str, why: say('Why it is worth following'), posts: list(obj({ url: str, title: say('What it is about, in a few words of your own'), about: str, format: str, date: str, views: num('As shown on the page') }), 25), unreadable: maybe('Why it could not be read') }), setting<number>(c, 'most')),
  })
  const look = async (accounts: string) => await ask(c, 'signals', { most: String(setting(c, 'most')), accounts, viewers: await viewersOf(c), category: a?.category ?? '' }, SEEN, { tools: WEB })
  let { output, cost } = await look([said && `Start with these:\n${said}`, follow && `${fresh ? 'None of these had a strong post for two weeks. Keep at most half of them and find others' : 'Read these again, and add others only if there is room'}:\n${follow}`].filter(Boolean).join('\n'))
  const now = Date.now(), shaped = (all: any[]) => all.filter((x: any) => address(x.url)).map((x: any) => ({ ...x, posts: x.posts.filter((p: any) => address(p.url) && day(p.date)).map((p: any) => ({ ...p, date: day(p.date), weekOld: now - Date.parse(p.date) >= 7 * DAY })).sort((p: any, q: any) => q.date.localeCompare(p.date)) }))
  let accounts = shaped(output.accounts), signals = outliers(accounts)
  const odd = [...new Set(signals.filter(s => s.doubtful).map(s => String(s.account)))]
  // Far beyond belief: what is usual for the account is read once more, by somebody who does not know why.
  if (odd.length) {
    c.log('step', `Reads ${odd.join(', ')} again, because one post is more than twenty times the usual`)
    const again = await look(`Only these, and nothing else. List their newest posts:\n${web('accounts', accounts.filter((x: any) => odd.includes(x.name)).map((x: any) => `${x.name}, ${x.platform}: ${x.url}`).join('\n'))}`), second = shaped(again.output.accounts).filter((x: any) => odd.includes(x.name) && x.posts.some((p: any) => p.views !== null))
    cost += again.cost; accounts = accounts.map((x: any) => second.find((y: any) => y.name === x.name && y.platform === x.platform) ?? x)
    signals = outliers(accounts).map(s => second.some((y: any) => y.name === s.account) ? { ...s, doubtful: undefined, reread: true } : s)
  }
  const kept_ = await desks.change(c.project.id, d => { d.watch = watched(d.watch, accounts, signals, now) }), replaced = have.filter(w => !kept_.watch.some(x => x.name === w.name && x.platform === w.platform)).map(w => w.name)
  return { output: { signals, replaced, refreshed: fresh, accounts: accounts.map((x: any) => ({ name: x.name, platform: x.platform, url: x.url, posts: x.posts.length, read: today(), unreadable: x.unreadable ?? (x.posts.some((p: any) => p.views !== null) ? null : 'It shows no view counts') })) }, cost }
}

const teardown: Stage = async c => {
  const from = (await latest(c.project, 'm-signals'))?.signals ?? []
  if (!from.length) return nothing('There are no signals to take apart. Run Signals first, or name more accounts there.')
  // It opens pages of strangers, so it knows the kind of product and nothing from the brief. Ideas are fitted to the brief later, without the web.
  const { output, cost } = await ask(c, 'teardown', { most: String(setting(c, 'most')), signals: await signalsOf(c), patterns: await patternsOf(c), category: (await latest(c.project, 'analyse'))?.category ?? 'not known' }, obj({
    teardowns: list(obj({ url: str, format: str, hook: str, type: hookType, structure: str, tone: str, language: str, voice: str, intent: str, audience: str, triggers: str, proof: str, look: say('Visual and audio'), cta: str, spread: str, why: str, transferable: str, notTransferable: str, whyChosen: maybe('Needed below three times the usual') }), setting<number>(c, 'most')),
    patterns: list(obj({ name: say('Two to five words'), mechanism: str, hook: hookType, format: str, use: say('How a product of this kind could use it'), brand: say('Which kind of brand it suits, and why'), teardowns: list({ type: 'integer', minimum: 0 }, 5) }), 5),
  }), { tools: ['WebFetch'] })
  // The numbers come from the signals, not from the agent.
  const all = output.teardowns.map((t: any) => { const s = from.find((s: any) => s.url === t.url); return { ...t, account: s?.account ?? null, platform: s?.platform ?? null, times: s?.times ?? null, of: s?.of ?? null, read: today() } })
  const good = (t: any) => address(t.url) && ((t.times ?? 0) >= OUTLIER || t.whyChosen), found = output.patterns.map((p: any) => ({ ...p, teardowns: p.teardowns.filter((i: number) => all[i] && good(all[i])) }))
  const d = await desks.change(c.project.id, d => { d.patterns = patterns(d.patterns, found, all) })
  return { output: { teardowns: all.filter(good), patterns: d.patterns.filter(p => found.some((f: any) => f.name.toLowerCase() === p.name.toLowerCase())) }, cost }
}

const answers: Stage = async c => {
  const a = await need(c.project, 'analyse', 'The analysis')
  const { output, cost } = await ask(c, 'answers', { category: a.category, oneLiner: a.oneLiner, viewers: await viewersOf(c) }, obj({ questions: some(obj({ question: str, named: list(str, 12), cited: list(str, 10) }), 10, 5) }), { tools: ['WebSearch'] })
  const site = await addressOf(c.project.id), host = site ? new URL(site).hostname.replace(/^www\./, '') : null, name = c.project.name.toLowerCase()
  const questions = output.questions.map((q: any) => { const cited = q.cited.flatMap((u: string) => address(u) ?? []); return { ...q, cited, read: today(), us: q.named.some((n: string) => n.toLowerCase() === name) || (!!host && cited.some((u: string) => new URL(u).hostname.replace(/^www\./, '') === host)) } })
  return { output: { questions, us: questions.filter((q: any) => q.us).length }, cost }
}

/* Strategy */
const strategy: Stage = async c => {
  const { output, cost } = await ask(c, 'strategy', { goal: (await deskOf(c)).goal, strategy: await strategyOf(c), brief: await briefOf(c), viewers: await viewersOf(c), platforms: await platformsOf(c), results: await resultsOf(c) }, obj({ change: { type: 'boolean', description: 'False if the current strategy still holds' }, title: say('The proposal in one line'), detail: str, who: str, where: str, message: str, pace: str, measure: str, notNow: str, unknown: list(str, 6) }))
  if (!output.change && await strategyOf(c)) return { output: { ...output, proposal: null }, cost }
  const [proposal] = await propose(c.project.id, [{ kind: 'strategy', title: output.title, detail: output.detail, budget: null, points: [['Speak to', output.who], ['Where', output.where], ['Message', output.message], ['Pace', output.pace], ['How to see that it works', output.measure], ['Not now', output.notNow], ...(output.unknown.length ? [['Still unknown', output.unknown.join('; ')] as [string, string]] : [])] }])
  return { output: { ...output, proposal }, cost }
}

const ideas: Stage = async c => {
  const d = await deskOf(c), most = setting<number>(c, 'most')
  if (!d.viewers.length) throw new Error('Ideas are written for somebody. Run Viewers first.')
  const { output, cost } = await ask(c, 'ideas', { most: String(most), had: d.ideas.slice(-60).map(i => i.line).join('\n'), strategy: await strategyOf(c), viewers: await viewersOf(c), words: await wordsOf(c), signals: await signalsOf(c), patterns: await patternsOf(c), ads: await adsOf(c), brief: await briefOf(c), results: await resultsOf(c) }, obj({
    ideas: some(obj({ line: say('The idea in one line'), viewer: oneOf(...d.viewers.map(v => v.id)), platform: str, pattern: say('Name of a pattern, or empty'), only: say('The one thing only this product can say'), origin: say('Id, address, pattern or gap it comes from'), from: oneOf('words', 'signal', 'pattern', 'ads', 'result', 'other'), proof: oneOf(...Object.keys(PROOFS)), own: { type: 'boolean', description: 'Only the owner can tell it' } }), most),
  }))
  const seen: any[] = (await latest(c.project, 'm-signals'))?.signals ?? [], real = new Map((await painsOf(c)).map(p => [p.id, p]))
  const all = await mapEach(output.ideas, async ({ from, ...i }: any) => {
    const signal = seen.find(s => i.origin.includes(s.url)), pain = [...real.values()].find(p => i.origin.includes(p.id))
    // A label is only as strong as what stands behind it.
    const proof = i.proof === 'result' && !await resultsOf(c) || i.proof === 'people' && !pain || i.proof === 'outlier' && !signal || i.proof === 'fault' ? 'guess' : i.proof
    return { ...i, proof, links: [signal?.url, pain?.quotes[0]?.url].flatMap(u => address(u) ?? []) }
  })
  const fromSignals = all.filter((i: any) => seen.some(s => i.origin.includes(s.url))).length
  await addIdeas(c.project.id, all)
  return { output: { ideas: all, fromSignals, ...(fromSignals < 2 && { gap: seen.length ? `Only ${fromSignals} of two ideas come from signals` : 'There were no signals to take ideas from' }) }, cost }
}

const LIMIT = obj({ what: say('Such as headline, text, length or size'), limit: str, characters: num('The number, if it is a number of characters'), url: maybe('The help page'), read: maybe('The day you read it') })
const POINT = obj({ points: { type: 'integer', minimum: 0, maximum: 2 }, why: str })
const formats: Stage = async c => {
  const d = await deskOf(c), a = await latest(c.project, 'analyse')
  if (!d.viewers.length) throw new Error('A format is chosen for somebody. Run Viewers first.')
  // The one who knows the brief has no web, and the one who reads the web does not know the brief.
  const { output, cost } = await ask(c, 'formats', { goal: d.goal, budget: d.budget || 'No budget stated.', picked: picked(d.ideas.filter(i => i.say === 'yes').slice(-6)), material: json({ screens: a?.features?.filter((f: any) => f.state === 'working').map((f: any) => f.name) ?? [], notesFromTheOwner: d.notes.length, postsThatExist: (await pieces.forProject(c.project.id)).filter(p => p.posted).map(p => ({ title: p.title, platform: p.platform })) }), viewers: await viewersOf(c), ads: await adsOf(c), brief: await briefOf(c) }, obj({
    measure: obj({ state: oneOf('yes', 'no', 'unknown'), why: str }),
    formats: some(obj({ format: str, platform: str, scores: obj({ goal: POINT, viewer: POINT, evidence: POINT, material: POINT, effort: POINT, cost: POINT }), why: str, against: say('What speaks against it'), make: list(str, 6) }), 6, 3),
    lost: list(obj({ format: str, platform: str, why: str }), 8),
  }))
  const first = chooseFormats(output, d.budget).formats, helped = await ask(c, 'limits', { category: a?.category ?? 'not known', formats: first.map((f: any, i: number) => `${i}: ${f.format} on ${f.platform}`).join('\n') }, obj({
    formats: list(obj({ number: { type: 'integer', enum: first.map((_: any, i: number) => i) }, limits: list(LIMIT, 8), rules: list(obj({ rule: str, url: maybe('The help page'), read: maybe('The day you read it') }), 6) }), first.length),
  }), { tools: WEB })
  const read = first.map((f: any, i: number) => { const h = helped.output.formats.find((x: any) => x.number === i); return { ...f, limits: h?.limits ?? [], rules: h?.rules ?? [] } }), o = chooseFormats({ ...output, formats: [...read, ...output.formats.filter((x: any) => !first.some((f: any) => f.format === x.format && f.platform === x.platform))] }, d.budget)
  return { output: { ...o, goal: d.goal || null, formats: o.formats.map((f: any, i: number) => ({ ...f, limits: f.limits.map((l: any, j: number) => ({ ...l, characters: l.url ? read.find((x: any) => x.format === f.format && x.platform === f.platform)?.limits[j]?.characters ?? null : null })), rules: f.rules.map((r: any) => address(r.url) && day(r.read) ? { rule: r.rule, url: address(r.url), read: day(r.read) } : { rule: `${r.rule} (source not found)`, url: null, read: null }) })) }, cost: cost + helped.cost }
}

/* Create */
const hooks: Stage = async c => {
  const d = await deskOf(c), done = new Set(d.hooks.map(h => h.idea)), todo = (await toWrite(c.project.id)).filter(i => !done.has(i.id)).slice(0, 5)
  if (!todo.length) return nothing(d.ideas.some(i => i.say === 'yes') ? 'Every picked idea has its hooks already.' : 'Pick an idea first. Hooks are only written for ideas you chose.')
  const known = await refs(c), each = setting<number>(c, 'each'), limits = ((await latest(c.project, 'm-formats'))?.formats ?? []).flatMap((f: any) => f.limits.filter((l: any) => l.characters && l.url).map((l: any) => ({ format: f.format, platform: f.platform, what: l.what, characters: l.characters, url: l.url })))
  const { output, cost } = await ask(c, 'hooks', { each: String(each), picked: picked(todo), refs: refsText(known), limits: limits.length ? web('help pages of platforms', json(limits)) : '', viewers: await viewersOf(c), patterns: await patternsOf(c), ads: await adsOf(c), rules: d.rules }, obj({ hooks: some(obj({ idea: { type: 'integer', enum: todo.map(i => i.id) }, type: hookType, text: str, rests: say('The problem or pattern it rests on'), key: say('Key of the fact that proves it, or empty'), platform: str, format: str, limit: num('In characters, only from the limits given'), limitUrl: maybe('Where that limit stands') }), 45) }))
  const theirs = await others(c), all = output.hooks.filter((h: any) => !refuseCopy({ openings: [], body: h.text }, theirs)).map((h: any, i: number) => ({ ...h, n: i + 1, fact: known.get(key(h.key)), limit: limits.some((l: any) => l.url === h.limitUrl && l.characters === h.limit) ? h.limit : null }))
  // Somebody else picks, who sees the hooks and not how they came about.
  const judge = await ask(c, 'pickHooks', { hooks: (await mapEach(todo, async i => `Idea ${i.id}, for this viewer: ${await viewerOf(c, i)}\n${all.filter((h: any) => h.idea === i.id).map((h: any) => `${h.n}. (${h.type}) ${h.text}${h.fact ? '' : ' (needs facts)'}`).join('\n')}`)).join('\n\n') }, obj({ picks: list(obj({ hook: { type: 'integer' }, why: str }), 30) }))
  const why = new Map<number, string>(), used = new Map<number, Set<string>>()
  for (const p of judge.output.picks) { const h = all.find((h: any) => h.n === p.hook), kinds = h && (used.get(h.idea) ?? used.set(h.idea, new Set()).get(h.idea)!); if (h && kinds!.size < 3 && !kinds!.has(h.type)) { kinds!.add(h.type); why.set(h.n, p.why) } }
  const made = all.map((h: any) => ({ idea: h.idea, type: h.type as HookType, text: h.text, viewer: todo.find(i => i.id === h.idea)!.viewer, rests: h.rests, platform: h.platform, format: h.format, limit: h.limit, evidence: h.fact ? h.fact.url : null, missing: !h.fact, chosen: why.has(h.n), why: why.get(h.n) ?? '' }))
  await addHooks(c.project.id, made)
  const thin = todo.filter(i => new Set(made.filter((h: any) => h.idea === i.id).map((h: any) => h.type)).size < 3).map(i => i.line)
  return { output: { hooks: made, refused: output.hooks.length - all.length, ...(thin.length && { gap: `Fewer than three kinds of hook for: ${thin.join('; ')}` }) }, cost: cost + judge.cost }
}

/** You asked for a change, or a finding stood. The writer gets the piece and what to change, and nothing else. */
async function rewrite(c: Ctx, p: Piece, change: string, why: string) {
  const v = newest(p), known = await refs(c), fromFindings = why === 'reading'
  const { output, cost } = await ask(c, 'change', { why: fromFindings ? 'Another reader found these faults, and a third confirmed them.' : 'The owner asked for this.', piece: withFacts(p), change, refs: refsText(known), notes: await notesOf(c), viewer: await viewerOf(c, p), rules: (await deskOf(c)).rules }, obj(DRAFT))
  const draft = await draftOf(c, output, fromFindings ? 'Repaired after the viewer reading' : `You asked: ${change}`), line = refuseCopy(draft, await others(c))
  if (line) throw new Error(`The new version repeats somebody else's words ("${line}"), so it was not saved`)
  return { piece: await addVersion(p.id, draft, 'agent', v.n), cost }
}
const drafts: Stage = async c => {
  if (c.run.params.piece) {
    const p = await pieces.get(c.run.params.piece)
    if (!p || p.projectId !== c.project.id) throw new Error('This piece no longer exists')
    const r = await rewrite(c, p, String(c.run.params.change ?? ''), 'you')
    return { output: { pieces: [{ id: p.id, title: p.title }], changed: true }, cost: r.cost }
  }
  const d = await deskOf(c), all = await toWrite(c.project.id), noted = d.notes.length > 0, waits = all.filter(i => i.own && !noted), todo = all.filter(i => !waits.includes(i)).slice(0, setting<number>(c, 'most')), known = await refs(c)
  if (!todo.length) return { output: { nothing: waits.length ? 'The picked ideas need your own experience. Write a note first.' : 'Pick an idea first. Only picked ideas are written.', waits: waits.map(i => i.line) }, cost: 0 }
  const chosen = (i: Idea) => d.hooks.filter(h => h.idea === i.id && h.chosen).map(h => ({ type: h.type, text: h.text }))
  const { output, cost } = await ask(c, 'drafts', { picked: `${picked(todo)}\n\nHooks chosen for them:\n${todo.map(i => `Idea ${i.id}: ${json(chosen(i))}`).join('\n')}`, refs: refsText(known), notes: await notesOf(c), viewers: await viewersOf(c), platforms: await platformsOf(c), patterns: await patternsOf(c), brief: await briefOf(c), rules: d.rules }, obj({ pieces: some(obj({ idea: { type: 'integer', enum: todo.map(i => i.id) }, title: say('What it is about, for lists'), format: str, goal: say('What it should achieve'), measure: say('How to see that'), production: say('What it takes to make it'), ...DRAFT }), todo.length) }))
  const written = await mapEach(output.pieces, async (p: any) => { const i = todo.find(i => i.id === p.idea)!; return { kind: 'post' as const, title: p.title, platform: i.platform, format: p.format, viewer: i.viewer, idea: i.id, pattern: i.pattern || null, goal: p.goal, measure: p.measure, production: p.production, only: i.only, draft: await draftOf(c, p) } })
  const { good, refused } = await ours(c, written)
  return { output: { pieces: await mapEach(good, async (p: any) => { const x = await addPiece(c.project.id, p); return { id: x.id, title: x.title } }), refused, waits: waits.map(i => i.line) }, cost }
}

const PLAN = { audience: str, runs: say('How long'), measure: str, stops: say('When it stops'), means: say('What each outcome would mean'), budget: maybe('Only if the owner gave one') }
const points = (o: any): [string, string][] => [['Audience', o.audience], ['How long', o.runs], ['What is measured', o.measure], ['It stops when', o.stops], ['What it would tell you', o.means]]
/** Three pieces that belong to one budget. Without your yes to that budget none of them can be prepared. */
async function spend(c: Ctx, kind: 'ads' | 'promote', title: string, detail: string, plan: any, made: Parameters<typeof addPiece>[1][]) {
  const { good, refused } = await ours(c, made)
  if (!good.length) throw new Error('Every version repeated somebody else\'s words, so none was kept')
  const [proposal] = await propose(c.project.id, [{ kind, title, detail, points: points(plan), budget: (await deskOf(c)).budget }])
  return { proposal, refused, pieces: await mapEach(good, async p => { const x = await addPiece(c.project.id, { ...p, proposal }); return { id: x.id, title: x.title } }) }
}
const adverts: Stage = async c => {
  const f = await latest(c.project, 'm-formats'), d = await deskOf(c), had = new Set((await pieces.forProject(c.project.id)).filter(p => p.kind === 'ad').map(p => p.idea)), idea = d.ideas.filter(i => i.say === 'yes' && !had.has(i.id)).at(-1)
  if (!f) throw new Error('Run Ad format selection first')
  if (f.recommended === null) return nothing(f.notYet)
  if (!idea) return nothing('Pick an idea first. Every picked idea has its ads already, or none was picked.')
  const format = f.formats[f.recommended], known = await refs(c)
  const { output, cost } = await ask(c, 'adverts', { picked: picked([idea]), format: web('help pages of platforms', json({ format: format.format, platform: format.platform, limits: format.limits, rules: format.rules })), budget: d.budget || 'None stated.', refs: refsText(known), viewers: await viewersOf(c), ads: await adsOf(c), rules: d.rules }, obj({ ads: some(obj({ title: str, opening: obj({ type: hookType, text: str }), body: str, claims: DRAFT.claims, missing: DRAFT.missing }), 3, 3), test: obj(PLAN) }))
  const made = await mapEach(output.ads, async (a: any) => ({ kind: 'ad' as const, title: a.title, platform: format.platform, format: format.format, viewer: idea.viewer, idea: idea.id, pattern: idea.pattern || null, draft: await draftOf(c, { ...a, openings: [a.opening] }) }))
  return { output: { ...await spend(c, 'ads', `Test three ads: ${idea.line}`, `${format.format} on ${format.platform}`, output.test, made), test: output.test }, cost }
}

const visuals: Stage = async c => {
  const all = (await open(c)).filter(p => !p.visual && !approved(p)).slice(0, 6), from = new Map(all.map(p => [p.id, newest(p).n]))
  if (!all.length) return nothing('Every open piece has its visual brief already.')
  const { output, cost } = await ask(c, 'visuals', { pieces: all.map(p => `Piece ${p.id}. ${whole(p)}`).join('\n\n---\n\n') }, obj({ briefs: some(obj({ piece: { type: 'integer', enum: all.map(p => p.id) }, shows: str, uses: say('The screen or file it uses'), size: str, words: say('Words on it, or "none"'), alt: str }), all.length) }), { ...reader(c), tools: ['Read', 'Grep', 'Glob'] })
  return { output: { briefs: await mapEach(output.briefs, async ({ piece, ...v }: any) => { await setVisual(piece, v, from.get(piece)!); return { piece, title: all.find(p => p.id === piece)!.title, ...v } }) }, cost }
}

const reuse: Stage = async c => {
  const all = await pieces.forProject(c.project.id), used = new Set(all.map(p => p.from)), todo = all.filter(p => p.posted && !used.has(p.id)).slice(0, setting<number>(c, 'most'))
  if (!todo.length) return nothing('There is no posted piece that was not reused yet.')
  const { output, cost } = await ask(c, 'reuse', { pieces: todo.map(p => `Piece ${p.id}. ${withFacts(p)}`).join('\n\n---\n\n'), refs: refsText(await refs(c)), viewers: await viewersOf(c), platforms: await platformsOf(c), rules: (await deskOf(c)).rules }, obj({ pieces: some(obj({ from: { type: 'integer', enum: todo.map(p => p.id) }, title: str, platform: oneOf(...PLATFORMS), format: str, viewer: str, ...DRAFT }), todo.length) }))
  const { good, refused } = await ours(c, await mapEach(output.pieces, async (p: any) => { const old = todo.find(x => x.id === p.from)!; return { kind: 'post' as const, title: p.title, platform: p.platform, format: p.format, viewer: (await deskOf(c)).viewers.some(v => v.id === p.viewer) ? p.viewer : old.viewer, from: old.id, pattern: old.pattern, draft: await draftOf(c, p) } }))
  return { output: { pieces: await mapEach(good, async (p: any) => { const x = await addPiece(c.project.id, p); return { id: x.id, title: x.title, platform: x.platform } }), refused }, cost }
}

/* Check. Each of these sees the finished piece and not how it came about. */
const each = async (c: Ctx, all: Piece[], none: string, fn: (p: Piece) => Promise<{ row: object; cost: number }>): Promise<StageResult> => {
  if (!all.length) return nothing(none)
  let cost = 0; const rows: object[] = []
  for (const p of all) { c.log('step', `${p.title}`); const r = await fn(p); cost += r.cost; rows.push({ piece: p.id, title: p.title, version: newest(p).n, ...r.row }) }
  return { output: { pieces: rows }, cost }
}
const CLAIMS = obj({ claims: list(obj({ claim: str, result: oneOf('true', 'wrong', 'not checked'), says: str, url: maybe('What you opened') }), 20) })
const facts: Stage = async c => each(c, (await open(c)).filter(p => p.checked?.version !== newest(p).n).slice(0, 5), 'Every open piece is checked already.', async p => {
  const v = newest(p), of = (s: string) => v.facts.filter(f => f.url.startsWith(s)), inCode = of('code:'), own = of('note:'), out = v.facts.filter(f => address(f.url)), sources = (all: typeof v.facts) => all.map(f => `- ${f.claim}\n  ${f.url.replace(/^code:/, 'file ')}, read ${f.read}`).join('\n')
  // Whoever reads the code never opens the web, so nothing on a page can carry code away.
  const online = await ask(c, 'facts', { piece: whole(p), sources: `${sources(out) || 'None on the web.'}\n${inCode.length || own.length ? `Checked by somebody else, so leave these out:\n${sources([...inCode, ...own])}` : ''}` }, CLAIMS, { tools: ['WebFetch'] })
  const local = inCode.length ? await ask(c, 'facts', { piece: `Only these claims:\n${inCode.map(f => f.claim).join('\n')}`, sources: sources(inCode) }, CLAIMS, { ...reader(c), tools: ['Read', 'Grep', 'Glob'] }) : null
  const claims = [...online.output.claims.map((x: any) => ({ ...x, url: address(x.url), result: x.result !== 'not checked' && !address(x.url) ? 'not checked' : x.result })), ...(local?.output.claims ?? []).map((x: any) => ({ ...x, url: x.url ? `code:${x.url.replace(/^(code:|file )/, '')}` : null })), ...own.map(f => ({ claim: f.claim, result: 'not checked' as const, says: 'It comes from your own note', url: f.url }))]
  await note(p.id, () => ({ checked: { version: v.n, claims, at: Date.now() } }))
  return { row: { claims }, cost: online.cost + (local?.cost ?? 0) }
})

const FELT = oneOf('yes', 'partly', 'no')
const reading: Stage = async c => each(c, (await open(c)).filter(p => readingsLeft(p) > 0 && !p.readings.some(r => r.version === newest(p).n)).slice(0, 5), 'Every open piece was read already, or had its two rounds.', async p => {
  const v = newest(p), { output, cost } = await ask(c, 'reading', { viewer: await viewerOf(c, p), piece: whole(p) }, obj({ stop: FELT, stay: FELT, believe: FELT, act: FELT, leaves: str, findings: list(obj({ what: str, where: str }), 5) }))
  const x = await note(p.id, now => ({ readings: [...now.readings, { version: v.n, round: now.readings.filter(r => r.at >= now.since).length + 1, stop: output.stop, stay: output.stay, believe: output.believe, act: output.act, leaves: output.leaves, findings: output.findings.slice(0, 5), at: Date.now() }] }))
  return { row: x.readings.at(-1)!, cost }
})

const doubt: Stage = async c => each(c, (await open(c)).filter(p => { const r = p.readings.at(-1); return r?.version === newest(p).n && r.findings.some(f => f.stands === undefined) }).slice(0, 5), 'There are no findings to doubt.', async p => {
  const r = p.readings.at(-1)!, b = await latest(c.project, 'm-brief')
  const { output, cost } = await ask(c, 'doubt', { piece: whole(p), viewer: await viewerOf(c, p), claims: b ? json({ what: b.what, claims: b.claims.map((x: any) => x.claim) }) : await briefOf(c), findings: r.findings.map((f, i) => `${i + 1}. ${f.what} (${f.where})`).join('\n') }, obj({ findings: { ...list(obj({ stands: { type: 'boolean' }, why: str }), r.findings.length), minItems: r.findings.length } }))
  const findings = r.findings.map((f, i) => ({ ...f, stands: !!output.findings[i]?.stands, why: output.findings[i]?.why ?? '' })), stood = findings.filter(f => f.stands)
  const now = await note(p.id, x => ({ readings: x.readings.map(y => y.at === r.at ? { ...y, findings } : y) }))
  for (const f of findings) if (!f.stands) c.log('step', `Dropped: ${f.what}`)
  // A piece you approved stays as you read it.
  if (!stood.length || approved(now)) return { row: { findings, repaired: false }, cost }
  try { const w = await rewrite(c, now, stood.map(f => `- ${f.what} (${f.where})`).join('\n'), 'reading'); return { row: { findings, repaired: true }, cost: cost + w.cost } }
  catch (e) { if (c.signal.aborted) throw e; c.log('blocked', `Not repaired: ${(e as Error).message}`); return { row: { findings, repaired: false, why: (e as Error).message }, cost } }
})

const voice: Stage = async c => each(c, (await open(c)).filter(p => p.voice?.version !== newest(p).n).slice(0, 5), 'Every open piece was checked already.', async p => {
  const v = newest(p), b = await latest(c.project, 'm-brief'), { output, cost } = await ask(c, 'voice', { piece: whole(p), rules: [(await deskOf(c)).rules, b && json({ voice: b.voice, never: b.never })].filter(Boolean).join('\n'), notes: await notesOf(c) }, obj({ lines: list(obj({ line: str, why: str }), 10) }))
  await note(p.id, () => ({ voice: { version: v.n, lines: output.lines, at: Date.now() } }))
  return { row: { lines: output.lines }, cost }
})

/* Approve and publish */
/** Uses no agent, and nothing here can reach a platform. */
const publish: Stage = async c => {
  const all = (await open(c)).filter(approved), ready: object[] = [], held: { title: string; why: string }[] = []
  for (const p of all) try { const x = await prepare(p.id); ready.push({ id: x.id, title: x.title, platform: x.platform, link: x.ready!.link }) } catch (e) { held.push({ title: p.title, why: (e as Error).message }) }
  if (!all.length) return nothing('No piece has your yes yet.')
  return { output: { ready, held, ...(!await addressOf(c.project.id) && { gap: 'The public address of the product is missing, so the pieces have no link yet.' }) }, cost: 0 }
}

/* Learn */
const results: Stage = async c => {
  const r = await ranking(c), out = { ...r, hooks: byHook(r.rows), winners: winners(r.rows).map(w => w.id), lessons: [] as any[] }
  if (!r.rows.length) return nothing('Type in the numbers of a posted piece first.')
  const gone = retired(r.rows)
  await desks.change(c.project.id, d => { for (const p of d.patterns) if (gone.includes(p.name)) p.retired = true })
  if (!r.enough || !(await deskOf(c)).viewers.length) return { output: { ...out, retired: gone, gap: r.enough ? 'There are no viewers to correct.' : 'It takes five posted pieces with accounts, or with saves and sends, to say what is usual for you.' }, cost: 0 }
  const { output, cost } = await ask(c, 'results', { results: await resultsOf(c), viewers: await viewersOf(c) }, obj({ lessons: list(obj({ viewer: oneOf(...(await deskOf(c)).viewers.map(v => v.id)), corrected: say('What is true about this viewer instead'), pieces: some({ type: 'integer' }, 10) }), 4), summary: str }))
  const ids = new Set(r.rows.map(x => x.id)), lessons = output.lessons.filter((l: any) => l.pieces.length && l.pieces.every((p: number) => ids.has(p)))
  await desks.change(c.project.id, d => { for (const l of lessons) { const v = d.viewers.find(v => v.id === l.viewer); if (v) v.corrected = l.corrected } })
  return { output: { ...out, retired: gone, lessons, summary: output.summary }, cost }
}

const promote: Stage = async c => {
  const r = await ranking(c), all = await pieces.forProject(c.project.id), used = new Set(all.filter(p => p.kind === 'ad').map(p => p.from)), best = earners(r.rows, all).find(w => !used.has(w.id)), p = best && all.find(x => x.id === best.id)
  if (!p) return nothing(r.enough ? 'No posted piece is at three times your median or the best of its month, or it was promoted already.' : 'It takes five posted pieces with results to say what is usual for you.')
  const { output, cost } = await ask(c, 'promote', { earned: best.why, piece: withFacts(p), budget: (await deskOf(c)).budget || 'None stated.', refs: refsText(await refs(c)), viewer: await viewerOf(c, p) }, obj({ variations: some(obj({ title: str, changes: say('The one thing that differs'), ...DRAFT }), 3, 3), plan: obj(PLAN) }))
  const made = await mapEach(output.variations, async (v: any) => ({ kind: 'ad' as const, title: v.title, platform: p.platform, format: p.format, viewer: p.viewer, from: p.id, pattern: p.pattern, draft: await draftOf(c, v, v.changes) }))
  return { output: { winner: best, ...await spend(c, 'promote', `Promote "${p.title}"`, best.why, output.plan, made) }, cost }
}

/** Creators above this are not small any more. */
const SMALL = 50_000
const tests: Stage = async c => {
  const d = await deskOf(c), openings = d.hooks.filter(h => h.chosen).slice(-12).map(h => ({ type: h.type, text: h.text }))
  if (!openings.length || !d.viewers.length) throw new Error('A test needs viewers and hooks. Run Hook writing first.')
  const planned = await ask(c, 'tests', { budget: d.budget || 'None stated.', hooks: json(openings), words: await wordsOf(c), viewers: await viewersOf(c) }, obj({
    message: obj({ title: str, a: obj({ type: hookType, text: str }), b: obj({ type: hookType, text: str }), page: str, ...PLAN }),
  }))
  // It searches the web, so it hears neither the budget nor what is not published yet.
  const looked = await ask(c, 'creators', { category: (await latest(c.project, 'analyse'))?.category ?? 'not known', words: await wordsOf(c), viewers: await viewersOf(c) }, obj({
    creators: obj({ title: str, why: str, stops: str, people: list(obj({ name: str, url: str, followers: num('As shown on the page'), why: str, message: str }), 20) }),
  }), { tools: WEB })
  const output = { ...planned.output, ...looked.output }, cost = planned.cost + looked.cost, m = output.message, seen = output.creators.people.filter((p: any) => address(p.url)), people = seen.filter((p: any) => p.followers !== null && p.followers < SMALL), sameKind = m.a.type === m.b.type
  const video = (await open(c)).filter(p => /video|reel|short/i.test(p.format) && newest(p).openings.length > 1).at(-1)
  const ids = await propose(c.project.id, [
    ...(sameKind ? [] : [{ kind: 'message' as const, title: m.title, detail: 'Two openings, one page. You launch it yourself.', budget: d.budget, points: [['It starts when', 'You said yes to its budget and the page passed its check'], ['First opening', m.a.text], ['Second opening', m.b.text], ['Page', m.page], ...points(m)] as [string, string][] }]),
    ...(people.length ? [{ kind: 'creators' as const, title: output.creators.title, detail: output.creators.why, budget: null, points: [['It starts when', 'You said yes. You write to each of them yourself'], ['It stops when', `Fewer than 2 of the first 10 answer. ${output.creators.stops}`]] as [string, string][], people }] : []),
    ...(video ? [{ kind: 'openings' as const, title: `Two openings of "${video.title}"`, detail: 'The same video twice, and only its first seconds differ.', budget: null, points: [['It starts when', 'You approved the piece and recorded both openings'], ['First opening', newest(video).openings[0].text], ['Second opening', newest(video).openings[1].text], ['What is measured', 'Accounts started, then saves and sends, a week after each was posted'], ['It stops when', 'Both had a week. The one that does better stays, and with less than double the numbers it is a draw']] as [string, string][] }] : []),
  ])
  return { output: { proposals: ids, creators: people.length, ...((sameKind || seen.length > people.length || !people.length) && { gap: [sameKind && 'The two openings were of the same kind, so the message test was dropped.', !people.length && `No creator with a readable page and under ${SMALL.toLocaleString('en')} followers was found.`, seen.length > people.length && people.length > 0 && `${seen.length - people.length} creators were left out, because they are bigger or do not show their size.`].filter(Boolean).join(' ') }) }, cost }
}

const moments: Stage = async c => {
  const { output, cost } = await ask(c, 'moments', { product: json(await need(c.project, 'analyse', 'The analysis')) }, obj({ moments: some(obj({ title: say('The change, starting with a verb'), moment: str, change: str, why: str, sees: say('What the other person sees'), risk: str }), 3, 1) }), { ...reader(c), tools: ['Read', 'Grep', 'Glob'] })
  const ids = await propose(c.project.id, output.moments.map((m: any) => ({ kind: 'share' as const, title: m.title, detail: m.moment, budget: null, points: [['Change', m.change], ['Why somebody would share it', m.why], ['What the other person sees', m.sees], ['What could go wrong', m.risk]] as [string, string][] })))
  return { output: { moments: output.moments, proposals: ids }, cost }
}

const replies: Stage = async c => {
  const said = (await deskOf(c)).replies
  if (!said.trim()) return nothing('Paste the replies first.')
  const { output, cost } = await ask(c, 'replies', { replies: web('replies to a post', said), brief: await briefOf(c) }, obj({ replies: list(obj({ about: say('What they said, in your words'), kind: oneOf('question', 'praise', 'complaint', 'request', 'leave it'), draft: maybe('The answer, or nothing') }), 30), asked: list(obj({ what: str, people: { type: 'integer' } }), 10) }))
  return { output, cost }
}

const people: Stage = async c => {
  if (!(await painsOf(c)).length && !(await deskOf(c)).viewers.length) throw new Error('It needs real words or viewers first, to know what is still open')
  return await ask(c, 'people', { words: await wordsOf(c), viewers: await viewersOf(c), brief: await briefOf(c) }, obj({ questions: some(obj({ question: str, settles: say('What the answer settles') }), 5, 5), who: some(obj({ who: say('A kind of person, never a name'), where: say('Where the owner might meet them') }), 3, 1) }))
}
/** Gets no tool at all, so a sentence that asks for more than a text cannot do more. */
const own: Stage = async c => {
  const wish = setting<string>(c, 'wish').trim() || (await deskOf(c)).wish.trim()
  if (!wish) return nothing('Write in a sentence what it should do.')
  const { output, cost } = await ask(c, 'own', { wish, notes: await notesOf(c), brief: await briefOf(c), viewers: await viewersOf(c), strategy: await strategyOf(c), results: await resultsOf(c), rules: (await deskOf(c)).rules }, obj({ question: maybe('Only if the sentence can be understood in two ways'), title: str, text: str, points: list(str, 12), missing: list(str, 8) }))
  return { output: output.question ? { wish, question: output.question } : { ...output, wish }, cost }
}

/** Opens the page behind the link. What the page does is measured here, and an agent only compares the promise. */
const landing: Stage = async c => {
  const d = await deskOf(c), base = await addressOf(c.project.id)
  if (!base) throw new Error('The public address of the product is missing. Add it in the Publish step.')
  if (!onThisComputer()) throw new Error('Pages are only opened on your own computer')
  const linked = (p: Piece) => tagged(base, p)!, all = (await open(c)).filter(p => (approved(p) || p.kind === 'ad') && !pageDone(p, linked(p))).slice(0, 10)
  return each(c, all, 'Every approved piece and every ad has its page checked.', async p => {
    const link = linked(p), row: Landing = { version: newest(p).n, link, at: Date.now(), status: null, ms: null, tagKept: false, counts: null, promise: null, says: '', problem: null }; let cost = 0
    try { const r = await land(link); Object.assign(row, { status: r.status, ms: r.ms, tagKept: new URL(r.at).searchParams.get('utm_content') === `piece-${p.id}`, counts: counter(r.html) })
      if (r.status < 400) { const a = await ask(c, 'landing', { piece: whole(p), page: web('the page behind the link', readable(r.html) || 'The page shows no text without running its scripts.') }, obj({ promise: FELT, says: say('What is kept and what is missing, in two sentences') })); row.promise = a.output.promise; row.says = a.output.says; cost = a.cost } } catch (e) { if (c.signal.aborted) throw e; row.problem = (e as Error).message }
    await note(p.id, () => ({ landing: row }))
    return { row: { ...row, stops: pageStops(row, { ad: p.kind === 'ad', counted: d.counted, version: row.version, link }) }, cost }
  })
}
const pageDone = (p: Piece, link: string) => p.landing?.version === newest(p).n && p.landing.link === link && p.landing.status !== null && p.landing.status < 400 && !!p.landing.counts && p.landing.tagKept
const policy: Stage = async c => each(c, (await open(c)).filter(p => p.kind === 'ad' && p.policy?.version !== newest(p).n).slice(0, 6), 'Every open ad was checked against the rules of its platform.', async p => {
  const { output, cost } = await ask(c, 'policy', { platform: p.platform, piece: `${whole(p)}${p.visual ? `\n\nPicture or video: ${p.visual.shows}. Words on it: ${p.visual.words}` : ''}` }, obj({ pages: list(obj({ url: str, read: str }), 6), findings: list(obj({ what: say('What in the ad may break it'), rule: say('The rule, in your words'), url: maybe('The page it stands on') }), 5), unread: maybe('What could not be opened') }), { tools: WEB })
  const pages = output.pages.flatMap((x: any) => { const url = address(x.url), read = day(x.read); return url && read ? [{ url, read }] : [] }), row: Policy = { version: newest(p).n, platform: p.platform, at: Date.now(), pages, findings: output.findings.map((f: any) => ({ ...f, url: address(f.url) })), unread: pages.length ? output.unread : output.unread ?? 'No page with rules could be read, so nothing was checked' }
  await note(p.id, () => ({ policy: row }))
  return { row, cost }
})

/* Before a product exists */
const WITH = obj({ value: num(), fact: maybe('Id of the fact it comes from') }), SCORE = obj({ points: { type: 'number', minimum: 0, maximum: 5 }, why: str, facts: list(str, 6) })
const LABELS = ['verified', 'study', 'vendor', 'said', 'estimate', 'guess'], OWN_PARTS = ['pain', 'money', 'reach', 'fit', 'direction'] as const
/** Nothing is chosen yet: many markets, looked for in different places, and you pick one of three. */
async function wide(c: Ctx): Promise<StageResult> {
  // This one searches the web, so it hears what kind of products there are and never their names.
  const have = [...new Set((await mapEach(await projects.all(), async p => (await latest(p, 'analyse'))?.category)).filter(Boolean))].slice(0, 12).join('; ') || 'nothing that is known'
  const look = async (more: string) => await ask(c, 'marketWide', { more, have }, obj({ markets: some(obj({ name: str, door: oneOf(...Object.keys(DOORS)), pays: str, sign: str, url: str, day: maybe('For a dated change: the day it takes effect') }), 12, 3), best: some(obj({ name: str, why: str }), 3, 1) }), { tools: WEB })
  const good = (o: any) => o.markets.filter((m: any) => address(m.url) && (m.door !== 'change' || /^\d{4}-\d{2}/.test(m.day ?? '')))
  const doors = (all: any[]) => new Set(all.map(m => m.door)); let { output, cost } = await look(''), all = good(output), best = output.best
  if (doors(all).size < ENOUGH_DOORS || all.length < 8) {
    const more = await look(`You have these already: ${web('public pages', all.map((m: any) => m.name).join(', ')) || 'none'}. Look in the places you left out: ${Object.entries(DOORS).filter(([k]) => !doors(all).has(k)).map(x => x[1]).join(', ') || 'any'}.`)
    cost += more.cost; all = [...new Map([...all, ...good(more.output)].map(m => [m.name.toLowerCase(), m])).values()].slice(0, 12); best = [...best, ...more.output.best]
  }
  const kept_ = best.filter((b: any, i: number) => all.some((m: any) => m.name === b.name) && best.findIndex((x: any) => x.name === b.name) === i).slice(0, 3), short = [doors(all).size < ENOUGH_DOORS && `Only ${doors(all).size} of ${ENOUGH_DOORS} places gave a market`, all.length < 8 && `Only ${all.length} markets had a source`].filter(Boolean).join('. ')
  if (!all.length) throw new Error('No market came with a source that can be opened')
  await addMarkets(c.project.id, all.map((m: any) => ({ name: m.name, start: 'nothing' as const, door: m.door, pays: m.pays, sign: m.sign, url: address(m.url), kept: kept_.find((b: any) => b.name === m.name)?.why ?? null })))
  return { output: { choose: kept_, markets: all, ...(short && { gap: short }) }, cost }
}
/** A market that is read again keeps your answers. A yes only stays for the same idea with a verdict that still carries it, and an idea that was handed over is never lost. */
function answered(now: Market['ideas'], was: Pick<Market, 'idea' | 'ideas'>): Market['ideas'] {
  const same = (a: Market['ideas'][number], b: Market['ideas'][number]) => !!was.idea && now.length === 1 && b.n === 1 || a.title.trim().toLowerCase() === b.title.trim().toLowerCase()
  const all = now.map(i => { const old = was.ideas.find(o => same(i, o)); return old ? { ...i, handed: old.handed, say: old.handed || old.say === 'no' || old.say === 'yes' && old.what === i.what && (i.verdict === 'go' || i.verdict === 'narrow') ? old.say : null } : i })
  return [...all, ...was.ideas.filter(o => o.handed && !now.some(i => same(i, o))).map((o, k) => ({ ...o, n: all.length + k + 1, best: false }))]
}
const market: Stage = async c => {
  const d = await deskOf(c), said = d.market.trim()
  // A run that names no market follows the text in the step, or takes a wide look.
  const id = c.run.params.market ?? (said && !c.run.params.wide ? d.markets.find(m => m.name === said.slice(0, 160))?.id ?? (await addMarkets(c.project.id, [{ name: said.slice(0, 160), start: 'market' }]))[0] : null)
  if (id === null) return await wide(c)
  const m = (await deskOf(c)).markets.find(x => x.id === id); if (!m) throw new Error('This market is no longer here')
  const { output: o, cost } = await ask(c, 'market', { market: m.start === 'nothing' ? web('a search of public pages', m.name) : m.name, idea: m.idea ? `The owner has one idea already. Judge this one and no other: ${m.idea}` : 'Write three to five ideas for a product one person could build here.' }, obj({
    question: str, facts: some(obj({ id: str, what: str, label: oneOf(...LABELS), url: maybe('Where'), read: maybe('Day') }), 60),
    size: obj({ buyers: WITH, low: WITH, high: WITH, check: say('Compared with players that are known') }), winners: list(obj({ name: str, url: str, signs: list(str, 3), apart: maybe('Taken apart: how it wins') }), 10), failed: list(obj({ name: str, why: str, url: str }), 4),
    words: list(obj({ problem: str, people: { type: 'integer' }, url: str }), 8), full: obj(Object.fromEntries(Object.entries(FULLNESS).map(([k, name]) => [k, { ...WITH, description: name }]))),
    paying: { type: 'boolean', description: 'Somebody in this market pays for a product today' }, price: obj({ kind: oneOf('app', 'web'), currency: say('Three letters, such as EUR. All amounts of money in size and price are in it'), install: WITH, click: WITH, signup: { ...WITH, description: 'Share of visitors that sign up, as a part of one' }, paying: { ...WITH, description: 'Share that pays, as a part of one' }, year: { ...WITH, description: 'What a customer pays in the first year' } }),
    prices: list(obj({ channel: str, unit: oneOf(...Object.keys(UNITS)), low: num(), high: num(), currency: say('Three letters, as the source gives it'), where: say('Country or region the price is for, or "not said"'), fact: str }), 16),
    ideas: some(obj({ title: str, forWhom: str, what: str, scores: obj(Object.fromEntries(OWN_PARTS.map(k => [k, SCORE]))), repair: obj({ possible: { type: 'boolean' }, how: str }) }), m.idea ? 1 : 5),
  }), { tools: WEB })
  const good = o.facts.filter((f: any) => ['estimate', 'guess'].includes(f.label) || (address(f.url) && day(f.read))), missing = o.facts.filter((f: any) => !good.includes(f)).map((f: any) => f.what), ids = new Set(good.map((f: any) => f.id))
  const v = (x: any): number | null => x && ids.has(x.fact) && Number.isFinite(x.value) ? x.value : null
  const signs = Object.fromEntries(Object.keys(FULLNESS).map(k => [k, v(o.full[k])])), space = room(signs), buyers = v(o.size.buyers), low = v(o.size.low), high = v(o.size.high)
  const price = Object.fromEntries(['install', 'click', 'signup', 'paying', 'year'].map(k => [k, v(o.price[k])])), cost_ = customerCost({ kind: o.price.kind, ...price }), money = /^[A-Za-z]{3}$/.test(o.price.currency?.trim() ?? '') ? o.price.currency.trim().toUpperCase() : null, prices = channelPrices(o.prices, ids as Set<string>)
  const known = json({ facts: good, size: { buyers, low, high, check: o.size.check }, winners: o.winners, failed: o.failed, words: o.words, fullness: space.read, room: space.room, currency: money, customer: cost_, prices, ideas: o.ideas.map((i: any, n: number) => ({ n: n + 1, title: i.title, forWhom: i.forWhom, what: i.what, points: i.scores })) })
  const against = await ask(c, 'against', { facts: web('market research', known), owner: d.rules.trim() ? `\nWhat the owner wrote about themself. Use it only to judge how well each idea fits them, and give "owner" as the fact there:\n${d.rules}` : '' }, obj({ wrong: say('What is most likely to go wrong'), case: some(str, 6), lower: list(obj({ idea: { type: ['integer', 'null'], description: 'Number of the idea, or null for all' }, part: oneOf(...OWN_PARTS), points: { type: 'number', minimum: 0, maximum: 5 }, why: str, facts: some(str, 6) }), 12), changes: say('The one fact that would change your mind') }))
  // The less flattering number counts, if it names facts that exist. A score without any fact is no score.
  const judged = o.ideas.map((i: any, at: number) => {
    const parts = Object.fromEntries(Object.entries<any>(i.scores).map(([k, s]) => { const mine = s.facts.some((f: string) => ids.has(f)) ? s.points : null, less = against.output.lower.filter((l: any) => l.part === k && (l.idea === null || l.idea === undefined || l.idea === at + 1) && l.facts.some((f: string) => ids.has(f) || k === 'fit' && f === 'owner')).map((l: any) => l.points); return [k, mine === null ? null : Math.min(mine, ...less)] }))
    return { n: at + 1, title: i.title, forWhom: i.forWhom, what: i.what, ...verdict(parts, { room: space.room, empty: signs.rivals !== null && signs.rivals < 3 && !o.paying, repair: i.repair.possible }), why: Object.fromEntries(Object.entries<any>(i.scores).map(([k, s]) => [k, s.why])), repair: i.repair.how }
  })
  const order = { go: 3, narrow: 2, stop: 1, unknown: 0 } as const, best = [...judged].sort((x, y) => order[y.verdict as 'go'] - order[x.verdict as 'go'] || (y.score ?? -1) - (x.score ?? -1))[0]
  let docs = null, more = 0
  if (setting<boolean>(c, 'documents') && (best.verdict === 'go' || best.verdict === 'narrow')) {
    const r = await ask(c, 'documents', { verdict: best.verdict, idea: `${best.title}: ${best.what} For ${best.forWhom}.`, narrow: best.verdict === 'narrow' ? ` Plan for the narrower version: ${best.repair}` : '', facts: web('market research', known) }, obj({ brief: str, requirements: str, test: str, build: obj({ goal: str, phases: some(obj({ name: str, outcome: str, tasks: list(obj({ title: str, detail: str, done: str, priority: oneOf('high', 'medium', 'low'), effort: oneOf('S', 'M', 'L') }), 8) }), 4, 2) }), marketing: str }))
    docs = r.output; more = r.cost
  }
  await desks.change(c.project.id, d => { const x = d.markets.find(x => x.id === id); if (x) Object.assign(x, { run: c.run.id, verdict: best.verdict, score: best.score, read: Date.now(), ideas: answered(judged.map((i: any) => ({ n: i.n, title: i.title, forWhom: i.forWhom, what: i.what, parts: i.parts, score: i.score, verdict: i.verdict, repair: i.repair, best: i === best, say: null, handed: null })), x) }) })
  return { output: { id, market: m.name, question: o.question, parts: best.parts, score: best.score, verdict: best.verdict, why: best.why, idea: best.title, ideas: judged, facts: good, missing, size: { buyers, low: buyers && low ? buyers * low : null, high: buyers && high ? buyers * high : null, check: o.size.check }, winners: o.winners.filter((w: any) => address(w.url)), failed: o.failed.filter((w: any) => address(w.url)), words: o.words.filter((w: any) => w.people >= ENOUGH_PEOPLE && address(w.url)), fullness: space, price: { kind: o.price.kind, currency: money, ...price, from: Object.fromEntries(Object.keys(price).filter(k => price[k] !== null).map(k => [k, o.price[k].fact])) }, prices, customer: cost_, against: against.output, repair: { how: best.repair }, documents: docs, read: today() }, cost: cost + against.cost + more }
}

export const MARKETING_STAGES: Record<MarketingKind, Stage> = {
  'm-market': market, 'm-brief': brief, 'm-words': words, 'm-viewers': viewers, 'm-platforms': platforms, 'm-watch': watch, 'm-ads': ads, 'm-signals': signals, 'm-teardown': teardown, 'm-answers': answers, 'm-strategy': strategy, 'm-ideas': ideas, 'm-formats': formats,
  'm-hooks': hooks, 'm-drafts': drafts, 'm-adverts': adverts, 'm-visuals': visuals, 'm-reuse': reuse, 'm-facts': facts, 'm-reading': reading, 'm-doubt': doubt, 'm-voice': voice, 'm-landing': landing, 'm-policy': policy, 'm-publish': publish, 'm-results': results, 'm-promote': promote, 'm-tests': tests, 'm-moments': moments, 'm-replies': replies, 'm-people': people, 'm-own': own,
}
