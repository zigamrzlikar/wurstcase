/** What a project's workflow can contain, which one suits it, and how it can be changed. Used by the server and the page. */
import { CORE_READY } from './early.ts'
import { cleanSet } from './fields.ts'
import { isMarketing, MARKETING } from './marketing.ts'
import type { Fact, Feed, Group, Hold, Link, Looks, Place, Rule, RunKind, Step, StepState, Tier, Workflow } from './types.ts'

export const START = 'start'
/** Links from here start once everything before Linear has ended. */
export const LINEAR = 'linear'
/** Names the page uses for its own parts, so no step may have them. */
const TAKEN = [START, 'project', 'findings', LINEAR]
export const JOBS: Partial<Record<RunKind, { label: string; hint: string }>> = {
  index: { label: 'Index', hint: 'Reads files, stack, tests and git history. Uses no agent.' },
  analyse: { label: 'Analyse', hint: 'Features, risks, readiness and who it is for' },
  core: { label: 'Missing core features', hint: 'What the idea needs or the product already offers, and is not built yet, in the order to build it' },
  document: { label: 'Document', hint: 'Writes the overview page' },
  plan: { label: 'Launch plan', hint: 'Phases and tasks up to a launch' },
  complaints: { label: 'Real complaints', hint: 'What people write about similar products' },
  persona: { label: 'Personas', hint: 'People who use the product in a browser' },
  competitors: { label: 'Competitors', hint: 'Web research with sources' },
  ux: { label: 'Improve UX', hint: 'Finds out what this kind of product needs, then uses yours to see if it gives that' },
  visual: { label: 'Improve visual design', hint: 'Finds what looks weak, generic or AI-made, and gives a direction' },
  verify: { label: 'Proof', hint: 'Repeats findings that nobody checked yet' },
  pick: { label: 'Pick findings', hint: 'Chooses what to work on next' },
  vote: { label: 'Vote on the design', hint: 'Shows two designs at a time until one wins. For UI and UX findings' },
  fix: { label: 'Implement', hint: 'An agent on this computer or in the cloud changes the code and opens a draft pull request' },
  retest: { label: 'Try the change', hint: 'The persona who met the problem, or somebody independent, uses the changed product' },
  tryout: { label: 'Personas try it', hint: 'They use the product as it is, to see whether they meet the bug or miss the feature' },
  expect: { label: 'Work out what is right', hint: 'The correct behaviour for a bug, or the experience for a feature, with a list to check it by' },
  critique: { label: 'Review the suggestion', hint: 'An independent persona judges it before it is built' },
  compare: { label: 'Compare before and after', hint: 'A persona uses today\'s version and the changed one, and says which is better' },
  intake: { label: 'Bring in requests', hint: 'From GitHub issues, Linear, Jira or another tool. Uses no agent' },
  notify: { label: 'Send a message', hint: 'To this computer, Slack, Discord or a webhook' },
  ...Object.fromEntries(MARKETING.filter(s => isMarketing(s.id)).map(s => [s.id, { label: s.label, hint: s.hint }])),
}
/** These work on findings or say something about the workflow, so what they did belongs to their step and not to the project. */
export const OWN = new Set<RunKind>(['pick', 'vote', 'fix', 'retest', 'notify', 'intake', 'tryout', 'expect', 'critique', 'compare', 'propose'])
/** Each of these starts one job for every finding that reaches it. */
export const ITEMS = new Set<RunKind>(['tryout', 'expect', 'critique', 'propose', 'fix', 'retest', 'compare'])
/** Kinds of work, in the words of the page. */
export const WORK: [kind: string, label: string][] = [['bug', 'Bugs'], ['feature', 'Features'], ['gap', 'Gaps'], ['ux', 'UX'], ['ui', 'UI'], ['improvement', 'Improvements']]
export const GROUPS: Group[] = [{ answer: 'Bugs', kinds: ['bug'] }, { answer: 'Features', kinds: ['feature', 'gap'] }, { answer: 'Design', kinds: ['ux', 'ui'] }, { answer: 'Other', kinds: [] }]
export const groupOf = (groups: Group[], kind: string) => (groups.find(g => g.kinds.includes(kind)) ?? groups.find(g => !g.kinds.length))?.answer ?? null

