/** The steps of a work item between picking it and building it: try it, work out what is right, review that, and compare before and after. */
import { existsSync, readdirSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { DATA_DIR } from './config.ts'
import { runAgent } from './agents/index.ts'
import { atomic, findings } from './db.ts'
import { git } from './discover.ts'
import { activePersonas } from './evidence.ts'
import { mine, NO_PAGE, openPrs, whoFound } from './fix.ts'
import { buildIt } from './offer.ts'
import { checkout, retestText, writeRetest } from './github.ts'
import { browserFor, codeTools, emptyDir, ground, known, latest, list, loginText, obj, oneOf, openProduct, reader, setting, str, VOICE, type Ctx, type StageResult } from './stages.ts'
import { acceptOf } from './plan.ts'
import { tiersOf } from './testbeds/index.ts'
import { isOutside, learned, told } from './told.ts'
import type { Compare, Finding, Persona, Project, Retest, Try, Work } from './types.ts'
import { winner } from './vote.ts'

const NEWCOMER: Persona = { id: 'newcomer', name: 'Robin', role: 'somebody who sees this product for the first time', goal: 'Find out whether this change is good for the people who use it', context: 'You have no stake in the product or in the idea.', device: 'desktop', patience: 'medium' }
export const save = (id: number, patch: Partial<Work>) => atomic(async () => { const f = await findings.get(id); if (f) await findings.setWork(id, { tries: [], spec: null, review: null, compare: null, ...f.work, ...patch }) })

/** The persona it fits best first, then the others. */
export async function peopleFor(p: Project, f: Finding, most: number): Promise<Persona[]> {
  const first = (await whoFound(p, f))?.who, all = activePersonas(p.config.personas)
  return [...(first ? [all.find(x => x.id === first.id) ?? first] : []), ...all.filter(x => x.id !== first?.id)].slice(0, most)
}
/** Somebody who neither reported it nor tried it before. */
export async function independent(p: Project, f: Finding): Promise<Persona> {
  const met = new Set([(await whoFound(p, f))?.who.id, ...(f.work?.tries.map(t => t.personaId) ?? [])])
  return activePersonas(p.config.personas).find(x => !met.has(x.id)) ?? NEWCOMER
}
const play = (who: Persona) => `You are ${who.name}, ${who.role}. ${who.context}\nDevice: ${who.device}. Patience: ${who.patience}.`
const place = (c: Ctx, who: Persona) => Math.max(0, c.project.config.personas.findIndex(p => p.id === who.id))
const from = (who: Persona, account?: string) => `${who.name}, ${who.role}${account ? ` (${account})` : ''}`
const shots = (c: Ctx) => join(DATA_DIR, 'shots', String(c.run.id))
const real = (c: Ctx, name: unknown) => typeof name === 'string' && /^(ref-)?\d+\.jpg$/.test(name) && existsSync(join(shots(c), name)) ? name : null

export async function tryout(c: Ctx): Promise<StageResult> {
  const f = await mine(c), who = c.project.config.personas.find(p => p.id === c.run.params.personaId), bug = f.kind === 'bug'
  if (!who) throw new Error('This persona was removed from the project')
  const keepTry = (t: Try) => atomic(async () => save(f.id, { tries: [...((await findings.get(f.id))?.work?.tries ?? []).filter(x => x.personaId !== who.id), t] })), base = { personaId: who.id, runId: c.run.id, at: Date.now() }
  const schema = (shot: boolean) => obj({
    result: { ...oneOf('met', 'not_met', 'could_not_tell'), description: bug ? 'met if the problem happened to you. not_met if you went through it and it did not.' : 'met if you missed what is asked for. not_met if the product already gives it to you.' },
    steps: { type: 'string', description: 'What you did, so somebody else can repeat it' }, saw: { type: 'string', description: 'What happened, in 1 to 3 sentences' },
    wish: { type: 'string', description: 'What would have served you better, in your own words. Empty if nothing.' }, ...(shot && { screenshot: { type: 'string', description: 'The file name of the screenshot that shows it best, such as 3.jpg' } }),
  })
  const open = await openProduct(c, who.tier, who.name, place(c, who))
  if (!open) {
    c.log('note', 'This project has no web page to open, so the persona follows it through the code instead.')
    const { output, cost } = await runAgent<any>({
      ...reader(c), tools: ['Read', 'Grep', 'Glob'], schema: schema(false),
      system: `You play one specific person and follow what a product would do for them by reading its code, because it cannot be opened here. You say what the code shows, not what you were told to expect.\n${VOICE}`,
      prompt: `${play(who)}\n\nSomebody reported or asked for this:\n${told(f)}\n\nFind the screens and the code it is about and follow, step by step, what would happen to you. Answer could_not_tell unless the code leaves no doubt. Name the files in the steps.\n\n${await known(c.project)}`,
    })
    const t: Try = { ...base, who: from(who), result: output.result, steps: `Read in the code, not tried: ${output.steps}`, saw: output.saw, wish: output.wish, shot: null }
    await keepTry(t)
    return { output: { findingId: f.id, ...t }, cost }
  }
  try {
    c.log('step', `Opening ${open.visit.url} as ${who.name}`)
    const { output, cost } = await runAgent<any>({
      cwd: emptyDir(), tools: [], signal: c.signal, onEvent: (type, text) => c.log(type, open.hide(text)), mcp: browserFor(c, open, who.device),
      system: `You play one specific person using a product as it is today. Stay in character while you use it, then report as a careful UX researcher. You say what you see, not what you were told to expect.\n${VOICE}`,
      schema: schema(true),
      prompt: `${play(who)}

Somebody reported or asked for this:
${told(f)}

${bug ? 'Open / in the browser and do what they were doing, the way you would. Find out whether it happens to you too. If it does not at first, vary what they may have done differently: another order, another device width, going back, reloading.' : 'Open / in the browser and try to get what they want with the product as it is today. How far do you get, and what does it cost you? Find out first whether the product already has it somewhere else.'}
Take a screenshot of the place where it matters. Stop after about ${setting<number>(c, 'actions') || 25} actions.
${loginText(open)}${open.account ? 'Never write the password in your report.' : ''}
${ground(c, open)}`,
    })
    const o = JSON.parse(open.hide(JSON.stringify(output))), t: Try = { ...base, who: from(who, open.account), result: o.result, steps: o.steps, saw: o.saw, wish: o.wish, shot: real(c, o.screenshot) }
    await keepTry(t)
    return { output: { findingId: f.id, ...t }, cost }
  } finally { open.visit.stop() }
}

export async function expect(c: Ctx): Promise<StageResult> {
  const f = await mine(c), bug = f.kind === 'bug', a = await latest(c.project, 'analyse')
  const { output, cost } = await runAgent<any>({
    ...reader(c), tools: codeTools(c, isOutside(f)),
    system: `You work out what a product should do before anybody changes it. You decide from what the product promises, what its code and tests intend and what its users need, and you say which of these you used. You can only read.\n${VOICE}`,
    schema: obj({
      behaviour: { type: 'string', description: bug ? 'What should happen instead, step by step, as the user sees it' : 'What the user sees and does, step by step, in the smallest version that gives them what they came for' },
      why: { type: 'string', description: 'What settles it, with the file, text or need it comes from' },
      accept: { ...list(str, 6), description: 'What somebody can check in the product to say it is done. One observable thing each.' },
      where: { type: 'string', description: 'The screens and files it belongs in' },
      question: { type: 'string', description: 'A decision only the founder can take, with the answer you assumed. Empty if there is none.' },
    }),
    prompt: `${bug ? `Find the right behaviour for this problem in "${c.project.name}".` : `Suggest the experience for this wish in "${c.project.name}".`}${a ? ` The product: ${a.oneLiner}` : ''}

${told(f)}
${learned(f)}

- Read the code of the part it is about, the texts around it, and its tests.
- ${bug ? 'What the code does today is not proof that it is right. If two readings are possible, take the one that fits the rest of the product and costs the user least.' : 'Start from the need behind the wish, not from the solution somebody proposed. Fit it into the screens that exist, in the words and patterns of the product. Say what you leave out.'}
- ${buildIt(f)}

${await known(c.project)}`,
  })
  const spec = { ...output, runId: c.run.id, at: Date.now() }
  await save(f.id, { spec, review: null, plan: null })
  return { output: { findingId: f.id, ...output }, cost }
}

export async function critique(c: Ctx): Promise<StageResult> {
  const f = await mine(c), who = await independent(c.project, f), design = await winner(f.id), a = await latest(c.project, 'analyse'), look = design?.candidate.picture?.file ?? design?.candidate.file, page = look ? join(design!.dir, look) : null
  const { output, cost } = await runAgent<any>({
    cwd: emptyDir(), ...(page && { addDirs: [design!.dir] }), tools: page ? ['Read'] : [], signal: c.signal, onEvent: c.log,
    system: `You play one specific person who is asked about a change before it is built. You did not come up with it and owe nobody a yes. You judge it by what it would do for you and for others like you.\n${VOICE}`,
    schema: obj({
      verdict: { ...oneOf('good', 'change', 'drop'), description: 'good: build it like this. change: build it with the changes you list. drop: it does not help, or it makes something else worse.' },
      says: { type: 'string', description: 'Your judgement in 1 to 3 sentences, in your own voice' }, changes: { ...list(str, 5), description: 'Only for change: what has to be different, one thing each' },
    }),
    prompt: `${play(who)}

The product: ${a?.oneLiner ?? c.project.name}

This is planned:
${told(f)}
${learned({ ...f, work: f.work && { ...f.work, review: null } })}
${design ? `\nThe chosen design, "${design.candidate.title}": ${design.candidate.idea}${page ? `\nLook at it first: ${page}` : ''}` : ''}

Go through it in your head as if you met it in the product. Would you notice it, understand it and get what you need? What would annoy you, or what is missing? Ask for a change only if you would really miss it.`,
  })
  const review = { ...output, changes: output.verdict === 'change' ? output.changes : [], who: from(who), runId: c.run.id, at: Date.now() }
  // A plan made before this did not know it.
  await save(f.id, { review, plan: null })
  return { output: { findingId: f.id, ...review }, cost }
}

/** The same person uses the product as it was and as it would be, one after the other. */
export async function compare(c: Ctx): Promise<StageResult> {
  const f = await mine(c), prs = openPrs(f)
  if (!f.fix || !prs.length) throw new Error('There is no open pull request to compare')
  const who = setting(c, 'who') === 'other' ? await independent(c.project, f) : (await whoFound(c.project, f))?.who ?? NEWCOMER, tier = who.tier ?? tiersOf(c.project)[0]?.id
  c.log('step', 'Getting the changed code from GitHub')
  const all = await checkout(c.project, f.id, prs, c.signal), commits = prs.map(p => git(all.find(x => x.repo.name === p.repo)!.dir, 'rev-parse', 'HEAD')), asked = acceptOf(f).length ? `\nIt was meant to do this:\n${acceptOf(f).map(a => `- ${a}`).join('\n')}` : ''
  let cost = 0, account: string | undefined
  const visit = async (changed: boolean, schema: object, task: string) => {
    const open = await openProduct(c, tier, who.name, place(c, who), changed ? repo => all.find(x => x.repo.name === repo)?.dir : undefined)
    if (!open) return null
    account = open.account
    try {
      c.log('step', `Using the ${changed ? 'changed' : 'present'} version as ${who.name}`)
      const r = await runAgent<any>({
        cwd: emptyDir(), tools: [], signal: c.signal, onEvent: (type, text) => c.log(type, open.hide(text)), mcp: browserFor(c, open, who.device),
        system: `You play one specific person who compares two versions of a product. You are fair and hard to impress: newer is not better by itself, and you say what you see.\n${VOICE}`, schema,
        prompt: `${play(who)}\n\n${task}\n\nOpen / in the browser. Take a screenshot of the place where it matters. Stop after about 20 actions.\n${loginText(open)}${open.account ? 'Never write the password in your report.' : ''}\n${ground(c, open)}`,
      })
      cost += r.cost
      return JSON.parse(open.hide(JSON.stringify(r.output)))
    } finally { open.visit.stop() }
  }
  const finish = async (o: Compare, retest: Retest): Promise<StageResult> => {
    await save(f.id, { compare: o })
    await atomic(async () => { const now = await findings.get(f.id); if (now?.fix) await findings.setFix(f.id, { ...now.fix, retest }) })
    for (const p of prs) await writeRetest(p, retestText(retest)).catch(e => c.log('blocked', `The result was not added to the pull request: ${e.message}`))
    return { output: { findingId: f.id, ...o }, cost }
  }
  const unknown = async (): Promise<StageResult> => { const o: Compare = { verdict: 'could_not_tell', before: '', after: NO_PAGE, shotBefore: null, shotAfter: null, who: from(who), runId: c.run.id, at: Date.now() }; return await finish(o, { verdict: 'could_not_tell', who: o.who, same: true, steps: '', saw: NO_PAGE, shot: null, broke: [], commits, runId: c.run.id, at: o.at }) }
  const picture = { type: 'string', description: 'The file name of the screenshot that shows it best, such as 3.jpg' }
  try {
    const before = await visit(false, obj({ steps: str, saw: { type: 'string', description: 'How it went and what it cost you, in 1 to 3 sentences' }, screenshot: picture }), `Use the product as it is today and try to get this done:\n${told(f)}`)
    if (!before) return await unknown()
    // The second visit numbers its pictures from 1 again.
    if (existsSync(shots(c))) for (const s of readdirSync(shots(c))) if (/^\d+\.jpg$/.test(s)) renameSync(join(shots(c), s), join(shots(c), `ref-${s}`))
    const shotBefore = real(c, `ref-${before.screenshot}`)
    // The first copy is cleared a few seconds after it stops, and the next one uses the same folder.
    await pause(6500, null, { signal: c.signal })
    const after = await visit(true, obj({
      verdict: { ...oneOf('better', 'same', 'worse', 'could_not_tell'), description: 'better only if you got there with less effort or doubt, or could do something you could not before' },
      steps: str, saw: { type: 'string', description: 'What is different for you now, in 1 to 3 sentences' }, screenshot: picture, broke: { ...list(str, 4), description: 'Things close to the change that look broken now. Empty if none.' },
    }), `You used this product before and tried to get this done:\n${told(f)}\n\nBefore the change, you did: ${before.steps}\nIt went like this: ${before.saw}\n\nNow you use the changed version. Do the same, then say whether it is better for you.${asked}`)
    if (!after) return await unknown()
    const shot = real(c, after.screenshot), verdict: Compare['verdict'] = after.verdict === 'better' && (!after.steps.trim() || !shot) ? 'could_not_tell' : after.verdict
    const o: Compare = { verdict, before: before.saw, after: after.saw, shotBefore, shotAfter: shot, who: from(who, account), runId: c.run.id, at: Date.now() }
    const retest: Retest = { verdict: verdict === 'better' ? 'fixed' : verdict === 'could_not_tell' ? 'could_not_tell' : 'still_there', who: o.who, same: true, steps: after.steps, saw: `Before: ${o.before} Now: ${o.after}`, shot, broke: verdict === 'could_not_tell' ? [] : after.broke, commits, runId: c.run.id, at: Date.now() }
    return await finish(o, retest)
  } catch (e) { throw Object.assign(e as Error, { cost: cost + ((e as { cost?: number }).cost ?? 0) }) }
}
