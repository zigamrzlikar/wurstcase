/** An agent reads the code and says how it would build something, before anybody builds it. */
import { runAgent } from './agents/index.ts'
import { atomic, findings, projects, settings } from './db.ts'
import { designText, mine } from './fix.ts'
import { save } from './items.ts'
import { alert, linkTo } from './notify.ts'
import { holdsFor, needsPlan, planWaits, TOUCHES } from './plan.ts'
import { enqueue } from './queue.ts'
import { buildIt } from './offer.ts'
import { codeTools, known, latest, list, obj, oneOf, reader, str, VOICE, type Ctx, type StageResult } from './stages.ts'
import { isOutside, learned, told } from './told.ts'
import type { Finding, Plan, Run, Trigger } from './types.ts'

/** Starts building, or first has an agent plan it. The plan goes on to the build by itself if nobody has to say yes. */
export async function build({ id }: Pick<Finding, 'id'>, trigger: Trigger, params: Run['params'] = {}): Promise<Run> {
  return atomic(async () => {
    const f = (await findings.get(id))!
    if (planWaits(f)) throw new Error('Its plan waits for your yes')
    return await enqueue(f.projectId, needsPlan(f, (await settings.get()).plans) ? 'propose' : 'fix', trigger, { ...params, findingId: f.id })
  })
}
/** You said yes to a plan, so the build starts with the settings it was asked for. */
export async function approve({ id }: Pick<Finding, 'id'>): Promise<Run> {
  return atomic(async () => {
    const f = (await findings.get(id))!, plan = f.work?.plan
    if (!plan || !planWaits(f)) throw new Error('There is no plan waiting for a yes')
    await save(f.id, { plan: { ...plan, ok: 'you' } })
    if (f.status === 'new') await findings.setStatus(f.id, 'accepted')
    return await enqueue(f.projectId, 'fix', 'manual', { findingId: f.id, ...(plan.set && { set: plan.set }) })
  })
}

export async function propose(c: Ctx): Promise<StageResult> {
  const f = await mine(c), a = await latest(c.project, 'analyse'), before = f.work?.plan, touches = Object.keys(TOUCHES)
  const { output, cost } = await runAgent<any>({
    ...reader(c), tools: codeTools(c, isOutside(f)),
    system: `You are a careful engineer who says how a change will be built before anybody builds it. You can only read. The founder reads your plan in a minute and says yes or no, so it is short, concrete and honest about what it costs.\n${VOICE}`,
    schema: obj({
      approach: { type: 'string', description: 'What you would do and why this way, in 2 to 4 sentences for somebody who does not read the code' },
      steps: { ...list(str, 7), minItems: 1, description: 'The changes in the order you would make them, one sentence each. No file paths here.' },
      accept: { ...list(str, 6), minItems: 1, description: 'What somebody can check in the product to say it is done. One observable thing each.' },
      files: { ...list(str, 12), description: 'The files you would change or add, with their path' },
      size: { ...oneOf('S', 'M', 'L'), description: 'S: a few lines in one place. M: several files, one part of the product. L: many files, a new part, or something that is hard to undo.' },
      touches: { ...list(oneOf(...touches), 4), description: 'data: changes how stored data looks or deletes some. access: sign-in or who may see or do what. money: payments or prices. private: personal data goes somewhere new. Empty if none.' },
      question: { type: 'string', description: 'A decision only the founder can take, with the answer you assumed. Empty if there is none, which is usual.' },
    }),
    prompt: `Plan this change in "${c.project.name}".${a ? ` The product: ${a.oneLiner}` : ''}

${told(f)}
${learned({ ...f, work: f.work && { ...f.work, plan: null } })}
${f.proof?.verdict === 'confirmed' ? `Checked before: ${[f.proof.steps, f.proof.saw, f.proof.code].filter(Boolean).join(' ')}` : ''}
${await designText(f)}
${before && !before.ok ? `\nAn earlier plan was not accepted as it is. Keep what still holds:\n${before.approach}\n${before.steps.map(s => `- ${s}`).join('\n')}${before.question ? `\nIt asked: ${before.question}` : ''}\n` : ''}
- Read the code of the part it is about and its tests before you plan. Name only files you have seen, or new ones next to them.
- Plan the smallest change that really gives people what they need. Say in the approach what you leave out.
- Packages, lock files, environment files, CI and deployment settings cannot be changed. If it does not work without one of them, say so as the question.
- ${buildIt(f)}
- If the product already does this, say so in the approach and ask whether to drop it.

${await known(c.project)}`,
  })
  const kept = { ...output, touches: touches.filter(t => output.touches.includes(t)), question: output.question.trim() } as Pick<Plan, 'approach' | 'steps' | 'accept' | 'files' | 'size' | 'touches' | 'question'>
  const why = holdsFor(kept, (await settings.get()).plans)
  await save(f.id, { plan: { ...kept, ok: why ? null : 'size', why: why ?? '', ...(c.run.params.set && { set: c.run.params.set }), runId: c.run.id, at: Date.now() } })
  await findings.setEffort(f.id, kept.size)
  if (why) alert('asking', `${(await projects.get(f.projectId))?.name}: a plan waits for your yes`, `${f.title}\n${why}\n${linkTo(`findings/${f.projectId}/${f.id}`)}`)
  return { output: { findingId: f.id, ...kept, waits: !!why, why }, cost }
}
