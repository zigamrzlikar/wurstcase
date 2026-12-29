/** Ready-made beginnings: for each half of a workflow, from one step to everything there is, and for the settings of each step. Used by the server and the page. */
import { fieldsOf } from './fields.ts'
import { byType, followUp, HOLDS, IDEAS, JOBS, LINEAR, sides, START, suggest, tidy, type Suits } from './workflow.ts'
import { MARKETING_KINDS } from './marketing.ts'
import type { Choice, Choices, Hold, Link, RunKind, Step, Workflow } from './types.ts'

export type Half = 'discover' | 'build'
export interface Preset { id: string; half: Half; label: string; hint: string; /** How much it does, from 1 to 4. 0: nothing by itself. */ level: number; make: (p: Suits) => Workflow }

/** One step, as short as it can be written: its kind, and what differs from the usual. */
type Short = [kind: RunKind, more?: Partial<Step>]
/** Steps one after another. */
function row(from: string, list: (Short | Step)[]): Workflow {
  const steps = list.map((x): Step => Array.isArray(x) ? { id: x[0], type: 'job', kind: x[0], title: JOBS[x[0]]!.label, ...x[1] } : x)
  return { steps, links: steps.map((s, i): Link => { const last = steps[i - 1]; return { from: last?.id ?? from, to: s.id, ...(last?.type === 'decide' && { answer: last.by === 'rule' ? 'Yes' : last.answers![0] }) } }) }
}
const idea = (title: string, more: Partial<Step> = {}): Step => ({ id: title.toLowerCase().replace(/\W+/g, '-'), type: 'ask', carryOn: true, ...IDEAS.find(i => i.title === title)!, ...more })
const wait = (hold: Hold): Step => ({ id: hold, type: 'wait', hold, title: HOLDS[hold].title })
const approve: Step = { id: 'approve', type: 'wait', hold: 'approve', title: HOLDS.approve.title }
const onWeb = (p: Suits) => !p.surface || p.surface === 'web'
const on = { carryOn: true }, none: Workflow = { steps: [], links: [] }
/** Only what stands before Linear, or behind it. */
const part = (w: Workflow, half: Half): Workflow => {
  const s = sides(w), mine = half === 'build' ? s.behind : s.front, steps = w.steps.filter(x => mine.has(x.id)), start = half === 'build' ? LINEAR : START
  return { steps, links: w.links.filter(l => mine.has(l.to) && (l.from === start || mine.has(l.from))) }
}
const behind = (add: (w: Workflow) => { workflow: Workflow }) => part(add(none).workflow, 'build')

/** Everything the factory knows how to find out, side by side where it can be. */
function everything(p: Suits): Workflow {
  const w = row(START, [['index'], ['analyse'], ['document', on]]), link = (from: string, to: string) => w.links.push({ from, to })
  const branch = (list: (Short | Step)[]) => { const r = row('analyse', list); w.steps.push(...r.steps); w.links.push(...r.links); return r.steps.at(-1)!.id }
  const ends = ['document', branch([['complaints', on], ['persona', { ...on, set: { guests: 4 } }]]), branch([['competitors', on]]), ...(onWeb(p) ? [branch([['ux', on], ['visual', on]])] : []), branch([idea('Security check')]), branch([idea('Speed check')]), branch([idea('Words and tone')]), ...(onWeb(p) ? [branch([idea('Accessibility check')])] : [])]
  w.steps.push({ id: 'verify', type: 'job', kind: 'verify', title: JOBS.verify!.label }, { id: 'core', type: 'job', kind: 'core', title: JOBS.core!.label }, ...(p.early ? [] : [{ id: 'plan', type: 'job' as const, kind: 'plan' as const, title: JOBS.plan!.label }]))
  for (const e of ends) link(e, 'verify')
  link('verify', 'core'); if (!p.early) link('core', 'plan')
  return w
}

