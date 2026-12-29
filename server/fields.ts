/** The settings each kind of step has. The server checks against this list and the page draws the set-up from it. */
import { EFFORT_NAMES, EFFORTS, isModel } from './agents/crew.ts'
import { REASONS } from './guests.ts'
import { PROFILES } from './marketing.ts'
import type { Choice, Choices, Step } from './types.ts'

export interface Field {
  key: string; label: string; hint?: string
  /** many: any of the options. place: this computer or one of your connections. feed: one of your sources. model: what the chosen agent offers. */
  type: 'text' | 'long' | 'number' | 'choice' | 'many' | 'toggle' | 'place' | 'feed' | 'model'
  usual: Choice; options?: [value: string, label: string][]; min?: number; max?: number
  /** Numbers to choose from. Any other within the limits can still be typed. */
  picks?: [value: number, label: string][]
  /** A text that is a list, with what stands between two entries. */
  list?: ', ' | '\n'; /** Entries most people would choose from. */ ideas?: string[]
  /** Shown only while another setting has this value. */
  when?: [key: string, value: string]
}

const n = (...all: (number | [number, string])[]) => all.map((x): [number, string] => Array.isArray(x) ? x : [x, String(x)])
const CLAUDE: Field[] = [
  { key: 'agent', label: 'Agent', type: 'choice', usual: '', options: [['', 'As in Settings'], ['claude', 'Claude Code'], ['codex', 'Codex']] },
  { key: 'model', label: 'Model', type: 'model', usual: '' },
  { key: 'effort', label: 'Effort', hint: 'How long it thinks. More uses more of your plan.', type: 'choice', usual: '', options: [['', 'As in Settings'], ...EFFORTS.map((e): [string, string] => [e, EFFORT_NAMES[e]])] },
  { key: 'maxCost', label: 'Cap for one job', hint: 'In dollars, for Claude Code only. 0 uses the one in Settings.', type: 'number', usual: 0, min: 0, max: 25, picks: n([0, 'As in Settings'], [1, '$1'], [3, '$3'], [5, '$5'], [10, '$10']) },
]
/** Settings about who does a job, which the page shows together. */
export const CREW = CLAUDE.map(f => f.key)
const SEARCH: Field = { key: 'search', label: 'Also let it search the web', hint: 'It always reads the code. With this on, search words leave this computer. It is told to keep your product\'s name and code out of them.', type: 'toggle', usual: false }
const most = (usual: number, label = 'Findings at most', max = 20): Field => ({ key: 'most', label, type: 'number', usual, min: 1, max, picks: n(...[...new Set([1, 3, 5, usual, 10, 20, 50])].filter(x => x <= max).sort((a, b) => a - b)) })
const FROM: Field[] = [
  { key: 'from', label: 'Choose from', type: 'choice', usual: 'kept', options: [['kept', 'Kept by you or in Linear'], ['linear', 'In Linear'], ['proven', 'Proven'], ['open', 'Everything not dismissed']] },
  { key: 'state', label: 'Only in this Linear state', hint: 'Such as Todo. Empty means any state that is not done.', type: 'text', usual: '', ideas: ['Todo', 'In Progress', 'Backlog'], when: ['from', 'linear'] },
]
const LEAST: Field = { key: 'least', label: 'At least this important', type: 'choice', usual: 'low', options: [['high', 'Important'], ['medium', 'Worth doing'], ['low', 'Small things too']] }
const DESIGN: Field[] = [
  { key: 'sources', label: 'Where to look for inspiration', type: 'many', usual: ['Mobbin', 'Dribbble', 'X', 'Web'], options: [['Mobbin', 'Mobbin, screens of shipped products'], ['Dribbble', 'Dribbble, look and mood'], ['X', 'X, what designers discuss'], ['Web', 'The rest of the web']] },
  { key: 'sites', label: 'Your own sites', hint: 'The reviewer opens them and looks at the pictures.', type: 'long', usual: '', list: '\n', ideas: ['linear.app', 'stripe.com', 'notion.com', 'airbnb.com', 'duolingo.com', 'raycast.com'] },
  { key: 'keepDays', label: 'Reuse the research for', hint: 'Changing the places above always starts new research.', type: 'number', usual: 30, min: 0, max: 365, picks: n([0, 'Always new'], [7, 'A week'], [30, 'A month'], [90, 'Three months']) },
  { key: 'devices', label: 'Look at', type: 'choice', usual: 'both', options: [['both', 'Desktop and phone'], ['desktop', 'Desktop only'], ['phone', 'Phone only']] },
  most(8),
]