export const FACTS: Record<Fact, { label: string; unit?: string; yes?: boolean; suggest: number }> = {
  codeChanged: { label: 'The code changed since the last analysis', yes: true, suggest: 1 },
  hasWeb: { label: 'The product has a web page', yes: true, suggest: 1 },
  readiness: { label: 'Launch readiness', unit: '%', suggest: 70 },
  working: { label: 'Features that work', unit: '%', suggest: 50 },
  core: { label: 'Core features that work', unit: '%', suggest: CORE_READY },
  openImportant: { label: 'Important findings to review', suggest: 1 },
  proven: { label: 'Proven findings to review', suggest: 5 },
  newFindings: { label: 'New findings in this round', suggest: 1 },
  reached: { label: 'Personas who reached their goal', unit: '%', suggest: 50 },
  missing: { label: 'Things customers expect that are missing', suggest: 1 },
  visual: { label: 'Visual design score', unit: '%', suggest: 60 },
  ux: { label: 'User needs that are met', unit: '%', suggest: 70 },
  complaints: { label: 'People heard complaining', suggest: 10 },
  picked: { label: 'Findings picked this time', suggest: 1 },
  fixed: { label: 'Changes that passed the retest', unit: '%', suggest: 100 },
}
export const holds = (r: Rule, value: number) => r.op === 'below' ? value < r.value : value >= r.value
export const ruleText = (r: Rule) => { const f = FACTS[r.fact]; return f.yes ? `${f.label}${holds(r, 1) ? '' : ', turned around'}` : `${f.label}: ${r.op === 'below' ? 'below' : 'at least'} ${r.value}${f.unit ?? ''}` }
export const answersOf = (s: Step) => s.type !== 'decide' ? [] : s.by === 'rule' ? ['Yes', 'No'] : s.by === 'type' ? (s.groups ?? []).map(g => g.answer) : s.answers ?? []

/** What the workflow can wait for, in the words of the page. */
export const HOLDS: Record<Hold, { label: string; title: string; hint: string }> = {
  approve: { label: 'My approval', title: 'Approve what gets built', hint: 'Shows what is about to be built. You let through what you want' },
  for: { label: 'Some hours', title: 'Pause', hint: 'Goes on by itself after a while' },
  until: { label: 'A time of the day', title: 'Wait for the morning', hint: 'Such as 09:00 on weekdays, so you are there when it builds' },
  changes: { label: 'Open changes', title: 'Wait for my reviews', hint: 'Until you looked through the pull requests that are open' },
  ideas: { label: 'My choice of ideas', title: 'Pick ideas', hint: 'Shows the new marketing ideas. Only what you pick is written' },
  material: { label: 'A note from me', title: 'Your raw material', hint: 'Until you wrote a note this week. First-person pieces come from it' },
  pieces: { label: 'My answer for each piece', title: 'Approve each piece', hint: 'Until every piece has a yes, a change or a no from you' },
  question: { label: 'My answer to a question', title: 'Ask me something', hint: 'Asks one question and waits. Later steps read your answer' },
}

/** Ready-made requests, so a custom step does not start from an empty box. */
export const IDEAS: { title: string; note: string; looks: 'code' | 'web' }[] = [
  { title: 'Security check', looks: 'code', note: 'Look for ways a stranger could see or change data that is not theirs: missing permission checks, unsafe input, secrets in the code, open endpoints. Report only what you can point to in the code.' },
  { title: 'Accessibility check', looks: 'code', note: 'Check the main screens for keyboard use, labels, contrast, focus and headings. Report what would stop someone using a keyboard or a screen reader from finishing the main task.' },
  { title: 'Words and tone', looks: 'code', note: 'Read every text a user sees in the main flows. Report words that confuse, promise too much, disagree with each other or do not say what happens next. Suggest the better text.' },
  { title: 'Speed check', looks: 'code', note: 'Find what makes the main screens slow: heavy bundles, requests one after another, missing caching, large pictures, queries without limits.' },
  { title: 'Search visibility', looks: 'code', note: 'Check titles, descriptions, structure, sitemap and share pictures of the public pages. Report what keeps the right people from finding this product.' },
  { title: 'Pricing research', looks: 'web', note: 'Find what similar products charge and for what. Say which model fits this product and which price to test first, with sources.' },
]

export interface Suits { surface: string | null; /** The core of the product is still being built. */ early: boolean; evidence: boolean; tiers: Tier[] }

