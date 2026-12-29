/** Takes a project through its workflow: starts what can start, waits for it, and follows the decisions. */
import { atomic, ballots, findings, flows, projects, runs } from './db.ts'
import { coreOf, coreShare, isEarly } from './early.ts'
import { needsMet, visualScore } from './design.ts'
import { activePersonas, isProven } from './evidence.ts'
import { alert, linkTo } from './notify.ts'
import { cancel, checkWhatIsNew, enqueue } from './queue.ts'
import { heads } from './source.ts'
import { testbedFor } from './testbeds/index.ts'
import type { Ballot, Fact, Flow, Project, Run, Step, StepState, Trigger } from './types.ts'
import { partEnded } from './direction.ts'
import { drawingEnded, startVote, stopVote } from './vote.ts'
import { arriving, handedOn, offered, openChanges, sortByType, waitsForYou } from './work.ts'
import { peopleFor } from './items.ts'
import { isMarketingHold } from './marketing.ts'
import { answerQuestion, onAnswer, openFor, toWrite } from './pieces.ts'
import { planWaits } from './plan.ts'
import { build } from './propose.ts'
import { chosen } from './fields.ts'
import { advance, after, FACTS, holds, ITEMS, OWN, suggest, waiting, type Suits } from './workflow.ts'
import { filterEach, flatEach, mapEach, someEach } from './each.ts'

const DAY = 86_400_000
const over = (r: Run | null) => !r || !['queued', 'running'].includes(r.status)

/** What decides which workflow fits a project. */
export async function suitsOf(p: Project): Promise<Suits> {
  const a = (await runs.latest(p.id, 'analyse', { status: 'done' }))?.output
  return { surface: a?.surface ?? null, early: a || p.config.phase !== 'auto' ? isEarly(a, p.config.phase) : true, evidence: p.config.evidence, tiers: testbedFor(p)?.tiers ?? [] }
}
export const suggested = async (p: Project) => suggest(await suitsOf(p))
export const workflowOf = async (p: Project) => p.config.workflow ?? (await suggested(p)).workflow

/** Starts the workflow, or only the part from one step on. A project has one going at a time. */
export async function startFlow(projectId: string, trigger: Trigger, from?: string): Promise<Flow> {
  return atomic(async () => {
    const going = await flows.active(projectId), p = (await projects.get(projectId))!
    if (going) return going
    const workflow = await workflowOf(p), part = from ? after(workflow, from) : null
    const state = Object.fromEntries(workflow.steps.map(s => [s.id, { ...waiting(), ...(part && !part.has(s.id) && { status: 'skipped' as const }) }]))
    const flow = await flows.insert({ projectId, workflow, suggested: !p.config.workflow, state, trigger })
    if (from) await begin(flow, workflow.steps.find(s => s.id === from)!, true)
    await move(flow)
    return (await flows.get(flow.id))!
  })
}

export async function cancelFlow(id: number) {
  return atomic(async () => {
    const flow = await flows.get(id)
    if (flow?.status !== 'active') return
    for (const s of Object.values(flow.state)) if (['running', 'asking', 'paused'].includes(s.status)) { s.why = 'Stopped by you'; s.status = 'failed' }
    flow.status = 'cancelled'
    await flows.save(flow)
    for (const b of await ballots.all()) if (b.flow === id) await stopVote(b.id)
    for (const r of await runs.active()) if (r.params.flow === id) await cancel(r.id)
  })
}

/** Picks a stopped workflow up at the steps that failed. */
export async function retryFlow(id: number) {
  return atomic(async () => {
    const flow = await flows.get(id)
    if (!flow || flow.status === 'active' || await flows.active(flow.projectId)) return
    for (const [k, s] of Object.entries(flow.state)) if (s.status === 'failed') flow.state[k] = { ...waiting(), loops: s.loops }
    flow.status = 'active'
    await move(flow)
  })
}