/** From real words to pieces you can post. It stops twice: for the ideas you pick, and for your answer about each piece. */
function marketing(): Workflow {
  const w = row(START, [['index'], ['analyse'], ['m-brief', { skipDays: 30 }], ['m-words', { ...on, skipDays: 30 }], ['m-viewers', on]]), names: string[] = []
  const branch = (list: Short[]) => { const r = row('m-viewers', list); w.steps.push(...r.steps); w.links.push(...r.links); names.push(r.steps.at(-1)!.id) }
  branch([['m-platforms', { ...on, skipDays: 30 }]]); branch([['competitors', { ...on, skipDays: 30 }], ['m-ads', { ...on, skipDays: 30 }]]); branch([['m-signals', on], ['m-teardown', on]])
  const rest = row('', [['m-ideas'], wait('ideas'), ['m-formats', on], ['m-hooks', on], ['m-drafts'], ['m-facts', on], ['m-reading', on], ['m-doubt', on], wait('pieces'), ['m-publish']])
  w.steps.push(...rest.steps); w.links.push(...names.map(from => ({ from, to: 'm-ideas' })), ...rest.links.slice(1))
  return w
}

export const PRESETS: Preset[] = [
  { id: 'requests', half: 'discover', level: 1, label: 'Requests only', hint: 'Brings in what others asked for in GitHub, Linear or another tool. Nothing is researched.', make: () => row(START, [['index'], ['intake']]) },
  { id: 'look', half: 'discover', level: 1, label: 'Quick look', hint: 'Reads the code and sends the personas once.', make: () => row(START, [['index'], ['analyse'], ['persona', { ...on, set: { actions: 12, guests: 0 } }]]) },
  { id: 'market', half: 'discover', level: 2, label: 'Market first', hint: 'What people complain about, what rivals do, and a plan from it.', make: () => { const w = row(START, [['index'], ['analyse'], ['complaints', on], ['plan']]); w.steps.push({ id: 'competitors', type: 'job', kind: 'competitors', title: JOBS.competitors!.label, ...on }); w.links.push({ from: 'analyse', to: 'competitors' }, { from: 'competitors', to: 'plan' }); return w } },
  { id: 'design', half: 'discover', level: 2, label: 'Design review', hint: 'Judges the experience and the look, then checks both with personas.', make: () => row(START, [['index'], ['analyse'], ['ux', on], ['visual', on], ['persona', on]]) },
  { id: 'suits', half: 'discover', level: 3, label: 'Fits this project', hint: 'What the factory suggests for its stage, its kind and its plans.', make: p => part(suggest(p).workflow, 'discover') },
  { id: 'all', half: 'discover', level: 4, label: 'Everything', hint: 'People, rivals, design, security, speed and words, then a proof for each finding. Uses the most of your plan.', make: everything },

  { id: 'marketing', half: 'discover', level: 4, label: 'Marketing and ads', hint: 'From what people say to pieces you can post. You pick the ideas and approve each piece.', make: marketing },
  { id: 'monday', half: 'discover', level: 3, label: 'Marketing, look round', hint: 'Results, signals and teardowns, whatever is a month old, and ten ideas. Then it waits for the ones you pick.', make: () => row(START, [['m-results', on], ['m-signals', { ...on, skipDays: 6 }], ['m-teardown', on], ...(['m-words', 'm-platforms', 'm-watch', 'm-answers', 'm-moments'] as const).map((k): Short => [k, { ...on, skipDays: 30 }]), ['m-strategy', on], ['m-ideas'], wait('ideas')]) },
  { id: 'thursday', half: 'discover', level: 3, label: 'Marketing, write', hint: 'Your note, drafts of the ideas you picked, a viewer reading and a second look. Then your answer about each piece.', make: () => row(START, [wait('material'), ['m-drafts'], ['m-facts', on], ['m-reading', on], ['m-doubt', on], wait('pieces'), ['m-publish']]) },
  { id: 'before', half: 'discover', level: 1, label: 'Before there is a product', hint: 'Market research that ends in go, narrow, stop or not enough evidence.', make: () => row(START, [['m-market']]) },

  { id: 'hand', half: 'build', level: 0, label: 'By hand', hint: 'Nothing starts by itself. You press Build on a finding.', make: () => none },
  { id: 'quick', half: 'build', level: 1, label: 'Quick wins', hint: 'Takes up to three small jobs and opens draft pull requests.', make: () => row(LINEAR, [['pick', { set: { largest: 'S' } }], ['fix', on], ['notify']]) },
  { id: 'line', half: 'build', level: 2, label: 'Pick, vote, build, try', hint: 'You vote on designs, and personas try each change.', make: () => behind(followUp) },
  { id: 'approve', half: 'build', level: 2, label: 'Approve, then build', hint: 'Takes the best from every source, shows you what it chose, and builds only what you let through.', make: () => row(LINEAR, [['pick', { set: { from: 'open', most: 5 } }], approve, ['fix', on], ['retest', on], ['notify']]) },
  { id: 'types', half: 'build', level: 3, label: 'A way for each type', hint: 'Bugs are checked first, features are designed and compared, small things go straight on.', make: () => behind(byType) },
  { id: 'full', half: 'build', level: 4, label: 'Everything, with your yes', hint: 'Tried, thought through, voted on and reviewed. It waits for you before it builds, and two people test the result.', make: () => row(LINEAR, [
    ['pick', { set: { by: 'claude' } }], ['tryout', { ...on, set: { people: 3 } }], ['expect', on], ['vote', { set: { features: true } }], ['critique', on],
    approve, ['fix', on], ['retest', { ...on, set: { who: 'other' } }], ['compare', on], ['notify']]) },
]