/** The workflow that suits a project, and why. It follows the project until you change it yourself. */
export function suggest(p: Suits): { workflow: Workflow; why: string[] } {
  const steps: Step[] = [], links: Link[] = [], why: string[] = []
  const step = (s: Step) => { steps.push(s); return s.id }
  const job = (kind: RunKind, more: Partial<Step> = {}) => step({ id: kind, type: 'job', kind, title: JOBS[kind]!.label, ...more })
  const link = (from: string, to: string, answer?: string, back?: boolean) => links.push({ from, to, ...(answer && { answer }), ...(back && { back }) })
  const rule = (id: string, title: string, fact: Fact, value: number, more: Partial<Step> = {}) => step({ id, type: 'decide', title, by: 'rule', rule: { fact, op: 'atLeast', value }, ...more })
  const { early } = p, web = !p.surface || p.surface === 'web', plans = p.tiers.length > 2 && !early

  link(START, job('index'))
  link('index', rule('changed', 'New code?', 'codeChanged', 1))
  link('changed', job('analyse'), 'Yes')
  link('analyse', job('document'))
  if (!early) {
    link('analyse', job('core', { carryOn: true })); link('core', job('plan'))
    why.push('A step compares what the product offers, on its landing page and in its plans, with what is built. What is missing is built first.')
  }
  why.push('When the code is unchanged, it goes straight to people and rivals and keeps the last analysis.')
  /** Everything about the market and people starts from here, with or without new code. */
  const then = (to: string) => { link(early ? 'analyse' : 'plan', to); link('changed', to, 'No') }

  const people = (from: (to: string) => void) => {
    if (p.evidence) { from(job('complaints', { skipDays: 30 })); link('complaints', job('persona', { carryOn: true })) }
    else from(job('persona', { carryOn: true }))
  }
  if (!web) {
    then(step({ id: 'newcomer', type: 'ask', title: 'First hour as a newcomer', looks: 'code', carryOn: true, note: 'Follow the README as somebody who has never seen this project. Try on paper to install it, run it and get one useful result. Report every place where you would get stuck or have to guess.' }))
    people(to => link('newcomer', to))
    why.push('There is no web page, so a newcomer follows the README before the personas read the interface.')
  } else people(then)

  then(job('competitors', { skipDays: 30, carryOn: true }))
  let ends = ['persona', 'competitors']
  if (web && !early) {
    then(job('ux', { skipDays: 30, carryOn: true })); link('ux', job('visual', { skipDays: 30, carryOn: true })); ends.push('visual')
    why.push('It has a web page, so two steps judge the experience and the look against what this kind of product needs.')
  }
  if (plans) {
    then(step({ id: 'plans', type: 'ask', title: 'Do the plans deliver?', looks: 'code', carryOn: true, skipDays: 30, note: `Compare what each plan promises on the pricing and billing pages with what the code really gives: ${p.tiers.map(t => t.label).join(', ')}. Report limits that are not enforced, benefits that still have to be built, and differences a customer cannot see before paying.` }))
    ends.push('plans'); why.push(`It has ${p.tiers.length} kinds of account, so a step compares what each plan promises with what it gives.`)
  }
  if (early) {
    job('core'); for (const e of ends) link(e, 'core')
    link('core', job('plan', { title: 'Build plan' }))
    why.push('It is an early product. Once people and rivals were heard, a step lists the core features the idea still needs, and the plan builds those first.', `Design reviews and launch checks wait until ${CORE_READY}% of the core works. The workflow then changes by itself.`)
    if (p.evidence) { link('core', job('verify')); why.push('It works from evidence, so what is left for now is checked before it counts.') }
  } else if (p.evidence) {
    job('verify'); for (const e of ends) link(e, 'verify'); ends = ['verify']
    link('verify', rule('enough', 'Enough proof?', 'proven', 5, { max: 1 }))
    link('enough', 'persona', 'No', true)
    why.push('It works from evidence. If fewer than five findings are proven, the personas go once more.')
  } else {
    for (const e of ends) link(e, 'ready', undefined)
    rule('ready', 'Ready to launch?', 'readiness', 70)
    link('ready', step({ id: 'check', type: 'ask', title: 'Final launch check', looks: 'code', note: 'Check what goes wrong on launch day: error pages, empty states, sign-up and payment paths, legal pages, monitoring, backups and limits. Report only what is missing or broken.' }), 'Yes')
    why.push('Once readiness reaches 70%, a final launch check is added.')
  }
  return { workflow: { steps, links }, why }
}