/** Your answer to a decision that waits for you. For a step that waits it is yes or no, and `only` names the findings you let through. */
export async function answer(id: number, stepId: string, choice: string, only?: number[], /** What you wrote, for a question. */ said?: string) {
  return atomic(async () => {
    const flow = await flows.get(id), step = flow?.workflow.steps.find(s => s.id === stepId)
    if (flow && step?.type === 'wait') return await letGo(flow, step, choice, only, said)
    if (!flow || !step || flow.status !== 'active' || flow.state[stepId]?.status !== 'asking') throw new Error('This decision is no longer waiting')
    if (!step.answers?.includes(choice)) throw new Error('That is not one of the answers')
    decide(flow, step, choice, 'You decided')
    await move(flow)
  })
}

async function letGo(flow: Flow, step: Step, choice: string, only?: number[], said?: string) {
  const st = flow.state[step.id]
  if (flow.status !== 'active' || !['asking', 'paused'].includes(st?.status)) throw new Error('This step is no longer waiting')
  if (choice !== 'yes' && choice !== 'no') throw new Error('That is not one of the answers')
  // A yes here would be a yes to texts nobody read. Each piece has its own.
  if (choice === 'yes' && (step.hold === 'pieces' || step.hold === 'ideas')) throw new Error(step.hold === 'pieces' ? 'Answer each piece by itself' : 'Pick the ideas themselves')
  if (choice === 'yes' && step.hold === 'question') await answerQuestion(flow.projectId, chosen<string>('wait-question', step.set, 'question'), said)
  const yes = st.offer && await mapEach(st.offer.filter(x => !only || only.includes(x)), async x => (await findings.now(x))?.id ?? x)
  if (choice === 'no' || (yes && !yes.length)) Object.assign(st, { status: 'skipped', at: Date.now(), let: [], why: 'You said not now' } satisfies Partial<StepState>)
  else {
    // Your yes counts for the finding too, so a request from outside may be built.
    for (const x of yes ?? []) if ((await findings.get(x))?.status === 'new') await findings.setStatus(x, 'accepted')
    Object.assign(st, { status: 'done', at: Date.now(), ...(yes && { let: yes }), why: yes ? `You approved ${yes.length} of ${st.offer!.length}` : step.hold === 'approve' ? 'You approved it' : step.hold === 'question' ? 'You answered it' : step.hold === 'material' ? 'You went on without a note' : 'You let it go on' } satisfies Partial<StepState>)
  }
  await move(flow)
}

/** When a pause ends. An hour of the day is meant by the clock of this computer. */
export function endOf(step: Step, now = Date.now()): number {
  if (step.hold === 'for') return now + chosen<number>('wait-for', step.set, 'hours') * 3_600_000
  const days = chosen<string>('wait-until', step.set, 'days'), d = new Date(now)
  d.setHours(chosen<number>('wait-until', step.set, 'hour'), 0, 0, 0)
  const fits = () => d.getTime() > now && (days === 'any' || [0, 6].includes(d.getDay()) === (days === 'weekend'))
  while (!fits()) d.setDate(d.getDate() + 1)
  return d.getTime()
}
const reviewed = async (flow: Flow, step: Step) => await openChanges(flow.projectId) <= chosen<number>('wait-changes', step.set, 'open')
/** Lets every pause go on that is over. Asked again and again, so a restart or a sleeping computer only makes it late. */
export async function wakeFlows(now = Date.now()) {
  return atomic(async () => {
    for (const flow of await flows.allActive()) {
      const over = await filterEach(flow.workflow.steps, async s => { const st = flow.state[s.id]; return st?.status === 'paused' && (st.until ? now >= st.until : await reviewed(flow, s)) })
      for (const s of over) Object.assign(flow.state[s.id], { status: 'done', at: now, why: s.hold === 'changes' ? 'You looked through the open changes' : 'The pause is over' } satisfies Partial<StepState>)
      if (over.length) await move(flow)
    }
  })
}