const RIVALS: Field[] = [{ key: 'include', label: 'Also look at', hint: 'Names or addresses. Added to the competitors you have.', type: 'text', usual: '', list: ', ' }, most(5, 'Competitors at most', 8)]
/** Marketing. Every job here only reads and writes text for you. */
const MARKETING: Record<string, Field[]> = {
  'm-market': [{ key: 'documents', label: 'Write the five documents', hint: 'Brief, requirements, test plan, build plan and marketing plan. Only after a go or a narrow.', type: 'toggle', usual: true }, ...CLAUDE],
  'm-brief': CLAUDE, 'm-answers': CLAUDE, 'm-strategy': CLAUDE, 'm-formats': CLAUDE, 'm-adverts': CLAUDE, 'm-visuals': CLAUDE, 'm-facts': CLAUDE, 'm-reading': CLAUDE, 'm-landing': CLAUDE, 'm-policy': CLAUDE, 'm-doubt': CLAUDE, 'm-voice': CLAUDE, 'm-results': CLAUDE, 'm-promote': CLAUDE, 'm-tests': CLAUDE, 'm-moments': CLAUDE, 'm-replies': CLAUDE, 'm-people': CLAUDE,
  'm-own': [{ key: 'wish', label: 'What it should do', hint: 'In a sentence. Leave it empty to use what you wrote in the step itself.', type: 'long', usual: '' }, ...CLAUDE],
  'm-viewers': [{ key: 'again', label: 'Replace the viewers you have', hint: 'Usually the first set stays, so that pieces can be compared over time.', type: 'toggle', usual: false }, ...CLAUDE],
  'm-words': [{ key: 'products', label: 'Read what people say about', hint: 'Added to the products it finds.', type: 'text', usual: '', list: ', ' }, ...CLAUDE],
  'm-platforms': [{ key: 'platforms', label: 'Platforms', type: 'many', usual: ['LinkedIn', 'TikTok', 'Instagram', 'YouTube', 'Google', 'Reddit'], options: PROFILES.map(p => [p, p]) }, ...CLAUDE],
  'm-watch': [...RIVALS, ...CLAUDE],
  'm-ads': [...RIVALS, { key: 'libraries', label: 'Ad libraries', hint: 'Public pages, read without signing in.', type: 'many', usual: ['Meta', 'Google', 'LinkedIn'], options: [['Meta', 'Meta'], ['Google', 'Google'], ['LinkedIn', 'LinkedIn']] }, ...CLAUDE],
  'm-signals': [{ key: 'accounts', label: 'Accounts to follow', hint: 'One on each line, with its platform. Empty: it looks for them.', type: 'long', usual: '', list: '\n' }, most(12, 'Accounts at most', 15), ...CLAUDE],
  'm-teardown': [most(4, 'Posts at most', 5), ...CLAUDE],
  'm-ideas': [most(10, 'Ideas at most', 10), ...CLAUDE],
  'm-hooks': [{ key: 'each', label: 'Hooks for each idea', type: 'number', usual: 8, min: 6, max: 9, picks: n(6, 7, 8, 9) }, ...CLAUDE],
  'm-drafts': [most(3, 'Pieces at most', 5), ...CLAUDE],
  'm-reuse': [most(3, 'Pieces at most', 5), ...CLAUDE],
}