type Sides = { front: Set<string>; behind: Set<string> }
const walk = (w: Workflow, from: string) => { const seen = new Set([from]); for (const id of seen) for (const l of w.links) if (l.from === id && !l.back) seen.add(l.to); return seen }
/** What runs before Linear and what runs after it. A step on neither side is not connected. */
export function sides(w: Workflow): Sides { const behind = walk(w, LINEAR); behind.delete(LINEAR); return { behind, front: new Set([...walk(w, START)].filter(x => !behind.has(x))) } }
const next = (w: Workflow, id: string, s: Sides) => [...w.links.filter(l => l.from === id && !l.back).map(l => l.to), ...(s.front.has(id) ? [LINEAR] : [])]
/** Whether you get from one step to another without going back. */
export function reaches(w: Workflow, from: string, to: string, s = sides(w)): boolean {
  const seen = new Set([from])
  for (const id of seen) { if (id === to) return true; for (const n of next(w, id, s)) seen.add(n) }
  return false
}
export const after = (w: Workflow, id: string) => { const s = sides(w); return new Set([START, LINEAR, ...w.steps.map(x => x.id)].filter(x => reaches(w, id, x, s))) }
/** The steps before this one, nearest first. */
export function before(w: Workflow, id: string): Step[] {
  const seen = new Set([id])
  for (const x of seen) for (const l of w.links) if (l.to === x && !l.back) seen.add(l.from)
  return [...seen].slice(1).flatMap(x => w.steps.find(s => s.id === x) ?? [])
}
/** Steps that bring requests in for whatever is built next. They stand beside the findings, because nothing before Linear uses them. */
export const sourcesIn = (w: Workflow) => { const { front } = sides(w); return w.steps.filter(s => s.kind === 'intake' && front.has(s.id) && !w.links.some(l => l.from === s.id && !l.back)) }
/** Which source such a step reads: the one you chose, your only one, or GitHub. Empty when it has to be chosen. */
export const feedOf = (s: Step, feeds: Pick<Feed, 'id'>[]) => String(s.set?.feed ?? '') || (feeds.length === 1 ? feeds[0].id : feeds.length ? '' : 'github')
/** Puts a wait before anything is built: a yes behind the choice of findings, so you see which, and a pause before it. */
export function holdBuilding(w: Workflow, s: Omit<Step, 'id'>) {
  const pick = w.links.map(l => l.from === LINEAR && w.steps.find(x => x.id === l.to && x.kind === 'pick')).find(x => !!x)
  return addAfter(w, s.hold === 'approve' && pick ? pick.id : LINEAR, s, true)
}
export const isLoose = (w: Workflow, id: string) => { const s = sides(w); return !s.front.has(id) && !s.behind.has(id) }

/** Sorting sends work along several ways at once, so it cannot also go back. */
const mayGoBack = (s?: Step) => s?.type === 'decide' && s.by !== 'type'
/** Makes sense of links after any change: no doubles, none to nowhere, and a way back only from a decision. */
export function tidy(w: Workflow): Workflow {
  const by = new Map(w.steps.map(s => [s.id, s])), out: Workflow = { steps: w.steps, links: [] }, side = sides(w)
  // Links back come last, when the way forward is known.
  for (const l of [...w.links].sort((a, b) => Number(!!a.back) - Number(!!b.back))) {
    const from = by.get(l.from)
    if (!by.has(l.to) || (l.from !== START && l.from !== LINEAR && !from) || l.from === l.to) continue
    const answers = from ? answersOf(from) : []
    if (from?.type === 'decide' && !answers.includes(l.answer ?? '')) continue
    if (out.links.some(x => x.from === l.from && x.to === l.to && (x.answer ?? '') === (answers.length ? l.answer : ''))) continue
    const loop = reaches(out, l.to, l.from, side)
    if (loop && !mayGoBack(from)) continue
    out.links.push({ from: l.from, to: l.to, ...(answers.length && { answer: l.answer }), ...(loop && { back: true }) })
  }
  return out
}
const fresh = (w: Workflow, base: string) => { let id = base, n = 2; while (TAKEN.includes(id) || w.steps.some(s => s.id === id)) id = `${base}-${n++}`; return id }
const base = (s: Omit<Step, 'id'>) => s.kind ?? (s.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || s.type)