/** A job that came up while a step was running, such as somebody a persona brought in. The step waits for it too. */
export async function join(run: Run) {
  return atomic(async () => {
    const flow = run.params.flow ? await flows.get(run.params.flow) : null, st = flow?.state[run.params.step ?? '']
    if (!flow || flow.status !== 'active' || st?.status !== 'running' || st.runs.includes(run.id)) return
    st.runs.push(run.id)
    await flows.save(flow)
  })
}

/** Called whenever a job ends, however it ended. */
export async function settle(run: Run) {
  return atomic(async () => {
    if (run.params.pictures) return
    if (run.kind === 'vote') { const r = await runs.get(run.id); return await drawingEnded(Number(run.params.ballot), r?.error ?? null, r?.output?.titles?.length) }
    if (run.kind === 'direction') return await partEnded(run)
    const flow = await flows.active(run.projectId)
    if (!flow) return
    const step = flow.workflow.steps.find(s => flow.state[s.id]?.status === 'running' && flow.state[s.id].runs.includes(run.id))
    if (step && await close(flow, step)) await move(flow)
  })
}

/** A vote step waits for people while any of its votes is open, and is done when all of them ended. */
export async function voteMoved(b: Ballot) {
  return atomic(async () => {
    const flow = b.flow ? await flows.get(b.flow) : null, st = b.step ? flow?.state[b.step] : null
    if (!flow || flow.status !== 'active' || !st || !['running', 'asking'].includes(st.status)) return
    const all = await ballots.ofStep(flow.id, b.step!), open = all.filter(x => !['decided', 'stopped'].includes(x.status))
    if (open.length) { const now = open.some(x => x.status !== 'making') ? 'asking' : 'running'; if (st.status !== now) { st.status = now; await flows.save(flow) } return }
    const won = all.filter(x => x.status === 'decided').length
    Object.assign(st, { status: 'done', at: Date.now(), why: won ? `${won} design${won === 1 ? '' : 's'} chosen` : 'The vote was stopped' } satisfies Partial<StepState>)
    await move(flow)
  })
}

/** A step that waits for your part in marketing goes on once nothing is left to answer. */
async function marketingMoved(projectId: string) {
  const flow = await flows.active(projectId)
  if (!flow) return
  const over = await filterEach(flow.workflow.steps, async s => flow.state[s.id]?.status === 'asking' && isMarketingHold(s.hold) && !await openFor(projectId, s.hold))
  for (const s of over) Object.assign(flow.state[s.id], { ...(s.hold === 'ideas' && !(await toWrite(projectId)).length ? { status: 'skipped', why: 'You picked none' } : { status: 'done', why: { ideas: 'You picked ideas', material: 'You wrote a note', pieces: 'Every piece has your answer' }[s.hold as 'ideas'] }), at: Date.now() } satisfies Partial<StepState>)
  if (over.length) await move(flow)
}
onAnswer(marketingMoved)

/** After a restart: steps whose jobs ended while nobody was looking. */
export async function resumeFlows() {
  return atomic(async () => {
    for (const flow of await flows.allActive()) {
      for (const s of flow.workflow.steps) if (flow.state[s.id]?.status === 'running' && s.kind !== 'vote') await close(flow, s)
      await move(flow)
    }
  })
}

