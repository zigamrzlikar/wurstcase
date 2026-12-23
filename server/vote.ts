/** Two designs at a time: the winner meets the next one, until one is left and gets built. */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DATA_DIR } from './config.ts'
import { ballots, findings, projects, runs, settings } from './db.ts'
import { runAgent } from './agents/index.ts'
import { chosen } from './fields.ts'
import { voteMoved } from './flows.ts'
import { canFix } from './github.ts'
import { alert, linkTo } from './notify.ts'
import { save as saveWork } from './items.ts'
import { build } from './propose.ts'
import { enqueue } from './queue.ts'
import { latest, list, obj, reader, setting, str, VOICE, type Ctx, type StageResult } from './stages.ts'
import { learned, told } from './told.ts'
import type { Ballot, Candidate, Choices, Finding } from './types.ts'

export const ballotDir = (id: number) => join(DATA_DIR, 'ballots', String(id))
const now = () => Date.now()
export const openRound = (b: Ballot) => { const r = b.rounds.at(-1); return r && r.winner === null ? r : null }
const need = (id: number) => { const b = ballots.get(id); if (!b) throw new Error('This vote no longer exists'); return b }
const going = (id: number) => { const b = need(id); if (b.status === 'decided' || b.status === 'stopped') throw new Error('This vote is over'); return b }
const save = (b: Ballot) => { ballots.save(b); voteMoved(b); return b }

/** Starts a vote about a finding, or gives the one that is going. */
export function startVote(f: Finding, o: { flow?: number; step?: string; set?: Choices; note?: string; implement?: boolean } = {}): Ballot {
  const old = ballots.forFinding(f.id)
  if (old && old.status !== 'decided') { if (o.flow && old.flow !== o.flow) { old.flow = o.flow; old.step = o.step ?? null; ballots.save(old) } return old }
  const device = chosen<string>('vote', o.set, 'device'), seen = runs.get(f.runId)?.output?.persona?.device ?? (/\b(phone|mobile)\b/i.test(f.evidence) ? 'mobile' : 'desktop')
  const b = ballots.insert({ projectId: f.projectId, findingId: f.id, flow: o.flow ?? null, step: o.step ?? null, status: 'making', device: device === 'auto' ? seen === 'mobile' ? 'mobile' : 'desktop' : device as Ballot['device'], candidates: [], rounds: [], queue: [], champion: null, limit: chosen('vote', o.set, 'designs'), implement: o.implement ?? true, note: o.note ?? '', error: null, createdAt: now(), finishedAt: null })
  draw(b, o.set)
  return b
}
function draw(b: Ballot, set?: Choices) {
  const old = set ?? runs.forProject(b.projectId, 1000).find(r => r.kind === 'vote' && r.params.ballot === b.id)?.params.set
  enqueue(b.projectId, 'vote', 'manual', { ballot: b.id, findingId: b.findingId, ...(b.flow && { flow: b.flow, step: b.step! }), ...(old && { set: old }) })
}

/** Puts the next two against each other, asks for a new design, or ends the vote. */
function next(b: Ballot): Ballot {
  if (openRound(b)) { b.status = 'open'; return save(b) }
  if (b.champion === null && b.queue.length) b.champion = b.queue.shift()!
  if (b.champion !== null && b.queue.length) {
    b.rounds.push({ pair: [b.champion, b.queue.shift()!], votes: [], winner: null }); b.status = 'open'; b.error = null
    save(b)
    alert('vote', 'Two designs to compare', `${projects.get(b.projectId)?.name}: ${findings.get(b.findingId)?.title}\n${linkTo(`vote/${b.id}`)}`)
    return b
  }
  if (b.champion !== null && b.candidates.length >= b.limit) return decide(b, b.champion)
  b.status = 'making'; b.error = null
  save(b); draw(b)
  return b
}

function decide(b: Ballot, winner: number): Ballot {
  Object.assign(b, { champion: winner, status: 'decided', finishedAt: now(), queue: [], error: null })
  b.rounds = b.rounds.filter(r => r.winner !== null || r.votes.length)
  const f = findings.get(b.findingId), p = projects.get(b.projectId)!
  save(b)
  // A plan made before the design was chosen did not know it.
  if (f?.work?.plan && !f.fix) saveWork(f.id, { plan: null })
  // Inside a workflow the step behind the vote builds it.
  if (!b.flow && b.implement && f && canFix(p) && f.status !== 'dismissed') {
    if (f.status === 'new') findings.setStatus(f.id, 'accepted')
    build(findings.get(f.id)!, 'manual')
  }
  return b
}

function closeRound(b: Ballot): Ballot {
  const r = openRound(b)!, n = (x: number | 'neither') => r.votes.filter(v => v.pick === x).length, [a, z] = r.pair
  // The one that was there first stays in a tie.
  r.winner = n('neither') > Math.max(n(a), n(z)) ? 'neither' : n(z) > n(a) ? z : a
  b.champion = r.winner === 'neither' ? null : r.winner
  // Nothing has won yet, so there is at least one more design to come.
  if (r.winner === 'neither') b.limit = Math.max(b.limit, b.candidates.length + 1)
  return next(b)
}