export const FIELDS: Record<string, Field[]> = {
  ...MARKETING,
  analyse: [most(10), SEARCH, ...CLAUDE],
  core: [most(8, 'Core features at most', 12), SEARCH, ...CLAUDE],
  document: [SEARCH, ...CLAUDE],
  plan: [{ key: 'phases', label: 'Phases at most', type: 'number', usual: 4, min: 2, max: 6, picks: n(2, 3, 4, 5, 6) }, SEARCH, ...CLAUDE],
  complaints: [{ key: 'products', label: 'Read what people say about', hint: 'Added to the products it finds.', type: 'text', usual: '', list: ', ' }, ...CLAUDE],
  persona: [{ key: 'actions', label: 'Actions at most', hint: 'Clicks and pages before they stop. The usual is 25, or 35 when they sign in.', type: 'number', usual: 0, min: 0, max: 80, picks: n([0, 'Usual'], 12, 25, 40, 60) }, most(8),
    { key: 'guests', label: 'People they may bring in, all together', hint: 'Each is one more visit and counts towards your plan. Nobody comes once the weekly limit in Settings is reached.', type: 'number', usual: 2, min: 0, max: 10, picks: n([0, 'Nobody'], 1, 2, 4, 6) },
    { key: 'each', label: 'People one persona may bring in', hint: 'Somebody who was brought in brings in nobody else.', type: 'number', usual: 1, min: 1, max: 3, picks: n(1, 2, 3) },
    { key: 'reasons', label: 'Reasons to bring somebody in', type: 'many', usual: Object.keys(REASONS), options: Object.entries(REASONS).map(([k, r]) => [k, r.label]) }, ...CLAUDE],
  competitors: [{ key: 'include', label: 'Always compare with', hint: 'Names or addresses', type: 'text', usual: '', list: ', ' }, most(7, 'Products at most', 12), { key: 'pages', label: 'Open the pages it finds', hint: 'Off: it works from search results only, which is faster and less exact.', type: 'toggle', usual: true }, ...CLAUDE],
  ux: [...DESIGN, ...CLAUDE],
  visual: [...DESIGN, ...CLAUDE],
  verify: CLAUDE,
  ask: [most(8), ...CLAUDE],
  decide: CLAUDE,
  pick: [...FROM,
    { key: 'kinds', label: 'Kinds', type: 'many', usual: ['bug', 'ui', 'ux', 'improvement', 'gap', 'feature'], options: [['bug', 'Bugs'], ['ui', 'UI'], ['ux', 'UX'], ['improvement', 'Improvements'], ['gap', 'Gaps'], ['feature', 'Features']] },
    LEAST, { key: 'largest', label: 'Up to this size', hint: 'Core features and what you already offer may be larger, unless you choose small jobs.', type: 'choice', usual: 'M', options: [['S', 'Small jobs'], ['M', 'Medium jobs'], ['L', 'Large jobs too']] },
    most(3, 'How many'), { key: 'by', label: 'Who picks', type: 'choice', usual: 'rule', options: [['rule', 'The top of the backlog'], ['claude', 'An agent, and says why']] }, ...CLAUDE],
  vote: [
    { key: 'designs', label: 'Designs to compare', hint: 'Two at a time. The winner meets the next.', type: 'number', usual: 4, min: 2, max: 10, picks: n(2, 3, 4, 6, 8) },
    most(3, 'Votes at most', 10), { key: 'device', label: 'Draw them for', type: 'choice', usual: 'auto', options: [['auto', 'The device it was seen on'], ['desktop', 'Desktop'], ['mobile', 'Phone']] },
    { key: 'features', label: 'Also vote on features', hint: 'Usually only UI and UX findings get designs.', type: 'toggle', usual: false },
    { key: 'learn', label: 'Learn from', hint: 'Products or styles the designs should learn from', type: 'long', usual: '', list: '\n', ideas: ['Calm and roomy', 'Dense and fast', 'Playful', 'Like a good magazine', 'Linear', 'Stripe', 'Things'] }, ...FROM, ...CLAUDE],
  fix: [{ key: 'where', label: 'Who implements it', hint: 'Both open a draft pull request and never merge. On this computer the change is checked first. In the cloud it runs as a Claude Code session on the web, so that needs Claude Code.', type: 'choice', usual: 'local', options: [['local', 'An agent on this computer'], ['cloud', 'An agent in the cloud']] }, most(3, 'How many at most', 10), ...FROM,
    { key: 'outside', label: 'Build requests from outside without asking me', hint: 'Off: what customers or tickets ask for waits until you keep it or choose its design.', type: 'toggle', usual: false }, SEARCH, ...CLAUDE.map((f): Field => ({ ...f, when: ['where', 'local'] }))],
  retest: [{ key: 'who', label: 'Who tries it', type: 'choice', usual: 'same', options: [['same', 'Whoever met the problem'], ['other', 'Somebody independent']] }, ...CLAUDE],
  intake: [
    { key: 'feed', label: 'Bring in from', hint: 'GitHub and Linear use the sign-in you have. Add others in Settings.', type: 'feed', usual: '' },
    { key: 'filter', label: 'Only these', hint: 'Leave it empty for the open and recent ones.', type: 'text', usual: '' },
    { key: 'product', label: 'Only this product', hint: 'For sources that hold several products: the identifier of this one. For GitHub another repository, as owner/name.', type: 'text', usual: '' },
    most(20, 'How many at most', 50), { key: 'as', label: 'Treat them as', type: 'choice', usual: 'auto', options: [['auto', 'What the source says'], ['bug', 'Bugs'], ['feature', 'Features'], ['improvement', 'Improvements'], ['ux', 'UX']] },
    { key: 'every', label: 'Also look every', hint: 'While automatic jobs are on. Looking uses no agent.', type: 'number', usual: 24, min: 0, max: 720, picks: n([0, 'Only with the workflow'], [1, 'Hour'], [6, '6 hours'], [24, 'Day'], [168, 'Week']) }],
  tryout: [{ key: 'people', label: 'Personas for each finding', type: 'number', usual: 2, min: 1, max: 6, picks: n(1, 2, 3, 4) }, { key: 'pass', label: 'Go on with', type: 'choice', usual: 'met', options: [['met', 'What somebody met or could not settle'], ['all', 'Everything']] }, { key: 'actions', label: 'Actions at most', hint: 'Clicks and pages before they stop. The usual is 25.', type: 'number', usual: 0, min: 0, max: 80, picks: n([0, 'Usual'], 12, 25, 40, 60) }, most(3, 'How many at most', 10), ...FROM, ...CLAUDE],
  expect: [most(3, 'How many at most', 10), ...FROM, SEARCH, ...CLAUDE],
  propose: [SEARCH, ...CLAUDE],
  critique: [most(3, 'How many at most', 10), ...FROM, ...CLAUDE],
  compare: [{ key: 'who', label: 'Who compares', type: 'choice', usual: 'same', options: [['same', 'The persona it fits best'], ['other', 'Somebody independent']] }, ...CLAUDE],
  notify: [
    { key: 'to', label: 'Send to', hint: 'Add Slack, Discord or a webhook in Settings.', type: 'place', usual: 'mac' },
    { key: 'message', label: 'Message', hint: 'Put in what the factory should fill out.', type: 'long', usual: '{project}: the workflow got here.\n{picked}\n{pulls}' }],
  'wait-for': [{ key: 'hours', label: 'Pause for', type: 'number', usual: 24, min: 1, max: 720, picks: n([1, 'An hour'], [4, '4 hours'], [12, '12 hours'], [24, 'A day'], [72, '3 days'], [168, 'A week']) }],
  'wait-question': [{ key: 'question', label: 'Question', hint: 'What you will be asked when the workflow gets here.', type: 'long', usual: 'What should the next step know?' }],
  'wait-until': [
    { key: 'hour', label: 'Go on at', hint: 'The next time this hour comes, on the clock of this computer.', type: 'number', usual: 9, min: 0, max: 23, picks: n([6, '06:00'], [9, '09:00'], [12, '12:00'], [18, '18:00'], [22, '22:00']) },
    { key: 'days', label: 'On', type: 'choice', usual: 'any', options: [['any', 'Any day'], ['week', 'Weekdays'], ['weekend', 'Weekends']] }],
  'wait-changes': [{ key: 'open', label: 'Go on when this many wait for review', hint: 'Draft pull requests of this project that are still open. The factory asks GitHub every 5 minutes.', type: 'number', usual: 0, min: 0, max: 20, picks: n([0, 'None'], [1, 'One'], [3, 'Up to 3'], [5, 'Up to 5']) }],
}
type Of = Pick<Step, 'type' | 'kind' | 'by' | 'hold'>
export const fieldsOf = (s: Of) => s.type === 'decide' && s.by !== 'claude' ? [] : FIELDS[s.type === 'wait' ? `wait-${s.hold}` : s.kind ?? s.type] ?? []