/** Ends a running step once all its jobs are over, or starts its next round. */
async function close(flow: Flow, step: Step): Promise<boolean> {
  const st = flow.state[step.id], mine = await mapEach(st.runs, async id => runs.get(id))
  if (!mine.every(over)) return false
  // Somebody who was brought in does not decide whether the step goes on.
  const last = mine.findLast(r => !r?.params.guest), good = mine.filter(r => r?.status === 'done')
  if (!good.length || (last?.status !== 'done' && step.type === 'decide')) {
    st.why = last?.error ?? 'It did not finish'
    st.status = step.carryOn && last?.status !== 'cancelled' ? 'done' : 'failed'
    st.at = Date.now()
    return true
  }
  // The proof job works in batches, so it goes on until nothing is left.
  if (step.kind === 'verify' && last?.status === 'done' && last.output?.left) { await launch(flow, step); return true }
  if (step.type === 'decide') { decide(flow, step, last!.output.answer, last!.output.reason); return true }
  st.round++
  if (st.round < (step.times ?? 1) && last?.status === 'done') { await launch(flow, step); return true }
  st.status = 'done'; st.at = Date.now()
  const held = good.filter(r => r?.kind === 'propose' && r.output.waits).length
  const says = [held && `${held} ${held === 1 ? 'plan waits' : 'plans wait'} for your yes`, good.length < mine.length && `${mine.length - good.length} of ${mine.length} did not finish`].filter(Boolean)
  if (says.length) st.why = says.join('. ')
  // What suits a project is known better once it has been analysed.
  if (step.kind === 'analyse' && flow.suggested) {
    flow.workflow = (await suggested((await projects.get(flow.projectId))!)).workflow
    for (const s of flow.workflow.steps) flow.state[s.id] ??= waiting()
  }
  return true
}

/** Starts everything that can start, and ends the workflow when nothing is left to do. */
async function move(flow: Flow) {
  for (;;) {
    const { start, skip } = advance(flow.workflow, flow.state)
    for (const id of skip) flow.state[id].status = 'skipped'
    if (!start.length) break
    for (const id of start) if (flow.state[id].status === 'waiting') await begin(flow, flow.workflow.steps.find(s => s.id === id)!)
  }
  const all = flow.workflow.steps.map(s => flow.state[s.id])
  if (!all.some(s => ['running', 'asking', 'paused'].includes(s.status))) {
    flow.status = all.some(s => s.status === 'failed') ? 'failed' : 'done'
    flow.finishedAt = Date.now()
  }
  await flows.save(flow)
  if (flow.status === 'failed') alert('failed', `${(await projects.get(flow.projectId))?.name}: a step failed`, `${flow.workflow.steps.filter(s => flow.state[s.id].status === 'failed').map(s => `${s.title}: ${flow.state[s.id].why ?? 'it did not finish'}`).join('\n')}\n${linkTo(`p/${flow.projectId}`)}`)
  if (flow.status !== 'active') await checkWhatIsNew(flow)
}