const who = (id: unknown) => { const v = settings.get().voters, x = v.find(p => p.id === id) ?? (v.length === 1 ? v[0] : null); if (!x) throw new Error('Say who is voting first'); return x }
/** One person's choice. The round ends when everyone has voted. */
export function cast(id: number, voter: unknown, choice: unknown, why: unknown): Ballot {
  const b = going(id), r = openRound(b), v = who(voter), pick = choice === 'neither' ? choice : Number(choice)
  if (!r) throw new Error('There is nothing to compare right now')
  if (pick !== 'neither' && !r.pair.includes(pick)) throw new Error('This design is not in this round')
  r.votes = [...r.votes.filter(x => x.who !== v.id), { who: v.id, pick, why: String(why ?? '').trim().slice(0, 1000), at: now() }]
  return settings.get().voters.every(p => r.votes.some(x => x.who === p.id)) ? closeRound(b) : save(b)
}
/** Goes on without the people who have not voted. */
export function endRound(id: number) { const b = going(id), r = openRound(b); if (!r?.votes.length) throw new Error('Nobody has voted yet'); return closeRound(b) }
export function takeNow(id: number, candidate: number) { const b = going(id); if (!b.candidates.some(c => c.id === candidate)) throw new Error('This design is not in this vote'); return decide(b, candidate) }
export function stopVote(id: number) { const b = need(id); if (b.status === 'decided' || b.status === 'stopped') return b; b.status = 'stopped'; b.finishedAt = now(); return save(b) }
export function retryVote(id: number) { const b = going(id); if (b.status !== 'stuck') throw new Error('This vote is not stuck'); return next(b) }

const PICTURE: [string, (b: Buffer) => boolean][] = [['png', b => b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'], ['jpg', b => b.subarray(0, 3).toString('hex') === 'ffd8ff'], ['webp', b => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP']]
/** Somebody's own proposal, in words, as a picture, or both. It meets the winner next. */
export function handIn(id: number, voter: unknown, raw: { title?: unknown; idea?: unknown; picture?: unknown }): Ballot {
  const b = going(id), v = who(voter), idea = String(raw.idea ?? '').trim().slice(0, 4000), data = raw.picture ? Buffer.from(String(raw.picture).replace(/^data:[^,]*,/, ''), 'base64') : null
  const type = data && PICTURE.find(([, is]) => is(data))?.[0]
  if (data && !type) throw new Error('The picture must be a PNG, JPEG or WebP')
  if (!idea && !data) throw new Error('Describe your idea or add a picture')
  const cid = b.candidates.length + 1
  if (data) { mkdirSync(ballotDir(b.id), { recursive: true }); writeFileSync(join(ballotDir(b.id), `${cid}.${type}`), data) }
  b.candidates.push({ id: cid, title: String(raw.title ?? '').trim().slice(0, 80) || `${v.name}'s proposal`, idea, by: v.name, file: type ? `${cid}.${type}` : null, at: now() })
  b.queue.push(cid)
  return b.status === 'stuck' ? next(b) : save(b)
}
/** Asks for one more design with a wish. It is drawn next, and the vote goes on at least that long. */
export function wish(id: number, voter: unknown, text: unknown): Ballot {
  const b = going(id), v = who(voter), t = String(text ?? '').trim().slice(0, 1500)
  if (!t) throw new Error('Say what the next design should do')
  b.note = `${b.note}\n- ${v.name}: ${t}`.trim(); b.limit = Math.max(b.limit, b.candidates.length + 1)
  return b.status === 'stuck' ? next(b) : save(b)
}

/** Called when a drawing job is over, however it ended. */
export function drawingEnded(ballot: number, error: string | null) {
  const b = ballots.get(ballot)
  if (b?.status !== 'making' || runs.active().some(r => r.kind === 'vote' && r.params.ballot === ballot)) return
  b.status = 'stuck'; b.error = error ?? 'The design was not finished'
  save(b)
}
/** After a restart: votes whose drawing was cut off. */
export const resumeVotes = () => { for (const b of ballots.all()) drawingEnded(b.id, 'The factory was stopped while this was drawn') }

/** The design that won, as the agent who builds it needs it. */
export function winner(findingId: number): { candidate: Candidate; dir: string } | null {
  const b = ballots.forFinding(findingId), c = b?.status === 'decided' && b.candidates.find(x => x.id === b.champion)
  return c ? { candidate: c, dir: ballotDir(b.id) } : null
}

const said = (b: Ballot) => b.rounds.filter(r => r.winner !== null).map((r, i) => {
  const name = (id: number) => `"${b.candidates.find(c => c.id === id)?.title}"`
  return `Round ${i + 1}: ${name(r.pair[0])} against ${name(r.pair[1])}. ${r.winner === 'neither' ? 'Neither was good enough.' : `${name(r.winner!)} won.`}${r.votes.filter(v => v.why).map(v => ` "${v.why}"`).join('')}`
}).join('\n')