/** Puts a step into a link. A decision goes on along its first answer. */
export function insertInto(w: Workflow, at: Link, s: Omit<Step, 'id'>) {
  const id = fresh(w, base(s)), step = { ...s, id } as Step, first = answersOf(step)[0]
  const rest = w.links.filter(l => l !== at && !(l.from === at.from && l.to === at.to && l.answer === at.answer))
  return { id, workflow: tidy({ steps: [...w.steps, step], links: [...rest, { from: at.from, to: id, ...(at.answer && { answer: at.answer }) }, { from: id, to: at.to, ...(first && { answer: first }) }] }) }
}
/** Adds a step that nothing leads to yet. */
export const addLoose = (w: Workflow, s: Omit<Step, 'id'>) => { const id = fresh(w, base(s)); return { id, workflow: { ...w, steps: [...w.steps, { ...s, id } as Step] } } }
/** Another place that work comes from. It is asked whenever the workflow runs, and what it brings waits in the backlog. */
export function addSource(w: Workflow, feed: string, title: string) { const r = addLoose(w, { type: 'job', kind: 'intake', title, carryOn: true, set: { feed } }); return { id: r.id, workflow: tidy({ ...r.workflow, links: [...r.workflow.links, { from: START, to: r.id }] }) } }
/** The usual way from a finding in Linear to a change you can review. */
export function followUp(w: Workflow): { id: string; workflow: Workflow } {
  let now = w, from = lastStep(w, true), first = ''
  for (const kind of ['pick', 'vote', 'fix', 'retest', 'notify'] as const) { const r = addAfter(now, from, { type: 'job', kind, title: JOBS[kind]!.label, ...(['fix', 'retest'].includes(kind) && { carryOn: true }) }, false); now = r.workflow; from = r.id; first ||= r.id }
  return { id: first, workflow: now }
}
/** A way for each type of work, from what is in Linear to a change you can review. Takes the place of what followed Linear. */
export function byType(w: Workflow): { id: string; workflow: Workflow } {
  const { behind } = sides(w), kept = w.steps.filter(s => !behind.has(s.id))
  const now: Workflow = { steps: [...kept], links: w.links.filter(l => l.from !== LINEAR && !behind.has(l.from) && !behind.has(l.to)) }
  const add = (s: Omit<Step, 'id'>, from: string, answer?: string) => { const id = fresh(now, base(s)); now.steps.push({ ...s, id } as Step); now.links.push({ from, to: id, ...(answer && { answer }) }); return id }
  const way = (from: string, answer: string, list: [RunKind, string, Partial<Step>?][]) => list.reduce((at, [kind, title, more], i) => add({ type: 'job', kind, title, carryOn: true, ...more }, at, i ? undefined : answer), from)
  const pick = add({ type: 'job', kind: 'pick', title: JOBS.pick!.label }, LINEAR), sort = add({ type: 'decide', title: 'What is it?', by: 'type', groups: GROUPS }, pick)
  const ends = [
    way(sort, 'Bugs', [['tryout', 'Personas try to hit it'], ['verify', 'Check it'], ['expect', 'Find the right behaviour'], ['fix', 'Fix it'], ['retest', 'Independent review', { set: { who: 'other' } }]]),
    way(sort, 'Features', [['tryout', 'Use it as it is today'], ['expect', 'Suggest the experience'], ['vote', 'Vote on the design', { set: { features: true } }], ['critique', 'Independent review'], ['fix', 'Build it'], ['compare', 'Compare before and after']]),
    way(sort, 'Design', [['vote', 'Vote on the look'], ['fix', 'Build the winner'], ['retest', 'Try the change']]),
    way(sort, 'Other', [['fix', 'Implement'], ['retest', 'Try the change']]),
  ]
  const tell = fresh(now, 'notify')
  now.steps.push({ id: tell, type: 'job', kind: 'notify', title: JOBS.notify!.label }); now.links.push(...ends.map(from => ({ from, to: tell })))
  return { id: sort, workflow: tidy(now) }
}
/** Adds a step behind another: in line, so what followed now follows it, or alongside what follows already. */
export function addAfter(w: Workflow, from: string, s: Omit<Step, 'id'>, inLine: boolean, answer?: string) {
  const id = fresh(w, base(s)), step = { ...s, id } as Step, first = answersOf(step)[0]
  const mine = (l: Link) => l.from === from && !l.back && l.answer === answer
  const links = inLine ? w.links.map(l => mine(l) ? { from: id, to: l.to, ...(first && { answer: first }) } : l) : w.links
  return { id, workflow: tidy({ steps: [...w.steps, step], links: [...links, { from, to: id, ...(answer && { answer }) }] }) }
}
/** Takes a step out and joins what came before to what came after. */
export function removeStep(w: Workflow, id: string): Workflow {
  const into = w.links.filter(l => l.to === id && !l.back), out = w.links.filter(l => l.from === id && !l.back)
  const joined = into.flatMap(i => out.map(o => ({ from: i.from, to: o.to, ...(i.answer && { answer: i.answer }) })))
  return tidy({ steps: w.steps.filter(s => s.id !== id), links: [...w.links.filter(l => l.from !== id && l.to !== id), ...joined] })
}
export function changeStep(w: Workflow, id: string, patch: Partial<Step>): Workflow {
  const old = w.steps.find(s => s.id === id)
  if (!old) return w
  const now = { ...old, ...patch, id }, was = answersOf(old), are = answersOf(now)
  // A renamed answer keeps where it leads.
  const links = w.links.map(l => l.from === id && l.answer && !are.includes(l.answer) && are.length ? { ...l, answer: are[was.indexOf(l.answer)] ?? '' } : l)
  return tidy({ steps: w.steps.map(s => s.id === id ? now : s), links })
}
/** Connects two steps. What already comes before is reached by going back, which only a decision can. */
export function connect(w: Workflow, l: Link): Workflow {
  const back = l.from !== START && l.from !== LINEAR && reaches(w, l.to, l.from)
  return back && !mayGoBack(w.steps.find(s => s.id === l.from)) ? w : tidy({ ...w, links: [...w.links, { ...l, ...(back && { back }) }] })
}
export const disconnect = (w: Workflow, l: Link): Workflow => ({ ...w, links: w.links.filter(x => !(x.from === l.from && x.to === l.to && x.answer === l.answer)) })