async function begin(flow: Flow, step: Step, asked = false) {
  const st = flow.state[step.id], repeated = Object.values(flow.state).some(s => s.loops)
  if (step.skipDays && !asked && !repeated) {
    const last = step.kind ? await runs.latest(flow.projectId, step.kind, { status: 'done' }) : await runs.latest(flow.projectId, 'ask', { status: 'done', step: step.id })
    if (last && Date.now() - last.createdAt < step.skipDays * DAY) { Object.assign(st, { status: 'done', at: Date.now(), why: `Last done less than ${step.skipDays} days ago, so not repeated` } satisfies Partial<StepState>); return }
  }
  if (step.type === 'wait') {
    if (isMarketingHold(step.hold)) {
      const left = await openFor(flow.projectId, step.hold)
      if (!left) { Object.assign(st, { status: 'done', at: Date.now(), why: { ideas: 'There was no new idea to pick', material: 'You wrote a note this week', pieces: 'No piece waits for you', question: 'It was answered' }[step.hold] } satisfies Partial<StepState>); return }
      Object.assign(st, { status: 'asking', at: Date.now() } satisfies Partial<StepState>)
      alert('asking', `${(await projects.get(flow.projectId))?.name} waits for you`, `${step.hold === 'question' ? chosen<string>('wait-question', step.set, 'question') : step.title}${step.hold === 'material' || step.hold === 'question' ? '' : `: ${left}`}\n${linkTo(`p/${flow.projectId}/${step.id}`)}`)
      return
    }
    if (step.hold === 'approve') {
      const offer = await offered(flow, step)
      if (offer && !offer.length) { Object.assign(st, { status: 'done', at: Date.now(), offer, let: [], why: 'There was nothing to approve' } satisfies Partial<StepState>); return }
      Object.assign(st, { status: 'asking', at: Date.now(), ...(offer && { offer }) } satisfies Partial<StepState>)
      alert('asking', `${(await projects.get(flow.projectId))?.name} waits for your approval`, `${[step.title, ...await mapEach((offer ?? []), async x => `- ${(await findings.get(x))?.title}`)].join('\n')}\n${linkTo(`p/${flow.projectId}/${step.id}`)}`)
    } else if (step.hold === 'changes' && await reviewed(flow, step)) Object.assign(st, { status: 'done', at: Date.now(), why: 'No change waits for you' } satisfies Partial<StepState>)
    else Object.assign(st, { status: 'paused', at: Date.now(), ...(step.hold !== 'changes' && { until: endOf(step) }) } satisfies Partial<StepState>)
    return
  }
  if (step.type === 'decide' && step.by === 'type') {
    const sorted = await sortByType(flow, step), some = Object.entries(sorted).filter(([, ids]) => ids.length)
    Object.assign(st, { status: 'done', at: Date.now(), sorted, why: some.length ? some.map(([a, ids]) => `${a}: ${ids.length}`).join(', ') : 'There was nothing to sort' } satisfies Partial<StepState>)
    return
  }
  if (step.type === 'decide' && step.by === 'me') { st.status = 'asking'; st.at = Date.now(); alert('asking', `${(await projects.get(flow.projectId))?.name} waits for you`, `${step.title}\n${linkTo(`p/${flow.projectId}/${step.id}`)}`); return }
  if (step.type === 'decide' && step.by === 'rule') {
    const { value, why } = await fact(flow, step.rule!.fact)
    decide(flow, step, holds(step.rule!, value) ? 'Yes' : 'No', why)
    return
  }
  await launch(flow, step)
}

async function launch(flow: Flow, step: Step) {
  const st = flow.state[step.id], p = (await projects.get(flow.projectId))!, tag = { flow: flow.id, step: step.id, ...(step.note && { note: step.note }), ...(step.set && { set: step.set }) }
  const add = async (kind: Run['kind'], more: Run['params'] = {}) => (await enqueue(p.id, kind, flow.trigger, { ...tag, ...more })).id
  st.status = 'running'; st.at = Date.now()
  if (step.kind === 'vote' || ITEMS.has(step.kind!)) {
    const all = await handedOn(flow, step), held = step.kind === 'fix' && !chosen<boolean>('fix', step.set, 'outside') ? await filterEach(all, waitsForYou) : [], unread = step.kind === 'fix' ? all.filter(f => planWaits(f) && !held.includes(f)).length : 0, list = all.filter(f => !held.includes(f) && !(step.kind === 'fix' && planWaits(f)))
    if (held.length) st.why = `${held.length} ${held.length === 1 ? 'request from outside waits' : 'requests from outside wait'} until you keep ${held.length === 1 ? 'it' : 'them'}`
    if (unread) st.why = [st.why, `${unread} ${unread === 1 ? 'plan waits' : 'plans wait'} for your yes`].filter(Boolean).join('. ')
    if (!list.length) { Object.assign(st, { status: 'done', why: st.why ?? NOTHING[step.kind!] ?? 'There was nothing for this step to do' }); return }
    if (step.kind === 'tryout') {
      const jobs = await flatEach(list, async f => (await peopleFor(p, f, chosen<number>('tryout', step.set, 'people'))).map(x => ({ findingId: f.id, personaId: x.id })))
      if (!jobs.length) { Object.assign(st, { status: step.carryOn ? 'done' : 'failed', why: 'There are no personas yet. The analysis creates them.' }); return }
      st.runs.push(...await mapEach(jobs, async j => add('tryout', j))); return
    }
    if (step.kind !== 'vote') { st.runs.push(...await mapEach(list, async f => { if (step.kind !== 'fix') return await add(step.kind!, { findingId: f.id }); if (f.status === 'new') await findings.setStatus(f.id, 'accepted'); return (await build(f, flow.trigger, tag)).id })); return }
    await flows.save(flow)
    for (const f of list) await startVote(f, { flow: flow.id, step: step.id, set: step.set, note: step.note, implement: false })
    if ((await ballots.ofStep(flow.id, step.id)).some(b => b.status !== 'making')) st.status = 'asking'
  } else if (step.type === 'ask') st.runs.push(await add('ask', { title: step.title, looks: step.looks }))
  else if (step.type === 'decide') st.runs.push(await add('decide', { title: step.title, answers: step.answers }))
  else if (step.kind === 'persona') {
    const people = peopleOf(p, step)
    if (!people.length) { Object.assign(st, { status: step.carryOn ? 'done' : 'failed', why: 'There are no personas yet. The analysis creates them.' }); return }
    st.runs.push(...await mapEach(people, async x => add('persona', { personaId: x.id })))
  } else {
    const ids = step.kind === 'verify' ? await arriving(flow, step.id) : null
    if (ids && !await someEach([...ids], async id => { const f = await findings.get(id); return f && !f.proof })) { Object.assign(st, { status: 'done', why: 'Everything here was checked already' }); return }
    st.runs.push(await add(step.kind!, ids ? { ids: [...ids] } : {}))
  }
}