/** Puts a preset in the place of one half. The other half, and steps that nothing leads to, stay as they are. */
export function withPreset(w: Workflow, x: Preset, p: Suits): Workflow {
  const s = sides(w), old = x.half === 'build' ? s.behind : s.front, kept = w.steps.filter(k => !old.has(k.id)), taken = new Set(kept.map(k => k.id)), names = new Map<string, string>(), fresh = x.make(p)
  for (const k of fresh.steps) { let id = k.id, n = 2; while (taken.has(id)) id = `${k.id}-${n++}`; taken.add(id); names.set(k.id, id) }
  const to = (id: string) => names.get(id) ?? id
  return tidy({ steps: [...kept, ...fresh.steps.map(k => ({ ...k, id: to(k.id) }))], links: [...w.links.filter(l => !old.has(l.from) && !old.has(l.to)), ...fresh.links.map(l => ({ ...l, from: to(l.from), to: to(l.to) }))] })
}
/** What makes two halves the same, whatever their steps are called inside. */
const print = (w: Workflow) => {
  const name = (id: string) => { const s = w.steps.find(x => x.id === id); return s ? [s.type, s.kind ?? s.title, s.by, s.skipDays, s.times, s.personas, s.note, Object.entries(s.set ?? {}).sort()].map(x => JSON.stringify(x) ?? '').join('|') : id }
  return JSON.stringify([w.steps.map(s => name(s.id)).sort(), w.links.map(l => `${name(l.from)}>${name(l.to)}>${l.answer ?? ''}`).sort()])
}
/** The preset this half is still equal to, if any. */
export const presetOf = (w: Workflow, half: Half, p: Suits) => { const mine = print(part(w, half)); return PRESETS.find(x => x.half === half && print(tidy(x.make(p))) === mine)?.id ?? null }
/** Its steps in the order they come, for a small picture of it. */
export const stepsOf = (x: Preset, p: Suits) => x.make(p).steps