export async function vote(c: Ctx): Promise<StageResult> {
  const b = need(Number(c.run.params.ballot)), f = findings.get(b.findingId)
  if (!f) throw new Error('This finding no longer exists')
  if (b.status !== 'making') return { output: { ballot: b.id, titles: [] }, cost: 0 }
  const first = b.champion === null && !b.queue.length, many = first ? 2 : 1, shots = join(DATA_DIR, 'shots', String(f.runId)), a = latest(c.project, 'analyse'), read = reader(c)
  const brief = latest(c.project, 'ux')?.brief ?? latest(c.project, 'visual')?.brief, look = latest(c.project, 'visual'), champion = b.candidates.find(x => x.id === b.champion), size = b.device === 'mobile' ? '390 by 844' : '1280 by 800'
  const dirs = [...read.addDirs ?? [], ...(existsSync(shots) ? [shots] : []), ...(existsSync(ballotDir(b.id)) ? [ballotDir(b.id)] : [])]
  c.log('step', first ? 'Drawing two designs' : 'Drawing the next design')
  const { output, cost } = await runAgent<any>({
    ...read, addDirs: dirs, tools: ['Read', 'Grep', 'Glob'],
    system: `You are a senior product designer who shows changes as finished screens, not as descriptions. You can only read; the pages you write are saved for you.\n${VOICE}`,
    schema: obj({ designs: { ...list(obj({
      title: { type: 'string', description: 'A name for the idea, 2 to 5 words' }, idea: { type: 'string', description: 'What is different for the user and why it is better, 1 to 3 sentences' },
      html: { type: 'string', description: 'One complete HTML page with its CSS inside' },
    }), many), minItems: many } }),
    prompt: `${first ? 'Design two clearly different solutions' : 'Design one more solution'} for this problem in "${c.project.name}"${a ? `: ${a.oneLiner}` : ''}

${told(f)}
${learned({ ...f, work: f.work && { ...f.work, review: null } })}
${existsSync(shots) ? `Screenshots of the product are in ${shots}. Look at the ones named above first.` : ''}

How to work:
1. Read the code of the screen it happened on: its layout, words, colours, type and components. The design has to look like this product with the problem solved, not like another product. Change more only where the problem is the look itself.
2. ${first ? 'The two must differ in the idea, such as where it goes, what is asked first or what is left out. Two colours of the same idea are one idea.' : 'It has to be a real alternative to the ones before, and take in what people said about them.'}
3. Draw the whole screen for a window of ${size} pixels, with real content from the product and the state that shows the change. No notes, arrows or captions in the page.
4. Write plain HTML and CSS in one page, under 400 lines. No scripts, no outside files, fonts or pictures: draw simple shapes with CSS or inline SVG. Use a system font close to the product's. It is shown as a still, so nothing may depend on a click.
${brief ? `\nWhat this kind of product needs:\n${JSON.stringify({ experience: brief.experience, look: brief.look, needs: brief.needs?.map((n: any) => n.need), references: brief.references?.map((r: any) => ({ name: r.name, lesson: r.lesson })) })}` : ''}
${look?.direction ? `\nThe direction from the last design review: ${look.direction}` : ''}
${setting(c, 'learn') ? `\nThe founder wants it to learn from: ${setting(c, 'learn')}` : ''}
${b.candidates.length ? `\nDesigns so far${existsSync(ballotDir(b.id)) ? `, with their pages in ${ballotDir(b.id)}` : ''}:\n${b.candidates.map(x => `- "${x.title}"${x.file ? ` (${x.file})` : ''}${x.id === b.champion ? ', leading now' : ''}: ${x.idea}`).join('\n')}` : ''}
${said(b) ? `\nWhat people chose and said:\n${said(b)}` : ''}${champion ? `\nThe next one has to beat "${champion.title}". Keep what won, and go further.` : ''}
${b.note ? `\nPeople asked for this. The last wish counts most:\n${b.note}` : ''}`,
  })
  // Somebody may have handed in a design or stopped the vote meanwhile.
  const fresh = ballots.get(b.id)
  if (!fresh || fresh.status !== 'making') return { output: { ballot: b.id, titles: [] }, cost }
  mkdirSync(ballotDir(b.id), { recursive: true })
  for (const d of output.designs.slice(0, many)) {
    if (!/<\w+/.test(d.html)) throw Object.assign(new Error('The design came back without a page'), { cost })
    const id = fresh.candidates.length + 1, file = `${id}.html`
    writeFileSync(join(ballotDir(b.id), file), d.html)
    fresh.candidates.push({ id, title: d.title, idea: d.idea, by: 'Agent', file, at: now() }); fresh.queue.push(id)
  }
  next(fresh)
  return { output: { ballot: b.id, titles: output.designs.map((d: any) => d.title) }, cost }
}