export const LOOKS: Looks[] = ['code', 'web', 'both', 'product']
const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max)
const whole = (v: unknown, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)))
/** Checks a workflow that came from outside. Throws a sentence that can be shown. */
export function check(raw: any): Workflow {
  if (!Array.isArray(raw?.steps) || !Array.isArray(raw?.links)) throw new Error('The workflow has no steps')
  if (!raw.steps.length) throw new Error('A workflow needs at least one step')
  if (raw.steps.length > 40 || raw.links.length > 160) throw new Error('A workflow can have up to 40 steps')
  const seen = new Set<string>(TAKEN)
  const steps = raw.steps.map((s: any): Step => {
    const id = text(s.id, 60)
    if (!/^[a-z0-9-]+$/.test(id) || seen.has(id)) throw new Error('Two steps share a name inside the factory')
    seen.add(id)
    const set = cleanSet(s, s.set), own = s.type === 'job' && OWN.has(s.kind)
    const both = { id, title: text(s.title, 60), ...(!own && s.skipDays > 0 && { skipDays: whole(s.skipDays, 1, 365) }), ...(!own && s.times > 1 && { times: whole(s.times, 2, 5) }), ...(s.carryOn && { carryOn: true }), ...(text(s.note, 4000) && { note: text(s.note, 4000) }), ...(set && { set }) }
    if (s.type === 'job') {
      if (!Object.hasOwn(JOBS, s.kind)) throw new Error('A step has an unknown job')
      return { ...both, title: both.title || JOBS[s.kind as RunKind]!.label, type: 'job', kind: s.kind, ...(Array.isArray(s.personas) && s.personas.length && { personas: s.personas.slice(0, 12).map((x: unknown) => text(x, 60)) }) }
    }
    if (s.type === 'ask') return { ...both, title: both.title || 'Custom step', type: 'ask', looks: LOOKS.includes(s.looks) ? s.looks : 'code' }
    if (s.type === 'wait') { const hold: Hold = Object.hasOwn(HOLDS, s.hold) ? s.hold : 'approve'; return { id, title: both.title || HOLDS[hold].title, type: 'wait', hold, ...(set && { set }) } }
    if (s.type !== 'decide') throw new Error('A step has an unknown type')
    const by = ['claude', 'me', 'type'].includes(s.by) ? s.by as 'claude' | 'me' | 'type' : 'rule', max = { ...(s.max > 0 && { max: whole(s.max, 1, 5) }) }
    const { times, carryOn, skipDays, ...plain } = both as Step
    if (by === 'rule') {
      if (!Object.hasOwn(FACTS, s.rule?.fact)) throw new Error('A decision has no rule')
      return { ...plain, title: plain.title || 'Decision', type: 'decide', by, rule: { fact: s.rule.fact, op: s.rule.op === 'below' ? 'below' : 'atLeast', value: whole(s.rule.value, 0, 100000) }, ...max }
    }
    if (by === 'type') {
      const seenKinds = new Set<string>(), names = new Set<string>()
      const groups = (Array.isArray(s.groups) ? s.groups : GROUPS).slice(0, 8).flatMap((g: any): Group[] => {
        const answer = text(g?.answer, 40), kinds = WORK.map(k => k[0]).filter(k => Array.isArray(g?.kinds) && g.kinds.includes(k) && !seenKinds.has(k))
        if (!answer || names.has(answer)) return []
        names.add(answer); kinds.forEach(k => seenKinds.add(k)); return [{ answer, kinds }]
      })
      if (groups.length < 2) throw new Error(`“${plain.title || 'Decision'}” needs at least two types`)
      return { ...plain, title: plain.title || 'What is it?', type: 'decide', by, groups }
    }
    const answers = [...new Set((Array.isArray(s.answers) ? s.answers : []).map((a: unknown) => text(a, 40)).filter(Boolean))].slice(0, 5) as string[]
    if (answers.length < 2) throw new Error(`“${plain.title || 'Decision'}” needs at least two answers`)
    return { ...plain, title: plain.title || 'Decision', type: 'decide', by, answers, ...max }
  })
  const w = tidy({ steps, links: raw.links.map((l: any) => ({ from: text(l.from, 60), to: text(l.to, 60), ...(l.answer && { answer: text(l.answer, 40) }), ...(l.back && { back: true }) })) })
  // A step nobody leads to is kept, and does not run until you connect it.
  if (!w.links.some(l => l.from === START || l.from === LINEAR)) throw new Error('Connect at least one step to the project')
  return w
}