const NOTHING: Partial<Record<Run['kind'], string>> = { vote: 'There was no UI or UX finding to vote on', fix: 'There was nothing to implement', retest: 'There was no open pull request to try', compare: 'There was no open pull request to compare' }

/** One step by itself, as it is set up in the workflow. What follows it does not start. */
export async function runStep(p: Project, step: Step, trigger: Trigger = 'manual'): Promise<Run[]> {
  const tag = { step: step.id, ...(step.note && { note: step.note }), ...(step.set && { set: step.set }) }
  if (step.type === 'ask') return [await enqueue(p.id, 'ask', 'manual', { ...tag, title: step.title, looks: step.looks })]
  if (step.kind !== 'persona') return [await enqueue(p.id, step.kind!, trigger, tag)]
  const batch = Date.now()
  return await mapEach(peopleOf(p, step), async x => enqueue(p.id, 'persona', 'manual', { ...tag, personaId: x.id, batch }))
}
/** The settings a job has in the workflow, for when it runs on its own or on schedule. */
export const usualSet = async (p: Project, kind: Run['kind']) => OWN.has(kind) ? undefined : (await workflowOf(p)).steps.find(s => s.kind === kind)?.set
const peopleOf = (p: Project, step: Step) => step.personas?.length ? p.config.personas.filter(x => step.personas!.includes(x.id)) : activePersonas(p.config.personas)

/** Records an answer. One that leads back opens that part of the workflow again, up to the limit. */
function decide(flow: Flow, step: Step, choice: string, why: string) {
  const st = flow.state[step.id], back = flow.workflow.links.filter(l => l.from === step.id && l.back && l.answer === choice)
  Object.assign(st, { status: 'done', answer: choice, why, at: Date.now() } satisfies Partial<StepState>)
  if (!back.length) return
  const loops = st.loops ?? 0
  if (loops >= (step.max ?? 1)) { st.why = `${why}. It already went back ${loops === 1 ? 'once' : `${loops} times`}, so it goes on`; return }
  // Everything behind the target happens again, this decision included.
  for (const l of back) for (const id of after(flow.workflow, l.to)) if (flow.state[id]) flow.state[id] = { ...waiting(), loops: flow.state[id].loops }
  flow.state[step.id].loops = loops + 1
}