export interface Level { label: string; hint: string; set: Choices }
const quick = (hint: string, set: Choices = {}): Level => ({ label: 'Quick', hint, set: { effort: 'low', ...set } }), deep = (hint: string, set: Choices = {}): Level => ({ label: 'Thorough', hint, set: { effort: 'high', ...set } })
const THINK = [quick('Thinks less'), deep('Thinks longer')], OTHER: Level[] = [{ label: 'Independent', hint: 'Somebody who did not meet the problem', set: { who: 'other' } }]
const LOOK = [quick('Desktop only, four findings', { most: 4, devices: 'desktop', sources: ['Web'] }), deep('Up to 15 findings, fresh research each week', { most: 15, keepDays: 7 })]
/** Beside the usual settings, which every step has. */
const LEVELS: Record<string, Level[]> = {
  ...Object.fromEntries(MARKETING_KINDS.filter(k => k !== 'm-publish').map(k => [k, THINK])),
  'm-ads': [quick('Two competitors', { most: 2 }), deep('Up to eight competitors', { most: 8 })], 'm-watch': [quick('Two competitors', { most: 2 }), deep('Up to eight competitors', { most: 8 })],
  'm-signals': [quick('Five accounts', { most: 5 }), deep('Up to 15 accounts', { most: 15 })], 'm-teardown': [quick('Three posts', { most: 3 }), deep('Five posts', { most: 5 })],
  'm-ideas': [quick('Five ideas', { most: 5 }), deep('Thinks longer about each')], 'm-hooks': [quick('Six for each idea', { each: 6 }), deep('Nine for each idea', { each: 9 })], 'm-drafts': [quick('One piece', { most: 1 }), deep('Up to five pieces', { most: 5 })],
  analyse: [quick('Up to 5 findings', { most: 5 }), deep('Up to 20 findings', { most: 20 })], core: [quick('The four that matter most', { most: 4 }), deep('Up to 12', { most: 12 })],
  document: THINK, plan: [quick('Two phases', { phases: 2 }), deep('Up to six phases', { phases: 6 })], complaints: THINK, verify: THINK, decide: THINK, expect: THINK, critique: THINK,
  persona: [quick('12 actions, nobody else comes', { actions: 12, most: 4, guests: 0 }), deep('60 actions, and they bring in others', { actions: 60, most: 15, guests: 6, each: 2 })],
  competitors: [quick('Four products, from search results', { most: 4, pages: false }), deep('Up to 12 products', { most: 12 })], ux: LOOK, visual: LOOK,
  ask: [quick('Up to 4 findings', { most: 4 }), deep('Up to 15 findings', { most: 15 })],
  pick: [{ label: 'One at a time', hint: 'The most harmful one', set: { most: 1 } }, { label: 'Small jobs', hint: 'Up to five quick ones', set: { largest: 'S', most: 5 } }, { label: 'What matters', hint: 'Important ones of any size', set: { least: 'high', largest: 'L' } }, { label: 'Bugs only', hint: 'Leaves out wishes', set: { kinds: ['bug'] } }],
  vote: [{ label: 'Quick', hint: 'Two designs, one choice', set: { designs: 2 } }, { label: 'Thorough', hint: 'Eight designs, features too', set: { designs: 8, features: true } }],
  fix: [{ label: 'One at a time', hint: 'A single change', set: { most: 1 } }, deep('Thinks longer about each change'), { label: 'In the cloud', hint: 'Claude Code on the web does it', set: { where: 'cloud' } }],
  retest: OTHER, compare: OTHER,
  tryout: [quick('One persona, 12 actions', { people: 1, actions: 12 }), deep('Four personas, 60 actions', { people: 4, actions: 60 })],
  intake: [{ label: 'A few', hint: 'The newest five', set: { most: 5 } }, { label: 'Everything', hint: 'Up to 50, looked for every 6 hours', set: { most: 50, every: 6 } }],
  notify: [{ label: 'Short', hint: 'One line and a link', set: { message: '{project}: {link}' } }, { label: 'Everything', hint: 'What was picked, built, voted on and found', set: { message: '{project}: the workflow got here.\n{picked}\n{pulls}\n{votes}\n{findings}\n{link}' } }],
}
type Of = Pick<Step, 'type' | 'kind' | 'by'>
/** The presets for the settings of one step. The usual is always among them. */
export const levelsOf = (s: Of): Level[] => { const own = fieldsOf(s).length ? LEVELS[s.kind ?? s.type] : undefined; if (!own) return []; const usual = { label: 'Usual', hint: 'What suits most projects', set: {} }; return own[0].label === 'Quick' ? [own[0], usual, ...own.slice(1)] : [usual, ...own] }
const touched = (s: Of) => [...new Set(levelsOf(s).flatMap(l => Object.keys(l.set)))]
/** Takes over a preset, and leaves every setting alone that none of them is about. */
export const withLevel = (s: Of & Pick<Step, 'set'>, l: Level): Choices => ({ ...Object.fromEntries(Object.entries(s.set ?? {}).filter(([k]) => !touched(s).includes(k))), ...l.set })
const same = (a: Choice | undefined, b: Choice | undefined) => JSON.stringify(Array.isArray(a) ? [...a].sort() : a) === JSON.stringify(Array.isArray(b) ? [...b].sort() : b)
export const isLevel = (s: Of & Pick<Step, 'set'>, l: Level) => touched(s).every(k => same(s.set?.[k], l.set[k]))