/** What a setting is worth for this job: your choice, or the usual. */
export function chosen<T extends Choice>(kind: string, set: Choices | undefined, key: string): T {
  const f = FIELDS[kind]?.find(x => x.key === key)
  if (!f) throw new Error(`${kind} has no setting ${key}`)
  return (set?.[key] ?? f.usual) as T
}
const same = (a: Choice, b: Choice) => Array.isArray(a) && Array.isArray(b) ? [...a].sort().join() === [...b].sort().join() : a === b

/** Keeps only settings this step has, each in range, and only where they differ from the usual. */
export function cleanSet(s: Of, raw: any): Choices | undefined {
  const out: Choices = {}
  for (const f of fieldsOf(s)) {
    let v = raw?.[f.key]
    if (v === undefined || v === null) continue
    if (f.type === 'number') { v = Number(v); if (!Number.isFinite(v)) continue; v = Math.max(f.min ?? 0, Math.min(f.max ?? 1000, f.key === 'maxCost' ? v : Math.round(v))) }
    else if (f.type === 'toggle') v = !!v
    else if (f.type === 'many') { if (!Array.isArray(v)) continue; v = f.options!.map(o => o[0]).filter(o => v.includes(o)); if (!v.length) continue }
    else if (f.type === 'choice') { if (!f.options!.some(o => o[0] === v)) continue }
    else if (f.type === 'model') { if (!isModel(v)) continue }
    else { v = String(v).trim().slice(0, f.type === 'long' ? 2000 : 200); if (f.key === 'sites') v = sitesIn(v).join('\n'); if (!v && f.type !== 'text' && f.key !== 'sites' && f.key !== 'learn') continue }
    if (!same(v, f.usual)) out[f.key] = v
  }
  return Object.keys(out).length ? out : undefined
}

/** Public web addresses, one for each line. Anything else is left out. */
export const sitesIn = (text: string) => [...new Set(text.split(/[\s,]+/).filter(Boolean).flatMap(l => { try { const u = new URL(/^https?:\/\//.test(l) ? l : `https://${l}`); return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(u.hostname) && !/\.(local|internal|localhost|test)$/.test(u.hostname) ? [`https://${u.hostname}${u.pathname === '/' ? '' : u.pathname}`] : [] } catch { return [] } }))].slice(0, 8)