const ofFlow = async (flow: Pick<Flow, 'state'>, kind: Run['kind']) => (await flatEach(Object.values(flow.state).flatMap(s => s.runs), async id => await runs.get(id) ?? [])).filter(r => r.kind === kind && r.status === 'done')
export async function fact(flow: Pick<Flow, 'projectId' | 'state' | 'createdAt'>, name: Fact): Promise<{ value: number; why: string }> {
  const id = flow.projectId, p = (await projects.get(id))!, a = await runs.latest(id, 'analyse', { status: 'done' }), open = (await findings.forProject(id)).filter(f => f.status === 'new' && !f.later)
  const share = (n: number, of: number) => of ? Math.round(n / of * 100) : 0
  const say = (value: number, why: string) => ({ value, why }), count = (n: number) => say(n, `${FACTS[name].label}: ${n}`)
  switch (name) {
    case 'codeChanged': {
      if (!a) return say(1, 'It has not been analysed yet')
      const code = (r: Run | null) => r?.output?.repos?.map((x: any) => `${x.head}+${x.uncommitted}`).join()
      const then = await runs.latest(id, 'index', { status: 'done', before: a.id }), now = await runs.latest(id, 'index', { status: 'done' })
      return then && code(then) === (now ? code(now) : heads(p)) ? say(0, 'The code is the same as at the last analysis') : say(1, 'The code changed since the last analysis')
    }
    case 'hasWeb': return a?.output.surface === 'web' || p.config.url ? say(1, 'It has a web page') : say(0, 'It has no web page')
    case 'readiness': return a ? say(a.output.readiness.score, `${a.output.readiness.score}% ready to launch`) : say(0, 'Not analysed yet')
    case 'working': { const f = a?.output.features ?? [], n = f.filter((x: any) => x.state === 'working').length; return say(share(n, f.length), `${n} of ${f.length} features work`) }
    case 'core': { const c = coreOf(a?.output); return say(coreShare(a?.output) ?? 0, c ? `${c.done} of ${c.of} core features work` : 'The core features were not listed yet') }
    case 'openImportant': return count(open.filter(f => f.severity === 'high' && (!p.config.evidence || isProven(f))).length)
    case 'proven': return count(open.filter(isProven).length)
    case 'newFindings': { const mine = new Set(Object.values(flow.state).flatMap(s => s.runs)); return count((await findings.forProject(id)).filter(f => mine.has(f.runId)).length) }
    case 'reached': { const o = (await mapEach(activePersonas(p.config.personas), async x => (await runs.latest(id, 'persona', { status: 'done', personaId: x.id }))?.output?.outcome)).filter(Boolean), n = o.filter(x => x === 'achieved').length; return say(share(n, o.length), `${n} of ${o.length} personas reached their goal`) }
    case 'missing': return count(((await runs.latest(id, 'competitors', { status: 'done' }))?.output?.tableStakes ?? []).filter((t: any) => t.have === 'no').length)
    case 'visual': { const v = visualScore((await runs.latest(id, 'visual', { status: 'done' }))?.output); return say(v ?? 0, v === null ? 'The visual design was not reviewed yet' : `Visual design scored ${v}%`) }
    case 'ux': { const v = needsMet((await runs.latest(id, 'ux', { status: 'done' }))?.output); return say(v ?? 0, v === null ? 'The UX was not reviewed yet' : `${v}% of the user needs are met`) }
    case 'picked': return count((await ofFlow(flow, 'pick')).reduce((n, r) => n + r.output.ids.length, 0))
    case 'fixed': { const r = await ofFlow(flow, 'retest'), n = r.filter(x => x.output.verdict === 'fixed').length; return say(share(n, r.length), `${n} of ${r.length} changes passed the retest`) }
    case 'complaints': return count(((await runs.latest(id, 'complaints', { status: 'done' }))?.output?.complaints ?? []).reduce((n: number, c: any) => n + c.people, 0))
  }
}