/** Questions a workflow often stops at, with their answers. */
export const QUESTIONS: Record<'me' | 'claude', [question: string, answers: string[]][]> = {
  me: [['Build these?', ['Build them', 'Not now']], ['Go on?', ['Go on', 'Stop here']], ['Is this worth it now?', ['Now', 'Later']]],
  claude: [['What does it need most?', ['More users', 'More polish']], ['Is it safe to go on?', ['Yes', 'No']], ['Who is it for right now?', ['New users', 'Regular users']]],
}
/** Wishes for a job, so nobody starts from an empty box. */
export const WISHES: Record<string, string[]> = {
  'm-market': ['Only markets one person can serve', 'Look at Europe first', 'Leave out anything that needs a sales team'], 'm-brief': ['Keep the tone dry', 'List words we never use'], 'm-words': ['Only the last twelve months', 'Look for complaints about prices'], 'm-viewers': ['Include somebody who is sceptical', 'Think of people who decide alone'],
  'm-ads': ['Look closely at the offers', 'Only ads in English'], 'm-signals': ['Only small accounts', 'Look at how-to posts'], 'm-strategy': ['Two hours a week are all I have', 'One platform only'], 'm-ideas': ['Nothing about AI', 'Prefer things I can show on a screen'], 'm-formats': ['Compare search ads with short video', 'I have no camera'],
  'm-hooks': ['Shorter hooks', 'No questions', 'One of them may be blunt'], 'm-drafts': ['Keep them under 150 words', 'Write as I would tell a friend'], 'm-adverts': ['Prefer a plain screenshot', 'Name the price'], 'm-reading': ['Read it on a phone, in a hurry'], 'm-tests': ['Keep the budget as small as possible', 'Only creators who answer comments'], 'm-moments': ['Nothing that sends messages for the user'],
  analyse: ['Look closely at sign-up and payment', 'Point out code that nobody uses', 'Say what is risky to change'], core: ['Leave out anything that needs a server', 'Think of the first ten users'], document: ['Write it for a new developer', 'Explain how it is put online', 'Keep it to one page'], plan: ['One person works on it in the evenings', 'Launch within a month', 'Start with a closed test'],
  complaints: ['Only the last twelve months', 'Look for complaints about prices', 'Include reviews from app stores'], persona: ['Use it for the first time', 'Try to pay for something', 'Use only the keyboard', 'Be in a hurry'], competitors: ['Compare prices', 'Look at products from Europe', 'Look at how they welcome new users'],
  ux: ['Look closely at the first minute', 'Look at forms and errors', 'Look at empty screens'], visual: ['Keep the colours', 'Make it calmer', 'Look at the type and the spacing'], pick: ['Prefer what new users meet first', 'Prefer what blocks paying'], vote: ['Stay close to what is there', 'Make one of them bold'], fix: ['Keep the change as small as possible', 'Add a test', 'Do not add new packages'],
  retest: ['Try it on a narrow screen', 'Try to break it'], tryout: ['Use it for the first time', 'Try it on a narrow screen'], expect: ['Follow what similar products do', 'Keep it simple'], critique: ['Question whether it is needed', 'Look for a simpler way'], compare: ['Count the steps it takes', 'Say which one you would pay for'],
}