/** Where the nodes were put. Only for nodes that exist. */
export function checkPlaces(raw: any, w: Workflow): Record<string, Place> | null {
  const ok = [...w.steps.map(s => s.id), 'project', 'findings', LINEAR, '+linear', '+source'], n = (v: unknown) => Math.round(Math.max(-20000, Math.min(20000, Number(v))))
  const out = Object.fromEntries(ok.flatMap(id => { const p = raw && Object.hasOwn(raw, id) ? raw[id] : null; return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? [[id, { x: n(p.x), y: n(p.y) }]] : [] }))
  return Object.keys(out).length ? out : null
}

export const waiting = (): StepState => ({ status: 'waiting', runs: [], round: 0 })
const settled = (s: StepState | undefined) => s?.status === 'done' || s?.status === 'skipped'
/** A link counts once its step is done, and for a decision only along the answer it gave. */
const live = (l: Link, state: Record<string, StepState>) => l.from === START || l.from === LINEAR || (state[l.from]?.status === 'done' && (!l.answer || (state[l.from].sorted ? !!state[l.from].sorted![l.answer]?.length : state[l.from].answer === l.answer)))

/** Which waiting steps can start now, and which will never be reached this time. */
export function advance(w: Workflow, state: Record<string, StepState>): { start: string[]; skip: string[] } {
  const now = { ...state }, start: string[] = [], skip: string[] = [], { behind } = sides(w), front = w.steps.filter(s => !behind.has(s.id))
  const over = (from: string) => from === START || (from === LINEAR ? front.every(s => settled(now[s.id])) : settled(now[from]))
  for (let more = true; more;) {
    more = false
    for (const s of w.steps) {
      if (now[s.id]?.status !== 'waiting' || start.includes(s.id)) continue
      const into = w.links.filter(l => l.to === s.id && !l.back)
      if (!into.every(l => over(l.from))) continue
      if (into.some(l => live(l, now))) start.push(s.id)
      else { now[s.id] = { ...now[s.id], status: 'skipped' }; skip.push(s.id); more = true }
    }
  }
  return { start, skip }
}

/** The step a new one goes behind when no place was chosen: the last one that nothing follows, before Linear or after it. */
export function lastStep(w: Workflow, afterLinear = false): string {
  const { behind } = sides(w), mine = w.steps.filter(s => behind.has(s.id) === afterLinear && !isLoose(w, s.id))
  return (mine.findLast(s => !w.links.some(l => l.from === s.id && !l.back)) ?? mine.at(-1))?.id ?? (afterLinear ? LINEAR : START)
}
